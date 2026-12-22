import { Capacitor, registerPlugin } from '@capacitor/core';

/** 預設離線授權有效期：1 天（24 小時） */
export const DEFAULT_OFFLINE_LEASE_TTL_MS = 24 * 60 * 60 * 1000;

/** 允許的系統時間往回誤差上限（5 分鐘，避免 NTP 微調誤判） */
const CLOCK_ROLLBACK_TOLERANCE_MS = 5 * 60 * 1000;

const STORAGE_KEY = 'hkbc-offline-lease-v1';
const CLOCK_STORAGE_KEY = 'hkbc-offline-clock-v1';

export interface OfflineLeasePayload {
  userId: string;
  email: string | null;
  username: string | null;
  avatarUrl: string | null;
  role: string;
  status: 'active';
  mapCloudSyncEnabled?: boolean;
  issuedAt: number;
  expiresAt: number;
  ttlMs: number;
}

export interface StoredOfflineLease {
  lease: OfflineLeasePayload;
  signature: string;
  /** 取得憑證當下的 Android 開機單調時鐘毫秒數（僅原生環境） */
  issuedElapsedRealtimeMs?: number;
  /** 取得憑證當下的裝置牆上時鐘毫秒數 */
  issuedDeviceWallClockMs: number;
}

export type OfflineLeaseStatus = 'valid' | 'expired' | 'tampered' | 'none';

export interface OfflineLeaseCheckResult {
  status: OfflineLeaseStatus;
  lease: OfflineLeasePayload | null;
  remainingMs: number;
}

interface OfflineLeaseNativePlugin {
  saveLease(options: {
    leaseJson: string;
    wallClockMs: number;
  }): Promise<{ saved: boolean; elapsedRealtimeMs: number }>;
  getLease(): Promise<{
    leaseJson: string | null;
    issuedElapsedRealtimeMs: number;
    maxSeenWallClockMs: number;
    currentWallClockMs: number;
    currentElapsedRealtimeMs: number;
  }>;
  clearLease(): Promise<{ cleared: boolean }>;
  recordClock(options: {
    wallClockMs: number;
  }): Promise<{
    maxSeenWallClockMs: number;
    currentElapsedRealtimeMs: number;
  }>;
}

const OfflineLeaseNative = registerPlugin<OfflineLeaseNativePlugin>('OfflineLease');

interface StoredClockState {
  maxSeenWallClockMs: number;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function isNativeAndroid(): boolean {
  return isBrowser() && Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

function readLocalClockState(): StoredClockState {
  if (!isBrowser()) return { maxSeenWallClockMs: 0 };
  try {
    const raw = window.localStorage.getItem(CLOCK_STORAGE_KEY);
    if (!raw) return { maxSeenWallClockMs: 0 };
    const parsed = JSON.parse(raw) as Partial<StoredClockState>;
    return {
      maxSeenWallClockMs:
        typeof parsed.maxSeenWallClockMs === 'number' && Number.isFinite(parsed.maxSeenWallClockMs)
          ? parsed.maxSeenWallClockMs
          : 0,
    };
  } catch {
    return { maxSeenWallClockMs: 0 };
  }
}

function writeLocalClockState(wallClockMs: number): number {
  if (!isBrowser()) return wallClockMs;
  const prev = readLocalClockState().maxSeenWallClockMs;
  const next = Math.max(prev, wallClockMs);
  try {
    window.localStorage.setItem(CLOCK_STORAGE_KEY, JSON.stringify({ maxSeenWallClockMs: next }));
  } catch {
    // 忽略儲存配額錯誤
  }
  return next;
}

/**
 * 儲存伺服器核發的離線授權憑證（同時寫入 localStorage 與 Android 原生 SharedPreferences）。
 */
export async function saveOfflineLease(
  lease: OfflineLeasePayload,
  signature: string,
): Promise<void> {
  if (!isBrowser()) return;
  const nowDevice = Date.now();
  const record: StoredOfflineLease = {
    lease,
    signature,
    issuedDeviceWallClockMs: nowDevice,
  };

  if (isNativeAndroid()) {
    try {
      const saved = await OfflineLeaseNative.saveLease({
        leaseJson: JSON.stringify(record),
        wallClockMs: Math.max(nowDevice, lease.issuedAt),
      });
      if (typeof saved.elapsedRealtimeMs === 'number' && saved.elapsedRealtimeMs > 0) {
        record.issuedElapsedRealtimeMs = saved.elapsedRealtimeMs;
      }
    } catch (err) {
      console.warn('Failed to save native offline lease:', err);
    }
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch (err) {
    console.warn('Failed to save offline lease to localStorage:', err);
  }
  writeLocalClockState(Math.max(nowDevice, lease.issuedAt));
}

/**
 * 清除本機與 Android 原生層的離線授權憑證。
 */
export async function clearOfflineLease(): Promise<void> {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 忽略清除錯誤
  }
  if (isNativeAndroid()) {
    try {
      await OfflineLeaseNative.clearLease();
    } catch {
      // 忽略清除錯誤
    }
  }
}

/**
 * 讀取並驗證本機離線授權憑證是否在 1 天有效期內，且未偵測到系統時間被往回調。
 */
export async function checkOfflineLease(): Promise<OfflineLeaseCheckResult> {
  if (!isBrowser()) {
    return { status: 'none', lease: null, remainingMs: 0 };
  }

  let record: StoredOfflineLease | null = null;
  let currentWallClockMs = Date.now();
  let maxSeenWallClockMs = readLocalClockState().maxSeenWallClockMs;
  let currentElapsedRealtimeMs = 0;
  let issuedElapsedRealtimeMs = 0;

  if (isNativeAndroid()) {
    try {
      const nativeData = await OfflineLeaseNative.getLease();
      if (nativeData.leaseJson) {
        record = JSON.parse(nativeData.leaseJson) as StoredOfflineLease;
      }
      if (typeof nativeData.currentWallClockMs === 'number' && nativeData.currentWallClockMs > 0) {
        currentWallClockMs = nativeData.currentWallClockMs;
      }
      if (typeof nativeData.maxSeenWallClockMs === 'number' && nativeData.maxSeenWallClockMs > maxSeenWallClockMs) {
        maxSeenWallClockMs = nativeData.maxSeenWallClockMs;
      }
      currentElapsedRealtimeMs = nativeData.currentElapsedRealtimeMs || 0;
      issuedElapsedRealtimeMs = nativeData.issuedElapsedRealtimeMs || 0;
    } catch (err) {
      console.warn('Failed to read native offline lease:', err);
    }
  }

  if (!record) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        record = JSON.parse(raw) as StoredOfflineLease;
      }
    } catch {
      record = null;
    }
  }

  if (!record || !record.lease || !record.signature) {
    return { status: 'none', lease: null, remainingMs: 0 };
  }

  const { lease } = record;
  if (
    lease.status !== 'active'
    || typeof lease.issuedAt !== 'number'
    || typeof lease.expiresAt !== 'number'
    || !lease.userId
  ) {
    return { status: 'tampered', lease: null, remainingMs: 0 };
  }

  // 防篡改檢查 1：偵測系統牆上時間是否被往回調
  if (maxSeenWallClockMs > 0 && currentWallClockMs + CLOCK_ROLLBACK_TOLERANCE_MS < maxSeenWallClockMs) {
    return { status: 'tampered', lease, remainingMs: 0 };
  }
  if (currentWallClockMs + CLOCK_ROLLBACK_TOLERANCE_MS < lease.issuedAt) {
    return { status: 'tampered', lease, remainingMs: 0 };
  }

  // 記錄目前見過的最大牆上時間
  writeLocalClockState(currentWallClockMs);
  if (isNativeAndroid()) {
    void OfflineLeaseNative.recordClock({ wallClockMs: currentWallClockMs }).catch(() => {});
  }

  // 防篡改檢查 2：若手機未重開機（elapsedRealtime 單調遞增），使用單調時鐘計算實際經過時間
  const effectiveElapsedFromBoot =
    issuedElapsedRealtimeMs > 0 && currentElapsedRealtimeMs >= issuedElapsedRealtimeMs
      ? currentElapsedRealtimeMs - issuedElapsedRealtimeMs
      : null;

  const remainingByWallClock = lease.expiresAt - currentWallClockMs;
  const remainingByMonotonic =
    effectiveElapsedFromBoot !== null
      ? (lease.expiresAt - lease.issuedAt) - effectiveElapsedFromBoot
      : null;

  const remainingMs =
    remainingByMonotonic !== null
      ? Math.min(remainingByWallClock, remainingByMonotonic)
      : remainingByWallClock;

  if (remainingMs <= 0) {
    return { status: 'expired', lease, remainingMs: 0 };
  }

  return { status: 'valid', lease, remainingMs };
}

/**
 * 向伺服器申請或續期離線授權憑證（Online 時呼叫）。
 * 僅在伺服器明確回傳 403（帳號封鎖／未啟用）時回傳 revoked: true 並清除本機憑證，
 * 避免因短暫 cookie/token 同步延遲造成誤登出。
 */
export async function requestOfflineLeaseFromServer(accessToken?: string): Promise<{
  ok: boolean;
  revoked?: boolean;
  lease?: OfflineLeasePayload;
  signature?: string;
  error?: string;
}> {
  try {
    const headers: Record<string, string> = {};
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const response = await fetch('/api/auth/offline-lease', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers,
    });

    if (response.status === 403) {
      await clearOfflineLease();
      return { ok: false, revoked: true, error: `HTTP ${response.status}` };
    }

    if (!response.ok) {
      return { ok: false, error: `HTTP ${response.status}` };
    }

    const data = (await response.json()) as {
      lease?: OfflineLeasePayload;
      signature?: string;
    };

    if (!data.lease || !data.signature) {
      return { ok: false, error: 'Invalid lease response' };
    }

    await saveOfflineLease(data.lease, data.signature);
    return { ok: true, lease: data.lease, signature: data.signature };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}
