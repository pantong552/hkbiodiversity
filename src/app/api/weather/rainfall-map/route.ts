import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import type { WeatherRainfallMapResponse } from '@/types/weather';

const HKO_RAINFALL_TAR_URL = 'https://www.hko.gov.hk/wxinfo/awsgis/forecast/rainfall.tar.gz';
const CACHE_TTL_MS = 3 * 60 * 1000; // 3 分鐘快取（天文台約每 15 分鐘更新）

// 與天文台 AWSGIS regional_portal.html 完全一致的經緯度範圍
const ORIGIN_EXTENT = [113.69, 22.06, 114.75, 22.611642] as const;
const TARGET_EXTENT = [113.777723278, 22.086139329, 114.534006639, 22.626501558] as const;
const TARGET_COORDINATES: WeatherRainfallMapResponse['coordinates'] = [
  [TARGET_EXTENT[0], TARGET_EXTENT[3]], // topLeft
  [TARGET_EXTENT[2], TARGET_EXTENT[3]], // topRight
  [TARGET_EXTENT[2], TARGET_EXTENT[1]], // bottomRight
  [TARGET_EXTENT[0], TARGET_EXTENT[1]], // bottomLeft
];

const CANVAS_W = 1080;
const CANVAS_H = 828;

interface RainfallMapCache {
  expiresAt: number;
  meta: WeatherRainfallMapResponse;
  pngBuffer: Buffer;
}

let cachedMap: RainfallMapCache | null = null;
let cachedMaskBuffer: Buffer | null = null;

async function getRainMaskBuffer(): Promise<Buffer> {
  if (cachedMaskBuffer) return cachedMaskBuffer;
  const maskPath = path.join(process.cwd(), 'public', 'images', 'hko-rainmask.webp');
  cachedMaskBuffer = await fs.readFile(maskPath);
  return cachedMaskBuffer;
}

/**
 * 解析簡易 POSIX tar buffer，取出檔名符合條件的檔案內容
 */
function extractTarEntry(tarBuf: Buffer, predicate: (name: string) => boolean): { name: string; content: Buffer } | null {
  let offset = 0;
  while (offset + 512 <= tarBuf.length) {
    const header = tarBuf.subarray(offset, offset + 512);
    let allZero = true;
    for (let i = 0; i < 512; i += 1) {
      if (header[i] !== 0) {
        allZero = false;
        break;
      }
    }
    if (allZero) break;

    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '').trim();
    const sizeOctal = header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim();
    const size = Number.parseInt(sizeOctal, 8) || 0;
    offset += 512;

    if (size > 0 && offset + size <= tarBuf.length && predicate(name)) {
      return { name, content: Buffer.from(tarBuf.subarray(offset, offset + size)) };
    }
    offset += Math.ceil(size / 512) * 512;
  }
  return null;
}

function parseObsTimeFromFileName(fileName: string): { obsTime: string | null; obsLabel: string | null; stamp: string } {
  const m = fileName.match(/(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})/);
  if (!m) {
    return { obsTime: null, obsLabel: null, stamp: String(Date.now()) };
  }
  const [, y, mo, d, hh, mm] = m;
  return {
    obsTime: `${y}-${mo}-${d}T${hh}:${mm}:00+08:00`,
    obsLabel: `${hh}:${mm}`,
    stamp: `${y}${mo}${d}${hh}${mm}`,
  };
}

/**
 * 依天文台官方投影與香港陸地遮罩合成透明等雨量面 PNG
 */
async function buildMaskedRainfallPng(rawPng: Buffer): Promise<{ pngBuffer: Buffer; hasRain: boolean }> {
  const maskBuf = await getRainMaskBuffer();
  const meta = await sharp(rawPng).metadata();
  const imgW = meta.width ?? 1920;
  const imgH = meta.height ?? 1080;

  const originWidth = ORIGIN_EXTENT[2] - ORIGIN_EXTENT[0];
  const originHeight = ORIGIN_EXTENT[3] - ORIGIN_EXTENT[1];
  const xScale = imgW / originWidth;
  const yScale = imgH / originHeight;

  const targetX1 = (TARGET_EXTENT[0] - ORIGIN_EXTENT[0]) * xScale;
  const targetY1 = (ORIGIN_EXTENT[3] - TARGET_EXTENT[3]) * yScale;
  const targetX2 = (TARGET_EXTENT[2] - ORIGIN_EXTENT[0]) * xScale;
  const targetY2 = (ORIGIN_EXTENT[3] - TARGET_EXTENT[1]) * yScale;
  const targetWidth = targetX2 - targetX1;
  const targetHeight = targetY2 - targetY1;

  const newTargetWidth = CANVAS_W;
  const newTargetHeight = (targetHeight / targetWidth) * newTargetWidth;
  const bottomTransparentHeight = CANVAS_H - newTargetHeight;

  // 處理 targetY1 < 0（原圖頂部略低於 targetExtent 上界）的精確對齊裁切
  const srcLeft = Math.max(0, Math.round(targetX1));
  const srcTop = Math.max(0, Math.round(targetY1));
  const srcRight = Math.min(imgW, Math.round(targetX2));
  const srcBottom = Math.min(imgH, Math.round(targetY2));
  const srcW = Math.max(1, srcRight - srcLeft);
  const srcH = Math.max(1, srcBottom - srcTop);

  const dstTop = Math.max(
    0,
    Math.round(bottomTransparentHeight + ((srcTop - targetY1) / targetHeight) * newTargetHeight),
  );
  const dstW = Math.min(CANVAS_W, Math.max(1, Math.round((srcW / targetWidth) * newTargetWidth)));
  const dstH = Math.min(CANVAS_H - dstTop, Math.max(1, Math.round((srcH / targetHeight) * newTargetHeight)));

  const croppedResized = await sharp(rawPng)
    .extract({ left: srcLeft, top: srcTop, width: srcW, height: srcH })
    .resize(dstW, dstH, { fit: 'fill' })
    .ensureAlpha()
    .png()
    .toBuffer();

  // 將雨量圖貼至 1080x828 透明畫布，再以香港陸地遮罩做 dest-out（保留香港陸地區域）
  const { data, info } = await sharp({
    create: {
      width: CANVAS_W,
      height: CANVAS_H,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      { input: croppedResized, left: 0, top: dstTop },
      { input: maskBuf, left: 0, top: 0, blend: 'dest-out' },
    ])
    .raw()
    .toBuffer({ resolveWithObject: true });

  // 清除近白色的無雨背景像素，並判斷香港境內是否有實際降雨色塊
  let hasRain = false;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 0) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (r > 238 && g > 238 && b > 238) {
      data[i + 3] = 0;
    } else if (!(r > 200 && g > 200 && b > 200)) {
      hasRain = true;
    }
  }

  const pngBuffer = await sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png({ compressionLevel: 9, palette: true })
    .toBuffer();

  return { pngBuffer, hasRain };
}

async function loadLatestRainfallMap(forceRefresh: boolean): Promise<RainfallMapCache | null> {
  if (!forceRefresh && cachedMap && cachedMap.expiresAt > Date.now()) {
    return cachedMap;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(`${HKO_RAINFALL_TAR_URL}?t=${Date.now()}`, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'HKBiodiversityMap/1.0 (+https://hkbiodiversity.org)',
      },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const gzBuf = Buffer.from(await res.arrayBuffer());
    const tarBuf = zlib.gunzipSync(gzBuf);
    const entry = extractTarEntry(tarBuf, (name) => name.includes('tvrfmap60m16to9') && name.endsWith('.png'));
    if (!entry) throw new Error('tvrfmap60m16to9 PNG not found in archive');

    const { obsTime, obsLabel, stamp } = parseObsTimeFromFileName(entry.name);
    const { pngBuffer, hasRain } = await buildMaskedRainfallPng(entry.content);

    const meta: WeatherRainfallMapResponse = {
      obsTime,
      obsLabel,
      hasRain,
      imageUrl: `/api/weather/rainfall-map?format=image&t=${stamp}`,
      coordinates: TARGET_COORDINATES,
      fetchedAt: new Date().toISOString(),
      stale: false,
    };

    cachedMap = {
      expiresAt: Date.now() + CACHE_TTL_MS,
      meta,
      pngBuffer,
    };
    return cachedMap;
  } catch {
    if (cachedMap) {
      return {
        ...cachedMap,
        meta: { ...cachedMap.meta, stale: true },
      };
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const format = searchParams.get('format');
  const forceRefresh = searchParams.get('refresh') === '1';

  const result = await loadLatestRainfallMap(forceRefresh);
  if (!result) {
    return NextResponse.json(
      { error: 'Unable to fetch HKO 1-hour accumulated rainfall map' },
      { status: 502 },
    );
  }

  if (format === 'image') {
    return new NextResponse(new Uint8Array(result.pngBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': forceRefresh
          ? 'no-store, max-age=0'
          : 'public, max-age=180, s-maxage=180, stale-while-revalidate=300',
      },
    });
  }

  return NextResponse.json(result.meta, {
    headers: {
      'Cache-Control': forceRefresh
        ? 'no-store, max-age=0'
        : 'public, s-maxage=120, stale-while-revalidate=240',
    },
  });
}
