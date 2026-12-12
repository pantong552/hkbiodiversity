import { NextResponse } from 'next/server';
import { HKO_TIDE_STATIONS } from '@/constants/hko-stations';
import type { TideExtremeEvent, TideHourlyPoint, WeatherTideResponse } from '@/types/weather';

const HKO_OPENDATA_BASE = 'https://data.weather.gov.hk/weatherAPI/opendata';
const CACHE_TTL_MS = 30 * 60 * 1000; // 潮汐預報為年度天文計算，快取 30 分鐘
const FETCH_TIMEOUT_MS = 8500;

const tideCache = new Map<string, { data: WeatherTideResponse; expiresAt: number }>();

function getHongKongToday() {
  const formatted = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const [year, month, day] = formatted.split('-').map((n) => Number.parseInt(n, 10));
  return { year, month, day, isoDate: formatted };
}

async function fetchJson(url: string): Promise<{ fields?: string[]; data?: string[][] } | null> {
  try {
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'HKBiodiversityMap/1.0 (+https://hkbiodiversity.org)',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const text = await response.text();
    if (!text.trim().startsWith('{')) return null;
    return JSON.parse(text) as { fields?: string[]; data?: string[][] };
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawStation = (searchParams.get('station') || 'QUB').toUpperCase();
  const forceRefresh = searchParams.get('refresh') === '1';
  const station = HKO_TIDE_STATIONS.find((s) => s.code === rawStation) ?? HKO_TIDE_STATIONS[0];

  const today = getHongKongToday();
  const cacheKey = `${station.code}:${today.isoDate}`;
  const cached = tideCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() < cached.expiresAt) {
    return NextResponse.json(cached.data, {
      headers: {
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
      },
    });
  }

  const fetchedAt = new Date().toISOString();
  const monthStr = String(today.month);
  const dayStr = String(today.day);

  // 依據指南 §3.3：不硬編碼年份上限，直接以當年請求實測；若失敗則提示「該年份未提供」
  const [hhotRaw, hltRaw] = await Promise.all([
    fetchJson(
      `${HKO_OPENDATA_BASE}/opendata.php?dataType=HHOT&station=${station.code}&year=${today.year}&month=${monthStr}&day=${dayStr}&rformat=json`,
    ),
    fetchJson(
      `${HKO_OPENDATA_BASE}/opendata.php?dataType=HLT&station=${station.code}&year=${today.year}&month=${monthStr}&day=${dayStr}&rformat=json`,
    ),
  ]);

  const hourly: TideHourlyPoint[] = [];
  if (hhotRaw && Array.isArray(hhotRaw.data)) {
    for (const row of hhotRaw.data) {
      if (!Array.isArray(row) || row.length < 4) continue;
      // 格式：[MM, DD, HH, Height]（注意 hour 可能為 1..24）
      const hour = Number.parseInt(String(row[2] ?? ''), 10);
      const height = Number.parseFloat(String(row[3] ?? ''));
      if (!Number.isFinite(hour) || !Number.isFinite(height)) continue;
      const normalizedHour = Math.max(0, Math.min(24, hour));
      const label = normalizedHour === 24 ? '24:00' : `${String(normalizedHour).padStart(2, '0')}:00`;
      hourly.push({ hour: normalizedHour, label, height });
    }
    hourly.sort((a, b) => a.hour - b.hour);
  }

  const extremes: TideExtremeEvent[] = [];
  if (hltRaw && Array.isArray(hltRaw.data) && hltRaw.data.length > 0) {
    // HLT 格式：[MM, DD, time1, height1, time2, height2, time3, height3, time4, height4]
    const row = hltRaw.data[0];
    if (Array.isArray(row)) {
      const pairs: { time: string; height: number }[] = [];
      for (let idx = 2; idx + 1 < row.length; idx += 2) {
        const time = String(row[idx] ?? '').trim();
        const height = Number.parseFloat(String(row[idx + 1] ?? ''));
        if (time && Number.isFinite(height)) {
          pairs.push({ time, height });
        }
      }
      // 透過與相鄰值比較判斷高潮 / 低潮
      pairs.forEach((item, index) => {
        const prev = pairs[index - 1];
        const next = pairs[index + 1];
        let isHigh = true;
        if (prev && next) {
          isHigh = item.height >= prev.height && item.height >= next.height;
        } else if (prev) {
          isHigh = item.height >= prev.height;
        } else if (next) {
          isHigh = item.height >= next.height;
        }
        extremes.push({
          type: isHigh ? 'high' : 'low',
          time: item.time,
          height: item.height,
        });
      });
    }
  }

  const unavailableReason =
    hourly.length === 0 && extremes.length === 0
      ? `香港天文台尚未提供 ${today.year} 年該潮汐站之預測數據`
      : undefined;

  const payload: WeatherTideResponse = {
    stationCode: station.code,
    stationNameTc: station.nameTc,
    stationNameEn: station.nameEn,
    date: today.isoDate,
    fetchedAt,
    stale: false,
    unavailableReason,
    hourly,
    extremes,
  };

  if (!unavailableReason) {
    tideCache.set(cacheKey, {
      data: payload,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }

  return NextResponse.json(payload, {
    headers: {
      'Cache-Control': forceRefresh
        ? 'no-store'
        : 'public, max-age=300, stale-while-revalidate=600',
    },
  });
}
