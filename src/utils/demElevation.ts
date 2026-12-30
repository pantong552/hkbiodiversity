import { PMTiles } from 'pmtiles';

/**
 * DEM 高程採樣工具（支援 Terrarium RGB 編碼的 XYZ 圖磚與 PMTiles 檔案）
 *
 * 公式：elevation (m) = (R * 256 + G + B / 256) - 32768
 */

export interface DemModelConfig {
  url?: string;
  pmtilesUrl?: string;
  maxzoom: number;
  tileSize: number;
}

const pmtilesArchiveCache = new Map<string, PMTiles>();

function getPmtilesArchive(pmtilesUrl: string): PMTiles {
  let archive = pmtilesArchiveCache.get(pmtilesUrl);
  if (!archive) {
    archive = new PMTiles(pmtilesUrl);
    pmtilesArchiveCache.set(pmtilesUrl, archive);
  }
  return archive;
}

interface DecodedTile {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

function lngLatToTilePixel(lng: number, lat: number, zoom: number, tileSize: number) {
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const scale = 2 ** zoom;
  const worldX = ((lng + 180) / 360) * scale;
  const latRad = (clampedLat * Math.PI) / 180;
  const worldY = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * scale;

  const tileX = Math.floor(worldX);
  const tileY = Math.floor(worldY);
  const maxTileIndex = scale - 1;

  const px = (worldX - tileX) * tileSize;
  const py = (worldY - tileY) * tileSize;

  return {
    tileX: Math.max(0, Math.min(maxTileIndex, tileX)),
    tileY: Math.max(0, Math.min(maxTileIndex, tileY)),
    px,
    py,
  };
}

function decodeTerrariumPixel(data: Uint8ClampedArray, width: number, height: number, x: number, y: number): number {
  const cx = Math.max(0, Math.min(width - 1, x));
  const cy = Math.max(0, Math.min(height - 1, y));
  const idx = (cy * width + cx) * 4;
  const r = data[idx];
  const g = data[idx + 1];
  const b = data[idx + 2];
  return r * 256 + g + b / 256 - 32768;
}

function sampleTileBilinear(tile: DecodedTile, px: number, py: number): number {
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const x1 = Math.min(tile.width - 1, x0 + 1);
  const y1 = Math.min(tile.height - 1, y0 + 1);
  const fx = Math.max(0, Math.min(1, px - x0));
  const fy = Math.max(0, Math.min(1, py - y0));

  const v00 = decodeTerrariumPixel(tile.data, tile.width, tile.height, x0, y0);
  const v10 = decodeTerrariumPixel(tile.data, tile.width, tile.height, x1, y0);
  const v01 = decodeTerrariumPixel(tile.data, tile.width, tile.height, x0, y1);
  const v11 = decodeTerrariumPixel(tile.data, tile.width, tile.height, x1, y1);

  const top = v00 + (v10 - v00) * fx;
  const bottom = v01 + (v11 - v01) * fx;
  return top + (bottom - top) * fy;
}

async function decodeImageBlob(blob: Blob): Promise<DecodedTile> {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    ctx.drawImage(bitmap, 0, 0);
    const imageData = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    return {
      width: imageData.width,
      height: imageData.height,
      data: imageData.data,
    };
  } finally {
    bitmap.close();
  }
}

async function fetchAndDecodeTile(url: string, signal?: AbortSignal): Promise<DecodedTile> {
  const response = await fetch(url, { signal, mode: 'cors' });
  if (!response.ok) {
    throw new Error(`DEM tile HTTP ${response.status}`);
  }
  const blob = await response.blob();
  return decodeImageBlob(blob);
}

async function fetchAndDecodePmtilesTile(
  pmtilesUrl: string,
  zoom: number,
  tileX: number,
  tileY: number,
  signal?: AbortSignal,
): Promise<DecodedTile> {
  const archive = getPmtilesArchive(pmtilesUrl);
  const rangeResp = await archive.getZxy(zoom, tileX, tileY, signal);
  if (!rangeResp || !rangeResp.data || rangeResp.data.byteLength === 0) {
    throw new Error(`DEM PMTiles tile missing at ${zoom}/${tileX}/${tileY}`);
  }
  const blob = new Blob([rangeResp.data]);
  return decodeImageBlob(blob);
}

/**
 * 依據指定的 DEM 圖磚來源，批次採樣一整條軌跡座標的海拔高度（公尺，四捨五入至 0.1m）。
 */
export async function sampleDemElevationsForCoordinates(
  coordinates: ReadonlyArray<ReadonlyArray<number>>,
  model: DemModelConfig,
  signal?: AbortSignal,
): Promise<(number | null)[]> {
  if (coordinates.length === 0) return [];

  const zoom = model.maxzoom;
  const tileCache = new Map<string, Promise<DecodedTile>>();

  const getTile = (tileX: number, tileY: number) => {
    const key = `${zoom}/${tileX}/${tileY}`;
    let pending = tileCache.get(key);
    if (!pending) {
      if (model.pmtilesUrl) {
        pending = fetchAndDecodePmtilesTile(model.pmtilesUrl, zoom, tileX, tileY, signal);
      } else if (model.url) {
        const tileUrl = model.url
          .replace('{z}', String(zoom))
          .replace('{x}', String(tileX))
          .replace('{y}', String(tileY));
        pending = fetchAndDecodeTile(tileUrl, signal);
      } else {
        pending = Promise.reject(new Error('Invalid DEM model config'));
      }
      tileCache.set(key, pending);
    }
    return pending;
  };

  // 先收集所有不重複的 tile，平行下載
  const sampleMeta = coordinates.map((coord) => (
    lngLatToTilePixel(coord[0], coord[1], zoom, model.tileSize)
  ));
  const uniqueTileCoords = new Map<string, { tileX: number; tileY: number }>();
  for (const meta of sampleMeta) {
    const key = `${meta.tileX}/${meta.tileY}`;
    if (!uniqueTileCoords.has(key)) {
      uniqueTileCoords.set(key, { tileX: meta.tileX, tileY: meta.tileY });
    }
  }

  const settled = await Promise.allSettled(
    Array.from(uniqueTileCoords.entries()).map(async ([key, { tileX, tileY }]) => {
      const tile = await getTile(tileX, tileY);
      return [key, tile] as const;
    }),
  );

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const loadedTiles = new Map<string, DecodedTile>();
  for (const result of settled) {
    if (result.status === 'fulfilled') {
      loadedTiles.set(result.value[0], result.value[1]);
    }
  }

  if (loadedTiles.size === 0) {
    throw new Error('Unable to load DEM tiles');
  }

  return sampleMeta.map((meta) => {
    const tile = loadedTiles.get(`${meta.tileX}/${meta.tileY}`);
    if (!tile) return null;
    const ele = sampleTileBilinear(tile, meta.px, meta.py);
    if (!Number.isFinite(ele)) return null;
    return Math.round(ele * 10) / 10;
  });
}
