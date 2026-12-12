import { NextResponse } from 'next/server';
import { HKO_TEMP_STATIONS } from '@/constants/hko-stations';
import type { TemperatureHistoryPoint, WeatherTempHistoryResponse } from '@/types/weather';

// 香港天文台 AWSGIS 自動氣象站分區氣溫歷史曲線（https://www.hko.gov.hk/tc/wxinfo/awsgis/regional_portal.html）
// - 過去 24 小時逐時氣溫：https://www.hko.gov.hk/wxinfo/awsgis/animate_J1.csv
// - 最新 10 分鐘即時讀數：https://www.hko.gov.hk/wxinfo/awsgis/latestReadings_AWS1_v2.txt
const AWSGIS_ANIMATE_TEMP_URL = 'https://www.hko.gov.hk/wxinfo/awsgis/animate_J1.csv';
const AWSGIS_LATEST_URL = 'https://www.hko.gov.hk/wxinfo/awsgis/latestReadings_AWS1_v2.txt';
const CACHE_TTL_MS = 3 * 60 * 1000; // 3 分鐘快取
const FETCH_TIMEOUT_MS = 8500;

interface AwsLatestRow {
  code: string;
  temp: number | null;
  rh: number | null;
  maxTemp: number | null;
  minTemp: number | null;
  tempDiff24h: number | null;
  windSpeed: number | null;
  windGust: number | null;
  pressure: number | null;
}

interface RawAwsBundle {
  obsTimeIso: string | null;
  obsTimeMs: number | null;
  latestByCode: Map<string, AwsLatestRow>;
  seriesByCode: Map<string, TemperatureHistoryPoint[]>;
  fetchedAt: string;
}

let bundleCache: { data: RawAwsBundle; expiresAt: number } | null = null;

const MONTH_NAME_MAP: Record<string, string> = {
  january: '01',
  february: '02',
  march: '03',
  april: '04',
  may: '05',
  june: '06',
  july: '07',
  august: '08',
  september: '09',
  october: '10',
  november: '11',
  december: '12',
};

function parseAwsHeaderTime(headerLine: string): { iso: string | null; ms: number | null } {
  // 格式：Latest readings recorded at 11:50 Hong Kong Time 12 December 2026
  const match = headerLine.match(/(\d{1,2}):(\d{2})\s+Hong Kong Time\s+(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/i);
  if (!match) return { iso: null, ms: null };
  const hh = match[1].padStart(2, '0');
  const mm = match[2].padStart(2, '0');
  const dd = match[3].padStart(2, '0');
  const monthNum = MONTH_NAME_MAP[match[4].toLowerCase()];
  const yyyy = match[5];
  if (!monthNum) return { iso: null, ms: null };
  const iso = `${yyyy}-${monthNum}-${dd}T${hh}:${mm}:00+08:00`;
  const ms = Date.parse(iso);
  return { iso, ms: Number.isFinite(ms) ? ms : null };
}

function parseFloatOrNull(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '---' || trimmed === 'N/A' || trimmed === 'null') return null;
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseCompactHktTimestamp(compact: string): { ms: number; label: string; dayLabel: string } | null {
  // 格式：YYYYMMDDHHmm（香港時間）
  const m = compact.trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/);
  if (!m) return null;
  const [, yyyy, mo, dd, hh, mi] = m;
  const ms = Date.parse(`${yyyy}-${mo}-${dd}T${hh}:${mi}:00+08:00`);
  if (!Number.isFinite(ms)) return null;
  return { ms, label: `${hh}:${mi}`, dayLabel: `${mo}/${dd}` };
}

async function fetchText(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'HKBiodiversityMap/1.0 (+https://hkbiodiversity.org)',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!response.ok) return null;
    return await response.text();
  } catch {
    return null;
  }
}

async function loadAwsBundle(forceRefresh: boolean): Promise<{ bundle: RawAwsBundle | null; stale: boolean }> {
  if (!forceRefresh && bundleCache && Date.now() < bundleCache.expiresAt) {
    return { bundle: bundleCache.data, stale: false };
  }

  const fetchedAt = new Date().toISOString();
  const [animCsv, latestTxt] = await Promise.all([
    fetchText(AWSGIS_ANIMATE_TEMP_URL),
    fetchText(AWSGIS_LATEST_URL),
  ]);

  if (!animCsv && !latestTxt) {
    return { bundle: bundleCache?.data ?? null, stale: true };
  }

  const latestByCode = new Map<string, AwsLatestRow>();
  let obsTimeIso: string | null = null;
  let obsTimeMs: number | null = null;

  if (latestTxt) {
    const lines = latestTxt.replace(/^\uFEFF/, '').split(/\r?\n/);
    if (lines[0]) {
      const parsedTime = parseAwsHeaderTime(lines[0]);
      obsTimeIso = parsedTime.iso;
      obsTimeMs = parsedTime.ms;
    }
    // 第 2 行是標題 STN,WINDDIRECTION,WINDSPEED,GUST,TEMP,RH,MAXTEMP,MINTEMP,...,PRESSURE,TEMPDIFFERENCE,HEATINDEX
    for (let i = 2; i < lines.length; i += 1) {
      const cols = lines[i].split(',');
      const code = (cols[0] ?? '').trim().toUpperCase();
      if (!code) continue;
      latestByCode.set(code, {
        code,
        windSpeed: parseFloatOrNull(cols[2]),
        windGust: parseFloatOrNull(cols[3]),
        temp: parseFloatOrNull(cols[4]),
        rh: parseFloatOrNull(cols[5]),
        maxTemp: parseFloatOrNull(cols[6]),
        minTemp: parseFloatOrNull(cols[7]),
        pressure: parseFloatOrNull(cols[11]),
        tempDiff24h: parseFloatOrNull(cols[12]),
      });
    }
  }

  const seriesByCode = new Map<string, TemperatureHistoryPoint[]>();
  if (animCsv) {
    const lines = animCsv.replace(/^\uFEFF/, '').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const cols = trimmed.split(',');
      if (cols.length < 3) continue;
      const parsedTime = parseCompactHktTimestamp(cols[0]);
      const temp = parseFloatOrNull(cols[1]);
      const code = cols[2].trim().toUpperCase();
      if (!parsedTime || temp === null || !code) continue;
      const arr = seriesByCode.get(code) ?? [];
      arr.push({
        timestampMs: parsedTime.ms,
        label: parsedTime.label,
        dayLabel: parsedTime.dayLabel,
        temp,
      });
      seriesByCode.set(code, arr);
    }
    for (const arr of seriesByCode.values()) {
      arr.sort((a, b) => a.timestampMs - b.timestampMs);
    }
  }

  const bundle: RawAwsBundle = {
    obsTimeIso,
    obsTimeMs,
    latestByCode,
    seriesByCode,
    fetchedAt,
  };
  bundleCache = {
    data: bundle,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };
  return { bundle, stale: false };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawCode = (searchParams.get('station') || 'HKO').trim().toUpperCase();
  const forceRefresh = searchParams.get('refresh') === '1';

  const station = HKO_TEMP_STATIONS.find(
    (s) => s.code.toUpperCase() === rawCode || s.aliases.some((a) => a.toUpperCase() === rawCode),
  ) ?? HKO_TEMP_STATIONS[0];

  const { bundle, stale } = await loadAwsBundle(forceRefresh);
  if (!bundle) {
    return NextResponse.json({ error: 'Unable to fetch AWSGIS temperature history' }, { status: 502 });
  }

  const latestRow = bundle.latestByCode.get(station.code);
  const baseSeries = [...(bundle.seriesByCode.get(station.code) ?? [])];

  // 若最新 10 分鐘實時觀測時間比最後一筆逐時資料更新，附加為曲線最新端點
  if (latestRow && latestRow.temp !== null && bundle.obsTimeMs !== null && bundle.obsTimeIso) {
    const lastMs = baseSeries.at(-1)?.timestampMs ?? 0;
    if (bundle.obsTimeMs > lastMs) {
      baseSeries.push({
        timestampMs: bundle.obsTimeMs,
        label: bundle.obsTimeIso.slice(11, 16),
        dayLabel: `${bundle.obsTimeIso.slice(5, 7)}/${bundle.obsTimeIso.slice(8, 10)}`,
        temp: latestRow.temp,
      });
    }
  }

  const payload: WeatherTempHistoryResponse = {
    stationCode: station.code,
    stationNameTc: station.nameTc,
    stationNameEn: station.nameEn,
    obsTime: bundle.obsTimeIso,
    fetchedAt: bundle.fetchedAt,
    stale,
    latest: {
      temp: latestRow?.temp ?? baseSeries.at(-1)?.temp ?? null,
      maxTemp: latestRow?.maxTemp ?? null,
      minTemp: latestRow?.minTemp ?? null,
      tempDiff24h: latestRow?.tempDiff24h ?? null,
      rh: latestRow?.rh ?? null,
      windSpeed: latestRow?.windSpeed ?? null,
      windGust: latestRow?.windGust ?? null,
      pressure: latestRow?.pressure ?? null,
    },
    series: baseSeries,
  };

  return NextResponse.json(payload, {
    headers: {
      'Cache-Control': forceRefresh
        ? 'no-store'
        : 'public, max-age=60, stale-while-revalidate=120',
    },
  });
}
