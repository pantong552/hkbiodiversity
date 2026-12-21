import { NextResponse } from 'next/server';
import { NOWCAST_LEVEL_STOPS } from '@/constants/hko-stations';
import type { NowcastTimeStep, WeatherNowcastResponse } from '@/types/weather';

// C 層公開網站產品：ARWF 未來兩小時降雨臨近預報 GeoJSON
// 來源：https://maps.weather.gov.hk/ocf/dat/nc/ncrf.geojson?v={YYYYMMDDHHMM}
// 查核日期：2026-12-12（依據 hko-public-api-gis-guide.md §7.1）
// 注意：level 是分級代碼（1/2/3），不是毫米雨量；失敗時回傳快取或安全空圖層。

const ARWF_NCRF_BASE = 'https://maps.weather.gov.hk/ocf/dat/nc/ncrf.geojson';
const CACHE_TTL_MS = 3 * 60 * 1000; // 3 分鐘（跟隨 6 分鐘雷達節奏）
const FETCH_TIMEOUT_MS = 8500;

let cachedNowcast: { data: WeatherNowcastResponse; expiresAt: number } | null = null;

function getHkCacheBustParam(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}${get('month')}${get('day')}${get('hour')}${get('minute')}`;
}

function formatTimeLabel(rawTime: string): string {
  // 嘗試從 ISO 或 YYYYMMDDHHMM 抽取 HH:MM
  const isoMatch = rawTime.match(/T(\d{2}:\d{2})/);
  if (isoMatch) return isoMatch[1];
  const compactMatch = rawTime.match(/\d{8}(\d{2})(\d{2})/);
  if (compactMatch) return `${compactMatch[1]}:${compactMatch[2]}`;
  const hhmmMatch = rawTime.match(/(\d{2}:\d{2})/);
  if (hhmmMatch) return hhmmMatch[1];
  return rawTime.slice(0, 16);
}

function getLevelVisual(level: number, fallbackColor?: string): { color: string; opacity: number } {
  const stop = NOWCAST_LEVEL_STOPS.find((item) => item.level === level);
  const trimmedColor = typeof fallbackColor === 'string' ? fallbackColor.trim() : '';
  const isValidColor = /^#[0-9a-fA-F]{6}$/.test(trimmedColor)
    || /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/.test(trimmedColor);
  const color = isValidColor ? trimmedColor : stop?.color ?? '#38BDF8';
  const opacity = level >= 3 ? 0.56 : level === 2 ? 0.45 : 0.34;
  return { color, opacity };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const forceRefresh = searchParams.get('refresh') === '1';

  if (!forceRefresh && cachedNowcast && Date.now() < cachedNowcast.expiresAt) {
    return NextResponse.json(cachedNowcast.data, {
      headers: {
        'Cache-Control': 'public, max-age=60, stale-while-revalidate=120',
      },
    });
  }

  const fetchedAt = new Date().toISOString();
  const cacheBust = getHkCacheBustParam();

  try {
    const response = await fetch(`${ARWF_NCRF_BASE}?v=${cacheBust}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'HKBiodiversityMap/1.0 (+https://hkbiodiversity.org)',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: 'no-store',
    });

    if (!response.ok) {
      throw new Error(`ARWF HTTP ${response.status}`);
    }

    const raw = (await response.json()) as {
      type?: string;
      features?: {
        type?: string;
        geometry?: GeoJSON.Geometry | null;
        properties?: Record<string, unknown>;
      }[];
    };

    if (raw?.type !== 'FeatureCollection' || !Array.isArray(raw.features)) {
      throw new Error('Invalid ARWF GeoJSON schema');
    }

    // 收集所有時間步鍵值並排序
    const timeKeySet = new Set<string>();
    const validFeatures: {
      geometry: GeoJSON.Geometry;
      timeKey: string;
      level: number;
      rawColor?: string;
    }[] = [];

    for (const feature of raw.features) {
      if (!feature) continue;
      const props = feature.properties ?? {};
      const timeCandidate =
        (typeof props.validtime === 'string' && props.validtime)
        || (typeof props.validTime === 'string' && props.validTime)
        || (typeof props.time === 'string' && props.time)
        || (typeof props.datetime === 'string' && props.datetime)
        || (typeof props.timestamp === 'string' && props.timestamp)
        || (typeof props.f_time === 'string' && props.f_time)
        || (typeof props.step === 'number' ? String(props.step).padStart(2, '0') : '')
        || '00';

      timeKeySet.add(timeCandidate);
      if (!feature.geometry) continue;

      const rawLevel = Number(props.level ?? props.lvl ?? props.class ?? 1);
      const level = Number.isFinite(rawLevel) ? Math.max(1, Math.min(3, Math.round(rawLevel))) : 1;
      const rawColor =
        typeof props.color === 'string'
          ? props.color
          : typeof props.fill === 'string'
            ? props.fill
            : undefined;

      validFeatures.push({
        geometry: feature.geometry,
        timeKey: timeCandidate,
        level,
        rawColor,
      });
    }

    const sortedTimes = Array.from(timeKeySet).sort((a, b) => a.localeCompare(b));
    const timeIndexMap = new Map<string, number>();
    sortedTimes.forEach((timeKey, index) => timeIndexMap.set(timeKey, index));

    const countsByIndex = new Map<number, number>();
    const normalizedFeatures: WeatherNowcastResponse['geojson']['features'] = validFeatures.map((item) => {
      const timeStep = timeIndexMap.get(item.timeKey) ?? 0;
      countsByIndex.set(timeStep, (countsByIndex.get(timeStep) ?? 0) + 1);
      const visual = getLevelVisual(item.level, item.rawColor);
      return {
        type: 'Feature',
        geometry: item.geometry,
        properties: {
          timeStep,
          isoTime: item.timeKey,
          level: item.level,
          color: visual.color,
          opacity: visual.opacity,
        },
      };
    });

    const timeSteps: NowcastTimeStep[] = sortedTimes.map((timeKey, index) => ({
      index,
      isoTime: timeKey,
      label: formatTimeLabel(timeKey),
      featureCount: countsByIndex.get(index) ?? 0,
    }));

    const payload: WeatherNowcastResponse = {
      metadata: {
        source: 'Hong Kong Observatory (ARWF / SWIRLS)',
        dataset: 'arwf_rainfall_nowcast',
        dataTime: sortedTimes[0] ?? null,
        fetchedAt,
        stale: false,
        attribution: '資料來源：香港天文台 (ARWF 臨近預報)',
      },
      timeSteps,
      geojson: {
        type: 'FeatureCollection',
        features: normalizedFeatures,
      },
    };

    cachedNowcast = {
      data: payload,
      expiresAt: Date.now() + CACHE_TTL_MS,
    };

    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': forceRefresh
          ? 'no-store'
          : 'public, max-age=60, stale-while-revalidate=120',
      },
    });
  } catch {
    if (cachedNowcast) {
      return NextResponse.json({
        ...cachedNowcast.data,
        metadata: {
          ...cachedNowcast.data.metadata,
          stale: true,
        },
      });
    }

    // 優雅降級：回傳空圖層並標示 stale，避免前端崩潰
    const fallback: WeatherNowcastResponse = {
      metadata: {
        source: 'Hong Kong Observatory (ARWF / SWIRLS)',
        dataset: 'arwf_rainfall_nowcast',
        dataTime: null,
        fetchedAt,
        stale: true,
        attribution: '資料來源：香港天文台 (ARWF 臨近預報)',
      },
      timeSteps: [],
      geojson: {
        type: 'FeatureCollection',
        features: [],
      },
    };
    return NextResponse.json(fallback, { status: 200 });
  }
}
