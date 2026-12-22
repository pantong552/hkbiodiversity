'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/utils/supabase/client';
import type { CustomWaypoint } from '@/components/map/CustomWaypointMarker';

export type WaypointSyncStatus = 'idle' | 'loading' | 'pending' | 'syncing' | 'synced' | 'error';

interface WaypointRow {
  id: string;
  user_id: string;
  name: string;
  note: string;
  longitude: number;
  latitude: number;
  color: string;
  created_at: string;
  updated_at: string;
}

const SYNC_DEBOUNCE_MS = 2500;
const FOCUS_PULL_COOLDOWN_MS = 60_000;

function isValidWaypoint(item: unknown): item is CustomWaypoint {
  return (
    typeof item === 'object'
    && item !== null
    && typeof (item as CustomWaypoint).id === 'string'
    && typeof (item as CustomWaypoint).name === 'string'
    && typeof (item as CustomWaypoint).note === 'string'
    && Array.isArray((item as CustomWaypoint).coordinates)
    && (item as CustomWaypoint).coordinates.length === 2
    && typeof (item as CustomWaypoint).coordinates[0] === 'number'
    && typeof (item as CustomWaypoint).coordinates[1] === 'number'
    && typeof (item as CustomWaypoint).color === 'string'
    && typeof (item as CustomWaypoint).createdAt === 'number'
  );
}

function getWaypointSignature(wp: CustomWaypoint): string {
  return JSON.stringify([
    wp.name,
    wp.note,
    Number(wp.coordinates[0].toFixed(6)),
    Number(wp.coordinates[1].toFixed(6)),
    wp.color,
    wp.createdAt,
  ]);
}

function rowToWaypoint(row: WaypointRow): CustomWaypoint {
  const createdMs = Date.parse(row.created_at);
  return {
    id: row.id,
    name: row.name ?? '',
    note: row.note ?? '',
    coordinates: [Number(row.longitude), Number(row.latitude)],
    color: row.color || '#059669',
    createdAt: Number.isFinite(createdMs) ? createdMs : Date.now(),
  };
}

function waypointToRow(wp: CustomWaypoint, userId: string): WaypointRow {
  const createdIso = wp.createdAt > 0
    ? new Date(wp.createdAt).toISOString()
    : new Date().toISOString();
  return {
    id: wp.id,
    user_id: userId,
    name: wp.name,
    note: wp.note,
    longitude: wp.coordinates[0],
    latitude: wp.coordinates[1],
    color: wp.color,
    created_at: createdIso,
    updated_at: new Date().toISOString(),
  };
}

interface WaypointSyncMeta {
  pendingUpsertIds: string[];
  pendingDeleteIds: string[];
  syncedIds: string[];
}

function getUserStorageKey(storageKey: string, userId: string): string {
  return `${storageKey}:${userId}`;
}

function getUserMetaStorageKey(storageKey: string, userId: string): string {
  return `${storageKey}:${userId}:meta-v1`;
}

function readLocalWaypoints(storageKey: string): CustomWaypoint[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isValidWaypoint) : [];
  } catch {
    return [];
  }
}

function readWaypointSyncMeta(metaKey: string): WaypointSyncMeta {
  try {
    const raw = window.localStorage.getItem(metaKey);
    if (!raw) return { pendingUpsertIds: [], pendingDeleteIds: [], syncedIds: [] };
    const parsed = JSON.parse(raw) as Partial<WaypointSyncMeta>;
    return {
      pendingUpsertIds: Array.isArray(parsed.pendingUpsertIds) ? parsed.pendingUpsertIds.filter((id) => typeof id === 'string') : [],
      pendingDeleteIds: Array.isArray(parsed.pendingDeleteIds) ? parsed.pendingDeleteIds.filter((id) => typeof id === 'string') : [],
      syncedIds: Array.isArray(parsed.syncedIds) ? parsed.syncedIds.filter((id) => typeof id === 'string') : [],
    };
  } catch {
    return { pendingUpsertIds: [], pendingDeleteIds: [], syncedIds: [] };
  }
}

function writeWaypointSyncMeta(metaKey: string, meta: WaypointSyncMeta): void {
  try {
    window.localStorage.setItem(metaKey, JSON.stringify(meta));
  } catch {
    // 忽略 localStorage 寫入失敗
  }
}

async function ensureActiveCloudSession(
  supabase: ReturnType<typeof createClient>,
  expectedUserId: string,
): Promise<boolean> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const isNearExpiry = Boolean(
      session?.expires_at && session.expires_at * 1000 < Date.now() + 30_000,
    );
    if (session && session.user.id === expectedUserId && !isNearExpiry) {
      return true;
    }
    const { data: refreshed } = await supabase.auth.refreshSession();
    return Boolean(refreshed.session && refreshed.session.user.id === expectedUserId);
  } catch {
    return false;
  }
}

export function useWaypointSync({
  userId,
  enabled,
  storageKey,
}: {
  userId: string | null;
  enabled: boolean;
  storageKey: string;
}) {
  const [supabase] = useState(() => createClient());
  const [waypoints, setWaypoints] = useState<CustomWaypoint[]>([]);
  const [syncStatus, setSyncStatus] = useState<WaypointSyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const hasLoadedLocalRef = useRef(false);
  const hydratedUserIdRef = useRef<string | null>(null);
  const waypointsRef = useRef<CustomWaypoint[]>([]);
  const lastSyncedMapRef = useRef<Map<string, string>>(new Map());
  const cachedSyncedIdsRef = useRef<Set<string>>(new Set());
  const pendingUpsertIdsRef = useRef<Set<string>>(new Set());
  const pendingDeleteIdsRef = useRef<Set<string>>(new Set());
  const debounceTimerRef = useRef<number | null>(null);
  const isSyncingRef = useRef(false);
  const queuedResyncRef = useRef(false);
  const lastPulledAtRef = useRef(0);

  const persistMeta = useCallback((activeUserId: string) => {
    writeWaypointSyncMeta(getUserMetaStorageKey(storageKey, activeUserId), {
      pendingUpsertIds: Array.from(pendingUpsertIdsRef.current),
      pendingDeleteIds: Array.from(pendingDeleteIdsRef.current),
      syncedIds: Array.from(cachedSyncedIdsRef.current),
    });
  }, [storageKey]);

  // 保持 ref 與最新 state 同步
  useEffect(() => {
    waypointsRef.current = waypoints;
  }, [waypoints]);

  // 1. 僅在啟用雲端同步且已登入時，掛載先從該帳號專屬 localStorage 快速還原（避免多帳號混用與舊快取復活）
  useEffect(() => {
    if (!enabled || !userId) {
      hasLoadedLocalRef.current = false;
      if (!enabled) {
        try {
          window.localStorage.removeItem(storageKey);
        } catch {
          // 忽略 localStorage 清除失敗
        }
      }
      return;
    }
    if (hasLoadedLocalRef.current) return;
    const userKey = getUserStorageKey(storageKey, userId);
    const meta = readWaypointSyncMeta(getUserMetaStorageKey(storageKey, userId));
    pendingUpsertIdsRef.current = new Set(meta.pendingUpsertIds);
    pendingDeleteIdsRef.current = new Set(meta.pendingDeleteIds);
    cachedSyncedIdsRef.current = new Set(meta.syncedIds);

    const localItems = readLocalWaypoints(userKey);
    const tombstoneSet = pendingDeleteIdsRef.current;
    const filteredLocal = localItems.filter((wp) => !tombstoneSet.has(wp.id));
    if (filteredLocal.length > 0 && waypointsRef.current.length === 0) {
      setWaypoints(filteredLocal);
      waypointsRef.current = filteredLocal;
    }
    // 遷移／清理舊版無 userId 的快取鍵，避免跨帳號污染或復活舊資料
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // 忽略清除失敗
    }
    hasLoadedLocalRef.current = true;
  }, [enabled, storageKey, userId]);

  // 2. 僅在啟用雲端同步且已登入時將資料寫入該帳號專屬 localStorage 作為本地快取
  useEffect(() => {
    if (!enabled || !userId || !hasLoadedLocalRef.current) return;
    try {
      window.localStorage.setItem(getUserStorageKey(storageKey, userId), JSON.stringify(waypoints));
    } catch {
      // 忽略 localStorage 寫入失敗
    }
  }, [enabled, storageKey, userId, waypoints]);

  // 計算目前與上次同步快照之間的差異
  const computeDiff = useCallback((currentList: CustomWaypoint[]) => {
    const syncedMap = lastSyncedMapRef.current;
    const currentIds = new Set<string>();
    const toUpsert: CustomWaypoint[] = [];

    for (const wp of currentList) {
      currentIds.add(wp.id);
      const signature = getWaypointSignature(wp);
      if (pendingUpsertIdsRef.current.has(wp.id) || syncedMap.get(wp.id) !== signature) {
        toUpsert.push(wp);
      }
    }

    const toDeleteIdSet = new Set<string>(pendingDeleteIdsRef.current);
    for (const syncedId of syncedMap.keys()) {
      if (!currentIds.has(syncedId)) {
        toDeleteIdSet.add(syncedId);
      }
    }
    for (const wp of toUpsert) {
      toDeleteIdSet.delete(wp.id);
    }

    return { toUpsert, toDeleteIds: Array.from(toDeleteIdSet) };
  }, []);

  // 實際將差異推送至 Supabase
  const flushSync = useCallback(async () => {
    if (!enabled || !userId || hydratedUserIdRef.current !== userId) return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const snapshotList = waypointsRef.current;
    const { toUpsert, toDeleteIds } = computeDiff(snapshotList);
    if (toUpsert.length === 0 && toDeleteIds.length === 0) {
      setSyncStatus((curr) => (curr === 'pending' ? 'synced' : curr));
      return;
    }

    // 先將待同步新增／修改／刪除寫入本機 Outbox metadata
    for (const wp of toUpsert) {
      pendingUpsertIdsRef.current.add(wp.id);
      pendingDeleteIdsRef.current.delete(wp.id);
    }
    for (const id of toDeleteIds) {
      pendingUpsertIdsRef.current.delete(id);
      pendingDeleteIdsRef.current.add(id);
    }
    persistMeta(userId);

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncStatus('pending');
      return;
    }

    if (isSyncingRef.current) {
      queuedResyncRef.current = true;
      return;
    }

    isSyncingRef.current = true;
    queuedResyncRef.current = false;
    setSyncStatus('syncing');
    setSyncError(null);

    try {
      const hasValidSession = await ensureActiveCloudSession(supabase, userId);
      if (!hasValidSession) {
        setSyncError('登入憑證已失效，請重新登入以同步雲端標記點');
        setSyncStatus('error');
        return;
      }

      if (toUpsert.length > 0) {
        const rows = toUpsert.map((wp) => waypointToRow(wp, userId));
        const { error: upsertError } = await supabase
          .from('user_waypoints')
          .upsert(rows, { onConflict: 'user_id,id' });
        if (upsertError) throw upsertError;
      }

      if (toDeleteIds.length > 0) {
        const { error: deleteError } = await supabase
          .from('user_waypoints')
          .delete()
          .eq('user_id', userId)
          .in('id', toDeleteIds);
        if (deleteError) throw deleteError;
      }

      // 更新已同步快照與本地 metadata
      const nextSyncedMap = new Map(lastSyncedMapRef.current);
      for (const wp of toUpsert) {
        nextSyncedMap.set(wp.id, getWaypointSignature(wp));
        pendingUpsertIdsRef.current.delete(wp.id);
        cachedSyncedIdsRef.current.add(wp.id);
      }
      for (const id of toDeleteIds) {
        nextSyncedMap.delete(id);
        pendingDeleteIdsRef.current.delete(id);
        cachedSyncedIdsRef.current.delete(id);
      }
      lastSyncedMapRef.current = nextSyncedMap;
      persistMeta(userId);
      setLastSyncedAt(Date.now());
      setSyncStatus('synced');
    } catch (error) {
      console.error('Failed to sync waypoints to Supabase:', error);
      setSyncError(error instanceof Error ? error.message : 'Sync failed');
      setSyncStatus('error');
    } finally {
      isSyncingRef.current = false;
      if (queuedResyncRef.current) {
        queuedResyncRef.current = false;
        void flushSync();
      }
    }
  }, [computeDiff, enabled, persistMeta, supabase, userId]);

  // 排程防抖同步（避免短時間內多次改動頻繁請求）
  const scheduleSync = useCallback(() => {
    if (!enabled || !userId || hydratedUserIdRef.current !== userId) return;
    if (isSyncingRef.current) return;
    const { toUpsert, toDeleteIds } = computeDiff(waypointsRef.current);
    if (toUpsert.length === 0 && toDeleteIds.length === 0) return;

    // 立即記錄本機 Outbox metadata，確保離線或強制關閉 App 時仍保留真正待同步的變更
    for (const wp of toUpsert) {
      pendingUpsertIdsRef.current.add(wp.id);
      pendingDeleteIdsRef.current.delete(wp.id);
    }
    for (const id of toDeleteIds) {
      pendingUpsertIdsRef.current.delete(id);
      pendingDeleteIdsRef.current.add(id);
    }
    persistMeta(userId);

    setSyncStatus('pending');
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void flushSync();
    }, SYNC_DEBOUNCE_MS);
  }, [computeDiff, enabled, flushSync, persistMeta, userId]);

  // 從 Supabase 拉取遠端標記點：嚴格區分 pending_upsert / tombstone 與已同步快取，防止復活與重複複製
  const pullFromCloud = useCallback(async () => {
    if (!enabled || !userId) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const hasPending = pendingUpsertIdsRef.current.size > 0 || pendingDeleteIdsRef.current.size > 0;
      setSyncStatus(hasPending ? 'pending' : 'synced');
      return;
    }

    setSyncStatus('loading');
    setSyncError(null);

    try {
      // 確認持有有效 Supabase Session 才拉取，避免 RLS 靜默回傳空陣列清空本機畫面
      const hasValidSession = await ensureActiveCloudSession(supabase, userId);
      if (!hasValidSession) {
        setSyncError('登入憑證已失效，請重新登入以同步雲端標記點');
        setSyncStatus('error');
        return;
      }

      const { data, error } = await supabase
        .from('user_waypoints')
        .select('id, user_id, name, note, longitude, latitude, color, created_at, updated_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: true });

      if (error) throw error;

      const remoteWaypointsRaw = (data as WaypointRow[] | null)?.map(rowToWaypoint) ?? [];
      const pendingUpserts = pendingUpsertIdsRef.current;
      const tombstones = pendingDeleteIdsRef.current;

      // 過濾掉本機離線刪除尚未上傳的 ID，避免復活
      const remoteWaypoints = remoteWaypointsRaw.filter((wp) => !tombstones.has(wp.id));
      const syncedMap = new Map<string, string>();
      for (const wp of remoteWaypoints) {
        syncedMap.set(wp.id, getWaypointSignature(wp));
      }
      lastSyncedMapRef.current = syncedMap;
      lastPulledAtRef.current = Date.now();
      hydratedUserIdRef.current = userId;

      const localById = new Map(waypointsRef.current.map((wp) => [wp.id, wp]));
      const merged: CustomWaypoint[] = [];
      const includedIds = new Set<string>();

      for (const remoteWp of remoteWaypoints) {
        // 僅有明確標記為 pending_upsert 的本機變更才保留；其餘同 ID 內容一律以雲端為準，不再複製新 ID
        if (pendingUpserts.has(remoteWp.id) && localById.has(remoteWp.id)) {
          merged.push(localById.get(remoteWp.id)!);
        } else {
          merged.push(remoteWp);
        }
        includedIds.add(remoteWp.id);
      }

      // 僅將本機明確標記為 pending_upsert 且不在雲端的標記點保留並上傳；其餘視為已被他裝置刪除
      const localPendingOnly: CustomWaypoint[] = [];
      for (const wp of waypointsRef.current) {
        if (includedIds.has(wp.id)) continue;
        if (tombstones.has(wp.id)) continue;
        if (pendingUpserts.has(wp.id)) {
          localPendingOnly.push(wp);
          includedIds.add(wp.id);
        }
      }

      const finalWaypoints = [...merged, ...localPendingOnly];
      waypointsRef.current = finalWaypoints;
      setWaypoints(finalWaypoints);

      // 更新最新已知 syncedIds（已不在雲端且非 pending_upsert 的舊快取自動淘汰）
      cachedSyncedIdsRef.current = new Set(
        remoteWaypoints.filter((wp) => !pendingUpserts.has(wp.id)).map((wp) => wp.id),
      );
      persistMeta(userId);

      const hasPendingChanges = pendingUpserts.size > 0 || tombstones.size > 0 || localPendingOnly.length > 0;
      if (hasPendingChanges) {
        await flushSync();
      } else {
        setLastSyncedAt(Date.now());
        setSyncStatus('synced');
      }
    } catch (error) {
      console.error('Failed to load waypoints from Supabase:', error);
      setSyncError(error instanceof Error ? error.message : 'Unable to load cloud waypoints');
      setSyncStatus('error');
    }
  }, [enabled, flushSync, persistMeta, supabase, userId]);

  // 3. 啟用同步且登入時自動從 Supabase 載入並合併；停用時僅停止同步（保留當前 session 資料）
  useEffect(() => {
    if (!enabled || !userId) {
      hydratedUserIdRef.current = null;
      lastSyncedMapRef.current = new Map();
      cachedSyncedIdsRef.current = new Set();
      pendingUpsertIdsRef.current = new Set();
      pendingDeleteIdsRef.current = new Set();
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      setSyncStatus('idle');
      setSyncError(null);
      return;
    }

    if (hydratedUserIdRef.current === userId) return;
    void pullFromCloud();
  }, [enabled, pullFromCloud, userId]);

  // 4. 當 waypoints 變更時，自動判斷差異並啟動防抖同步
  useEffect(() => {
    if (!enabled || !userId || hydratedUserIdRef.current !== userId) return;
    scheduleSync();
  }, [enabled, scheduleSync, userId, waypoints]);

  // 5. 視窗切出時立刻 flush 未送出變更；切回前景（超過冷卻時間且無待上傳變更）自動從雲端拉取跨裝置更新；離線恢復時補傳
  useEffect(() => {
    if (!enabled || !userId) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (debounceTimerRef.current !== null) {
          void flushSync();
        }
        return;
      }

      if (document.visibilityState === 'visible') {
        const { toUpsert, toDeleteIds } = computeDiff(waypointsRef.current);
        const hasPendingChanges = toUpsert.length > 0 || toDeleteIds.length > 0;
        if (hasPendingChanges) {
          void flushSync();
        } else if (
          hydratedUserIdRef.current === userId
          && Date.now() - lastPulledAtRef.current >= FOCUS_PULL_COOLDOWN_MS
        ) {
          void pullFromCloud();
        }
      }
    };

    const handlePageHide = () => {
      if (debounceTimerRef.current !== null) {
        void flushSync();
      }
    };

    let onlineSyncTimer: number | null = null;
    const handleOnline = () => {
      if (onlineSyncTimer !== null) {
        window.clearTimeout(onlineSyncTimer);
      }
      // 稍候裝置網路與 Supabase session 就緒後再同步／拉取，避免飛航模式剛關閉即請求失敗
      onlineSyncTimer = window.setTimeout(() => {
        onlineSyncTimer = null;
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        const { toUpsert, toDeleteIds } = computeDiff(waypointsRef.current);
        if (hydratedUserIdRef.current === userId && (toUpsert.length > 0 || toDeleteIds.length > 0)) {
          void flushSync();
        } else {
          void pullFromCloud();
        }
      }, 900);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('online', handleOnline);
    return () => {
      if (onlineSyncTimer !== null) {
        window.clearTimeout(onlineSyncTimer);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('online', handleOnline);
    };
  }, [computeDiff, enabled, flushSync, pullFromCloud, userId]);

  // 清除計時器
  useEffect(() => () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
  }, []);

  // 手動立即同步（若有未上傳變更則立即推送，否則從雲端重新拉取）
  const syncNow = useCallback(() => {
    if (!enabled || !userId) return;
    if (hydratedUserIdRef.current !== userId) {
      void pullFromCloud();
      return;
    }
    const { toUpsert, toDeleteIds } = computeDiff(waypointsRef.current);
    if (toUpsert.length > 0 || toDeleteIds.length > 0) {
      void flushSync();
    } else {
      void pullFromCloud();
    }
  }, [computeDiff, enabled, flushSync, pullFromCloud, userId]);

  return {
    waypoints,
    setWaypoints,
    syncStatus,
    lastSyncedAt,
    syncError,
    syncNow,
  };
}
