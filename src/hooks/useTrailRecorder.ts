'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import {
  isNativeTrailRecorderAvailable,
  TrailRecorder,
  type TrailPoint,
  type TrailRecorderState,
  type TrailRecordingStatus,
} from '@/lib/trailRecorder';

export interface TrailRecorderSnapshot {
  isNative: boolean;
  state: TrailRecorderState;
  sessionId: string | null;
  name: string;
  elapsedMs: number;
  movingMs: number;
  distanceMeters: number;
  elevationGainMeters: number;
  points: TrailPoint[];
  accuracy: number | null;
  hasBackgroundLocation: boolean;
  ignoringBatteryOptimizations: boolean;
  error: string | null;
}

const INITIAL_SNAPSHOT: TrailRecorderSnapshot = {
  isNative: false,
  state: 'idle',
  sessionId: null,
  name: '',
  elapsedMs: 0,
  movingMs: 0,
  distanceMeters: 0,
  elevationGainMeters: 0,
  points: [],
  accuracy: null,
  hasBackgroundLocation: true,
  ignoringBatteryOptimizations: true,
  error: null,
};

const SUSPECT_SPEED_MPS = 15; // > 54 km/h 進入待確認緩衝
const MAX_CONFIRMED_SEGMENT_SPEED_MPS = 100; // 兩連續點之間最高合理速度（360 km/h）
const PENDING_MAX_AGE_MS = 20_000;
const MIN_DIRECTION_COS = -0.2; // 防止折返超過約 101° 的放射狀跳點被確認

// Smart Recording 均衡版門檻（與 Android 原生 TrailRecordingStore 保持一致）
const STATIONARY_HEARTBEAT_GAP_MS = 30_000;
const SMART_MIN_DISTANCE_M = 10;
const SMART_MIN_TURN_DISTANCE_M = 4;
const SMART_MIN_HEADING_CHANGE_DEG = 20;
const SMART_MIN_ELEVATION_CHANGE_M = 5;
const SMART_MAX_TIME_GAP_MS = 15_000;

function bearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const rLat1 = toRad(lat1);
  const rLat2 = toRad(lat2);
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(rLat2);
  const x = Math.cos(rLat1) * Math.sin(rLat2) - Math.sin(rLat1) * Math.cos(rLat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function headingDiffDeg(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

interface PendingWebCandidate {
  lat: number;
  lng: number;
  alt: number | undefined;
  accuracy: number;
  speedMps: number;
  timestamp: number;
}

/**
 * 計算 A->B 與 B->C 兩段向量的夾角餘弦值，用於偵測放射狀折返雜訊。
 */
function directionCosine(
  latA: number,
  lngA: number,
  latB: number,
  lngB: number,
  latC: number,
  lngC: number,
): number {
  const cosLat = Math.cos((latB * Math.PI) / 180);
  const abX = (lngB - lngA) * cosLat;
  const abY = latB - latA;
  const bcX = (lngC - lngB) * cosLat;
  const bcY = latC - latB;
  const lenAB = Math.hypot(abX, abY);
  const lenBC = Math.hypot(bcX, bcY);
  if (lenAB < 1e-9 || lenBC < 1e-9) return 1;
  return (abX * bcX + abY * bcY) / (lenAB * lenBC);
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

function buildDefaultTrackName(language: 'zh' | 'en'): string {
  const now = new Date();
  const datePart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const timePart = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return language === 'zh' ? `步行記錄 ${datePart} ${timePart}` : `Hike ${datePart} ${timePart}`;
}

export function trailPointsToCoordinates(
  points: TrailPoint[],
): ([number, number] | [number, number, number])[] {
  return points.map((pt) => (pt.alt !== undefined ? [pt.lng, pt.lat, pt.alt] : [pt.lng, pt.lat]));
}

/**
 * 跨平台步行路線記錄 Hook：
 * - APK 內自動使用原生 Android Foreground Service + FusedLocationProviderClient（支援關螢幕背景記錄與防殺進程緩衝）
 * - 一般瀏覽器環境自動回退為 navigator.geolocation.watchPosition（支援相同濾波邏輯）
 */
export function useTrailRecorder(language: 'zh' | 'en') {
  const [snapshot, setSnapshot] = useState<TrailRecorderSnapshot>(INITIAL_SNAPSHOT);
  const isNativeRef = useRef(false);
  const webWatchIdRef = useRef<number | null>(null);
  const webStartedAtRef = useRef(0);
  const webPausedAtRef = useRef(0);
  const webTotalPausedMsRef = useRef(0);
  const webLastAltRef = useRef<number | null>(null);
  const webAnchorRef = useRef<{ lat: number; lng: number; time: number } | null>(null);
  const webPendingRef = useRef<PendingWebCandidate | null>(null);
  const webLastRecordedAtRef = useRef(0);
  const webMovingMsRef = useRef(0);
  const webIsStationaryRef = useRef(false);
  const webLastWrittenRef = useRef<{ lat: number; lng: number; alt: number | undefined } | null>(null);
  const webPrevBearingRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  const syncFromNativeSession = useCallback(async () => {
    if (!isNativeRef.current) return;
    try {
      const [status, session] = await Promise.all([
        TrailRecorder.checkStatus(),
        TrailRecorder.getSession(),
      ]);
      setSnapshot((prev) => ({
        ...prev,
        isNative: true,
        state: session.state,
        sessionId: session.sessionId || null,
        name: session.name || '',
        elapsedMs: session.elapsedMs || 0,
        movingMs: session.movingMs || 0,
        distanceMeters: session.distanceMeters || 0,
        elevationGainMeters: session.elevationGainMeters || 0,
        points: Array.isArray(session.points) ? session.points : [],
        accuracy: session.accuracy ?? null,
        hasBackgroundLocation: status.hasBackgroundLocation ?? prev.hasBackgroundLocation,
        ignoringBatteryOptimizations: status.ignoringBatteryOptimizations ?? prev.ignoringBatteryOptimizations,
        error: null,
      }));
    } catch (err) {
      setSnapshot((prev) => ({
        ...prev,
        error: err instanceof Error ? err.message : '無法同步背景定位狀態',
      }));
    }
  }, []);

  // 初始化與監聽原生事件
  useEffect(() => {
    const isNative = isNativeTrailRecorderAvailable();
    isNativeRef.current = isNative;
    setSnapshot((prev) => ({ ...prev, isNative }));

    if (!isNative) return;

    void syncFromNativeSession();

    const listenersPromise = Promise.all([
      TrailRecorder.addListener('point', ({ point, status }) => {
        setSnapshot((prev) => {
          const alreadyExists = prev.points.some(
            (p) => p.timestamp === point.timestamp && p.lat === point.lat && p.lng === point.lng,
          );
          return {
            ...prev,
            state: status.state,
            sessionId: status.sessionId || prev.sessionId,
            name: status.name || prev.name,
            elapsedMs: status.elapsedMs,
            movingMs: status.movingMs ?? prev.movingMs,
            distanceMeters: status.distanceMeters,
            elevationGainMeters: status.elevationGainMeters,
            accuracy: status.accuracy ?? point.accuracy ?? prev.accuracy,
            points: alreadyExists ? prev.points : [...prev.points, point],
          };
        });
      }),
      TrailRecorder.addListener('statusChange', (status: TrailRecordingStatus) => {
        setSnapshot((prev) => ({
          ...prev,
          state: status.state,
          sessionId: status.sessionId || prev.sessionId,
          name: status.name || prev.name,
          elapsedMs: status.elapsedMs,
          movingMs: status.movingMs ?? prev.movingMs,
          distanceMeters: status.distanceMeters,
          elevationGainMeters: status.elevationGainMeters,
          accuracy: status.accuracy ?? prev.accuracy,
        }));
      }),
      CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          void syncFromNativeSession();
        }
      }),
    ]);

    return () => {
      void listenersPromise.then((handles) => {
        handles.forEach((h) => void h.remove());
      });
    };
  }, [syncFromNativeSession]);

  // 前景每秒更新經過時間顯示；Web 模式下若原地靜止超過 30s 則自動補記低頻停留點（Heartbeat）
  useEffect(() => {
    if (snapshot.state !== 'recording') {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    timerRef.current = window.setInterval(() => {
      setSnapshot((prev) => {
        if (prev.state !== 'recording') return prev;
        if (!isNativeRef.current && webStartedAtRef.current > 0) {
          const now = Date.now();
          let nextPoints = prev.points;
          const anchor = webAnchorRef.current;
          if (
            anchor
            && !webPendingRef.current
            && webLastRecordedAtRef.current > 0
            && (now - webLastRecordedAtRef.current) >= STATIONARY_HEARTBEAT_GAP_MS
          ) {
            webLastRecordedAtRef.current = now;
            webIsStationaryRef.current = true;
            nextPoints = [
              ...prev.points,
              {
                lng: anchor.lng,
                lat: anchor.lat,
                alt: webLastAltRef.current ?? undefined,
                accuracy: prev.accuracy ?? undefined,
                speed: 0,
                stationary: true,
                timestamp: now,
              },
            ];
          }
          return {
            ...prev,
            points: nextPoints,
            elapsedMs: Math.max(0, now - webStartedAtRef.current - webTotalPausedMsRef.current),
            movingMs: webMovingMsRef.current,
          };
        }
        return { ...prev, elapsedMs: prev.elapsedMs + 1000 };
      });
    }, 1000);

    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [snapshot.state]);

  const stopWebWatcher = useCallback(() => {
    if (webWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(webWatchIdRef.current);
      webWatchIdRef.current = null;
    }
  }, []);

  const startWebWatcher = useCallback(() => {
    if (typeof window === 'undefined' || !window.isSecureContext || !('geolocation' in navigator)) {
      setSnapshot((prev) => ({
        ...prev,
        error: language === 'zh' ? '此瀏覽器環境不支援定位服務' : 'Geolocation is not supported in this browser',
      }));
      return false;
    }

    stopWebWatcher();
    webWatchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const accuracy = position.coords.accuracy ?? 999;
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        const alt = position.coords.altitude !== null ? Math.round(position.coords.altitude * 10) / 10 : undefined;
        const rawTimestamp = position.timestamp || Date.now();
        const reportedSpeedMps = position.coords.speed !== null && position.coords.speed >= 0
          ? position.coords.speed
          : -1;

        setSnapshot((prev) => {
          if (prev.state !== 'recording') return prev;
          const maxAccuracy = 80;
          if (accuracy > maxAccuracy) {
            return { ...prev, accuracy: Math.round(accuracy * 10) / 10 };
          }

          // 丟棄明顯早於已寫入最新紀錄的延遲舊封包，避免軌跡倒退與 dt=0
          if (webLastRecordedAtRef.current > 0 && rawTimestamp < webLastRecordedAtRef.current - 1_000) {
            return { ...prev, accuracy: Math.round(accuracy * 10) / 10 };
          }
          const timestamp = webLastRecordedAtRef.current > 0
            ? Math.max(rawTimestamp, webLastRecordedAtRef.current)
            : rawTimestamp;

          if (webPendingRef.current && (timestamp - webPendingRef.current.timestamp) > PENDING_MAX_AGE_MS) {
            webPendingRef.current = null;
          }

          const anchor = webAnchorRef.current;

          const applyMovingPoint = (
            acc: {
              points: TrailPoint[];
              distance: number;
              elevGain: number;
            },
            ptLat: number,
            ptLng: number,
            ptAlt: number | undefined,
            ptAccuracy: number,
            ptReportedSpeed: number,
            ptTimestamp: number,
            forceWrite: boolean,
          ) => {
            const curAnchor = webAnchorRef.current;
            const wasStationary = webIsStationaryRef.current;
            let seg = 0;
            let dtMs = 0;
            let speedMps = ptReportedSpeed >= 0 ? ptReportedSpeed : 0;

            if (curAnchor) {
              seg = haversineMeters(curAnchor.lat, curAnchor.lng, ptLat, ptLng);
              dtMs = ptTimestamp - curAnchor.time;
              acc.distance += seg;
              if (dtMs > 0 && dtMs < 60_000) {
                const calcSpeed = seg / (dtMs / 1000);
                if (ptReportedSpeed < 0) speedMps = calcSpeed;
                if (calcSpeed >= 0.35) {
                  webMovingMsRef.current += dtMs;
                }
              }
              if (ptAlt !== undefined) {
                if (webLastAltRef.current !== null) {
                  const diff = ptAlt - webLastAltRef.current;
                  if (diff >= 2) {
                    acc.elevGain += diff;
                    webLastAltRef.current = ptAlt;
                  } else if (diff <= -2) {
                    webLastAltRef.current = ptAlt;
                  }
                } else {
                  webLastAltRef.current = ptAlt;
                }
              }
            } else if (ptAlt !== undefined) {
              webLastAltRef.current = ptAlt;
            }

            // 剛離開靜止狀態，先補寫 1 筆停留結束點，並保留至少 1 秒間距避免量化後同秒 (dt=0) 或錯序折返
            // 高速確認批次寫入 (forceWrite) 時不補寫舊錨點 endStay，避免產生 A -> B -> A -> C 折返
            if (curAnchor && !forceWrite && wasStationary && webLastRecordedAtRef.current > 0
              && (ptTimestamp - webLastRecordedAtRef.current) >= 3_000) {
              const endStayTs = Math.max(webLastRecordedAtRef.current + 1_000, ptTimestamp - 1_000);
              if (endStayTs > webLastRecordedAtRef.current && endStayTs < ptTimestamp) {
                acc.points.push({
                  lng: curAnchor.lng,
                  lat: curAnchor.lat,
                  alt: webLastAltRef.current ?? undefined,
                  accuracy: Math.round(ptAccuracy * 10) / 10,
                  speed: 0,
                  stationary: true,
                  timestamp: endStayTs,
                });
                webLastRecordedAtRef.current = endStayTs;
              }
            }

            webAnchorRef.current = { lat: ptLat, lng: ptLng, time: ptTimestamp };

            const lastWritten = webLastWrittenRef.current;
            let shouldWrite = forceWrite || !curAnchor || !lastWritten || wasStationary;
            let nextBearing: number | null = webPrevBearingRef.current;

            if (lastWritten) {
              const distFromWritten = haversineMeters(lastWritten.lat, lastWritten.lng, ptLat, ptLng);
              const currentBearing = distFromWritten >= 1
                ? bearingDeg(lastWritten.lat, lastWritten.lng, ptLat, ptLng)
                : webPrevBearingRef.current;
              if (!shouldWrite) {
                const distTrigger = distFromWritten >= SMART_MIN_DISTANCE_M;
                const turnTrigger = distFromWritten >= SMART_MIN_TURN_DISTANCE_M
                  && webPrevBearingRef.current !== null
                  && currentBearing !== null
                  && headingDiffDeg(webPrevBearingRef.current, currentBearing) >= SMART_MIN_HEADING_CHANGE_DEG;
                const elevTrigger = ptAlt !== undefined && lastWritten.alt !== undefined
                  && Math.abs(ptAlt - lastWritten.alt) >= SMART_MIN_ELEVATION_CHANGE_M;
                const timeTrigger = webLastRecordedAtRef.current > 0
                  && (ptTimestamp - webLastRecordedAtRef.current) >= SMART_MAX_TIME_GAP_MS;
                shouldWrite = distTrigger || turnTrigger || elevTrigger || timeTrigger;
              }
              if (shouldWrite && distFromWritten >= 1 && currentBearing !== null) {
                nextBearing = currentBearing;
              }
            }

            if (!shouldWrite) {
              return null;
            }

            webLastRecordedAtRef.current = ptTimestamp;
            webIsStationaryRef.current = false;
            webLastWrittenRef.current = { lat: ptLat, lng: ptLng, alt: ptAlt };
            webPrevBearingRef.current = nextBearing;

            const nextPoint: TrailPoint = {
              lng: ptLng,
              lat: ptLat,
              alt: ptAlt,
              accuracy: Math.round(ptAccuracy * 10) / 10,
              speed: Math.round(Math.max(0, speedMps) * 100) / 100,
              stationary: false,
              timestamp: ptTimestamp,
            };
            acc.points.push(nextPoint);
            return nextPoint;
          };

          if (anchor) {
            const seg = haversineMeters(anchor.lat, anchor.lng, lat, lng);
            const dtMs = timestamp - anchor.time;
            const calcSpeed = (dtMs > 0 && dtMs < 60_000) ? (seg / (dtMs / 1000)) : 0;

            // 1. 動態「位移 vs. 精度」比值：沒有可靠移動速度佐證且位移仍落在誤差圈內，視為原地飄移
            const stationaryRadius = Math.max(3, Math.min(25, accuracy * 0.8));
            const isStationaryDrift = seg < 3
              || (reportedSpeedMps < 1.5 && seg < stationaryRadius);

            if (isStationaryDrift) {
              webPendingRef.current = null;
              // 剛進入靜止立即記 1 點；持續靜止每 30 秒才記 1 筆心跳點
              if (
                webIsStationaryRef.current
                && webLastRecordedAtRef.current > 0
                && (timestamp - webLastRecordedAtRef.current) < STATIONARY_HEARTBEAT_GAP_MS
              ) {
                return { ...prev, accuracy: Math.round(accuracy * 10) / 10 };
              }
              webLastRecordedAtRef.current = timestamp;
              webIsStationaryRef.current = true;
              const nextPoint: TrailPoint = {
                lng: anchor.lng,
                lat: anchor.lat,
                alt: webLastAltRef.current ?? alt,
                accuracy: Math.round(accuracy * 10) / 10,
                speed: 0,
                stationary: true,
                timestamp,
              };
              webLastWrittenRef.current = { lat: anchor.lat, lng: anchor.lng, alt: nextPoint.alt };
              return {
                ...prev,
                accuracy: nextPoint.accuracy ?? null,
                points: [...prev.points, nextPoint],
                error: null,
              };
            }

            // 2. 判定是否為疑似大跳點（高速移動或缺乏原生速度佐證的長距離位移）
            const isSuspectJump = (dtMs > 0 && dtMs < 60_000 && calcSpeed > SUSPECT_SPEED_MPS)
              || (seg > Math.max(80, accuracy * 2.5) && reportedSpeedMps < 3);

            if (isSuspectJump) {
              const prevCand = webPendingRef.current;
              if (!prevCand) {
                webPendingRef.current = {
                  lat,
                  lng,
                  alt,
                  accuracy,
                  speedMps: reportedSpeedMps >= 0 ? reportedSpeedMps : calcSpeed,
                  timestamp,
                };
                return { ...prev, accuracy: Math.round(accuracy * 10) / 10 };
              }

              // 檢查 A -> B -> C 是否為原地放射狀折返／尖刺，或連續同向高速移動
              const distAB = haversineMeters(anchor.lat, anchor.lng, prevCand.lat, prevCand.lng);
              const distBC = haversineMeters(prevCand.lat, prevCand.lng, lat, lng);
              const distAC = seg;
              const dtBC = timestamp - prevCand.timestamp;
              const speedBC = (dtBC > 0 && dtBC < 60_000) ? (distBC / (dtBC / 1000)) : 0;

              const isSpikeOrBounceBack = distAC < distAB * 0.5
                || (distAB + distBC) > Math.max(1, distAC) * 3;
              const dirCos = directionCosine(anchor.lat, anchor.lng, prevCand.lat, prevCand.lng, lat, lng);
              const isConsistentForward = distBC >= 5
                && dirCos > MIN_DIRECTION_COS
                && speedBC <= MAX_CONFIRMED_SEGMENT_SPEED_MPS;

              if (isSpikeOrBounceBack || !isConsistentForward) {
                // B 判定為放射狀尖刺雜訊，捨棄 B，以 C 作為新的待確認點
                webPendingRef.current = {
                  lat,
                  lng,
                  alt,
                  accuracy,
                  speedMps: reportedSpeedMps >= 0 ? reportedSpeedMps : calcSpeed,
                  timestamp,
                };
                return { ...prev, accuracy: Math.round(accuracy * 10) / 10 };
              }

              // 確認為真實連續高速移動：一次寫入 B 與 C 並推進錨點
              webPendingRef.current = null;
              const acc = {
                points: [...prev.points],
                distance: prev.distanceMeters,
                elevGain: prev.elevationGainMeters,
              };
              applyMovingPoint(
                acc,
                prevCand.lat,
                prevCand.lng,
                prevCand.alt,
                prevCand.accuracy,
                prevCand.speedMps,
                prevCand.timestamp,
                true,
              );
              const lastPoint = applyMovingPoint(
                acc,
                lat,
                lng,
                alt,
                accuracy,
                reportedSpeedMps >= 0 ? reportedSpeedMps : speedBC,
                timestamp,
                true,
              );
              return {
                ...prev,
                accuracy: lastPoint?.accuracy ?? Math.round(accuracy * 10) / 10,
                movingMs: webMovingMsRef.current,
                distanceMeters: acc.distance,
                elevationGainMeters: acc.elevGain,
                points: acc.points,
                error: null,
              };
            }
          }

          // 一般正常移動點：清除可能過期的單點雜訊緩衝，依 Smart Recording 規則寫入並推進錨點
          webPendingRef.current = null;
          const acc = {
            points: [...prev.points],
            distance: prev.distanceMeters,
            elevGain: prev.elevationGainMeters,
          };
          const nextPoint = applyMovingPoint(acc, lat, lng, alt, accuracy, reportedSpeedMps, timestamp, false);
          return {
            ...prev,
            accuracy: nextPoint?.accuracy ?? Math.round(accuracy * 10) / 10,
            movingMs: webMovingMsRef.current,
            distanceMeters: acc.distance,
            elevationGainMeters: acc.elevGain,
            points: nextPoint ? acc.points : prev.points,
            error: null,
          };
        });
      },
      (err) => {
        setSnapshot((prev) => ({
          ...prev,
          error: err.message || (language === 'zh' ? '定位失敗' : 'Location error'),
        }));
      },
      {
        enableHighAccuracy: true,
        maximumAge: 2000,
        timeout: 15000,
      },
    );
    return true;
  }, [language, stopWebWatcher]);

  useEffect(() => () => stopWebWatcher(), [stopWebWatcher]);

  const startRecording = useCallback(async (customName?: string) => {
    const name = customName?.trim() || buildDefaultTrackName(language);
    const sessionId = `trail-${Date.now()}`;

    if (isNativeRef.current) {
      try {
        const perm = await TrailRecorder.ensurePermissions();
        if (!perm.hasForegroundLocation) {
          setSnapshot((prev) => ({
            ...prev,
            error: language === 'zh' ? '請先允許定位權限以開始記錄路線' : 'Please grant location permission to start recording',
          }));
          return false;
        }
        const started = await TrailRecorder.start({ sessionId, name });
        setSnapshot((prev) => ({
          ...prev,
          state: 'recording',
          sessionId: started.sessionId,
          name,
          elapsedMs: 0,
          distanceMeters: 0,
          elevationGainMeters: 0,
          points: [],
          hasBackgroundLocation: started.hasBackgroundLocation,
          ignoringBatteryOptimizations: perm.ignoringBatteryOptimizations,
          error: null,
        }));
        return true;
      } catch (err) {
        setSnapshot((prev) => ({
          ...prev,
          error: err instanceof Error ? err.message : (language === 'zh' ? '無法啟動背景記錄' : 'Failed to start background recording'),
        }));
        return false;
      }
    }

    webStartedAtRef.current = Date.now();
    webPausedAtRef.current = 0;
    webTotalPausedMsRef.current = 0;
    webLastAltRef.current = null;
    webAnchorRef.current = null;
    webPendingRef.current = null;
    webLastRecordedAtRef.current = 0;
    webMovingMsRef.current = 0;
    webIsStationaryRef.current = false;
    webLastWrittenRef.current = null;
    webPrevBearingRef.current = null;
    setSnapshot((prev) => ({
      ...prev,
      state: 'recording',
      sessionId,
      name,
      elapsedMs: 0,
      distanceMeters: 0,
      elevationGainMeters: 0,
      points: [],
      error: null,
    }));
    const ok = startWebWatcher();
    if (!ok) {
      setSnapshot((prev) => ({ ...prev, state: 'idle' }));
    }
    return ok;
  }, [language, startWebWatcher]);

  const pauseRecording = useCallback(async () => {
    if (isNativeRef.current) {
      const status = await TrailRecorder.pause();
      setSnapshot((prev) => ({ ...prev, state: status.state, elapsedMs: status.elapsedMs }));
      return;
    }
    webPausedAtRef.current = Date.now();
    stopWebWatcher();
    setSnapshot((prev) => ({ ...prev, state: 'paused' }));
  }, [stopWebWatcher]);

  const resumeRecording = useCallback(async () => {
    if (isNativeRef.current) {
      const status = await TrailRecorder.resume();
      setSnapshot((prev) => ({ ...prev, state: status.state, elapsedMs: status.elapsedMs }));
      return;
    }
    if (webPausedAtRef.current > 0) {
      webTotalPausedMsRef.current += Date.now() - webPausedAtRef.current;
      webPausedAtRef.current = 0;
    }
    setSnapshot((prev) => ({ ...prev, state: 'recording' }));
    startWebWatcher();
  }, [startWebWatcher]);

  const stopRecording = useCallback(async (options?: { requireMinPoints?: boolean }): Promise<{
    name: string;
    points: TrailPoint[];
    startedAt: number;
    saved: boolean;
  }> => {
    const requireMinPoints = options?.requireMinPoints ?? false;

    if (isNativeRef.current) {
      const session = await TrailRecorder.getSession();
      const nativePoints = Array.isArray(session.points) ? session.points : [];
      // 合併原生持久化點位與前端即時接收點位，避免極端情況下遺失
      const mergedMap = new Map<string, TrailPoint>();
      for (const pt of [...nativePoints, ...snapshot.points]) {
        const key = `${pt.timestamp}-${pt.lat.toFixed(6)}-${pt.lng.toFixed(6)}`;
        if (!mergedMap.has(key)) mergedMap.set(key, pt);
      }
      const mergedPoints = Array.from(mergedMap.values()).sort((a, b) => a.timestamp - b.timestamp);

      if (requireMinPoints && mergedPoints.length < 2) {
        setSnapshot((prev) => ({
          ...prev,
          points: mergedPoints,
          error: language === 'zh'
            ? `目前僅記錄到 ${mergedPoints.length} 個有效定位點，需至少 2 點（移動超過 3 公尺）才能儲存為路線。`
            : `Only ${mergedPoints.length} valid GPS point recorded. Need at least 2 points (move > 3m) to save a track.`,
        }));
        return {
          name: session.name || snapshot.name || buildDefaultTrackName(language),
          points: mergedPoints,
          startedAt: session.startedAt || Date.now(),
          saved: false,
        };
      }

      const stoppedSession = await TrailRecorder.stop();
      const finalPointsMap = new Map<string, TrailPoint>();
      for (const pt of [...mergedPoints, ...(Array.isArray(stoppedSession.points) ? stoppedSession.points : [])]) {
        const key = `${pt.timestamp}-${pt.lat.toFixed(6)}-${pt.lng.toFixed(6)}`;
        if (!finalPointsMap.has(key)) finalPointsMap.set(key, pt);
      }
      const finalPoints = Array.from(finalPointsMap.values()).sort((a, b) => a.timestamp - b.timestamp);
      await TrailRecorder.clearSession();

      const result = {
        name: stoppedSession.name || session.name || snapshot.name || buildDefaultTrackName(language),
        points: finalPoints,
        startedAt: stoppedSession.startedAt || session.startedAt || Date.now(),
        saved: true,
      };
      setSnapshot((prev) => ({
        ...INITIAL_SNAPSHOT,
        isNative: true,
        hasBackgroundLocation: prev.hasBackgroundLocation,
        ignoringBatteryOptimizations: prev.ignoringBatteryOptimizations,
      }));
      return result;
    }

    if (requireMinPoints && snapshot.points.length < 2) {
      setSnapshot((prev) => ({
        ...prev,
        error: language === 'zh'
          ? `目前僅記錄到 ${snapshot.points.length} 個有效定位點，需至少 2 點（移動超過 3 公尺）才能儲存為路線。`
          : `Only ${snapshot.points.length} valid GPS point recorded. Need at least 2 points (move > 3m) to save a track.`,
      }));
      return {
        name: snapshot.name || buildDefaultTrackName(language),
        points: snapshot.points,
        startedAt: webStartedAtRef.current || Date.now(),
        saved: false,
      };
    }

    stopWebWatcher();
    const result = {
      name: snapshot.name || buildDefaultTrackName(language),
      points: snapshot.points,
      startedAt: webStartedAtRef.current || Date.now(),
      saved: true,
    };
    webStartedAtRef.current = 0;
    webPausedAtRef.current = 0;
    webTotalPausedMsRef.current = 0;
    webLastAltRef.current = null;
    webAnchorRef.current = null;
    webPendingRef.current = null;
    webLastRecordedAtRef.current = 0;
    webMovingMsRef.current = 0;
    webIsStationaryRef.current = false;
    webLastWrittenRef.current = null;
    webPrevBearingRef.current = null;
    setSnapshot({ ...INITIAL_SNAPSHOT, isNative: false });
    return result;
  }, [language, snapshot.name, snapshot.points, stopWebWatcher]);

  const requestBackgroundPermission = useCallback(async () => {
    if (!isNativeRef.current) return;
    const perm = await TrailRecorder.requestBackgroundLocation();
    setSnapshot((prev) => ({
      ...prev,
      hasBackgroundLocation: perm.hasBackgroundLocation,
      ignoringBatteryOptimizations: perm.ignoringBatteryOptimizations,
    }));
  }, []);

  const openBatterySettings = useCallback(async () => {
    if (!isNativeRef.current) return;
    await TrailRecorder.openBatteryOptimizationSettings();
  }, []);

  return {
    snapshot,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    requestBackgroundPermission,
    openBatterySettings,
  };
}
