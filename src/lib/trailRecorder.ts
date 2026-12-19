import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type TrailRecorderState = 'idle' | 'recording' | 'paused';

export interface TrailPoint {
  lng: number;
  lat: number;
  alt?: number;
  accuracy?: number;
  speed?: number;
  stationary?: boolean;
  timestamp: number;
}

export interface TrailRecordingStatus {
  state: TrailRecorderState;
  sessionId: string;
  name: string;
  startedAt: number;
  elapsedMs: number;
  movingMs?: number;
  distanceMeters: number;
  elevationGainMeters: number;
  pointCount: number;
  accuracy?: number;
  hasForegroundLocation?: boolean;
  hasBackgroundLocation?: boolean;
  hasNotificationPermission?: boolean;
  ignoringBatteryOptimizations?: boolean;
}

export interface TrailRecordingSession extends TrailRecordingStatus {
  points: TrailPoint[];
}

export interface TrailPermissionStatus {
  hasForegroundLocation: boolean;
  hasBackgroundLocation: boolean;
  hasNotificationPermission: boolean;
  ignoringBatteryOptimizations: boolean;
}

export interface TrailRecorderPluginInterface {
  checkStatus(): Promise<TrailRecordingStatus>;
  ensurePermissions(): Promise<TrailPermissionStatus>;
  requestBackgroundLocation(): Promise<TrailPermissionStatus>;
  start(options?: { sessionId?: string; name?: string }): Promise<{
    started: boolean;
    sessionId: string;
    hasBackgroundLocation: boolean;
  }>;
  pause(): Promise<TrailRecordingStatus>;
  resume(): Promise<TrailRecordingStatus>;
  stop(): Promise<TrailRecordingSession>;
  getSession(): Promise<TrailRecordingSession>;
  clearSession(): Promise<void>;
  openBatteryOptimizationSettings(): Promise<void>;
  openAppSettings(): Promise<void>;
  addListener(
    eventName: 'point',
    listenerFunc: (event: { point: TrailPoint; status: TrailRecordingStatus }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'statusChange',
    listenerFunc: (status: TrailRecordingStatus) => void,
  ): Promise<PluginListenerHandle>;
}

/**
 * 判斷目前是否執行於 Capacitor 原生 App（APK）環境。
 */
export function isNativeTrailRecorderAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('TrailRecorder');
}

export const TrailRecorder = registerPlugin<TrailRecorderPluginInterface>('TrailRecorder');
