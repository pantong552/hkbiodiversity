import { NextResponse } from 'next/server';
import { HKO_WIND_STATIONS } from '@/constants/hko-stations';
import type { WeatherWindHistoryResponse, WindHistoryPoint } from '@/types/weather';

// 香港天文台 AWSGIS 自動測風站過去 24 小時風向風速（animate_hrwind.csv + latestReadings_AWS1_v2.txt）
const AWSGIS_HRWIND_URL = 'https://www.hko.gov.hk/wxinfo/awsgis/animate_hrwind.csv';
const AWSGIS_LATEST_URL = 'https://www.hko.gov.hk/wxinfo/awsgis/latestReadings_AWS1_v2.txt';
const CACHE_TTL_MS = 3 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8500;

interface AwsWindLatest {
  windDirection: number | null;
  windSpeed: number | null;
  windGust: number | null;
}

interface WindBundle {
  obsTimeIso: string | null;
  obsTimeMs: number | null;
  latestByCode: Map<string, AwsWindLatest>;
  seriesByCode: Map<string, WindHistoryPoint[]>;
  fetchedAt: string;
}

let windBundleCache: { data: WindBundle; expiresAt: number } | null = null;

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

async function loadWindBundle(forceRefresh: boolean): Promise<{ bundle: WindBundle | null; stale: boolean }> {
  if (!forceRefresh && windBundleCache && Date.now() < windBundleCache.expiresAt) {
    return { bundle: windBundleCache.data, stale: false };
  }

  const fetchedAt = new Date().toISOString();
  const [hrWindCsv, latestTxt] = await Promise.all([
    fetchText(AWSGIS_HRWIND_URL),
    fetchText(AWSGIS_LATEST_URL),
  ]);

  if (!hrWindCsv && !latestTxt) {
    return { bundle: windBundleCache?.data ?? null, stale: true };
  }

  const latestByCode = new Map<string, AwsWindLatest>();
  let obsTimeIso: string | null = null;
  let obsTimeMs: number | null = null;

  if (latestTxt) {
    const lines = latestTxt.replace(/^\uFEFF/, '').split(/\r?\n/);
    if (lines[0]) {
      const parsedTime = parseAwsHeaderTime(lines[0]);
      obsTimeIso = parsedTime.iso;
      obsTimeMs = parsedTime.ms;
    }
    for (let i = 2; i < lines.length; i += 1) {
      const cols = lines[i].split(',');
      const code = (cols[0] ?? '').trim().toUpperCase();
      if (!code) continue;
      latestByCode.set(code, {
        windDirection: parseFloatOrNull(cols[1]),
        windSpeed: parseFloatOrNull(cols[2]),
        windGust: parseFloatOrNull(cols[3]),
      });
    }
  }

  // animate_hrwind.csv 格式：YYYYMMDDHHmm,windDirection,windSpeed,stationCode
  const seriesByCode = new Map<string, WindHistoryPoint[]>();
  if (hrWindCsv) {
    const lines = hrWindCsv.replace(/^\uFEFF/, '').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const cols = trimmed.split(',');
      if (cols.length < 4) continue;
      const parsedTime = parseCompactHktTimestamp(cols[0]);
      const windDirection = parseFloatOrNull(cols[1]);
      const windSpeed = parseFloatOrNull(cols[2]);
      const code = cols[3].trim().toUpperCase();
      if (!parsedTime || windSpeed === null || !code) continue;
      const arr = seriesByCode.get(code) ?? [];
      arr.push({
        timestampMs: parsedTime.ms,
        label: parsedTime.label,
        dayLabel: parsedTime.dayLabel,
        windDirection,
        windSpeed,
      });
      seriesByCode.set(code, arr);
    }
    for (const arr of seriesByCode.values()) {
      arr.sort((a, b) => a.timestampMs - b.timestampMs);
    }
  }

  const bundle: WindBundle = {
    obsTimeIso,
    obsTimeMs,
    latestByCode,
    seriesByCode,
    fetchedAt,
  };
  windBundleCache = {
    data: bundle,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };
  return { bundle, stale: false };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawCode = (searchParams.get('station') || 'HKA').trim().toUpperCase();
  const forceRefresh = searchParams.get('refresh') === '1';

  const station = HKO_WIND_STATIONS.find((s) => s.code.toUpperCase() === rawCode) ?? HKO_WIND_STATIONS[0];
  const { bundle, stale } = await loadWindBundle(forceRefresh);

  if (!bundle) {
    return NextResponse.json({ error: 'Unable to fetch AWSGIS wind history' }, { status: 502 });
  }

  const latestRow = bundle.latestByCode.get(station.code);
  const baseSeries = [...(bundle.seriesByCode.get(station.code) ?? [])];

  if (latestRow && latestRow.windSpeed !== null && bundle.obsTimeMs !== null && bundle.obsTimeIso) {
    const lastMs = baseSeries.at(-1)?.timestampMs ?? 0;
    if (bundle.obsTimeMs > lastMs) {
      baseSeries.push({
        timestampMs: bundle.obsTimeMs,
        label: bundle.obsTimeIso.slice(11, 16),
        dayLabel: `${bundle.obsTimeIso.slice(5, 7)}/${bundle.obsTimeIso.slice(8, 10)}`,
        windDirection: latestRow.windDirection,
        windSpeed: latestRow.windSpeed,
      });
    }
  }

  const payload: WeatherWindHistoryResponse = {
    stationCode: station.code,
    stationNameTc: station.nameTc,
    stationNameEn: station.nameEn,
    highland: Boolean(station.highland),
    obsTime: bundle.obsTimeIso,
    fetchedAt: bundle.fetchedAt,
    stale,
    latest: {
      windSpeed: latestRow?.windSpeed ?? baseSeries.at(-1)?.windSpeed ?? null,
      windDirection: latestRow?.windDirection ?? baseSeries.at(-1)?.windDirection ?? null,
      windGust: latestRow?.windGust ?? null,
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
