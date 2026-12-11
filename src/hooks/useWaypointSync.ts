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
  const debounceTimerRef = useRef<number | null>(null);
  const isSyncingRef = useRef(false);
  const queuedResyncRef = useRef(false);
  const lastPulledAtRef = useRef(0);

  // 保持 ref 與最新 state 同步
  useEffect(() => {
    waypointsRef.current = waypoints;
  }, [waypoints]);

  // 1. 僅在啟用雲端同步時，掛載先從 localStorage 快速還原（避免停用同步後下次開啟仍殘留快取）
  useEffect(() => {
    if (!enabled) {
      hasLoadedLocalRef.current = false;
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        // 忽略 localStorage 清除失敗
      }
      return;
    }
    if (hasLoadedLocalRef.current) return;
    const localItems = readLocalWaypoints(storageKey);
    if (localItems.length > 0 && waypointsRef.current.length === 0) {
      setWaypoints(localItems);
      waypointsRef.current = localItems;
    }
    hasLoadedLocalRef.current = true;
  }, [enabled, storageKey]);

  // 2. 僅在啟用雲端同步時將資料寫入 localStorage 作為本地快取
  useEffect(() => {
    if (!enabled || !hasLoadedLocalRef.current) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(waypoints));
    } catch {
      // 忽略 localStorage 寫入失敗
    }
  }, [enabled, storageKey, waypoints]);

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
  }, [computeDiff, enabled, supabase, userId]);

  // 排程防抖同步（避免短時間內多次改動頻繁請求）
  const scheduleSync = useCallback(() => {
    if (!enabled || !userId || hydratedUserIdRef.current !== userId) return;
    if (isSyncingRef.current) return;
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
  }, [computeDiff, enabled, flushSync, userId]);

  // 從 Supabase 拉取遠端標記點（mergeLocal 僅於初次登入或剛啟用同步時合併當前 session 資料）
  const pullFromCloud = useCallback(async (mergeLocal: boolean) => {
    if (!enabled || !userId) return;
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
        const remoteById = new Map(remoteWaypoints.map((wp) => [wp.id, wp]));
        const localOnly: CustomWaypoint[] = [];
        for (const wp of waypointsRef.current) {
          const remoteMatch = remoteById.get(wp.id);
          if (!remoteMatch) {
            localOnly.push(wp);
          } else if (getWaypointSignature(remoteMatch) !== getWaypointSignature(wp)) {
            // 若同 id 但內容不同，為當前 session 的標記點產生新 id 以免覆蓋遺失
            localOnly.push({
              ...wp,
              id: `${wp.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            });
          }
        }
        const merged = [...remoteWaypoints, ...localOnly];
        waypointsRef.current = merged;
        setWaypoints(merged);
        if (localOnly.length > 0) {
          // 啟用雲端同步時，立即將當前 session 的標記點推送至雲端
          await flushSync();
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
  }, [enabled, flushSync, supabase, userId]);

  // 3. 啟用同步且登入時自動從 Supabase 載入並合併；停用時僅停止同步（保留當前 session 資料）
  useEffect(() => {
    if (!enabled || !userId) {
      hydratedUserIdRef.current = null;
      lastSyncedMapRef.current = new Map();
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      setSyncStatus('idle');
      setSyncError(null);
      return;
    }

    if (hydratedUserIdRef.current === userId) return;
    void pullFromCloud(true);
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
      void pullFromCloud(true);
      return;
    }
    const { toUpsert, toDeleteIds } = computeDiff(waypointsRef.current);
    if (toUpsert.length > 0 || toDeleteIds.length > 0) {
      void flushSync();
    } else {
      void pullFromCloud(false);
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
