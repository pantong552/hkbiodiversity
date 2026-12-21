import { NextResponse } from 'next/server';
import type { RadarFrame, RadarRange, WeatherRadarResponse } from '@/types/weather';

// 香港天文台 R4 GIS 透明背景天氣雷達回波 PNG（64km / 128km / 256km，每 6 分鐘更新）
// 檔名格式：{YYYYMMDDHHMM}{SS}_rad_{range}.png，實測秒數以 01 / 02 為主
const HKO_RADAR_BASE = 'https://www.hko.gov.hk/wxinfo/radars';
const CACHE_TTL_MS = 3 * 60 * 1000; // 完整結果快取 3 分鐘
const PARTIAL_CACHE_TTL_MS = 30 * 1000; // 殘缺結果僅快取 30 秒，盡快補齊
const DEFAULT_HOURS = 2; // 預設過去 2 小時（20 段 x 6 分鐘）
const MIN_HOURS = 1;
const MAX_HOURS = 60;
const SLOTS_PER_HOUR = 10; // 每小時 10 格（60 / 6）
const LOOKBACK_BUFFER = 2; // 額外多探測 2 格，避免最新格尚未上架導致少段
const SECOND_CANDIDATES = ['01', '02', '00', '03'] as const;
const HEAD_TIMEOUT_MS = 4500;
const MAX_RETRY_PER_URL = 2;
const MAX_CONCURRENCY = 8;
const MAX_CONSECUTIVE_MISSES = 12; // 連續 12 格（72 分鐘）全數 404 即提早停止往更早探測
const MAX_SECOND_CACHE_SIZE = 1200;

// 以香港天文台大帽山氣象雷達站為中心（22.4106°N, 114.1244°E）計算 64/128/256km 範圍四角座標
const RADAR_CENTER_LAT = 22.4106;
const RADAR_CENTER_LON = 114.1244;
const KM_PER_DEG_LAT = 111.32;
const KM_PER_DEG_LON = KM_PER_DEG_LAT * Math.cos((RADAR_CENTER_LAT * Math.PI) / 180);

function getRadarCoordinates(
  range: RadarRange,
): [[number, number], [number, number], [number, number], [number, number]] {
  const radiusKm = range === '256' ? 256 : range === '128' ? 128 : 64;
  const dLat = radiusKm / KM_PER_DEG_LAT;
  const dLon = radiusKm / KM_PER_DEG_LON;
  const west = Number((RADAR_CENTER_LON - dLon).toFixed(5));
  const east = Number((RADAR_CENTER_LON + dLon).toFixed(5));
  const south = Number((RADAR_CENTER_LAT - dLat).toFixed(5));
  const north = Number((RADAR_CENTER_LAT + dLat).toFixed(5));
  // MapLibre image source 次序：左上、右上、右下、左下
  return [
    [west, north],
    [east, north],
    [east, south],
    [west, south],
  ];
}

function normalizeRange(raw: string | null): RadarRange {
  if (raw === '128' || raw === '256') return raw;
  return '064';
}

function normalizeHours(raw: string | null): number {
  if (!raw) return DEFAULT_HOURS;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return DEFAULT_HOURS;
  return Math.max(MIN_HOURS, Math.min(MAX_HOURS, parsed));
}

function formatSlot(slotMs: number): { stamp12: string; label: string } {
  const slotDate = new Date(slotMs);
  const yyyy = slotDate.getUTCFullYear();
  const mm = String(slotDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(slotDate.getUTCDate()).padStart(2, '0');
  const hh = String(slotDate.getUTCHours()).padStart(2, '0');
  const min = String(slotDate.getUTCMinutes()).padStart(2, '0');
  return {
    stamp12: `${yyyy}${mm}${dd}${hh}${min}`,
    label: `${hh}:${min}`,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const radarCache = new Map<string, { data: WeatherRadarResponse; expiresAt: number }>();
// 跨 range 共用「時間格 -> 秒數」快取（實測 064 / 128 / 256 同一時間點秒數一致）
const stampSecondCache = new Map<string, string>();

function rememberSecond(stamp12: string, sec: string): void {
  if (stampSecondCache.size >= MAX_SECOND_CACHE_SIZE) {
    const oldestKey = stampSecondCache.keys().next().value;
    if (oldestKey) stampSecondCache.delete(oldestKey);
  }
  stampSecondCache.set(stamp12, sec);
}

async function headWithRetry(url: string): Promise<'ok' | 'not_found' | 'error'> {
  for (let attempt = 0; attempt <= MAX_RETRY_PER_URL; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'HEAD',
        headers: {
          'User-Agent': 'HKBiodiversityMap/1.0 (+https://hkbiodiversity.org)',
        },
        signal: AbortSignal.timeout(HEAD_TIMEOUT_MS),
        cache: 'no-store',
      });
      if (response.ok) return 'ok';
      if (response.status === 404) return 'not_found';
      // 429 或 5xx 退避重試，避免偶發限流導致整個時間段遺失
      if (attempt < MAX_RETRY_PER_URL && (response.status === 429 || response.status >= 500)) {
        await sleep(180 * (attempt + 1));
        continue;
      }
      return 'error';
    } catch {
      if (attempt < MAX_RETRY_PER_URL) {
        await sleep(180 * (attempt + 1));
        continue;
      }
      return 'error';
    }
  }
  return 'error';
}

async function probeSingleSlot(
  range: RadarRange,
  stamp12: string,
  label: string,
): Promise<{ frame: RadarFrame | null; definiteMiss: boolean }> {
  const cachedSec = stampSecondCache.get(stamp12);
  const candidates = cachedSec
    ? [cachedSec, ...SECOND_CANDIDATES.filter((sec) => sec !== cachedSec)]
    : [...SECOND_CANDIDATES];

  let hadTransientError = false;
  for (const sec of candidates) {
    const fileName = `${stamp12}${sec}_rad_${range}.png`;
    const upstreamUrl = `${HKO_RADAR_BASE}/R4_GIS_rad_${range}/${fileName}`;
    const result = await headWithRetry(upstreamUrl);
    if (result === 'ok') {
      rememberSecond(stamp12, sec);
      return {
        frame: {
          timestamp: `${stamp12}${sec}`,
          label,
          fileName,
          imageUrl: `/api/weather/radar/image?range=${range}&file=${encodeURIComponent(fileName)}`,
        },
        definiteMiss: false,
      };
    }
    if (result === 'error') {
      hadTransientError = true;
    }
  }
  return { frame: null, definiteMiss: !hadTransientError };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const range = normalizeRange(searchParams.get('range'));
  const hours = normalizeHours(searchParams.get('hours'));
  const targetCount = hours * SLOTS_PER_HOUR;
  const maxProbeCount = targetCount + LOOKBACK_BUFFER;
  const forceRefresh = searchParams.get('refresh') === '1';
  const cacheKey = `${range}:${hours}`;

  const cached = radarCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() < cached.expiresAt) {
    return NextResponse.json(cached.data, {
      headers: {
        'Cache-Control': 'public, max-age=60, stale-while-revalidate=120',
      },
    });
  }

  const fetchedAt = new Date().toISOString();
  const hkNowMs = Date.now() + 8 * 3600 * 1000;
  const stepMs = 6 * 60 * 1000;
  const latestSlotMs = Math.floor(hkNowMs / stepMs) * stepMs;

  const collected: RadarFrame[] = [];
  let consecutiveDefiniteMisses = 0;

  // 依批次限制並發數往回探測：既能避免瞬間打爆天文台，又能確保湊滿目標段數或碰到保留上限提早停止
  for (let offset = 0; offset < maxProbeCount; offset += MAX_CONCURRENCY) {
    if (collected.length >= targetCount) break;
    if (consecutiveDefiniteMisses >= MAX_CONSECUTIVE_MISSES) break;

    const batchSize = Math.min(MAX_CONCURRENCY, maxProbeCount - offset);
    const batchSlots: { stamp12: string; label: string }[] = [];
    for (let j = 0; j < batchSize; j += 1) {
      batchSlots.push(formatSlot(latestSlotMs - (offset + j) * stepMs));
    }

    const results = await Promise.all(
      batchSlots.map((slot) => probeSingleSlot(range, slot.stamp12, slot.label)),
    );

    for (const res of results) {
      if (res.frame) {
        collected.push(res.frame);
        consecutiveDefiniteMisses = 0;
      } else if (res.definiteMiss) {
        consecutiveDefiniteMisses += 1;
      } else {
        consecutiveDefiniteMisses = 0;
      }
    }
  }

  // 由舊到新排序，並裁切為最多 targetCount 段（保留最新的 targetCount 段）
  const frames = collected
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
    .slice(-targetCount);

  // 快取保護：若本次結果為空，或嚴重殘缺（遠少於先前快取），保留先前完整快取避免鎖住殘缺資料
  const isSeverelyDegraded =
    cached &&
    cached.data.frames.length >= Math.min(targetCount, 10) &&
    frames.length < cached.data.frames.length * 0.6;

  if ((frames.length === 0 || isSeverelyDegraded) && cached) {
    return NextResponse.json({
      ...cached.data,
      metadata: {
        ...cached.data.metadata,
        stale: true,
      },
    });
  }

  const payload: WeatherRadarResponse = {
    range,
    hours,
    metadata: {
      source: 'Hong Kong Observatory (R4 GIS Radar)',
      dataset: `radar_${range}km_${hours}h`,
      dataTime: frames.at(-1)?.timestamp ?? null,
      fetchedAt,
      stale: frames.length === 0,
      attribution: '資料來源：香港天文台（雷達回波示意疊加）',
    },
    coordinates: getRadarCoordinates(range),
    frames,
  };

  if (frames.length > 0) {
    const isComplete = frames.length >= Math.min(targetCount, Math.ceil(targetCount * 0.8));
    radarCache.set(cacheKey, {
      data: payload,
      expiresAt: Date.now() + (isComplete ? CACHE_TTL_MS : PARTIAL_CACHE_TTL_MS),
    });
  }

  return NextResponse.json(payload, {
    headers: {
      'Cache-Control': forceRefresh
        ? 'no-store'
        : 'public, max-age=60, stale-while-revalidate=120',
    },
  });
}
