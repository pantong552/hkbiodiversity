"""
香港全境 CEDD 2020 LiDAR DTM -> PMTiles 建置管線

本腳本以記憶體串流與斷點續傳架構，將全港 3,253 格 CEDD 2020 LiDAR DTM (0.5m) 建置為兩份精簡高精度的 PMTiles v3：
1. hk_dem_2020.pmtiles      ：512x512 Terrarium RGB 無損 WebP (z11-z15)，供 3D 地形、Igor 陰影地形與高程採樣共用
2. hk_contours_2020.pmtiles ：10m 平衡版 Vector 等高線 (z11-z14，強平滑 DEM + Chaikin x1 + extent=8192)

使用方式（請透過 uv 獨立 .venv 執行）：
    python scripts/build_hk_lidar_pmtiles.py --stage all --workers 32
    python scripts/build_hk_lidar_pmtiles.py --stage download --workers 32
    python scripts/build_hk_lidar_pmtiles.py --stage mosaic
    python scripts/build_hk_lidar_pmtiles.py --stage dem
    python scripts/build_hk_lidar_pmtiles.py --stage contours
"""

from __future__ import annotations

import argparse
import concurrent.futures
import gzip
import io
import json
import math
import sys
import threading
import time
import zipfile
from pathlib import Path

import contourpy
import mapbox_vector_tile
import numpy as np
import pyproj
import rasterio
import requests
from PIL import Image
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer as PMTilesWriter
from rasterio.enums import Resampling
from rasterio.io import MemoryFile
from rasterio.transform import Affine, from_bounds
from rasterio.warp import reproject
from rasterio.windows import Window, from_bounds as window_from_bounds
from scipy.ndimage import binary_dilation, gaussian_filter, label
from shapely import STRtree
from shapely.geometry import LineString, box
from shapely.ops import transform as shapely_transform

# 專案與輸出路徑
REPO_ROOT = Path(__file__).resolve().parent.parent
BUILD_DIR = REPO_ROOT / "scratch" / "hk_lidar_build"
INDEX_PATH = BUILD_DIR / "dtm_2020_index.json"
TILES_2M_DIR = BUILD_DIR / "tiles_2m"
MOSAIC_2M_PATH = BUILD_DIR / "hk_dtm_2020_2m.tif"
OUT_DIR = BUILD_DIR / "out"

# CSDI DTM_2020 FeatureServer 索引端點
CSDI_QUERY_URL = (
    "https://portal.csdi.gov.hk/server/rest/services/common/"
    "cedd_rcd_1629267205233_87895/FeatureServer/0/query"
)

# Web Mercator 常量
ORIGIN_SHIFT = 20037508.342789244
SRC_CRS = "EPSG:2326"
DST_CRS = "EPSG:3857"

# 全港 DEM PMTiles 參數（涵蓋 z7-z15，確保全港遠景鳥瞰也有 3D 地形與陰影）
DEM_TILE_SIZE = 512
DEM_MIN_Z = 7
DEM_MAX_Z = 15

# 全港 Vector 等高線參數（方法 1：強平滑 DEM 圓潤 10m 平衡版）
CONTOUR_RES_M = 3.0
CONTOUR_SIGMA = 2.2
CONTOUR_BASE_INTERVAL = 10
CONTOUR_MIN_LENGTH_M = 25.0
CONTOUR_EXTENT = 8192
CONTOUR_BUFFER_PX = 128
CONTOUR_ZOOM_INTERVALS = {8: 200, 9: 200, 10: 200, 11: 100, 12: 50, 13: 20, 14: 10}


def fetch_index_if_needed() -> list[dict]:
    """若本機尚未快取索引 JSON，從 CSDI FeatureServer 拉取全港 DTM_2020 清單。"""
    BUILD_DIR.mkdir(parents=True, exist_ok=True)
    if INDEX_PATH.exists() and INDEX_PATH.stat().st_size > 1000:
        tiles = json.loads(INDEX_PATH.read_text(encoding="utf-8"))
        print(f"[索引] 載入已快取索引：{len(tiles)} 格 ({INDEX_PATH})", flush=True)
        return tiles

    print("[索引] 正在從 CSDI FeatureServer 取得全港 DTM_2020 清單...", flush=True)
    all_tiles: list[dict] = []
    offset = 0
    while True:
        r = requests.get(
            CSDI_QUERY_URL,
            params={
                "where": "1=1",
                "outFields": "OBJECTID_1,TILE_NAME,Filename,URL",
                "returnGeometry": "false",
                "orderByFields": "OBJECTID_1 ASC",
                "resultOffset": offset,
                "resultRecordCount": 1000,
                "f": "json",
            },
            timeout=30,
        )
        r.raise_for_status()
        data = r.json()
        feats = data.get("features", [])
        if not feats:
            break
        for f in feats:
            all_tiles.append(f["attributes"])
        offset += len(feats)
        if not data.get("exceededTransferLimit"):
            break

    INDEX_PATH.write_text(json.dumps(all_tiles, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[索引] 已取得並快取 {len(all_tiles)} 格至 {INDEX_PATH}", flush=True)
    return all_tiles


def download_and_downsample_tile(tile: dict, session: requests.Session) -> tuple[str, str, int]:
    """
    下載單格 0.5m ZIP 至記憶體，即時降採樣為 2.0m 壓縮 GeoTIFF 後落盤。
    回傳 (tile_name, status, downloaded_bytes)
    """
    name = tile["TILE_NAME"]
    url = tile["URL"]
    out_tif = TILES_2M_DIR / f"{name}.tif"
    if out_tif.exists() and out_tif.stat().st_size > 1000:
        return (name, "cached", 0)

    tmp_tif = TILES_2M_DIR / f".{name}.tif.tmp"
    last_err = ""

    for attempt in range(1, 5):
        try:
            buf = io.BytesIO()
            with session.get(url, stream=True, timeout=(30, 120)) as resp:
                if resp.status_code != 200:
                    last_err = f"HTTP {resp.status_code}"
                    time.sleep(attempt * 2)
                    continue
                for chunk in resp.iter_content(chunk_size=1024 * 64):
                    if chunk:
                        buf.write(chunk)
            zip_bytes = buf.getvalue()

            if len(zip_bytes) < 100:
                last_err = "Empty response"
                time.sleep(attempt * 2)
                continue

            with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
                tif_members = [
                    m for m in zf.namelist()
                    if m.lower().endswith((".tif", ".tiff")) and not m.startswith("__MACOSX")
                ]
                if not tif_members:
                    return (name, "no_tif_in_zip", len(zip_bytes))
                tif_bytes = zf.read(tif_members[0])

            with MemoryFile(tif_bytes) as memfile:
                with memfile.open() as src:
                    src_data = src.read(1).astype(np.float32)
                    nodata = src.nodata
                    if nodata is not None:
                        src_data = np.where(np.isclose(src_data, nodata), np.nan, src_data)
                    src_data = np.where(src_data < -100.0, np.nan, src_data)

                    # 降採樣至 2.0m（對齊 HK1980 整數網格）
                    minx, miny, maxx, maxy = src.bounds
                    dst_res = 2.0
                    dst_w = max(1, int(round((maxx - minx) / dst_res)))
                    dst_h = max(1, int(round((maxy - miny) / dst_res)))
                    dst_transform = Affine(dst_res, 0.0, minx, 0.0, -dst_res, maxy)

                    dst_data = np.full((dst_h, dst_w), np.nan, dtype=np.float32)
                    reproject(
                        source=src_data,
                        destination=dst_data,
                        src_transform=src.transform,
                        src_crs=src.crs or SRC_CRS,
                        dst_transform=dst_transform,
                        dst_crs=SRC_CRS,
                        src_nodata=np.nan,
                        dst_nodata=np.nan,
                        resampling=Resampling.average,
                    )

                    profile = {
                        "driver": "GTiff",
                        "height": dst_h,
                        "width": dst_w,
                        "count": 1,
                        "dtype": "float32",
                        "crs": SRC_CRS,
                        "transform": dst_transform,
                        "nodata": np.nan,
                        "compress": "deflate",
                        "predictor": 3,
                        "zlevel": 6,
                    }
                    with rasterio.open(tmp_tif, "w", **profile) as dst:
                        dst.write(dst_data, 1)

            tmp_tif.replace(out_tif)
            return (name, "ok", len(zip_bytes))
        except Exception as e:
            last_err = str(e)
            if tmp_tif.exists():
                tmp_tif.unlink(missing_ok=True)
            time.sleep(min(15, attempt * 3))

    return (name, f"error:{last_err}", 0)


def stage_download(tiles: list[dict], workers: int):
    """階段 1：高併發下載全港 DTM_2020 並即時轉為 2.0m 中繼圖幅（支援斷點續傳）。"""
    TILES_2M_DIR.mkdir(parents=True, exist_ok=True)
    already_done = sum(1 for t in tiles if (TILES_2M_DIR / f"{t['TILE_NAME']}.tif").exists())
    remaining = [t for t in tiles if not (TILES_2M_DIR / f"{t['TILE_NAME']}.tif").exists()]
    print(
        f"\n=== 階段 1：下載並即時降採樣至 2.0m ==="
        f"\n  總計 {len(tiles)} 格，已完成 {already_done} 格，待處理 {len(remaining)} 格（併發數：{workers}）",
        flush=True,
    )
    if not remaining:
        print("  所有圖幅皆已完成，跳過下載階段！", flush=True)
        return

    # 每個執行緒維護獨立連線池 Session
    thread_local = threading.local()

    def get_session() -> requests.Session:
        if not hasattr(thread_local, "session"):
            s = requests.Session()
            adapter = requests.adapters.HTTPAdapter(pool_connections=4, pool_maxsize=4)
            s.mount("https://", adapter)
            thread_local.session = s
        return thread_local.session

    t0 = time.perf_counter()
    done_now = 0
    bytes_now = 0
    errors: list[tuple[str, str]] = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
        futures = {
            ex.submit(download_and_downsample_tile, t, get_session()): t["TILE_NAME"]
            for t in remaining
        }
        for fut in concurrent.futures.as_completed(futures):
            name, status, nbytes = fut.result()
            done_now += 1
            bytes_now += nbytes
            if status.startswith("error:") or status == "no_tif_in_zip":
                errors.append((name, status))

            if done_now % 25 == 0 or done_now == len(remaining):
                elapsed = max(0.1, time.perf_counter() - t0)
                speed_kbps = (bytes_now / 1024) / elapsed
                rate_tiles_min = (done_now / elapsed) * 60.0
                eta_min = (len(remaining) - done_now) / max(0.01, rate_tiles_min)
                print(
                    f"  進度：{already_done + done_now}/{len(tiles)} "
                    f"(本次 {done_now}/{len(remaining)}, 失敗 {len(errors)}) | "
                    f"速度 {speed_kbps:.1f} KB/s ({rate_tiles_min:.1f} 格/分) | "
                    f"預估剩餘 {eta_min:.1f} 分鐘",
                    flush=True,
                )

    if errors:
        err_path = BUILD_DIR / "download_errors.json"
        err_path.write_text(json.dumps(errors, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"  [警告] 有 {len(errors)} 格下載失敗，已記錄於 {err_path}；可重跑 --stage download 自動補齊。", flush=True)
    else:
        print("  階段 1 全部完成，0 筆失敗！", flush=True)


def stage_mosaic():
    """階段 2：將所有 2.0m 中繼圖幅合併為單一無縫全港 BigTIFF（Tiled + DEFLATE，支援低記憶體隨機讀取）。"""
    tif_files = sorted(TILES_2M_DIR.glob("*.tif"))
    if not tif_files:
        raise RuntimeError(f"找不到任何 2.0m 圖幅：{TILES_2M_DIR}")

    print(f"\n=== 階段 2：合併 {len(tif_files)} 格 2.0m 圖幅為全港無縫 BigTIFF ===", flush=True)
    t0 = time.perf_counter()

    # 掃描全港邊界
    minxs, minys, maxxs, maxys = [], [], [], []
    for p in tif_files:
        with rasterio.open(p) as ds:
            b = ds.bounds
            minxs.append(b.left)
            minys.append(b.bottom)
            maxxs.append(b.right)
            maxys.append(b.top)

    res = 2.0
    g_minx = math.floor(min(minxs) / res) * res
    g_miny = math.floor(min(minys) / res) * res
    g_maxx = math.ceil(max(maxxs) / res) * res
    g_maxy = math.ceil(max(maxys) / res) * res

    width = int(round((g_maxx - g_minx) / res))
    height = int(round((g_maxy - g_miny) / res))
    transform = Affine(res, 0.0, g_minx, 0.0, -res, g_maxy)
    print(f"  全港 2.0m 尺寸：{width} x {height} px (HK1980: {g_minx:.0f}..{g_maxx:.0f}, {g_miny:.0f}..{g_maxy:.0f})", flush=True)

    tmp_mosaic = BUILD_DIR / ".hk_dtm_2020_2m.tif.tmp"
    profile = {
        "driver": "GTiff",
        "height": height,
        "width": width,
        "count": 1,
        "dtype": "float32",
        "crs": SRC_CRS,
        "transform": transform,
        "nodata": np.nan,
        "tiled": True,
        "blockxsize": 512,
        "blockysize": 512,
        "compress": "deflate",
        "predictor": 3,
        "zlevel": 6,
        "BIGTIFF": "YES",
    }

    # 直接在記憶體中合併（31500 x 23100 float32 約 2.9 GB RAM），一次寫出壓縮 BigTIFF 速度最快且無碎片
    mosaic = np.full((height, width), np.nan, dtype=np.float32)
    for i, p in enumerate(tif_files, 1):
        with rasterio.open(p) as src:
            arr = src.read(1)
            col_off = int(round((src.bounds.left - g_minx) / res))
            row_off = int(round((g_maxy - src.bounds.top) / res))
            r0 = max(0, row_off)
            c0 = max(0, col_off)
            r1 = min(height, row_off + src.height)
            c1 = min(width, col_off + src.width)
            sub_arr = arr[r0 - row_off : r1 - row_off, c0 - col_off : c1 - col_off]
            valid = np.isfinite(sub_arr)
            target = mosaic[r0:r1, c0:c1]
            target[valid] = sub_arr[valid]
        if i % 500 == 0 or i == len(tif_files):
            print(f"  已載入合併 {i}/{len(tif_files)} 格 ({time.perf_counter() - t0:.1f}s)", flush=True)

    print("  正在偵測並填平內陸水塘/孔洞...", flush=True)
    fill_inland_water_holes(mosaic)

    print("  正在寫出全港壓縮 BigTIFF...", flush=True)
    with rasterio.open(tmp_mosaic, "w", **profile) as dst:
        dst.write(mosaic, 1)
    del mosaic

    tmp_mosaic.replace(MOSAIC_2M_PATH)
    print(
        f"  全港無縫 BigTIFF 完成：{MOSAIC_2M_PATH} "
        f"({MOSAIC_2M_PATH.stat().st_size / 1e6:.1f} MB, {time.perf_counter() - t0:.1f}s)",
        flush=True,
    )


def fill_inland_water_holes(mosaic: np.ndarray) -> np.ndarray:
    """
    區分「外海」與「內陸封閉水體/孔洞（如高山水塘、湖泊、小缺口）」：
    - 接觸影像外圍邊界的 NaN 連通區保留為 NaN（視為外海，後續填 0.0m）。
    - 完全被陸地包圍的內陸 NaN 孔洞（LiDAR 被水體吸收產生的無回波區），
      依其外圍一圈有效岸邊像素的低分位數高程（15th percentile）填平為平坦水面，
      徹底消除高山水塘在 3D 地形塌陷成深坑與等高線假懸崖的問題。
    """
    t0 = time.perf_counter()
    h, w = mosaic.shape
    invalid = ~np.isfinite(mosaic)
    labeled, num_features = label(invalid)
    if num_features == 0:
        return mosaic

    # 接觸四邊外圍的連通區即為外海
    border_labels = (
        set(np.unique(labeled[0, :]))
        | set(np.unique(labeled[-1, :]))
        | set(np.unique(labeled[:, 0]))
        | set(np.unique(labeled[:, -1]))
    )
    border_labels.discard(0)

    counts = np.bincount(labeled.ravel())
    # 用 find_objects 一次取得所有連通區的 bounding slice（O(N)，避免對每個孔洞全圖掃描）
    from scipy.ndimage import find_objects

    slices = find_objects(labeled)
    filled_holes = 0
    filled_pixels = 0

    for lbl_idx, slc in enumerate(slices, start=1):
        if slc is None or lbl_idx in border_labels:
            continue
        cnt = int(counts[lbl_idx])
        if cnt == 0:
            continue

        ry, rx = slc
        y0 = max(0, ry.start - 2)
        y1 = min(h, ry.stop + 2)
        x0 = max(0, rx.start - 2)
        x1 = min(w, rx.stop + 2)

        sub_lbl = labeled[y0:y1, x0:x1]
        sub_mask = sub_lbl == lbl_idx
        sub_dem = mosaic[y0:y1, x0:x1]

        ring = binary_dilation(sub_mask) & (~sub_mask) & np.isfinite(sub_dem)
        ring_vals = sub_dem[ring]
        if len(ring_vals) == 0:
            continue

        # 較大水體（>= 100 px = 400 m²）取岸邊低分位數（15%）對應真實水面；微缺口取中位數
        water_ele = float(np.percentile(ring_vals, 15)) if cnt >= 100 else float(np.median(ring_vals))
        sub_dem[sub_mask] = water_ele
        filled_holes += 1
        filled_pixels += cnt

    print(
        f"  [內陸水體填平] 共修復 {filled_holes} 個內陸孔洞/水塘 ({filled_pixels:,} px, {time.perf_counter() - t0:.1f}s)",
        flush=True,
    )
    return mosaic


def stage_fix_water():
    """就地修復既有全港 2.0m BigTIFF 的內陸水塘孔洞（不需重新合併 3,253 格）。"""
    if not MOSAIC_2M_PATH.exists():
        raise RuntimeError(f"找不到全港合併檔：{MOSAIC_2M_PATH}")
    print(f"\n=== 修復全港 2.0m BigTIFF 內陸水塘孔洞 ===", flush=True)
    with rasterio.open(MOSAIC_2M_PATH) as src:
        profile = src.profile.copy()
        mosaic = src.read(1)
    fill_inland_water_holes(mosaic)
    tmp_mosaic = BUILD_DIR / ".hk_dtm_2020_2m_fixed.tif.tmp"
    with rasterio.open(tmp_mosaic, "w", **profile) as dst:
        dst.write(mosaic, 1)
    del mosaic
    tmp_mosaic.replace(MOSAIC_2M_PATH)
    print(f"  已更新：{MOSAIC_2M_PATH} ({MOSAIC_2M_PATH.stat().st_size / 1e6:.1f} MB)", flush=True)


def mercator_tile_bounds(z: int, x: int, y: int) -> tuple[float, float, float, float]:
    n = 2 ** z
    span = (2.0 * ORIGIN_SHIFT) / n
    minx = -ORIGIN_SHIFT + x * span
    maxx = minx + span
    maxy = ORIGIN_SHIFT - y * span
    miny = maxy - span
    return minx, miny, maxx, maxy


def mercator_bounds_to_tile_range(z: int, minx: float, miny: float, maxx: float, maxy: float):
    n = 2 ** z
    span = (2.0 * ORIGIN_SHIFT) / n
    x0 = max(0, min(n - 1, int(math.floor((minx + ORIGIN_SHIFT) / span))))
    x1 = max(0, min(n - 1, int(math.floor((maxx + ORIGIN_SHIFT) / span))))
    y0 = max(0, min(n - 1, int(math.floor((ORIGIN_SHIFT - maxy) / span))))
    y1 = max(0, min(n - 1, int(math.floor((ORIGIN_SHIFT - miny) / span))))
    return x0, x1, y0, y1


def encode_terrarium_webp_lossless(elev: np.ndarray) -> bytes:
    """
    將高程陣列編碼為無損 WebP Terrarium RGB。
    藍色通道量化至 1/16 公尺（6.25 公分，遠小於 LiDAR ±10-15cm 真實誤差），
    在 3D 地形與陰影視覺零差異的前提下，可大幅壓縮全港體積。
    """
    val = np.clip(elev + 32768.0, 0.0, 65535.9375)
    # 先四捨五入至 1/16 公尺，再拆分 R/G/B 確保進位正確（避免 255.99 進位錯誤）
    val_q = np.round(val * 16.0) / 16.0
    r = np.floor(val_q / 256.0).astype(np.uint8)
    g = (np.floor(val_q).astype(np.int32) % 256).astype(np.uint8)
    b = np.round((val_q - np.floor(val_q)) * 256.0).astype(np.uint8)
    rgb = np.stack([r, g, b], axis=-1)
    buf = io.BytesIO()
    Image.fromarray(rgb, mode="RGB").save(buf, format="WEBP", lossless=True, quality=80, method=4)
    return buf.getvalue()


def stage_dem():
    """階段 3：從全港 2.0m BigTIFF 分區塊產出無縫 hk_dem_2020.pmtiles (512px 無損 WebP, z11-z15)。"""
    if not MOSAIC_2M_PATH.exists():
        raise RuntimeError(f"找不到全港合併檔：{MOSAIC_2M_PATH}，請先執行 --stage mosaic")

    print(f"\n=== 階段 3：建置全港 hk_dem_2020.pmtiles (512px 無損 WebP, z{DEM_MIN_Z}-z{DEM_MAX_Z}) ===", flush=True)
    t0 = time.perf_counter()
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    to_3857 = pyproj.Transformer.from_crs(SRC_CRS, DST_CRS, always_xy=True)
    to_2326 = pyproj.Transformer.from_crs(DST_CRS, SRC_CRS, always_xy=True)
    to_4326 = pyproj.Transformer.from_crs(DST_CRS, "EPSG:4326", always_xy=True)

    with rasterio.open(MOSAIC_2M_PATH) as src:
        b = src.bounds
        xs_3857, ys_3857 = to_3857.transform(
            [b.left, b.right, b.left, b.right],
            [b.bottom, b.bottom, b.top, b.top],
        )
        g_minx, g_maxx = min(xs_3857), max(xs_3857)
        g_miny, g_maxy = min(ys_3857), max(ys_3857)
        min_lon, min_lat = to_4326.transform(g_minx, g_miny)
        max_lon, max_lat = to_4326.transform(g_maxx, g_maxy)

        # 以 4x4 圖磚為一個連續重投影超區塊（2048x2048 px），兼顧低記憶體與零接縫
        BLOCK_TILES = 4
        PAD_PX = 8  # 超區塊外擴 8px 避免區塊邊界 cubic 插值接縫
        tiles_out: list[tuple[int, bytes]] = []

        for z in range(DEM_MIN_Z, DEM_MAX_Z + 1):
            zt0 = time.perf_counter()
            x0, x1, y0, y1 = mercator_bounds_to_tile_range(z, g_minx, g_miny, g_maxx, g_maxy)
            n = 2 ** z
            span = (2.0 * ORIGIN_SHIFT) / n
            px_m = span / DEM_TILE_SIZE

            z_count = 0
            z_bytes = 0

            for bx0 in range(x0, x1 + 1, BLOCK_TILES):
                bx1 = min(x1, bx0 + BLOCK_TILES - 1)
                for by0 in range(y0, y1 + 1, BLOCK_TILES):
                    by1 = min(y1, by0 + BLOCK_TILES - 1)
                    nx = bx1 - bx0 + 1
                    ny = by1 - by0 + 1

                    # 帶 PAD_PX 緩衝的超區塊 3857 邊界
                    pad_m = PAD_PX * px_m
                    blk_minx = -ORIGIN_SHIFT + bx0 * span - pad_m
                    blk_maxx = -ORIGIN_SHIFT + (bx1 + 1) * span + pad_m
                    blk_maxy = ORIGIN_SHIFT - by0 * span + pad_m
                    blk_miny = ORIGIN_SHIFT - (by1 + 1) * span - pad_m

                    # 反推對應的 HK1980 讀取視窗（額外加 50m 安全邊界）
                    cxs, cys = to_2326.transform(
                        [blk_minx, blk_maxx, blk_minx, blk_maxx],
                        [blk_miny, blk_miny, blk_maxy, blk_maxy],
                    )
                    req_minx = max(b.left, min(cxs) - 50.0)
                    req_maxx = min(b.right, max(cxs) + 50.0)
                    req_miny = max(b.bottom, min(cys) - 50.0)
                    req_maxy = min(b.top, max(cys) + 50.0)
                    if req_minx >= req_maxx or req_miny >= req_maxy:
                        continue

                    win = window_from_bounds(req_minx, req_miny, req_maxx, req_maxy, transform=src.transform)
                    win = win.round_offsets().round_lengths()
                    if win.width <= 0 or win.height <= 0:
                        continue

                    sub_src = src.read(1, window=win, boundless=True, fill_value=np.nan)
                    if not np.isfinite(sub_src).any():
                        continue
                    sub_src_tf = src.window_transform(win)

                    # 海面與無資料區補 0.0m，避免沿海出現懸崖假影
                    sub_src_filled = np.where(np.isfinite(sub_src), sub_src, 0.0).astype(np.float32)

                    dst_w = nx * DEM_TILE_SIZE + 2 * PAD_PX
                    dst_h = ny * DEM_TILE_SIZE + 2 * PAD_PX
                    dst_grid = np.zeros((dst_h, dst_w), dtype=np.float32)
                    dst_tf = from_bounds(blk_minx, blk_miny, blk_maxx, blk_maxy, dst_w, dst_h)

                    reproject(
                        source=sub_src_filled,
                        destination=dst_grid,
                        src_transform=sub_src_tf,
                        src_crs=SRC_CRS,
                        dst_transform=dst_tf,
                        dst_crs=DST_CRS,
                        resampling=Resampling.cubic,
                    )

                    # 同時重投影有效遮罩，跳過全海面（無陸地）圖磚以節省大量體積
                    valid_mask_src = np.isfinite(sub_src).astype(np.uint8)
                    valid_mask_dst = np.zeros((dst_h, dst_w), dtype=np.uint8)
                    reproject(
                        source=valid_mask_src,
                        destination=valid_mask_dst,
                        src_transform=sub_src_tf,
                        src_crs=SRC_CRS,
                        dst_transform=dst_tf,
                        dst_crs=DST_CRS,
                        resampling=Resampling.nearest,
                    )

                    # 裁掉 PAD_PX 並逐磚編碼
                    inner = dst_grid[PAD_PX : dst_h - PAD_PX, PAD_PX : dst_w - PAD_PX]
                    inner_mask = valid_mask_dst[PAD_PX : dst_h - PAD_PX, PAD_PX : dst_w - PAD_PX]

                    for ix, x in enumerate(range(bx0, bx1 + 1)):
                        for iy, y in enumerate(range(by0, by1 + 1)):
                            tile_mask = inner_mask[
                                iy * DEM_TILE_SIZE : (iy + 1) * DEM_TILE_SIZE,
                                ix * DEM_TILE_SIZE : (ix + 1) * DEM_TILE_SIZE,
                            ]
                            if not tile_mask.any():
                                continue
                            tile_elev = inner[
                                iy * DEM_TILE_SIZE : (iy + 1) * DEM_TILE_SIZE,
                                ix * DEM_TILE_SIZE : (ix + 1) * DEM_TILE_SIZE,
                            ]
                            webp = encode_terrarium_webp_lossless(tile_elev)
                            tiles_out.append((zxy_to_tileid(z, x, y), webp))
                            z_count += 1
                            z_bytes += len(webp)

            print(
                f"  z{z} 完成：{z_count} 張圖磚, {z_bytes / 1e6:.2f} MB ({time.perf_counter() - zt0:.1f}s)",
                flush=True,
            )

    tiles_out.sort(key=lambda item: item[0])
    out_path = OUT_DIR / "hk_dem_2020.pmtiles"
    with open(out_path, "wb") as f:
        writer = PMTilesWriter(f)
        for tid, data in tiles_out:
            writer.write_tile(tid, data)
        writer.finalize(
            header={
                "tile_type": TileType.WEBP,
                "tile_compression": Compression.NONE,
                "min_zoom": DEM_MIN_Z,
                "max_zoom": DEM_MAX_Z,
                "min_lon_e7": int(min_lon * 1e7),
                "min_lat_e7": int(min_lat * 1e7),
                "max_lon_e7": int(max_lon * 1e7),
                "max_lat_e7": int(max_lat * 1e7),
                "center_zoom": 13,
                "center_lon_e7": int(((min_lon + max_lon) / 2) * 1e7),
                "center_lat_e7": int(((min_lat + max_lat) / 2) * 1e7),
            },
            metadata={
                "name": "Hong Kong CEDD LiDAR 2020 DTM (512px Terrarium WebP z11-z15)",
                "format": "webp",
                "attribution": "© CEDD (HKSAR) 2020 LiDAR DTM",
            },
        )

    print(
        f"  [完成] {out_path} ({out_path.stat().st_size / 1e6:.2f} MB, 共 {len(tiles_out)} 磚, 總耗時 {time.perf_counter() - t0:.1f}s)",
        flush=True,
    )


def chaikin_smooth(coords: np.ndarray, iterations: int = 1) -> np.ndarray:
    """Chaikin 切角平滑（1 次迭代消除網格微步階）。"""
    pts = np.asarray(coords, dtype=np.float64)
    if len(pts) < 3:
        return pts
    is_closed = bool(np.allclose(pts[0], pts[-1], atol=1e-6))
    if is_closed:
        pts = pts[:-1]
        if len(pts) < 3:
            return np.vstack([pts, pts[0]])
        for _ in range(iterations):
            p0 = pts
            p1 = np.roll(pts, -1, axis=0)
            out = np.empty((len(pts) * 2, 2), dtype=np.float64)
            out[0::2] = 0.75 * p0 + 0.25 * p1
            out[1::2] = 0.25 * p0 + 0.75 * p1
            pts = out
        return np.vstack([pts, pts[0]])

    for _ in range(iterations):
        p0 = pts[:-1]
        p1 = pts[1:]
        mid = np.empty((len(p0) * 2, 2), dtype=np.float64)
        mid[0::2] = 0.75 * p0 + 0.25 * p1
        mid[1::2] = 0.25 * p0 + 0.75 * p1
        pts = np.vstack([pts[0:1], mid, pts[-1:]])
    return pts


def stage_contours():
    """階段 4：從全港 2.0m BigTIFF 產出 hk_contours_2020.pmtiles (10m 平衡圓潤版, z11-z14)。"""
    if not MOSAIC_2M_PATH.exists():
        raise RuntimeError(f"找不到全港合併檔：{MOSAIC_2M_PATH}，請先執行 --stage mosaic")

    print(
        f"\n=== 階段 4：建置全港 hk_contours_2020.pmtiles (10m 平衡版, z11-z14, 3m DEM sigma={CONTOUR_SIGMA}) ===",
        flush=True,
    )
    t0 = time.perf_counter()
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # 1. 將全港 2.0m DEM 重採樣至 3.0m（約 21,000 x 15,333 float32 ≈ 1.28 GB RAM，一次平滑零接縫）
    with rasterio.open(MOSAIC_2M_PATH) as src:
        b = src.bounds
        dst_w = max(2, int(round((b.right - b.left) / CONTOUR_RES_M)))
        dst_h = max(2, int(round((b.top - b.bottom) / CONTOUR_RES_M)))
        dst_tf = Affine(CONTOUR_RES_M, 0.0, b.left, 0.0, -CONTOUR_RES_M, b.top)
        print(f"  1/4 降採樣全港 DEM 至 3.0m ({dst_w} x {dst_h} px)...", flush=True)
        dem = np.zeros((dst_h, dst_w), dtype=np.float32)
        src_band = src.read(1)
        src_filled = np.where(np.isfinite(src_band), src_band, 0.0).astype(np.float32)
        del src_band
        reproject(
            source=src_filled,
            destination=dem,
            src_transform=src.transform,
            src_crs=SRC_CRS,
            dst_transform=dst_tf,
            dst_crs=SRC_CRS,
            resampling=Resampling.average,
        )
        del src_filled

    print(f"  2/4 執行全港高斯平滑 (sigma={CONTOUR_SIGMA})...", flush=True)
    dem = gaussian_filter(dem, sigma=CONTOUR_SIGMA, mode="nearest")

    max_ele = int(math.floor(float(dem.max()) / CONTOUR_BASE_INTERVAL)) * CONTOUR_BASE_INTERVAL
    print(f"  3/4 擷取等高線 ({CONTOUR_BASE_INTERVAL}m ~ {max_ele}m，每 {CONTOUR_BASE_INTERVAL}m)...", flush=True)

    xs = dst_tf.c + (np.arange(dst_w) + 0.5) * dst_tf.a
    ys = dst_tf.f + (np.arange(dst_h) + 0.5) * dst_tf.e
    gen = contourpy.contour_generator(x=xs, y=ys, z=dem, name="serial")

    to_3857_fn = pyproj.Transformer.from_crs(SRC_CRS, DST_CRS, always_xy=True).transform
    to_4326 = pyproj.Transformer.from_crs(DST_CRS, "EPSG:4326", always_xy=True)

    eles_list: list[int] = []
    geoms_3857: list[LineString] = []

    for ele in range(CONTOUR_BASE_INTERVAL, max_ele + 1, CONTOUR_BASE_INTERVAL):
        lines = gen.lines(float(ele))
        for arr in lines:
            if len(arr) < 2:
                continue
            ls = LineString(arr)
            if ls.length < CONTOUR_MIN_LENGTH_M:
                continue
            smooth_pts = chaikin_smooth(np.asarray(ls.coords), iterations=1)
            ls = LineString(smooth_pts).simplify(0.15, preserve_topology=False)
            if ls.is_empty or ls.length < CONTOUR_MIN_LENGTH_M:
                continue
            eles_list.append(ele)
            geoms_3857.append(shapely_transform(to_3857_fn, ls))

    del dem, gen
    print(f"  共擷取 {len(geoms_3857)} 條全港等高線 ({time.perf_counter() - t0:.1f}s)", flush=True)

    all_bounds = [g.bounds for g in geoms_3857]
    g_minx = min(bb[0] for bb in all_bounds)
    g_miny = min(bb[1] for bb in all_bounds)
    g_maxx = max(bb[2] for bb in all_bounds)
    g_maxy = max(bb[3] for bb in all_bounds)
    min_lon, min_lat = to_4326.transform(g_minx, g_miny)
    max_lon, max_lat = to_4326.transform(g_maxx, g_maxy)

    # 4. 建立空間索引 STRtree 並分層切片打包為 PMTiles
    print("  4/4 以 STRtree 空間索引進行 MVT 切片與 PMTiles 打包...", flush=True)
    tiles_to_write: list[tuple[int, bytes]] = []
    max_z = max(CONTOUR_ZOOM_INTERVALS.keys())
    min_z = min(CONTOUR_ZOOM_INTERVALS.keys())

    for z, interval in sorted(CONTOUR_ZOOM_INTERVALS.items()):
        zt0 = time.perf_counter()
        z_indices = [i for i, e in enumerate(eles_list) if e % interval == 0]
        z_geoms = [geoms_3857[i] for i in z_indices]
        z_eles = [eles_list[i] for i in z_indices]
        tree = STRtree(z_geoms)

        x0, x1, y0, y1 = mercator_bounds_to_tile_range(z, g_minx, g_miny, g_maxx, g_maxy)
        tile_span_m = (2.0 * ORIGIN_SHIFT) / (2 ** z)
        mvt_px_m = tile_span_m / CONTOUR_EXTENT
        z_simplify_m = 0.0 if z == max_z else mvt_px_m * 1.2
        buf_m = mvt_px_m * CONTOUR_BUFFER_PX

        z_count = 0
        z_bytes = 0

        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                tminx, tminy, tmaxx, tmaxy = mercator_tile_bounds(z, x, y)
                clip_box = box(tminx - buf_m, tminy - buf_m, tmaxx + buf_m, tmaxy + buf_m)
                cand_idxs = tree.query(clip_box)
                if len(cand_idxs) == 0:
                    continue

                layer_features = []
                for ci in cand_idxs:
                    clipped = z_geoms[ci].intersection(clip_box)
                    if clipped.is_empty:
                        continue
                    if z_simplify_m > 0.0:
                        clipped = clipped.simplify(z_simplify_m, preserve_topology=False)
                    if clipped.is_empty:
                        continue
                    layer_features.append({
                        "geometry": clipped,
                        "properties": {"ele": int(z_eles[ci])},
                    })

                if not layer_features:
                    continue

                pbf = mapbox_vector_tile.encode(
                    [{"name": "contours", "features": layer_features}],
                    default_options={
                        "quantize_bounds": (tminx, tminy, tmaxx, tmaxy),
                        "extents": CONTOUR_EXTENT,
                        "y_coord_down": False,
                    },
                )
                gz = gzip.compress(pbf, compresslevel=9)
                tiles_to_write.append((zxy_to_tileid(z, x, y), gz))
                z_count += 1
                z_bytes += len(gz)

        print(
            f"  z{z} (每 {interval}m) 完成：{z_count} 張圖磚, {z_bytes / 1e6:.2f} MB ({time.perf_counter() - zt0:.1f}s)",
            flush=True,
        )

    tiles_to_write.sort(key=lambda item: item[0])
    out_path = OUT_DIR / "hk_contours_2020.pmtiles"
    with open(out_path, "wb") as f:
        writer = PMTilesWriter(f)
        for tid, gz in tiles_to_write:
            writer.write_tile(tid, gz)
        writer.finalize(
            header={
                "tile_type": TileType.MVT,
                "tile_compression": Compression.GZIP,
                "min_zoom": min_z,
                "max_zoom": max_z,
                "min_lon_e7": int(min_lon * 1e7),
                "min_lat_e7": int(min_lat * 1e7),
                "max_lon_e7": int(max_lon * 1e7),
                "max_lat_e7": int(max_lat * 1e7),
                "center_zoom": max_z,
                "center_lon_e7": int(((min_lon + max_lon) / 2) * 1e7),
                "center_lat_e7": int(((min_lat + max_lat) / 2) * 1e7),
            },
            metadata={
                "name": "Hong Kong CEDD LiDAR 2020 Contours (10m Balanced z8-z14)",
                "format": "pbf",
                "type": "overlay",
                "attribution": "© CEDD (HKSAR) 2020 LiDAR DTM",
                "vector_layers": [
                    {
                        "id": "contours",
                        "minzoom": min_z,
                        "maxzoom": max_z,
                        "fields": {"ele": "Number"},
                    }
                ],
            },
        )

    print(
        f"  [完成] {out_path} ({out_path.stat().st_size / 1e6:.2f} MB, 共 {len(tiles_to_write)} 磚, 總耗時 {time.perf_counter() - t0:.1f}s)",
        flush=True,
    )


def main():
    parser = argparse.ArgumentParser(description="全港 CEDD 2020 LiDAR PMTiles 建置管線")
    parser.add_argument(
        "--stage",
        choices=["all", "download", "mosaic", "fix_water", "dem", "contours", "rebuild_pmtiles"],
        default="all",
        help="要執行的階段（預設 all）",
    )
    parser.add_argument("--workers", type=int, default=32, help="下載併發執行緒數（預設 32）")
    args = parser.parse_args()

    if args.stage in ("all", "download"):
        tiles = fetch_index_if_needed()
        stage_download(tiles, workers=args.workers)
    if args.stage in ("all", "mosaic"):
        stage_mosaic()
    if args.stage in ("fix_water", "rebuild_pmtiles"):
        stage_fix_water()
    if args.stage in ("all", "dem", "rebuild_pmtiles"):
        stage_dem()
    if args.stage in ("all", "contours", "rebuild_pmtiles"):
        stage_contours()


if __name__ == "__main__":
    main()
