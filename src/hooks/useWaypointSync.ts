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

export function useWaypointSync({
  userId,
  storageKey,
}: {
  userId: string | null;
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
  const debounceTimerRef = useRef<number | null>(null);
  const isSyncingRef = useRef(false);
  const queuedResyncRef = useRef(false);
  const lastPulledAtRef = useRef(0);

  // 保持 ref 與最新 state 同步
  useEffect(() => {
    waypointsRef.current = waypoints;
  }, [waypoints]);

  // 1. 掛載時先從 localStorage 快速還原（避免 SSR hydration mismatch）
  useEffect(() => {
    const localItems = readLocalWaypoints(storageKey);
    if (localItems.length > 0) {
      setWaypoints(localItems);
      waypointsRef.current = localItems;
    }
    hasLoadedLocalRef.current = true;
  }, [storageKey]);

  // 2. 本地快取自動持久化
  useEffect(() => {
    if (!hasLoadedLocalRef.current) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(waypoints));
    } catch {
      // 忽略 localStorage 寫入失敗
    }
  }, [storageKey, waypoints]);

  // 計算目前與上次同步快照之間的差異
  const computeDiff = useCallback((currentList: CustomWaypoint[]) => {
    const syncedMap = lastSyncedMapRef.current;
    const currentIds = new Set<string>();
    const toUpsert: CustomWaypoint[] = [];

    for (const wp of currentList) {
      currentIds.add(wp.id);
      const signature = getWaypointSignature(wp);
      if (syncedMap.get(wp.id) !== signature) {
        toUpsert.push(wp);
      }
    }

    const toDeleteIds: string[] = [];
    for (const syncedId of syncedMap.keys()) {
      if (!currentIds.has(syncedId)) {
        toDeleteIds.push(syncedId);
      }
    }

    return { toUpsert, toDeleteIds };
  }, []);

  // 實際將差異推送至 Supabase
  const flushSync = useCallback(async () => {
    if (!userId || hydratedUserIdRef.current !== userId) return;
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

      // 更新已同步快照
      const nextSyncedMap = new Map(lastSyncedMapRef.current);
      for (const wp of toUpsert) {
        nextSyncedMap.set(wp.id, getWaypointSignature(wp));
      }
      for (const id of toDeleteIds) {
        nextSyncedMap.delete(id);
      }
      lastSyncedMapRef.current = nextSyncedMap;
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
  }, [computeDiff, supabase, userId]);

  // 排程防抖同步（避免短時間內多次改動頻繁請求）
  const scheduleSync = useCallback(() => {
    if (!userId || hydratedUserIdRef.current !== userId) return;
    const { toUpsert, toDeleteIds } = computeDiff(waypointsRef.current);
    if (toUpsert.length === 0 && toDeleteIds.length === 0) return;

    setSyncStatus('pending');
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void flushSync();
    }, SYNC_DEBOUNCE_MS);
  }, [computeDiff, flushSync, userId]);

  // 從 Supabase 拉取遠端標記點（mergeLocal 僅於初次登入合併本機舊資料）
  const pullFromCloud = useCallback(async (mergeLocal: boolean) => {
    if (!userId) return;
    setSyncStatus('loading');
    setSyncError(null);

    try {
      const { data, error } = await supabase
        .from('user_waypoints')
        .select('id, user_id, name, note, longitude, latitude, color, created_at, updated_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: true });

      if (error) throw error;

      const remoteWaypoints = (data as WaypointRow[] | null)?.map(rowToWaypoint) ?? [];
      const syncedMap = new Map<string, string>();
      for (const wp of remoteWaypoints) {
        syncedMap.set(wp.id, getWaypointSignature(wp));
      }
      lastSyncedMapRef.current = syncedMap;
      lastPulledAtRef.current = Date.now();
      hydratedUserIdRef.current = userId;

      if (mergeLocal) {
        const remoteIds = new Set(remoteWaypoints.map((wp) => wp.id));
        const localOnly = waypointsRef.current.filter((wp) => !remoteIds.has(wp.id));
        const merged = [...remoteWaypoints, ...localOnly];
        waypointsRef.current = merged;
        setWaypoints(merged);
        if (localOnly.length > 0) {
          setSyncStatus('pending');
          if (debounceTimerRef.current !== null) {
            window.clearTimeout(debounceTimerRef.current);
          }
          debounceTimerRef.current = window.setTimeout(() => {
            debounceTimerRef.current = null;
            void flushSync();
          }, 800);
        } else {
          setLastSyncedAt(Date.now());
          setSyncStatus('synced');
        }
      } else {
        waypointsRef.current = remoteWaypoints;
        setWaypoints(remoteWaypoints);
        setLastSyncedAt(Date.now());
        setSyncStatus('synced');
      }
    } catch (error) {
      console.error('Failed to load waypoints from Supabase:', error);
      setSyncError(error instanceof Error ? error.message : 'Unable to load cloud waypoints');
      setSyncStatus('error');
    }
  }, [flushSync, supabase, userId]);

  // 3. 登入或切換帳號時自動從 Supabase 載入並合併
  useEffect(() => {
    if (!userId) {
      hydratedUserIdRef.current = null;
      lastSyncedMapRef.current = new Map();
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      setSyncStatus('idle');
      return;
    }

    if (hydratedUserIdRef.current === userId) return;
    void pullFromCloud(true);
  }, [pullFromCloud, userId]);

  // 4. 當 waypoints 變更時，自動判斷差異並啟動防抖同步
  useEffect(() => {
    if (!userId || hydratedUserIdRef.current !== userId) return;
    scheduleSync();
  }, [scheduleSync, userId, waypoints]);

  // 5. 視窗切出時立刻 flush 未送出變更；切回前景（超過冷卻時間且無待上傳變更）自動從雲端拉取跨裝置更新；離線恢復時補傳
  useEffect(() => {
    if (!userId) return;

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
          void pullFromCloud(false);
        }
      }
    };

    const handlePageHide = () => {
      if (debounceTimerRef.current !== null) {
        void flushSync();
      }
    };

    const handleOnline = () => {
      const { toUpsert, toDeleteIds } = computeDiff(waypointsRef.current);
      if (toUpsert.length > 0 || toDeleteIds.length > 0) {
        void flushSync();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('online', handleOnline);
    };
  }, [computeDiff, flushSync, pullFromCloud, userId]);

  // 清除計時器
  useEffect(() => () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
  }, []);

  // 手動立即同步（若有未上傳變更則立即推送，否則從雲端重新拉取）
  const syncNow = useCallback(() => {
    if (!userId) return;
    if (hydratedUserIdRef.current !== userId) {
      void pullFromCloud(true);
      return;
    }
    const { toUpsert, toDeleteIds } = computeDiff(waypointsRef.current);
    if (toUpsert.length > 0 || toDeleteIds.length > 0) {
      void flushSync();
    } else {
      void pullFromCloud(false);
    }
  }, [computeDiff, flushSync, pullFromCloud, userId]);

  return {
    waypoints,
    setWaypoints,
    syncStatus,
    lastSyncedAt,
    syncError,
    syncNow,
  };
}
