import { NextResponse } from 'next/server';
import { HKO_TIDE_STATIONS } from '@/constants/hko-stations';
import type {
  TideExtremeEvent,
  TideSeriesPoint,
  TideStationLiveSummary,
  WeatherTideResponse,
} from '@/types/weather';

// 香港天文台實時潮汐資訊（https://www.hko.gov.hk/tc/tide/marine/realtide.htm）
// 資料來源：
//   - 全港 15 站最新實時觀測：https://www.hko.gov.hk/tide/marine/data2/ALL.csv（每 5 分鐘更新）
//   - 各站 48 小時實時觀測 + 天文潮汐 + 水位預測範圍：https://www.hko.gov.hk/tide/marine/data2/{STN}_merged.csv
const HKO_REALTIDE_BASE = 'https://www.hko.gov.hk/tide/marine/data2';
const CACHE_TTL_MS = 3 * 60 * 1000; // 3 分鐘快取（配合每 5 分鐘更新頻率）
const FETCH_TIMEOUT_MS = 8500;

const tideCache = new Map<string, { data: WeatherTideResponse; expiresAt: number }>();

function parseCsvFloat(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'null' || trimmed === '----' || trimmed === 'N/A' || trimmed === 'M') {
    return null;
  }
  const value = Number.parseFloat(trimmed);
  return Number.isFinite(value) ? value : null;
}

function parseHktTimestampMs(timeStr: string): number {
  // 格式：YYYY-MM-DD HH:mm（香港時間 UTC+8）
  const iso = timeStr.trim().replace(' ', 'T') + ':00+08:00';
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function parseAllCsv(csvText: string): Map<string, { obsTime: string | null; height: number | null; maintenance: boolean }> {
  const map = new Map<string, { obsTime: string | null; height: number | null; maintenance: boolean }>();
  const lines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const cols = trimmed.split(',');
    const code = (cols[0] ?? '').trim().toUpperCase();
    if (!code) continue;
    const obsTime = (cols[1] ?? '').trim() || null;
    const height = parseCsvFloat(cols[2]);
    const flag = (cols[3] ?? '').trim().toUpperCase();
    map.set(code, {
      obsTime,
      height,
      maintenance: flag === 'M' || height === null,
    });
  }
  return map;
}

/**
 * 從完整序列中偵測高潮與低潮極值（使用 60 分鐘滑動視窗避免雜訊誤判）
 */
function detectTideExtremes(series: TideSeriesPoint[]): TideExtremeEvent[] {
  if (series.length < 5) return [];

  // 合成最完整的代表水位曲線：有實時觀測用實時，否則優先用預測水位，最後用天文潮汐
  const values = series.map((pt) => ({
    pt,
    val: pt.observation ?? pt.predicted ?? pt.astro,
    source: (pt.observation !== null ? 'observed' : 'predicted') as 'observed' | 'predicted',
  }));

  const extremes: TideExtremeEvent[] = [];
  const halfWindow = 4; // 4 * 15min = ±60 分鐘視窗
  const minSeparationMs = 3.5 * 60 * 60 * 1000; // 高低潮至少間隔 3.5 小時

  for (let i = halfWindow; i < values.length - halfWindow; i += 1) {
    const curr = values[i];
    if (curr.val === null) continue;

    let isMax = true;
    let isMin = true;
    for (let j = i - halfWindow; j <= i + halfWindow; j += 1) {
      if (j === i) continue;
      const neighbor = values[j].val;
      if (neighbor === null) continue;
      if (neighbor > curr.val) isMax = false;
      if (neighbor < curr.val) isMin = false;
    }

    if (!isMax && !isMin) continue;
    const type: 'high' | 'low' = isMax ? 'high' : 'low';

    // 若與上一個同類型極值距離過近（平頂潮），保留更極端者
    const prev = extremes.at(-1);
    if (prev && prev.type === type && curr.pt.timestampMs - prev.timestampMs < minSeparationMs) {
      if ((type === 'high' && curr.val > prev.height) || (type === 'low' && curr.val < prev.height)) {
        extremes[extremes.length - 1] = {
          type,
          time: curr.pt.label,
          dateStr: curr.pt.dayLabel,
          timestampMs: curr.pt.timestampMs,
          height: Number(curr.val.toFixed(2)),
          source: curr.source,
        };
      }
      continue;
    }

    extremes.push({
      type,
      time: curr.pt.label,
      dateStr: curr.pt.dayLabel,
      timestampMs: curr.pt.timestampMs,
      height: Number(curr.val.toFixed(2)),
      source: curr.source,
    });
  }

  return extremes;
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

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawStation = (searchParams.get('station') || 'QUB').toUpperCase();
  const forceRefresh = searchParams.get('refresh') === '1';
  const station = HKO_TIDE_STATIONS.find((s) => s.code === rawStation) ?? HKO_TIDE_STATIONS[0];

  const cached = tideCache.get(station.code);
  if (!forceRefresh && cached && Date.now() < cached.expiresAt) {
    return NextResponse.json(cached.data, {
      headers: {
        'Cache-Control': 'public, max-age=60, stale-while-revalidate=120',
      },
    });
  }

  const fetchedAt = new Date().toISOString();
  const [mergedCsv, allCsv] = await Promise.all([
    fetchText(`${HKO_REALTIDE_BASE}/${station.code}_merged.csv`),
    fetchText(`${HKO_REALTIDE_BASE}/ALL.csv`),
  ]);

  if (!mergedCsv && !allCsv) {
    if (cached) {
      return NextResponse.json({ ...cached.data, stale: true });
    }
    return NextResponse.json(
      {
        stationCode: station.code,
        stationNameTc: station.nameTc,
        stationNameEn: station.nameEn,
        date: new Date().toISOString().slice(0, 10),
        fetchedAt,
        stale: true,
        unavailableReason: '暫時無法連接香港天文台實時潮汐服務',
        latestObservation: {
          height: null,
          obsTime: null,
          maintenance: true,
          astroAtObs: null,
          surge: null,
          trend: 'steady',
        },
        series: [],
        extremes: [],
        allStations: [],
      } satisfies WeatherTideResponse,
      { status: 200 },
    );
  }

  const allLiveMap = allCsv ? parseAllCsv(allCsv) : new Map();
  const allStations: TideStationLiveSummary[] = HKO_TIDE_STATIONS.map((st) => {
    const live = allLiveMap.get(st.code);
    return {
      code: st.code,
      nameTc: st.nameTc,
      nameEn: st.nameEn,
      obsTime: live?.obsTime ?? null,
      height: live?.height ?? null,
      maintenance: live ? live.maintenance : false,
    };
  });

  // 解析 {STN}_merged.csv（每分鐘一筆 -> 保留每 15 分鐘整點 + 最後一筆實時觀測點）
  const rawRows: TideSeriesPoint[] = [];
  if (mergedCsv) {
    const lines = mergedCsv.replace(/^\uFEFF/, '').split(/\r?\n/);
    for (let idx = 1; idx < lines.length; idx += 1) {
      const line = lines[idx].trim();
      if (!line) continue;
      const cols = line.split(',');
      if (cols.length < 6) continue;
      const timeStr = cols[0].trim();
      const timestampMs = parseHktTimestampMs(timeStr);
      if (!Number.isFinite(timestampMs)) continue;

      const datePart = timeStr.slice(0, 10);
      const timePart = timeStr.slice(11, 16);
      const dayLabel = `${datePart.slice(5, 7)}/${datePart.slice(8, 10)}`;

      rawRows.push({
        timestampMs,
        timeStr,
        label: timePart,
        dayLabel,
        astro: parseCsvFloat(cols[1]),
        lowerBound: parseCsvFloat(cols[2]),
        upperBound: parseCsvFloat(cols[3]),
        predicted: parseCsvFloat(cols[4]),
        observation: parseCsvFloat(cols[5]),
      });
    }
  }

  // 找到最後一筆有效實時觀測與 30 分鐘前觀測（計算漲／退潮趨勢）
  let lastObsRow: TideSeriesPoint | null = null;
  for (let i = rawRows.length - 1; i >= 0; i -= 1) {
    if (rawRows[i].observation !== null) {
      lastObsRow = rawRows[i];
      break;
    }
  }

  let trend: 'rising' | 'falling' | 'steady' = 'steady';
  if (lastObsRow && lastObsRow.observation !== null) {
    const targetPrevMs = lastObsRow.timestampMs - 30 * 60 * 1000;
    let prevObsRow: TideSeriesPoint | null = null;
    for (let i = rawRows.length - 1; i >= 0; i -= 1) {
      const row = rawRows[i];
      if (row.observation !== null && row.timestampMs <= targetPrevMs) {
        prevObsRow = row;
        break;
      }
    }
    if (prevObsRow && prevObsRow.observation !== null) {
      const diff = lastObsRow.observation - prevObsRow.observation;
      if (diff >= 0.03) trend = 'rising';
      else if (diff <= -0.03) trend = 'falling';
    }
  }

  // 降採樣為每 15 分鐘一筆（並確保包含 lastObsRow 以維持最新實時精確度）
  const sampledSeries: TideSeriesPoint[] = [];
  for (const row of rawRows) {
    const mins = Number.parseInt(row.label.slice(3, 5), 10);
    const isQuarterHour = mins % 15 === 0;
    const isLatestObs = lastObsRow !== null && row.timestampMs === lastObsRow.timestampMs;
    if (isQuarterHour || isLatestObs) {
      sampledSeries.push(row);
    }
  }

  const liveStation = allLiveMap.get(station.code);
  const latestHeight = liveStation?.height ?? lastObsRow?.observation ?? null;
  const latestObsTime = liveStation?.obsTime ?? lastObsRow?.timeStr ?? null;
  const maintenance = liveStation ? liveStation.maintenance : latestHeight === null;
  const astroAtObs = lastObsRow?.astro ?? null;
  const surge =
    latestHeight !== null && astroAtObs !== null
      ? Number((latestHeight - astroAtObs).toFixed(2))
      : null;

  const extremes = detectTideExtremes(sampledSeries);
  const hkDateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const payload: WeatherTideResponse = {
    stationCode: station.code,
    stationNameTc: station.nameTc,
    stationNameEn: station.nameEn,
    date: hkDateStr,
    fetchedAt,
    stale: false,
    latestObservation: {
      height: latestHeight,
      obsTime: latestObsTime,
      maintenance,
      astroAtObs,
      surge,
      trend,
    },
    series: sampledSeries,
    extremes,
    allStations,
  };

  tideCache.set(station.code, {
    data: payload,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return NextResponse.json(payload, {
    headers: {
      'Cache-Control': forceRefresh
        ? 'no-store'
        : 'public, max-age=60, stale-while-revalidate=120',
    },
  });
}
