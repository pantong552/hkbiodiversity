export type GpxCoordinate = [number, number] | [number, number, number];

export interface TrackSamplePoint {
  lng: number;
  lat: number;
  alt?: number;
  timestamp: number;
  accuracy?: number;
  speed?: number; // m/s
  stationary?: boolean;
}

export interface EstimatedSpeedConfig {
  baseSpeedKmh: number;
  uphillFactor: number;
  downhillFactor: number;
}

const STORAGE_KEY = 'hkbc-track-samples-v1';
const SPEED_CONFIG_STORAGE_KEY = 'hkbc-playback-speed-config-v1';

export function getDefaultEstimatedSpeedConfig(profile: 'foot' | 'bike' = 'foot'): EstimatedSpeedConfig {
  return profile === 'bike'
    ? { baseSpeedKmh: 15, uphillFactor: 0.55, downhillFactor: 1.25 }
    : { baseSpeedKmh: 4.5, uphillFactor: 0.65, downhillFactor: 1.15 };
}

export function loadEstimatedSpeedConfig(profile: 'foot' | 'bike' = 'foot'): EstimatedSpeedConfig {
  const fallback = getDefaultEstimatedSpeedConfig(profile);
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(`${SPEED_CONFIG_STORAGE_KEY}-${profile}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<EstimatedSpeedConfig>;
    return {
      baseSpeedKmh: Number.isFinite(parsed.baseSpeedKmh) && (parsed.baseSpeedKmh as number) > 0.2
        ? Number(parsed.baseSpeedKmh)
        : fallback.baseSpeedKmh,
      uphillFactor: Number.isFinite(parsed.uphillFactor) && (parsed.uphillFactor as number) > 0.05
        ? Number(parsed.uphillFactor)
        : fallback.uphillFactor,
      downhillFactor: Number.isFinite(parsed.downhillFactor) && (parsed.downhillFactor as number) > 0.05
        ? Number(parsed.downhillFactor)
        : fallback.downhillFactor,
    };
  } catch {
    return fallback;
  }
}

export function saveEstimatedSpeedConfig(profile: 'foot' | 'bike', config: EstimatedSpeedConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${SPEED_CONFIG_STORAGE_KEY}-${profile}`, JSON.stringify(config));
  } catch {
    // ignore
  }
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const rLat1 = toRad(lat1);
  const rLat2 = toRad(lat2);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function sanitizeGpxFilename(name: string, fallbackTimestamp?: number): string {
  // 將常見中文前綴轉為英文，並只保留 ASCII 英數字、底線與連字號
  const normalized = name
    .trim()
    .replace(/步行記錄/g, 'hike')
    .replace(/路線/g, 'route')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);

  if (normalized && /[A-Za-z]/.test(normalized)) {
    return `${normalized}.gpx`;
  }

  const ts = fallbackTimestamp && fallbackTimestamp > 0 ? fallbackTimestamp : Date.now();
  const d = new Date(ts);
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  return `hkbc_track_${stamp}.gpx`;
}

/**
 * 依據路線座標建立不含真實時間戳時的虛擬時間軸，支援自訂平地基本速度與上下坡係數。
 */
export function buildSyntheticSamples(
  coordinates: GpxCoordinate[],
  createdAt?: number,
  profile: 'foot' | 'bike' = 'foot',
  speedConfig?: EstimatedSpeedConfig,
): TrackSamplePoint[] {
  if (coordinates.length === 0) return [];
  const baseTime = createdAt && createdAt > 0 ? createdAt : Date.now();
  const cfg = speedConfig ?? getDefaultEstimatedSpeedConfig(profile);
  const baseSpeedMps = Math.max(0.2, cfg.baseSpeedKmh / 3.6);
  let cursorTime = baseTime;

  return coordinates.map((coord, idx) => {
    let segSpeedMps = baseSpeedMps;
    if (idx > 0) {
      const prev = coordinates[idx - 1];
      const seg = haversineMeters(prev[1], prev[0], coord[1], coord[0]);
      if (prev[2] !== undefined && coord[2] !== undefined && seg >= 1) {
        const eleDiff = coord[2] - prev[2];
        const grade = eleDiff / seg;
        // 坡度超過 2% 時平滑套用上坡／下坡係數（以 10% 坡度達完整係數效果）
        if (eleDiff > 0.3 && grade > 0.02) {
          const weight = Math.min(1, grade / 0.1);
          const factor = 1 + (cfg.uphillFactor - 1) * weight;
          segSpeedMps = baseSpeedMps * Math.max(0.1, factor);
        } else if (eleDiff < -0.3 && grade < -0.02) {
          const weight = Math.min(1, Math.abs(grade) / 0.1);
          const factor = 1 + (cfg.downhillFactor - 1) * weight;
          segSpeedMps = baseSpeedMps * Math.max(0.1, factor);
        }
      }
      segSpeedMps = Math.max(0.2, Math.min(30, segSpeedMps));
      cursorTime += Math.max(500, Math.round((seg / segSpeedMps) * 1000));
    }
    return {
      lng: coord[0],
      lat: coord[1],
      alt: coord[2],
      timestamp: cursorTime,
      speed: idx === 0 ? 0 : Number(segSpeedMps.toFixed(2)),
      stationary: false,
    };
  });
}

/**
 * 產生符合商業級運動 / 步行 / 行山標準的 GPX 1.1 XML（含 Garmin TrackPointExtension v1）。
 * - 包含完整 ISO-8601 UTC <time>、<ele>、<hdop>、<bounds>、<type> 與瞬時速度 <gpxtpx:speed>
 */
export function buildCommercialGpx({
  name,
  coordinates,
  samples,
  createdAt,
  profile = 'foot',
}: {
  name: string;
  coordinates: GpxCoordinate[];
  samples?: TrackSamplePoint[];
  createdAt?: number;
  profile?: 'foot' | 'bike';
}): string {
  const effectiveSamples = samples && samples.length >= 2
    ? samples
    : buildSyntheticSamples(coordinates, createdAt, profile);

  if (effectiveSamples.length === 0) {
    throw new Error('沒有可供匯出的軌跡點');
  }

  let minLat = effectiveSamples[0].lat;
  let maxLat = effectiveSamples[0].lat;
  let minLon = effectiveSamples[0].lng;
  let maxLon = effectiveSamples[0].lng;

  for (const pt of effectiveSamples) {
    if (pt.lat < minLat) minLat = pt.lat;
    if (pt.lat > maxLat) maxLat = pt.lat;
    if (pt.lng < minLon) minLon = pt.lng;
    if (pt.lng > maxLon) maxLon = pt.lng;
  }

  const startIso = new Date(effectiveSamples[0].timestamp).toISOString();
  const escapedName = escapeXml(name || 'HKBC Track');
  const gpxType = profile === 'bike' ? 'cycling' : 'hiking';

  const trackpoints = effectiveSamples.map((pt) => {
    const lines: string[] = [];
    if (pt.alt !== undefined && Number.isFinite(pt.alt)) {
      lines.push(`        <ele>${pt.alt.toFixed(1)}</ele>`);
    }
    lines.push(`        <time>${new Date(pt.timestamp).toISOString()}</time>`);
    if (pt.accuracy !== undefined && Number.isFinite(pt.accuracy) && pt.accuracy > 0) {
      // 以標準 4m 基準估算 HDOP 供專業 GIS/運動軟體參考
      const hdop = Math.max(0.5, pt.accuracy / 4).toFixed(1);
      lines.push(`        <hdop>${hdop}</hdop>`);
    }
    if (pt.speed !== undefined && Number.isFinite(pt.speed)) {
      lines.push(
        `        <extensions>`,
        `          <gpxtpx:TrackPointExtension>`,
        `            <gpxtpx:speed>${Math.max(0, pt.speed).toFixed(2)}</gpxtpx:speed>`,
        `          </gpxtpx:TrackPointExtension>`,
        `        </extensions>`,
      );
    }
    return [
      `      <trkpt lat="${pt.lat.toFixed(7)}" lon="${pt.lng.toFixed(7)}">`,
      ...lines,
      `      </trkpt>`,
    ].join('\n');
  }).join('\n');

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<gpx version="1.1" creator="Hong Kong Biodiversity Collective" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd http://www.garmin.com/xmlschemas/TrackPointExtension/v1 http://www.garmin.com/xmlschemas/TrackPointExtensionv1.xsd">`,
    `  <metadata>`,
    `    <name>${escapedName}</name>`,
    `    <author>`,
    `      <name>Hong Kong Biodiversity Collective</name>`,
    `    </author>`,
    `    <time>${startIso}</time>`,
    `    <bounds minlat="${minLat.toFixed(7)}" minlon="${minLon.toFixed(7)}" maxlat="${maxLat.toFixed(7)}" maxlon="${maxLon.toFixed(7)}"/>`,
    `  </metadata>`,
    `  <trk>`,
    `    <name>${escapedName}</name>`,
    `    <type>${gpxType}</type>`,
    `    <trkseg>`,
    trackpoints,
    `    </trkseg>`,
    `  </trk>`,
    `</gpx>`,
  ].join('\n');
}

/**
 * 解析商業級 GPX 1.1 檔案，完整保留每個點的 <time>、<ele>、<hdop> 與 <gpxtpx:speed>。
 */
export function parseCommercialGpx(xmlText: string, fallbackName: string): {
  name: string;
  coordinates: GpxCoordinate[];
  samples: TrackSamplePoint[];
  createdAt?: number;
  hasRealTimestamps: boolean;
} | null {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) return null;

  const trackName = doc.querySelector('trk > name, rte > name, metadata > name')?.textContent?.trim()
    || fallbackName;
  const metaTimeText = doc.querySelector('metadata > time, trk > time')?.textContent?.trim();
  const metaTime = metaTimeText ? Date.parse(metaTimeText) : Number.NaN;

  const pointNodes = Array.from(doc.querySelectorAll('trkpt, rtept'));
  const coordinates: GpxCoordinate[] = [];
  const samples: TrackSamplePoint[] = [];
  let hasRealTimestamps = false;

  for (const node of pointNodes) {
    const lat = Number.parseFloat(node.getAttribute('lat') || '');
    const lon = Number.parseFloat(node.getAttribute('lon') || '');
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const eleText = node.querySelector('ele')?.textContent;
    const ele = eleText ? Number.parseFloat(eleText) : Number.NaN;

    const timeText = node.querySelector('time')?.textContent?.trim();
    const parsedTime = timeText ? Date.parse(timeText) : Number.NaN;
    if (Number.isFinite(parsedTime)) {
      hasRealTimestamps = true;
    }

    const hdopText = node.querySelector('hdop')?.textContent;
    const hdop = hdopText ? Number.parseFloat(hdopText) : Number.NaN;

    const speedNode = node.getElementsByTagName('gpxtpx:speed')[0]
      ?? node.getElementsByTagName('speed')[0];
    const speedVal = speedNode?.textContent ? Number.parseFloat(speedNode.textContent) : Number.NaN;

    if (Number.isFinite(ele)) {
      coordinates.push([lon, lat, ele]);
    } else {
      coordinates.push([lon, lat]);
    }

    samples.push({
      lng: lon,
      lat,
      alt: Number.isFinite(ele) ? ele : undefined,
      timestamp: Number.isFinite(parsedTime) ? parsedTime : 0,
      accuracy: Number.isFinite(hdop) ? Number((hdop * 4).toFixed(1)) : undefined,
      speed: Number.isFinite(speedVal) ? speedVal : undefined,
    });
  }

  if (coordinates.length < 2) return null;

  // 若 GPX 未包含每個點的 <time>，補上合成時間軸避免播放器無法運作
  const normalizedSamples = hasRealTimestamps
    ? samples.map((pt, idx) => ({
      ...pt,
      timestamp: pt.timestamp > 0
        ? pt.timestamp
        : (idx > 0 ? samples[idx - 1].timestamp + 2000 : (Number.isFinite(metaTime) ? metaTime : Date.now())),
    }))
    : buildSyntheticSamples(coordinates, Number.isFinite(metaTime) ? metaTime : undefined, 'foot');

  const firstRealTime = normalizedSamples[0]?.timestamp;
  return {
    name: trackName,
    coordinates,
    samples: normalizedSamples,
    createdAt: Number.isFinite(firstRealTime) ? firstRealTime : (Number.isFinite(metaTime) ? metaTime : undefined),
    hasRealTimestamps,
  };
}

function readAllStoredSamples(): Record<string, TrackSamplePoint[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed as Record<string, TrackSamplePoint[]> : {};
  } catch {
    return {};
  }
}

export function saveTrackSamples(trackId: string, samples: TrackSamplePoint[]): void {
  if (typeof window === 'undefined' || samples.length < 2) return;
  try {
    const all = readAllStoredSamples();
    all[trackId] = samples;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // localStorage 空間不足時靜默忽略，不影響路線主體儲存
  }
}

export function loadTrackSamples(trackId: string): TrackSamplePoint[] | null {
  const all = readAllStoredSamples();
  const entry = all[trackId];
  return Array.isArray(entry) && entry.length >= 2 ? entry : null;
}

export function deleteTrackSamples(trackId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const all = readAllStoredSamples();
    if (trackId in all) {
      delete all[trackId];
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    }
  } catch {
    // ignore
  }
}

export interface PlaybackTimeline {
  samples: TrackSamplePoint[];
  cumulativeDistances: number[]; // meters
  cumulativeElevGains: number[]; // meters
  startTimeMs: number;
  endTimeMs: number;
  totalDurationMs: number;
  totalDistanceMeters: number;
  totalElevationGainMeters: number;
  hasRealTimestamps: boolean;
}

export interface PlaybackFrame {
  currentTimeMs: number;
  elapsedMs: number;
  lng: number;
  lat: number;
  alt?: number;
  speedKmh: number;
  distanceMeters: number;
  elevationGainMeters: number;
  stationary: boolean;
  progressCoordinates: GpxCoordinate[];
}

export function buildPlaybackTimeline(
  coordinates: GpxCoordinate[],
  storedSamples?: TrackSamplePoint[] | null,
  createdAt?: number,
  profile: 'foot' | 'bike' = 'foot',
  speedConfig?: EstimatedSpeedConfig,
): PlaybackTimeline | null {
  const hasReal = Boolean(storedSamples && storedSamples.length >= 2);
  const rawSamples = hasReal && storedSamples
    ? [...storedSamples].sort((a, b) => a.timestamp - b.timestamp)
    : buildSyntheticSamples(coordinates, createdAt, profile, speedConfig);

  if (rawSamples.length < 2) return null;

  const cumulativeDistances: number[] = [0];
  const cumulativeElevGains: number[] = [0];
  let dist = 0;
  let elevGain = 0;
  let lastAlt: number | undefined = rawSamples[0].alt;

  for (let i = 1; i < rawSamples.length; i += 1) {
    const prev = rawSamples[i - 1];
    const curr = rawSamples[i];
    const seg = haversineMeters(prev.lat, prev.lng, curr.lat, curr.lng);
    // 與記錄引擎一致的距離防飄移處理
    if (seg >= 3 && !curr.stationary) {
      dist += seg;
    }
    cumulativeDistances.push(dist);

    if (curr.alt !== undefined) {
      if (lastAlt !== undefined) {
        const diff = curr.alt - lastAlt;
        if (diff >= 2) {
          elevGain += diff;
          lastAlt = curr.alt;
        } else if (diff <= -2) {
          lastAlt = curr.alt;
        }
      } else {
        lastAlt = curr.alt;
      }
    }
    cumulativeElevGains.push(elevGain);
  }

  const startTimeMs = rawSamples[0].timestamp;
  const endTimeMs = Math.max(startTimeMs + 1000, rawSamples[rawSamples.length - 1].timestamp);

  return {
    samples: rawSamples,
    cumulativeDistances,
    cumulativeElevGains,
    startTimeMs,
    endTimeMs,
    totalDurationMs: endTimeMs - startTimeMs,
    totalDistanceMeters: dist,
    totalElevationGainMeters: elevGain,
    hasRealTimestamps: hasReal,
  };
}

export function interpolatePlaybackAtTime(
  timeline: PlaybackTimeline,
  elapsedMs: number,
): PlaybackFrame {
  const clampedElapsed = Math.max(0, Math.min(elapsedMs, timeline.totalDurationMs));
  const currentTimeMs = timeline.startTimeMs + clampedElapsed;
  const { samples, cumulativeDistances, cumulativeElevGains } = timeline;

  // 二分搜尋找到 currentTimeMs 所屬區間 [lo, lo + 1]
  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].timestamp <= currentTimeMs) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const a = samples[lo];
  const b = samples[Math.min(lo + 1, samples.length - 1)];
  const span = Math.max(1, b.timestamp - a.timestamp);
  const t = a === b ? 0 : Math.max(0, Math.min(1, (currentTimeMs - a.timestamp) / span));

  const lng = a.lng + (b.lng - a.lng) * t;
  const lat = a.lat + (b.lat - a.lat) * t;
  const alt = a.alt !== undefined && b.alt !== undefined
    ? a.alt + (b.alt - a.alt) * t
    : (a.alt ?? b.alt);

  const distA = cumulativeDistances[lo];
  const distB = cumulativeDistances[Math.min(lo + 1, samples.length - 1)];
  const distanceMeters = distA + (distB - distA) * t;

  const elevA = cumulativeElevGains[lo];
  const elevB = cumulativeElevGains[Math.min(lo + 1, samples.length - 1)];
  const elevationGainMeters = elevA + (elevB - elevA) * t;

  const segMeters = haversineMeters(a.lat, a.lng, b.lat, b.lng);
  const segSec = Math.max(0.1, span / 1000);
  const rawSpeedMps = b.stationary || segMeters < 2
    ? 0
    : (b.speed !== undefined ? b.speed : segMeters / segSec);
  const stationary = Boolean(b.stationary) || rawSpeedMps < 0.25;

  const progressCoordinates: GpxCoordinate[] = [];
  for (let i = 0; i <= lo; i += 1) {
    const pt = samples[i];
    progressCoordinates.push(pt.alt !== undefined ? [pt.lng, pt.lat, pt.alt] : [pt.lng, pt.lat]);
  }
  progressCoordinates.push(alt !== undefined ? [lng, lat, alt] : [lng, lat]);

  return {
    currentTimeMs,
    elapsedMs: clampedElapsed,
    lng,
    lat,
    alt,
    speedKmh: stationary ? 0 : Number((rawSpeedMps * 3.6).toFixed(1)),
    distanceMeters,
    elevationGainMeters,
    stationary,
    progressCoordinates,
  };
}
