import { NextRequest, NextResponse } from 'next/server';
import { featureCollection, union } from '@turf/turf';
import {
  HKO_LIGHTNING_C2G_COLORS,
  HKO_THUNDERSTORM_AREAS,
  resolveActiveThunderstormAreaIds,
} from '@/constants/hko-thunderstorm-areas';
import type {
  LightningTimeBucket,
  WeatherThunderstormResponse,
} from '@/types/weather';

const HKO_RHR_BASE = 'https://www.hko.gov.hk/rhr';
const CACHE_TTL_MS = 60 * 1000; // 1 分鐘快取（閃電每 5 分鐘更新、雷暴警告即時變動）

interface CacheEntry {
  expiresAt: number;
  data: WeatherThunderstormResponse;
}

const tsCache = new Map<string, CacheEntry>();

async function fetchText(url: string, timeoutMs = 8000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'HKBiodiversityMap/1.0 (+https://hkbiodiversity.org)',
        Accept: '*/*',
      },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 將 HKO YYYYMMDDHHmm（HKT）轉為 UTC epoch 毫秒，用於嚴格檢查雷暴警告是否已過期
 */
function parseHktCompactTimeMs(compact: string | null | undefined): number {
  if (!compact || !/^\d{12}$/.test(compact)) return Number.NaN;
  const y = compact.slice(0, 4);
  const m = compact.slice(4, 6);
  const d = compact.slice(6, 8);
  const hh = compact.slice(8, 10);
  const mm = compact.slice(10, 12);
  return Date.parse(`${y}-${m}-${d}T${hh}:${mm}:00+08:00`);
}

/**
 * 解析 dirList/lightning_c2g_30mins.txt 取得最新的 YYYYMMDDHHMM（UTC）
 */
function parseLatestLightningDir(dirText: string): { ymd: string; hm: string } | null {
  let latest = '';
  for (const rawLine of dirText.split(/\r?\n/)) {
    const cleaned = rawLine.replace(/,/g, '').trim();
    if (/^\d{12}$/.test(cleaned) && cleaned > latest) {
      latest = cleaned;
    }
  }
  if (!latest) return null;
  return { ymd: latest.slice(0, 8), hm: latest.slice(8, 12) };
}

/**
 * 解析雲對地閃電 index.txt（每行 1 個 5 分鐘時段，共 6 行，由最舊到最新）
 * 格式：13-Dec-2026 09:55-09:59 lat1 lon1 lat2 lon2 ...
 */
function parseLightningIndex(text: string): WeatherThunderstormResponse['lightning'] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const bucketsAsc: LightningTimeBucket[] = [];
  const features: WeatherThunderstormResponse['lightning']['geojson']['features'] = [];
  let detectDate: string | null = null;
  let hkCount = 0;
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;

  lines.forEach((line, idx) => {
    const tokens = line.split(/\s+/);
    if (tokens.length < 2) return;
    const dateStr = tokens[0];
    const timeRange = tokens[1];
    const color = HKO_LIGHTNING_C2G_COLORS[idx] ?? HKO_LIGHTNING_C2G_COLORS[HKO_LIGHTNING_C2G_COLORS.length - 1];
    detectDate = dateStr;

    let count = 0;
    for (let i = 2; i + 1 < tokens.length; i += 2) {
      const lat = Number.parseFloat(tokens[i]);
      const lon = Number.parseFloat(tokens[i + 1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      count += 1;
      if (lat >= 22.12 && lat <= 22.58 && lon >= 113.80 && lon <= 114.46) {
        hkCount += 1;
      }
      if (lon < minLon) minLon = lon;
      if (lat < minLat) minLat = lat;
      if (lon > maxLon) maxLon = lon;
      if (lat > maxLat) maxLat = lat;
      features.push({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [lon, lat],
        },
        properties: {
          bucketIndex: idx,
          timeRange,
          detectDate: dateStr,
          color,
        },
      });
    }

    bucketsAsc.push({
      index: idx,
      timeRange,
      detectDate: dateStr,
      color,
      count,
    });
  });

  // 圖例順序：最新（紅）在最上方、最舊（灰）在最下方
  const buckets = [...bucketsAsc].reverse();

  return {
    detectDate,
    latestRange: buckets[0]?.timeRange ?? null,
    totalCount: features.length,
    hkCount,
    bounds: features.length > 0 ? [minLon, minLat, maxLon, maxLat] : null,
    buckets,
    geojson: {
      type: 'FeatureCollection',
      features,
    },
  };
}

interface RawWtsPayload {
  issueTime?: string;
  expiryTime?: string;
  code?: string;
  inForce?: boolean;
  desc?: string;
  announcementGustForecast?: string;
  content?: Array<{ id?: number; name?: string; inForce?: boolean }>;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const lang = searchParams.get('lang') === 'en' ? 'en' : 'zh';
  const forceRefresh = searchParams.get('refresh') === '1';

  const cached = tsCache.get(lang);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.data, {
      headers: { 'Cache-Control': 'public, s-maxage=45, stale-while-revalidate=90' },
    });
  }

  const wtsUrl = lang === 'en'
    ? `${HKO_RHR_BASE}/web/data/WTS.xml`
    : `${HKO_RHR_BASE}/web/data/WTS_uc.xml`;
  const dirListUrl = `${HKO_RHR_BASE}/web/data/dirList/lightning_c2g_30mins.txt`;

  const [wtsText, dirListText] = await Promise.all([
    fetchText(wtsUrl),
    fetchText(dirListUrl),
  ]);

  if (!wtsText && !dirListText) {
    if (cached) {
      return NextResponse.json({ ...cached.data, stale: true }, { status: 200 });
    }
    return NextResponse.json(
      { error: 'Unable to fetch HKO thunderstorm & lightning data' },
      { status: 502 },
    );
  }

  // 1. 解析雷暴警告區域
  let warningInForce = false;
  let issueTime: string | null = null;
  let expiryTime: string | null = null;
  let desc = '';
  let gustForecast = '';
  let activeAreaIds: string[] = [];
  let activeAreaNames: string[] = [];

  if (wtsText) {
    try {
      const parsed = JSON.parse(wtsText.replace(/^\uFEFF/, '')) as RawWtsPayload;
      issueTime = typeof parsed.issueTime === 'string' ? parsed.issueTime : null;
      expiryTime = typeof parsed.expiryTime === 'string' ? parsed.expiryTime : null;
      desc = typeof parsed.desc === 'string' ? parsed.desc.trim() : '';
      gustForecast = typeof parsed.announcementGustForecast === 'string'
        ? parsed.announcementGustForecast.trim()
        : '';

      const expiryMs = parseHktCompactTimeMs(expiryTime);
      const isNotExpired = Number.isNaN(expiryMs) ? Boolean(parsed.inForce) : expiryMs > Date.now();
      warningInForce = Boolean(parsed.inForce) && isNotExpired;

      if (warningInForce && Array.isArray(parsed.content)) {
        activeAreaIds = resolveActiveThunderstormAreaIds(parsed.content);
        activeAreaNames = parsed.content
          .filter((c) => c?.inForce && typeof c.name === 'string')
          .map((c) => c.name!.trim());
      }
    } catch {
      // 若 WTS.xml 格式異常則視為未生效
    }
  }

  const rawWarningFeatures: GeoJSON.Feature<GeoJSON.Polygon>[] = [];
  for (const areaId of activeAreaIds) {
    const def = HKO_THUNDERSTORM_AREAS[areaId];
    if (!def) continue;
    rawWarningFeatures.push({
      type: 'Feature',
      geometry: {
        type: 'Polygon',
        coordinates: [def.coordinates],
      },
      properties: {
        id: def.id,
        nameTc: def.nameTc,
        nameEn: def.nameEn,
      },
    });
  }

  // 將多個生效分區以 Turf union 合併為單一均勻多邊形，徹底消除分區重疊造成的色差與內部分割線
  let warningFeatures: WeatherThunderstormResponse['warningGeojson']['features'] = [];
  if (rawWarningFeatures.length >= 2) {
    try {
      const merged = union(featureCollection(rawWarningFeatures));
      if (merged) {
        warningFeatures = [
          {
            type: 'Feature',
            geometry: merged.geometry,
            properties: {
              id: 'merged_warning_area',
              nameTc: activeAreaNames.join('、'),
              nameEn: activeAreaNames.join(', '),
            },
          },
        ];
      }
    } catch {
      // 合併異常時降級為原始多邊形
    }
  }
  if (warningFeatures.length === 0 && rawWarningFeatures.length > 0) {
    warningFeatures = rawWarningFeatures.map((f) => ({
      type: 'Feature',
      geometry: f.geometry,
      properties: {
        id: String(f.properties?.id ?? ''),
        nameTc: String(f.properties?.nameTc ?? ''),
        nameEn: String(f.properties?.nameEn ?? ''),
      },
    }));
  }

  // 2. 解析雲對地閃電（過去 30 分鐘）
  let lightning: WeatherThunderstormResponse['lightning'] = {
    detectDate: null,
    latestRange: null,
    totalCount: 0,
    hkCount: 0,
    bounds: null,
    buckets: [],
    geojson: { type: 'FeatureCollection', features: [] },
  };

  if (dirListText) {
    const latestDir = parseLatestLightningDir(dirListText);
    if (latestDir) {
      const idxUrl = `${HKO_RHR_BASE}/web/data/lightning/${latestDir.ymd}/lightning/c2g_30mins/${latestDir.hm}/index.txt`;
      const idxText = await fetchText(idxUrl);
      if (idxText) {
        lightning = parseLightningIndex(idxText);
      }
    }
  }

  const payload: WeatherThunderstormResponse = {
    fetchedAt: new Date().toISOString(),
    stale: false,
    warning: {
      inForce: warningInForce,
      issueTime,
      expiryTime,
      desc,
      gustForecast,
      activeAreaIds,
      activeAreaNames,
    },
    warningGeojson: {
      type: 'FeatureCollection',
      features: warningFeatures,
    },
    lightning,
  };

  tsCache.set(lang, { expiresAt: Date.now() + CACHE_TTL_MS, data: payload });

  return NextResponse.json(payload, {
    headers: {
      'Cache-Control': forceRefresh
        ? 'no-store, max-age=0'
        : 'public, s-maxage=45, stale-while-revalidate=90',
    },
  });
}
