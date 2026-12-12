import { NextResponse } from 'next/server';
import type { RadarFrame, RadarRange, WeatherRadarResponse } from '@/types/weather';

// 香港天文台 R4 GIS 透明背景天氣雷達回波 PNG（64km / 128km / 256km，每 6 分鐘更新）
// 檔名格式：{YYYYMMDDHHMM}{SS}_rad_{range}.png，秒數常見為 02 / 01 / 00 / 03
const HKO_RADAR_BASE = 'https://www.hko.gov.hk/wxinfo/radars';
const CACHE_TTL_MS = 3 * 60 * 1000; // 3 分鐘快取
const SLOT_COUNT = 12; // 過去 72 分鐘（12 格 x 6 分鐘）
const SECOND_CANDIDATES = ['02', '01', '00', '03'] as const;
const HEAD_TIMEOUT_MS = 4500;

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

const radarCache = new Map<RadarRange, { data: WeatherRadarResponse; expiresAt: number }>();

async function probeSingleSlot(
  range: RadarRange,
  stamp12: string,
  label: string,
): Promise<RadarFrame | null> {
  for (const sec of SECOND_CANDIDATES) {
    const fileName = `${stamp12}${sec}_rad_${range}.png`;
    const upstreamUrl = `${HKO_RADAR_BASE}/R4_GIS_rad_${range}/${fileName}`;
    try {
      const response = await fetch(upstreamUrl, {
        method: 'HEAD',
        headers: {
          'User-Agent': 'HKBiodiversityMap/1.0 (+https://hkbiodiversity.org)',
        },
        signal: AbortSignal.timeout(HEAD_TIMEOUT_MS),
        cache: 'no-store',
      });
      if (response.ok) {
        return {
          timestamp: `${stamp12}${sec}`,
          label,
          fileName,
          imageUrl: `/api/weather/radar/image?range=${range}&file=${encodeURIComponent(fileName)}`,
        };
      }
    } catch {
      // 單次逾時繼續嘗試下一個秒數候選
    }
  }
  return null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const range = normalizeRange(searchParams.get('range'));
  const forceRefresh = searchParams.get('refresh') === '1';

  const cached = radarCache.get(range);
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

  const slots: { stamp12: string; label: string }[] = [];
  for (let i = 0; i < SLOT_COUNT; i += 1) {
    const slotDate = new Date(latestSlotMs - i * stepMs);
    const yyyy = slotDate.getUTCFullYear();
    const mm = String(slotDate.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(slotDate.getUTCDate()).padStart(2, '0');
    const hh = String(slotDate.getUTCHours()).padStart(2, '0');
    const min = String(slotDate.getUTCMinutes()).padStart(2, '0');
    slots.push({
      stamp12: `${yyyy}${mm}${dd}${hh}${min}`,
      label: `${hh}:${min}`,
    });
  }

  const probed = await Promise.all(
    slots.map((slot) => probeSingleSlot(range, slot.stamp12, slot.label)),
  );
  // 由舊到新排序，方便時間軸往右播放
  const frames = probed
    .filter((item): item is RadarFrame => item !== null)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  if (frames.length === 0 && cached) {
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
    metadata: {
      source: 'Hong Kong Observatory (R4 GIS Radar)',
      dataset: `radar_${range}km`,
      dataTime: frames.at(-1)?.timestamp ?? null,
      fetchedAt,
      stale: frames.length === 0,
      attribution: '資料來源：香港天文台（雷達回波示意疊加）',
    },
    coordinates: getRadarCoordinates(range),
    frames,
  };

  if (frames.length > 0) {
    radarCache.set(range, {
      data: payload,
      expiresAt: Date.now() + CACHE_TTL_MS,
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
