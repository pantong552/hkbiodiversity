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
  const webLastRecordedAtRef = useRef(0);
  const webMovingMsRef = useRef(0);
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

  // 前景每秒更新經過時間顯示；Web 模式下若原地靜止超過 2.8s 則自動補記停留點（Heartbeat）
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
          if (anchor && webLastRecordedAtRef.current > 0 && (now - webLastRecordedAtRef.current) >= 2800) {
            webLastRecordedAtRef.current = now;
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
        const timestamp = position.timestamp || Date.now();

        setSnapshot((prev) => {
          if (prev.state !== 'recording') return prev;
          const anchor = webAnchorRef.current;
          const maxAccuracy = anchor ? 35 : 60;
          if (accuracy > maxAccuracy) {
            return { ...prev, accuracy: Math.round(accuracy * 10) / 10 };
          }

          let addedDistance = 0;
          let addedElevGain = 0;
          let stationary = false;
          let writeLat = lat;
          let writeLng = lng;
          let writeAlt = alt;
          let speedMps = position.coords.speed !== null && position.coords.speed >= 0
            ? position.coords.speed
            : 0;

          if (anchor) {
            const seg = haversineMeters(anchor.lat, anchor.lng, lat, lng);
            const dtMs = timestamp - anchor.time;
            if (dtMs > 0 && dtMs < 60_000 && seg / (dtMs / 1000) > 15) {
              return { ...prev, accuracy: Math.round(accuracy * 10) / 10 };
            }
            if (seg < 3) {
              // 原地不動：仍定時寫入停留點，但不虛增距離
              if (webLastRecordedAtRef.current > 0 && (timestamp - webLastRecordedAtRef.current) < 900) {
                return { ...prev, accuracy: Math.round(accuracy * 10) / 10 };
              }
              stationary = true;
              writeLat = anchor.lat;
              writeLng = anchor.lng;
              writeAlt = webLastAltRef.current ?? alt;
              speedMps = 0;
            } else {
              addedDistance = seg;
              if (dtMs > 0 && dtMs < 60_000) {
                const calcSpeed = seg / (dtMs / 1000);
                if (position.coords.speed === null || position.coords.speed < 0) {
                  speedMps = calcSpeed;
                }
                if (calcSpeed >= 0.35) {
                  webMovingMsRef.current += dtMs;
                }
              }
              webAnchorRef.current = { lat, lng, time: timestamp };
              if (alt !== undefined) {
                if (webLastAltRef.current !== null) {
                  const diff = alt - webLastAltRef.current;
                  if (diff >= 2) {
                    addedElevGain = diff;
                    webLastAltRef.current = alt;
                  } else if (diff <= -2) {
                    webLastAltRef.current = alt;
                  }
                } else {
                  webLastAltRef.current = alt;
                }
              }
            }
          } else {
            webAnchorRef.current = { lat, lng, time: timestamp };
            if (alt !== undefined) webLastAltRef.current = alt;
          }

          webLastRecordedAtRef.current = timestamp;

          const nextPoint: TrailPoint = {
            lng: writeLng,
            lat: writeLat,
            alt: writeAlt,
            accuracy: Math.round(accuracy * 10) / 10,
            speed: Math.round(speedMps * 100) / 100,
            stationary,
            timestamp,
          };

          return {
            ...prev,
            accuracy: nextPoint.accuracy ?? null,
            movingMs: webMovingMsRef.current,
            distanceMeters: prev.distanceMeters + addedDistance,
            elevationGainMeters: prev.elevationGainMeters + addedElevGain,
            points: [...prev.points, nextPoint],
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
    webLastRecordedAtRef.current = 0;
    webMovingMsRef.current = 0;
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
    webLastRecordedAtRef.current = 0;
    webMovingMsRef.current = 0;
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
