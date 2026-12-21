import { NextResponse } from 'next/server';
import {
  getRainfallColor,
  getTemperatureColor,
  getWarningSeverity,
  HKO_TEMP_STATIONS,
  HKO_TIDE_STATIONS,
  HKO_WIND_STATIONS,
  matchRainStationCoords,
  matchTempStation,
} from '@/constants/hko-stations';
import type {
  DistrictRainfallReading,
  HeatStressWarning,
  HourlyRainfallStationReading,
  LightningRegionCount,
  LocalForecastData,
  NineDayForecastData,
  SpecialWeatherTip,
  SunMoonTimes,
  TemperatureStationReading,
  VisibilityReading,
  WeatherGeoJSONCollection,
  WeatherOverviewResponse,
  WeatherWarningItem,
  WindStationReading,
} from '@/types/weather';

const HKO_OPENDATA_BASE = 'https://data.weather.gov.hk/weatherAPI/opendata';
const CACHE_TTL_MS = 3 * 60 * 1000; // 3 分鐘快取（遵守指南 §9.3 polling 建議）
const FETCH_TIMEOUT_MS = 8500;

interface CacheEntry {
  data: WeatherOverviewResponse;
  expiresAt: number;
}

const overviewCache = new Map<'zh' | 'en', CacheEntry>();

function getHongKongDateParts(now = new Date()): {
  year: number;
  month: number;
  day: number;
  isoDate: string;
} {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const formatted = formatter.format(now); // YYYY-MM-DD
  const [y, m, d] = formatted.split('-').map((n) => Number.parseInt(n, 10));
  return { year: y, month: m, day: d, isoDate: formatted };
}

async function fetchHkoJson<T = unknown>(url: string): Promise<T | null> {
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
    const contentType = response.headers.get('content-type') || '';
    const text = await response.text();
    if (!text.trim()) return null;
    // 天文台參數錯誤時可能回 HTTP 200 純文字，必須驗證 JSON
    if (!contentType.includes('json') && !text.trim().startsWith('{') && !text.trim().startsWith('[')) {
      return null;
    }
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function fetchHkoText(url: string): Promise<string | null> {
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

const AWS_MONTH_MAP: Record<string, string> = {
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

function parseAwsReadingsTime(headerLine: string): string | null {
  const match = headerLine.match(/(\d{1,2}):(\d{2})\s+Hong Kong Time\s+(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/i);
  if (!match) return null;
  const hh = match[1].padStart(2, '0');
  const mm = match[2].padStart(2, '0');
  const dd = match[3].padStart(2, '0');
  const mo = AWS_MONTH_MAP[match[4].toLowerCase()];
  if (!mo) return null;
  return `${match[5]}-${mo}-${dd}T${hh}:${mm}:00+08:00`;
}

function toNumberOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed || trimmed.toUpperCase() === 'M' || trimmed === 'N/A' || trimmed === '-') {
      return null;
    }
    const parsed = Number.parseFloat(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);
  }
  if (typeof value === 'string' && value.trim()) {
    return [value.trim()];
  }
  return [];
}

function parseSunMoonRow(
  raw: { fields?: string[]; data?: string[][] } | null,
  isoDate: string,
): [string | null, string | null, string | null] {
  if (!raw || !Array.isArray(raw.data) || raw.data.length === 0) {
    return [null, null, null];
  }
  const row = raw.data.find((entry) => Array.isArray(entry) && entry[0] === isoDate) ?? raw.data[0];
  if (!Array.isArray(row)) return [null, null, null];
  const clean = (v: unknown) => (typeof v === 'string' && v.trim() && v.trim() !== '-' ? v.trim() : null);
  return [clean(row[1]), clean(row[2]), clean(row[3])];
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const langParam = searchParams.get('lang') === 'en' ? 'en' : 'zh';
  const hkoLang = langParam === 'en' ? 'en' : 'tc';
  const forceRefresh = searchParams.get('refresh') === '1';

  const cached = overviewCache.get(langParam);
  if (!forceRefresh && cached && Date.now() < cached.expiresAt) {
    return NextResponse.json(cached.data, {
      headers: {
        'Cache-Control': 'public, max-age=60, stale-while-revalidate=120',
      },
    });
  }

  const hkDate = getHongKongDateParts();
  const fetchedAt = new Date().toISOString();

  // 並行抓取天文台 A 層正式 API（站點型資料額外以 en 做穩定 join）
  const [
    rhrreadEn,
    rhrreadLocalized,
    flwRaw,
    fndRaw,
    warnsumRaw,
    warningInfoRaw,
    swtRaw,
    hswwRaw,
    hourlyRainEn,
    hourlyRainTc,
    srsRaw,
    mrsRaw,
    lhlRaw,
    ltmvRaw,
    tideAllCsv,
    awsLatestTxt,
  ] = await Promise.all([
    fetchHkoJson<Record<string, unknown>>(`${HKO_OPENDATA_BASE}/weather.php?dataType=rhrread&lang=en`),
    hkoLang === 'en'
      ? Promise.resolve(null)
      : fetchHkoJson<Record<string, unknown>>(`${HKO_OPENDATA_BASE}/weather.php?dataType=rhrread&lang=tc`),
    fetchHkoJson<Record<string, unknown>>(`${HKO_OPENDATA_BASE}/weather.php?dataType=flw&lang=${hkoLang}`),
    fetchHkoJson<Record<string, unknown>>(`${HKO_OPENDATA_BASE}/weather.php?dataType=fnd&lang=${hkoLang}`),
    fetchHkoJson<Record<string, unknown>>(`${HKO_OPENDATA_BASE}/weather.php?dataType=warnsum&lang=${hkoLang}`),
    fetchHkoJson<Record<string, unknown>>(`${HKO_OPENDATA_BASE}/weather.php?dataType=warningInfo&lang=${hkoLang}`),
    fetchHkoJson<Record<string, unknown>>(`${HKO_OPENDATA_BASE}/weather.php?dataType=swt&lang=${hkoLang}`),
    fetchHkoJson<Record<string, unknown>>(`${HKO_OPENDATA_BASE}/hsww.php?lang=${hkoLang}`),
    fetchHkoJson<Record<string, unknown>>(`${HKO_OPENDATA_BASE}/hourlyRainfall.php?lang=en`),
    hkoLang === 'en'
      ? Promise.resolve(null)
      : fetchHkoJson<Record<string, unknown>>(`${HKO_OPENDATA_BASE}/hourlyRainfall.php?lang=tc`),
    fetchHkoJson<{ fields?: string[]; data?: string[][] }>(
      `${HKO_OPENDATA_BASE}/opendata.php?dataType=SRS&year=${hkDate.year}&month=${hkDate.month}&day=${hkDate.day}&rformat=json`,
    ),
    fetchHkoJson<{ fields?: string[]; data?: string[][] }>(
      `${HKO_OPENDATA_BASE}/opendata.php?dataType=MRS&year=${hkDate.year}&month=${hkDate.month}&day=${hkDate.day}&rformat=json`,
    ),
    fetchHkoJson<{ fields?: string[]; data?: string[][] }>(
      `${HKO_OPENDATA_BASE}/opendata.php?dataType=LHL&lang=${hkoLang}&rformat=json`,
    ),
    fetchHkoJson<{ fields?: string[]; data?: string[][] }>(
      `${HKO_OPENDATA_BASE}/opendata.php?dataType=LTMV&lang=${hkoLang}&rformat=json`,
    ),
    fetchHkoText('https://www.hko.gov.hk/tide/marine/data2/ALL.csv'),
    fetchHkoText('https://www.hko.gov.hk/wxinfo/awsgis/latestReadings_AWS1_v2.txt'),
  ]);

  const rhrreadDisplay = (hkoLang === 'en' ? rhrreadEn : (rhrreadLocalized ?? rhrreadEn)) as Record<string, unknown> | null;

  // 若核心實況與預報皆失敗，優先回傳上一份成功快取並標記 stale
  if (!rhrreadEn && !rhrreadDisplay && !fndRaw) {
    if (cached) {
      return NextResponse.json(
        { ...cached.data, stale: true },
        { status: 200 },
      );
    }
    return NextResponse.json(
      { error: 'Unable to fetch Hong Kong Observatory weather data' },
      { status: 502 },
    );
  }

  // 1. 優先解析 AWSGIS latestReadings_AWS1_v2.txt（39 氣溫站 + 30 測風站，每 10 分鐘更新），失敗時氣溫降級至 rhrread
  let awsObsTime: string | null = null;
  const temperatureStations: TemperatureStationReading[] = [];
  const windStations: WindStationReading[] = [];

  if (awsLatestTxt) {
    const lines = awsLatestTxt.replace(/^\uFEFF/, '').split(/\r?\n/);
    if (lines[0]) {
      awsObsTime = parseAwsReadingsTime(lines[0]);
    }
    const tempByCode = new Map(HKO_TEMP_STATIONS.map((s) => [s.code.toUpperCase(), s]));
    const windByCode = new Map(HKO_WIND_STATIONS.map((s) => [s.code.toUpperCase(), s]));
    for (let i = 2; i < lines.length; i += 1) {
      const cols = lines[i].split(',');
      const code = (cols[0] ?? '').trim().toUpperCase();
      if (!code) continue;

      const tempVal = toNumberOrNull(cols[4]);
      const matchedTemp = tempByCode.get(code);
      if (tempVal !== null && matchedTemp) {
        temperatureStations.push({
          stationKey: matchedTemp.stationKey,
          code: matchedTemp.code,
          placeEn: matchedTemp.nameEn,
          placeTc: matchedTemp.nameTc,
          value: tempVal,
          unit: 'C',
          maxTemp: toNumberOrNull(cols[6]),
          minTemp: toNumberOrNull(cols[7]),
          tempDiff24h: toNumberOrNull(cols[12]),
          rh: toNumberOrNull(cols[5]),
          windSpeed: toNumberOrNull(cols[2]),
          windGust: toNumberOrNull(cols[3]),
          pressure: toNumberOrNull(cols[11]),
          obsTime: awsObsTime,
          lon: matchedTemp.lon,
          lat: matchedTemp.lat,
          district: matchedTemp.district,
          coordQuality: matchedTemp.coordQuality,
        });
      }

      const windSpeed = toNumberOrNull(cols[2]);
      const matchedWind = windByCode.get(code);
      if (windSpeed !== null && matchedWind) {
        windStations.push({
          stationKey: matchedWind.stationKey,
          code: matchedWind.code,
          placeEn: matchedWind.nameEn,
          placeTc: matchedWind.nameTc,
          windSpeed,
          windDirection: toNumberOrNull(cols[1]),
          windGust: toNumberOrNull(cols[3]),
          obsTime: awsObsTime,
          lon: matchedWind.lon,
          lat: matchedWind.lat,
          district: matchedWind.district,
          highland: matchedWind.highland,
        });
      }
    }
  }

  // 若 AWSGIS 暫時無回應，自動降級使用 rhrread 溫度
  if (temperatureStations.length === 0) {
    const tempDataEn = Array.isArray((rhrreadEn?.temperature as { data?: unknown[] } | undefined)?.data)
      ? ((rhrreadEn?.temperature as { data: { place?: string; value?: unknown; unit?: string }[] }).data)
      : [];
    const tempDataTc = Array.isArray((rhrreadLocalized?.temperature as { data?: unknown[] } | undefined)?.data)
      ? ((rhrreadLocalized?.temperature as { data: { place?: string; value?: unknown; unit?: string }[] }).data)
      : [];

    tempDataEn.forEach((item, index) => {
      const placeEn = typeof item.place === 'string' ? item.place.trim() : '';
      const value = toNumberOrNull(item.value);
      if (!placeEn || value === null) return;
      const matched = matchTempStation(placeEn);
      const tcPlace = typeof tempDataTc[index]?.place === 'string'
        ? tempDataTc[index].place.trim()
        : matched?.nameTc ?? placeEn;
      temperatureStations.push({
        stationKey: matched?.stationKey ?? `hko:temp:${placeEn.toLowerCase().replace(/\s+/g, '_')}`,
        code: matched?.code ?? placeEn.slice(0, 6).toUpperCase(),
        placeEn,
        placeTc: matched?.nameTc ?? tcPlace,
        value,
        unit: typeof item.unit === 'string' ? item.unit : 'C',
        lon: matched?.lon ?? null,
        lat: matched?.lat ?? null,
        district: matched?.district,
        coordQuality: matched?.coordQuality,
      });
    });
  }

  const hkoStation = temperatureStations.find((s) => s.code === 'HKO') ?? temperatureStations[0] ?? null;
  const allTempValues = temperatureStations.map((s) => s.value);
  const minTemperature = allTempValues.length > 0 ? Math.min(...allTempValues) : null;
  const maxTemperature = allTempValues.length > 0 ? Math.max(...allTempValues) : null;

  // 濕度
  const humidityList = Array.isArray((rhrreadDisplay?.humidity as { data?: unknown[] } | undefined)?.data)
    ? ((rhrreadDisplay?.humidity as { data: { place?: string; value?: unknown }[] }).data)
    : [];
  const humidity = toNumberOrNull(humidityList[0]?.value);
  const humidityPlace = typeof humidityList[0]?.place === 'string' ? humidityList[0].place : null;

  // 紫外線指數（空值陷阱：無數據時是空字串 ""）
  let uvIndex: WeatherOverviewResponse['current']['uvIndex'] = null;
  const rawUv = rhrreadDisplay?.uvindex;
  if (rawUv && typeof rawUv === 'object' && !Array.isArray(rawUv)) {
    const uvObj = rawUv as { data?: { place?: string; value?: unknown; desc?: string }[]; recordDesc?: string };
    const firstUv = Array.isArray(uvObj.data) ? uvObj.data[0] : null;
    const uvVal = toNumberOrNull(firstUv?.value);
    if (uvVal !== null) {
      uvIndex = {
        value: uvVal,
        desc: typeof firstUv?.desc === 'string' ? firstUv.desc : '',
        place: typeof firstUv?.place === 'string' ? firstUv.place : '',
        recordTime: typeof uvObj.recordDesc === 'string' ? uvObj.recordDesc : null,
      };
    }
  }

  // 分區雨量（rhrread.rainfall，main="TRUE"/"FALSE" 代表維修狀態）
  const rainfallObjEn = rhrreadEn?.rainfall as {
    data?: { place?: string; max?: unknown; min?: unknown; unit?: string; main?: string }[];
    startTime?: string;
    endTime?: string;
  } | undefined;
  const rainfallObjTc = rhrreadLocalized?.rainfall as {
    data?: { place?: string; max?: unknown; min?: unknown; unit?: string; main?: string }[];
  } | undefined;

  const districtRainfall: DistrictRainfallReading[] = [];
  if (Array.isArray(rainfallObjEn?.data)) {
    rainfallObjEn.data.forEach((item, index) => {
      const placeEn = typeof item.place === 'string' ? item.place.trim() : '';
      if (!placeEn) return;
      const placeTc = typeof rainfallObjTc?.data?.[index]?.place === 'string'
        ? rainfallObjTc.data[index].place!.trim()
        : placeEn;
      districtRainfall.push({
        placeEn,
        placeTc,
        max: toNumberOrNull(item.max),
        min: toNumberOrNull(item.min),
        unit: typeof item.unit === 'string' ? item.unit : 'mm',
        maintenance: String(item.main ?? '').toUpperCase() === 'TRUE',
      });
    });
  }
  const maxDistrictRainfall = districtRainfall.reduce((acc, item) => Math.max(acc, item.max ?? 0), 0);

  const rhrUpdateTime = awsObsTime
    ?? (typeof rhrreadDisplay?.updateTime === 'string' ? rhrreadDisplay.updateTime : null);
  const icons = Array.isArray(rhrreadDisplay?.icon)
    ? rhrreadDisplay.icon.map((n) => toNumberOrNull(n)).filter((n): n is number => n !== null)
    : [];

  // 2. 解析天氣警告（warnsum + warningInfo，排除 actionCode === 'CANCEL'）
  const warningDetailsMap = new Map<string, string[]>();
  if (warningInfoRaw && Array.isArray(warningInfoRaw.details)) {
    for (const detail of warningInfoRaw.details as {
      warningStatementCode?: string;
      subtype?: string;
      contents?: unknown;
    }[]) {
      const key = detail.warningStatementCode;
      if (key) {
        warningDetailsMap.set(key, toStringArray(detail.contents));
      }
    }
  }

  const warnings: WeatherWarningItem[] = [];
  if (warnsumRaw && typeof warnsumRaw === 'object') {
    for (const [key, rawItem] of Object.entries(warnsumRaw)) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const item = rawItem as {
        name?: string;
        code?: string;
        type?: string;
        actionCode?: string;
        issueTime?: string;
        expireTime?: string;
        updateTime?: string;
      };
      const actionCode = String(item.actionCode ?? '').toUpperCase();
      if (actionCode === 'CANCEL') continue;
      warnings.push({
        code: key,
        subtype: item.code,
        name: typeof item.name === 'string' ? item.name : key,
        type: typeof item.type === 'string' ? item.type : undefined,
        actionCode,
        issueTime: typeof item.issueTime === 'string' ? item.issueTime : undefined,
        expireTime: typeof item.expireTime === 'string' ? item.expireTime : undefined,
        updateTime: typeof item.updateTime === 'string' ? item.updateTime : undefined,
        contents: warningDetailsMap.get(key),
        severity: getWarningSeverity(key, item.code),
      });
    }
  }

  // 3. 解析工作暑熱警告（hsww.php，獨立於 warnsum）
  let hsww: HeatStressWarning | null = null;
  if (hswwRaw && typeof hswwRaw === 'object' && 'hsww' in hswwRaw && hswwRaw.hsww && typeof hswwRaw.hsww === 'object') {
    const h = hswwRaw.hsww as Record<string, unknown>;
    const actionCode = String(h.actionCode ?? '').toUpperCase();
    if (actionCode && actionCode !== 'CANCEL') {
      hsww = {
        warningLevel: String(h.warningLevel ?? 'AMBER').toUpperCase(),
        actionCode,
        desc: typeof h.desc === 'string' ? h.desc : '',
        effectiveTime: typeof h.effectiveTime === 'string' ? h.effectiveTime : undefined,
        issueTime: typeof h.issueTime === 'string' ? h.issueTime : undefined,
      };
    }
  }

  // 4. 解析特別天氣提示（swt）
  const swt: SpecialWeatherTip[] = [];
  if (swtRaw && Array.isArray(swtRaw.swt)) {
    for (const item of swtRaw.swt as { desc?: string; updateTime?: string }[]) {
      if (typeof item?.desc === 'string' && item.desc.trim()) {
        swt.push({
          desc: item.desc.trim(),
          updateTime: typeof item.updateTime === 'string' ? item.updateTime : undefined,
        });
      }
    }
  }

  // 5. 解析本港地區天氣預報（flw）
  const localForecast: LocalForecastData | null = flwRaw
    ? {
        generalSituation: typeof flwRaw.generalSituation === 'string' ? flwRaw.generalSituation : '',
        tcInfo: typeof flwRaw.tcInfo === 'string' ? flwRaw.tcInfo : '',
        fireDangerWarning: typeof flwRaw.fireDangerWarning === 'string' ? flwRaw.fireDangerWarning : '',
        forecastPeriod: typeof flwRaw.forecastPeriod === 'string' ? flwRaw.forecastPeriod : '',
        forecastDesc: typeof flwRaw.forecastDesc === 'string' ? flwRaw.forecastDesc : '',
        outlook: typeof flwRaw.outlook === 'string' ? flwRaw.outlook : '',
        updateTime: typeof flwRaw.updateTime === 'string' ? flwRaw.updateTime : null,
      }
    : null;

  // 6. 解析九天天氣預報（fnd）
  let nineDay: NineDayForecastData | null = null;
  if (fndRaw && Array.isArray(fndRaw.weatherForecast)) {
    const seaTempRaw = fndRaw.seaTemp as { place?: string; value?: unknown; unit?: string; recordTime?: string } | undefined;
    const seaTempVal = toNumberOrNull(seaTempRaw?.value);
    const soilTempRaw = Array.isArray(fndRaw.soilTemp)
      ? (fndRaw.soilTemp as { place?: string; value?: unknown; unit?: string; depth?: { value?: unknown; unit?: string }; recordTime?: string }[])
      : [];

    nineDay = {
      generalSituation: typeof fndRaw.generalSituation === 'string' ? fndRaw.generalSituation : '',
      updateTime: typeof fndRaw.updateTime === 'string' ? fndRaw.updateTime : null,
      seaTemp: seaTempVal !== null
        ? {
            place: typeof seaTempRaw?.place === 'string' ? seaTempRaw.place : '',
            value: seaTempVal,
            unit: typeof seaTempRaw?.unit === 'string' ? seaTempRaw.unit : 'C',
            recordTime: typeof seaTempRaw?.recordTime === 'string' ? seaTempRaw.recordTime : '',
          }
        : null,
      soilTemp: soilTempRaw
        .map((st) => {
          const val = toNumberOrNull(st.value);
          if (val === null) return null;
          return {
            place: typeof st.place === 'string' ? st.place : '',
            value: val,
            unit: typeof st.unit === 'string' ? st.unit : 'C',
            depth: st.depth?.value !== undefined ? `${st.depth.value}${st.depth.unit ?? 'm'}` : undefined,
            recordTime: typeof st.recordTime === 'string' ? st.recordTime : '',
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null),
      forecasts: (fndRaw.weatherForecast as Record<string, unknown>[]).map((day) => ({
        forecastDate: typeof day.forecastDate === 'string' ? day.forecastDate : '',
        week: typeof day.week === 'string' ? day.week : '',
        forecastWind: typeof day.forecastWind === 'string' ? day.forecastWind : '',
        forecastWeather: typeof day.forecastWeather === 'string' ? day.forecastWeather : '',
        minTemp: toNumberOrNull((day.forecastMintemp as { value?: unknown } | undefined)?.value),
        maxTemp: toNumberOrNull((day.forecastMaxtemp as { value?: unknown } | undefined)?.value),
        minRh: toNumberOrNull((day.forecastMinrh as { value?: unknown } | undefined)?.value),
        maxRh: toNumberOrNull((day.forecastMaxrh as { value?: unknown } | undefined)?.value),
        forecastIcon: toNumberOrNull(day.ForecastIcon),
        psr: typeof day.PSR === 'string' ? day.PSR : '',
      })),
    };
  }

  // 7. 解析自動氣象站過去一小時雨量（hourlyRainfall.php，臨時數據，"M" → null）
  const rainListEn = Array.isArray(hourlyRainEn?.hourlyRainfall)
    ? (hourlyRainEn.hourlyRainfall as {
        automaticWeatherStation?: string;
        automaticWeatherStationID?: string;
        value?: unknown;
        unit?: string;
      }[])
    : [];
  const rainTcById = new Map<string, string>();
  if (Array.isArray(hourlyRainTc?.hourlyRainfall)) {
    for (const item of hourlyRainTc.hourlyRainfall as {
      automaticWeatherStation?: string;
      automaticWeatherStationID?: string;
    }[]) {
      if (item.automaticWeatherStationID && item.automaticWeatherStation) {
        rainTcById.set(item.automaticWeatherStationID, item.automaticWeatherStation.trim());
      }
    }
  }

  const rainObsTime = typeof hourlyRainEn?.obsTime === 'string' ? hourlyRainEn.obsTime : null;
  const hourlyRainStations: HourlyRainfallStationReading[] = [];
  let maxHourlyRain = 0;
  let rainingCount = 0;

  for (const item of rainListEn) {
    const stationId = typeof item.automaticWeatherStationID === 'string' ? item.automaticWeatherStationID.trim() : '';
    const nameEn = typeof item.automaticWeatherStation === 'string' ? item.automaticWeatherStation.trim() : '';
    if (!stationId || !nameEn) continue;
    const value = toNumberOrNull(item.value);
    if (value !== null) {
      if (value > maxHourlyRain) maxHourlyRain = value;
      if (value > 0) rainingCount += 1;
    }
    const matched = matchRainStationCoords(nameEn);
    hourlyRainStations.push({
      stationKey: `hko:rain:${stationId}`,
      stationId,
      nameEn,
      nameTc: rainTcById.get(stationId) ?? nameEn,
      value,
      unit: typeof item.unit === 'string' ? item.unit : 'mm',
      lon: matched?.lon ?? null,
      lat: matched?.lat ?? null,
      coordQuality: matched?.coordQuality,
    });
  }

  // 8. 解析日出日落（SRS）與月出月落（MRS）
  const [sunrise, sunTransit, sunset] = parseSunMoonRow(srsRaw, hkDate.isoDate);
  const [moonrise, moonTransit, moonset] = parseSunMoonRow(mrsRaw, hkDate.isoDate);
  const sunMoon: SunMoonTimes | null =
    sunrise || sunset || moonrise || moonset
      ? {
          date: hkDate.isoDate,
          sunrise,
          sunTransit,
          sunset,
          moonrise,
          moonTransit,
          moonset,
        }
      : null;

  // 10. 解析能見度（LTMV）與最近一小時閃電次數（LHL）
  const visibility: VisibilityReading[] = [];
  if (ltmvRaw && Array.isArray(ltmvRaw.data)) {
    for (const row of ltmvRaw.data) {
      if (!Array.isArray(row) || row.length < 3) continue;
      const datetime = String(row[0] ?? '').trim();
      const stationName = String(row[1] ?? '').trim();
      const visibilityText = String(row[2] ?? '').trim();
      if (stationName && visibilityText) {
        visibility.push({ datetime, stationName, visibilityText });
      }
    }
  }

  const lightningRegions: LightningRegionCount[] = [];
  let lightningStart: string | null = null;
  let lightningEnd: string | null = null;
  if (lhlRaw && Array.isArray(lhlRaw.data)) {
    for (const row of lhlRaw.data) {
      if (!Array.isArray(row) || row.length < 4) continue;
      if (!lightningStart && typeof row[0] === 'string') lightningStart = row[0];
      if (!lightningEnd && typeof row[1] === 'string') lightningEnd = row[1];
      const region = String(row[2] ?? '').trim();
      const c2g = toNumberOrNull(row[3]) ?? 0;
      const c2c = toNumberOrNull(row[4]) ?? 0;
      if (region) {
        lightningRegions.push({
          region,
          cloudToGround: c2g,
          cloudToCloud: c2c,
          total: c2g + c2c,
        });
      }
    }
  }

  // 11. 依指南 §9.2 組裝標準 GeoJSON 圖層
  const attribution = langParam === 'en' ? 'Source: Hong Kong Observatory' : '資料來源：香港天文台';

  const temperatureGeoJson: WeatherGeoJSONCollection = {
    type: 'FeatureCollection',
    metadata: {
      source: 'Hong Kong Observatory (AWSGIS)',
      dataset: 'awsgis_temperature',
      dataTime: awsObsTime ?? rhrUpdateTime,
      fetchedAt,
      stale: false,
      attribution,
    },
    features: temperatureStations
      .filter((s): s is TemperatureStationReading & { lon: number; lat: number } => s.lon !== null && s.lat !== null)
      .map((s) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
        properties: {
          layerType: 'temperature',
          stationKey: s.stationKey,
          code: s.code,
          nameTc: s.placeTc,
          nameEn: s.placeEn,
          value: s.value,
          unit: '°C',
          label: `${s.value.toFixed(1)}°`,
          color: getTemperatureColor(s.value),
          quality: 'official',
          coordQuality: s.coordQuality ?? 'verified',
          extra: s.district,
          obsTime: s.obsTime ?? rhrUpdateTime,
          maxTemp: s.maxTemp ?? null,
          minTemp: s.minTemp ?? null,
          tempDiff24h: s.tempDiff24h ?? null,
          rh: s.rh ?? null,
          windSpeed: s.windSpeed ?? null,
          windGust: s.windGust ?? null,
          pressure: s.pressure ?? null,
        },
      })),
  };

  const rainfallGeoJson: WeatherGeoJSONCollection = {
    type: 'FeatureCollection',
    metadata: {
      source: 'Hong Kong Observatory',
      dataset: 'hourly_rainfall',
      dataTime: rainObsTime,
      fetchedAt,
      stale: false,
      attribution,
    },
    features: hourlyRainStations
      .filter((s): s is HourlyRainfallStationReading & { lon: number; lat: number } => s.lon !== null && s.lat !== null)
      .map((s) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
        properties: {
          layerType: 'rainfall',
          stationKey: s.stationKey,
          code: s.stationId,
          nameTc: s.nameTc,
          nameEn: s.nameEn,
          value: s.value,
          unit: 'mm',
          label: s.value === null ? '—' : `${s.value}`,
          color: getRainfallColor(s.value),
          quality: 'provisional',
          coordQuality: s.coordQuality ?? 'approx',
          obsTime: rainObsTime,
        },
      })),
  };

  // 解析 ALL.csv 的各潮汐站最新實時觀測潮高
  const liveTideMap = new Map<string, { obsTime: string | null; height: number | null; maintenance: boolean }>();
  if (tideAllCsv) {
    for (const line of tideAllCsv.replace(/^\uFEFF/, '').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const cols = trimmed.split(',');
      const code = (cols[0] ?? '').trim().toUpperCase();
      if (!code) continue;
      const obsTime = (cols[1] ?? '').trim() || null;
      const height = toNumberOrNull(cols[2]);
      const flag = (cols[3] ?? '').trim().toUpperCase();
      liveTideMap.set(code, { obsTime, height, maintenance: flag === 'M' || height === null });
    }
  }

  const tideStationsGeoJson: WeatherGeoJSONCollection = {
    type: 'FeatureCollection',
    metadata: {
      source: 'Hong Kong Observatory',
      dataset: 'tide_stations',
      dataTime: Array.from(liveTideMap.values()).find((v) => v.obsTime)?.obsTime ?? hkDate.isoDate,
      fetchedAt,
      stale: false,
      attribution,
    },
    features: HKO_TIDE_STATIONS.map((s) => {
      const live = liveTideMap.get(s.code);
      const height = live?.height ?? null;
      return {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
        properties: {
          layerType: 'tide',
          stationKey: s.stationKey,
          code: s.code,
          nameTc: s.nameTc,
          nameEn: s.nameEn,
          value: height,
          unit: 'm',
          label: height !== null ? `${height.toFixed(2)}m` : (langParam === 'en' ? s.code : s.nameTc),
          color: live?.maintenance ? '#94A3B8' : '#0284C7',
          quality: 'official',
          coordQuality: s.coordQuality,
          extra: s.district,
          obsTime: live?.obsTime ?? hkDate.isoDate,
        },
      };
    }),
  };

  const payload: WeatherOverviewResponse = {
    language: langParam,
    fetchedAt,
    stale: false,
    attribution,
    current: {
      updateTime: rhrUpdateTime,
      icons,
      hkoTemperature: hkoStation?.value ?? null,
      minTemperature,
      maxTemperature,
      humidity,
      humidityPlace,
      uvIndex,
      rainfallStartTime: rainfallObjEn?.startTime ?? null,
      rainfallEndTime: rainfallObjEn?.endTime ?? null,
      maxDistrictRainfall,
      warningMessages: toStringArray(rhrreadDisplay?.warningMessage),
      specialWxTips: toStringArray(rhrreadDisplay?.specialWxTips),
      tcMessage: toStringArray(rhrreadDisplay?.tcmessage),
      temperatureStations,
      districtRainfall,
    },
    warnings,
    hsww,
    swt,
    localForecast,
    nineDay,
    hourlyRainfall: {
      obsTime: rainObsTime,
      stations: hourlyRainStations,
      maxRainfall: maxHourlyRain,
      rainingCount,
    },
    wind: {
      obsTime: awsObsTime,
      stations: windStations,
      maxWindSpeed: windStations.reduce((acc, s) => Math.max(acc, s.windSpeed), 0),
      maxGust: windStations.reduce((acc, s) => Math.max(acc, s.windGust ?? 0), 0),
    },
    visibility,
    lightning: {
      startTime: lightningStart,
      endTime: lightningEnd,
      regions: lightningRegions,
      totalCount: lightningRegions.reduce((acc, item) => acc + item.total, 0),
    },
    sunMoon,
    geojson: {
      temperature: temperatureGeoJson,
      rainfall: rainfallGeoJson,
      tideStations: tideStationsGeoJson,
    },
  };

  overviewCache.set(langParam, {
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
