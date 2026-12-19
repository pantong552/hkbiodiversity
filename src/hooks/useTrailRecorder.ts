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

  // 前景每秒更新經過時間顯示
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
          return {
            ...prev,
            elapsedMs: Math.max(0, Date.now() - webStartedAtRef.current - webTotalPausedMsRef.current),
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
          const last = prev.points[prev.points.length - 1];
          const maxAccuracy = last ? 30 : 50;
          if (accuracy > maxAccuracy) {
            return { ...prev, accuracy: Math.round(accuracy * 10) / 10 };
          }

          let addedDistance = 0;
          let addedElevGain = 0;
          if (last) {
            const seg = haversineMeters(last.lat, last.lng, lat, lng);
            if (seg < 3) {
              return { ...prev, accuracy: Math.round(accuracy * 10) / 10 };
            }
            const dtMs = timestamp - last.timestamp;
            if (dtMs > 0 && dtMs < 60_000 && seg / (dtMs / 1000) > 15) {
              return { ...prev, accuracy: Math.round(accuracy * 10) / 10 };
            }
            addedDistance = seg;
          }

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

          const nextPoint: TrailPoint = {
            lng,
            lat,
            alt,
            accuracy: Math.round(accuracy * 10) / 10,
            timestamp,
          };

          return {
            ...prev,
            accuracy: nextPoint.accuracy ?? null,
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

  const stopRecording = useCallback(async (): Promise<{
    name: string;
    points: TrailPoint[];
    startedAt: number;
  }> => {
    if (isNativeRef.current) {
      const session = await TrailRecorder.stop();
      await TrailRecorder.clearSession();
      const result = {
        name: session.name || buildDefaultTrackName(language),
        points: Array.isArray(session.points) ? session.points : [],
        startedAt: session.startedAt || Date.now(),
      };
      setSnapshot((prev) => ({
        ...INITIAL_SNAPSHOT,
        isNative: true,
        hasBackgroundLocation: prev.hasBackgroundLocation,
        ignoringBatteryOptimizations: prev.ignoringBatteryOptimizations,
      }));
      return result;
    }

    stopWebWatcher();
    const result = {
      name: snapshot.name || buildDefaultTrackName(language),
      points: snapshot.points,
      startedAt: webStartedAtRef.current || Date.now(),
    };
    webStartedAtRef.current = 0;
    webPausedAtRef.current = 0;
    webTotalPausedMsRef.current = 0;
    webLastAltRef.current = null;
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
