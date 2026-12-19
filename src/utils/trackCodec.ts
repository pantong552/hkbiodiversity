/**
 * 高壓縮路線軌跡編解碼工具（Delta + ZigZag + VLQ ASCII 編碼）
 * - 經緯度採 Google Encoded Polyline (precision 1e5, ~1.1m 精準度)
 * - 海拔採 0.1m 精度 Delta-VLQ 編碼
 * - 比原始 GPX XML 減少約 90%+ 體積，前端解碼耗時 < 1ms，無需重新呼叫尋路服務
 */

export type TrackPoint2D = [number, number];
export type TrackCoordinate = [number, number] | [number, number, number];

const COORD_PRECISION = 1e5;
const ELEVATION_PRECISION = 10; // 0.1m 精度

function encodeSignedInt(value: number): string {
  let v = value < 0 ? ~(value << 1) : value << 1;
  let output = '';
  while (v >= 0x20) {
    output += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
    v >>>= 5;
  }
  output += String.fromCharCode(v + 63);
  return output;
}

function decodeSignedInt(encoded: string, state: { index: number }): number {
  let result = 0;
  let shift = 0;
  let byte: number;
  do {
    byte = encoded.charCodeAt(state.index++) - 63;
    result |= (byte & 0x1f) << shift;
    shift += 5;
  } while (byte >= 0x20 && state.index < encoded.length);
  return (result & 1) !== 0 ? ~(result >>> 1) : result >>> 1;
}

/** 將 [lng, lat][] 編碼為精簡 Polyline 字串 */
export function encodePolyline2D(points: readonly (TrackPoint2D | TrackCoordinate)[]): string {
  if (points.length === 0) return '';
  let lastLat = 0;
  let lastLng = 0;
  let output = '';

  for (const point of points) {
    const lat = Math.round(point[1] * COORD_PRECISION);
    const lng = Math.round(point[0] * COORD_PRECISION);
    output += encodeSignedInt(lat - lastLat);
    output += encodeSignedInt(lng - lastLng);
    lastLat = lat;
    lastLng = lng;
  }
  return output;
}

/** 將 Polyline 字串解碼為 [lng, lat][] */
export function decodePolyline2D(encoded: string): TrackPoint2D[] {
  if (!encoded) return [];
  const points: TrackPoint2D[] = [];
  const state = { index: 0 };
  let lat = 0;
  let lng = 0;

  while (state.index < encoded.length) {
    lat += decodeSignedInt(encoded, state);
    if (state.index >= encoded.length) break;
    lng += decodeSignedInt(encoded, state);
    points.push([lng / COORD_PRECISION, lat / COORD_PRECISION]);
  }
  return points;
}

/** 將高程陣列編碼為精簡 Delta-VLQ 字串（若完全無高程資料則回傳 null） */
export function encodeElevations(coordinates: readonly TrackCoordinate[]): string | null {
  const hasElevation = coordinates.some((point) => point[2] !== undefined && Number.isFinite(point[2]));
  if (!hasElevation || coordinates.length === 0) return null;

  let lastEle = 0;
  let output = '';
  for (const point of coordinates) {
    const ele = point[2] !== undefined && Number.isFinite(point[2])
      ? Math.round(point[2] * ELEVATION_PRECISION)
      : lastEle;
    output += encodeSignedInt(ele - lastEle);
    lastEle = ele;
  }
  return output;
}

/** 解碼 2D Polyline 與可選高程字串，還原為前端即讀即用的 TrackCoordinate[] */
export function decodeTrackCoordinates(
  polyline: string,
  elevations: string | null | undefined,
): TrackCoordinate[] {
  const points2D = decodePolyline2D(polyline);
  if (!elevations || points2D.length === 0) return points2D;

  const state = { index: 0 };
  let ele = 0;
  const coordinates: TrackCoordinate[] = [];

  for (const [lng, lat] of points2D) {
    if (state.index < elevations.length) {
      ele += decodeSignedInt(elevations, state);
      coordinates.push([lng, lat, ele / ELEVATION_PRECISION]);
    } else {
      coordinates.push([lng, lat]);
    }
  }
  return coordinates;
}

/** 將各軌跡點的相對時間偏移（秒）編碼為精簡 Delta-VLQ 字串 */
export function encodeTimestampOffsets(
  timestamps: readonly number[],
  baseTimeMs: number,
): string | null {
  if (timestamps.length < 2 || !Number.isFinite(baseTimeMs)) return null;

  let lastSec = 0;
  let output = '';
  for (const ts of timestamps) {
    const sec = Number.isFinite(ts)
      ? Math.max(0, Math.round((ts - baseTimeMs) / 1000))
      : lastSec;
    output += encodeSignedInt(sec - lastSec);
    lastSec = sec;
  }
  return output;
}

/** 解碼相對時間偏移（秒）為完整毫秒時間戳陣列 */
export function decodeTimestampOffsets(
  encoded: string | null | undefined,
  baseTimeMs: number,
  expectedCount: number,
): number[] | null {
  if (!encoded || !Number.isFinite(baseTimeMs) || expectedCount < 2) return null;

  const state = { index: 0 };
  let sec = 0;
  const timestamps: number[] = [];

  for (let i = 0; i < expectedCount; i += 1) {
    if (state.index < encoded.length) {
      sec += decodeSignedInt(encoded, state);
      timestamps.push(baseTimeMs + sec * 1000);
    } else {
      timestamps.push(baseTimeMs + sec * 1000);
    }
  }

  return timestamps.length >= 2 ? timestamps : null;
}

/** 計算路線總距離（公尺）與累計爬升（公尺） */
export function computeEncodedTrackMetrics(coordinates: readonly TrackCoordinate[]): {
  distanceMeters: number;
  elevationGainMeters: number | null;
} {
  let distanceMeters = 0;
  let elevationGain = 0;
  let hasElevation = false;

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  for (let i = 1; i < coordinates.length; i += 1) {
    const prev = coordinates[i - 1];
    const curr = coordinates[i];
    const dLat = toRad(curr[1] - prev[1]);
    const dLng = toRad(curr[0] - prev[0]);
    const lat1 = toRad(prev[1]);
    const lat2 = toRad(curr[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    distanceMeters += 2 * 6371000 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));

    if (prev[2] !== undefined && curr[2] !== undefined) {
      hasElevation = true;
      const diff = curr[2] - prev[2];
      if (diff > 0) elevationGain += diff;
    }
  }

  return {
    distanceMeters: Math.round(distanceMeters),
    elevationGainMeters: hasElevation ? Math.round(elevationGain) : null,
  };
}
