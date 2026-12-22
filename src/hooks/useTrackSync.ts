'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/utils/supabase/client';
import {
  computeEncodedTrackMetrics,
  decodePolyline2D,
  decodeTimestampOffsets,
  decodeTrackCoordinates,
  encodeElevations,
  encodePolyline2D,
  encodeTimestampOffsets,
  type TrackCoordinate,
  type TrackPoint2D,
} from '@/utils/trackCodec';
import { loadTrackSamples, saveTrackSamples, type TrackSamplePoint } from '@/utils/gpx';
import {
  deleteOfflineTombstones,
  deleteOfflineTracks,
  loadOfflineTombstones,
  loadOfflineTracks,
  saveOfflineTombstones,
  saveOfflineTracks,
} from '@/utils/trackOfflineStore';

export type TrackSyncStatus = 'idle' | 'loading' | 'pending' | 'syncing' | 'synced' | 'error';
export type TrackItemSyncStatus = 'pending' | 'syncing' | 'synced' | 'error';

export interface SyncableTrack {
  id: string;
  name: string;
  color: string;
  enabled: boolean;
  allowPrivateRoads: boolean;
  profile: 'foot' | 'bike';
  anchors: TrackPoint2D[];
  routedAnchors: TrackPoint2D[];
  coordinates: TrackCoordinate[];
  busy: boolean;
  error: string | null;
  useOfflineRouting: boolean;
  createdAt: number;
}

interface UserTrackRow {
  id: string;
  user_id: string;
  name: string;
  color: string | null;
  profile: 'foot' | 'bike';
  allow_private_roads: boolean;
  polyline: string;
  elevations: string | null;
  timestamps?: string | null;
  anchors_polyline: string;
  distance_m: number;
  elevation_gain_m: number | null;
  point_count: number;
  created_at: string;
  updated_at: string;
}

const SYNC_DEBOUNCE_MS = 2500;
const FOCUS_PULL_COOLDOWN_MS = 60_000;
const RETRY_DELAYS_MS = [5_000, 15_000, 45_000, 60_000] as const;

function trackToRow(track: SyncableTrack, userId: string): UserTrackRow {
  const polyline = encodePolyline2D(track.coordinates);
  const elevations = encodeElevations(track.coordinates);
  const anchorsPolyline = encodePolyline2D(track.anchors);
  const { distanceMeters, elevationGainMeters } = computeEncodedTrackMetrics(track.coordinates);
  const storedSamples = loadTrackSamples(track.id);
  const baseTimeMs = storedSamples && storedSamples.length >= 2
    ? storedSamples[0].timestamp
    : (track.createdAt > 0 ? track.createdAt : Date.now());
  const timestamps = storedSamples && storedSamples.length === track.coordinates.length
    ? encodeTimestampOffsets(storedSamples.map((s) => s.timestamp), baseTimeMs)
    : null;
  const createdIso = new Date(baseTimeMs).toISOString();

  return {
    id: track.id,
    user_id: userId,
    name: track.name,
    color: track.color || '#059669',
    profile: track.profile,
    allow_private_roads: track.allowPrivateRoads,
    polyline,
    elevations,
    timestamps,
    anchors_polyline: anchorsPolyline,
    distance_m: distanceMeters,
    elevation_gain_m: elevationGainMeters,
    point_count: track.coordinates.length,
    created_at: createdIso,
    updated_at: new Date().toISOString(),
  };
}

function rowToTrack(row: UserTrackRow): SyncableTrack {
  const coordinates = decodeTrackCoordinates(row.polyline, row.elevations);
  const anchors = decodePolyline2D(row.anchors_polyline);
  const createdMs = Date.parse(row.created_at);
  const baseTimeMs = Number.isFinite(createdMs) ? createdMs : Date.now();

  // 從雲端還原真實時間軸並寫入本機快取，確保跨裝置播放器與 GPX 匯出顯示真實耗時
  const decodedTimestamps = decodeTimestampOffsets(row.timestamps, baseTimeMs, coordinates.length);
  if (decodedTimestamps && decodedTimestamps.length === coordinates.length) {
    const samples: TrackSamplePoint[] = coordinates.map((coord, idx) => ({
      lng: coord[0],
      lat: coord[1],
      alt: coord[2],
      timestamp: decodedTimestamps[idx],
    }));
    saveTrackSamples(row.id, samples);
  }

  return {
    id: row.id,
    name: row.name || 'Route',
    color: row.color || '#059669',
    enabled: false,
    allowPrivateRoads: Boolean(row.allow_private_roads),
    profile: row.profile === 'bike' ? 'bike' : 'foot',
    anchors,
    // 將 routedAnchors 設為與 anchors 一致，確保即讀即用不觸發重新呼叫 routing service
    routedAnchors: anchors,
    coordinates,
    busy: false,
    error: null,
    useOfflineRouting: false,
    createdAt: baseTimeMs,
  };
}

function getTrackSignature(track: SyncableTrack): string {
  const polyline = encodePolyline2D(track.coordinates);
  const elevations = encodeElevations(track.coordinates) ?? '';
  const anchorsPolyline = encodePolyline2D(track.anchors);
  const storedSamples = loadTrackSamples(track.id);
  const baseTimeMs = storedSamples && storedSamples.length >= 2
    ? storedSamples[0].timestamp
    : (track.createdAt > 0 ? track.createdAt : Date.now());
  const timestamps = storedSamples && storedSamples.length === track.coordinates.length
    ? (encodeTimestampOffsets(storedSamples.map((s) => s.timestamp), baseTimeMs) ?? '')
    : '';
  return JSON.stringify([
    track.name,
    track.color,
    track.profile,
    track.allowPrivateRoads,
    polyline,
    elevations,
    timestamps,
    anchorsPolyline,
    track.createdAt,
  ]);
}

function isPersistableTrack(track: SyncableTrack): boolean {
  return !track.busy && !track.enabled && track.coordinates.length > 1;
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

export function useTrackSync({
  userId,
  enabled,
  routes,
  setRoutes,
  setActiveRouteId,
}: {
  userId: string | null;
  enabled: boolean;
  routes: SyncableTrack[];
  setRoutes: React.Dispatch<React.SetStateAction<SyncableTrack[]>>;
  setActiveRouteId: React.Dispatch<React.SetStateAction<string>>;
}) {
  const [supabase] = useState(() => createClient());
  const [syncStatus, setSyncStatus] = useState<TrackSyncStatus>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [trackSyncStates, setTrackSyncStates] = useState<Record<string, TrackItemSyncStatus>>({});

  const hydratedUserIdRef = useRef<string | null>(null);
  const isHydratingRef = useRef(false);
  const pendingHydratedRoutesRef = useRef<SyncableTrack[] | null>(null);
  const routesRef = useRef<SyncableTrack[]>(routes);
  const lastSyncedMapRef = useRef<Map<string, string>>(new Map());
  const pendingUpsertIdsRef = useRef<Set<string>>(new Set());
  const pendingDeleteIdsRef = useRef<Set<string>>(new Set());
  const debounceTimerRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const retryAttemptRef = useRef(0);
  const isSyncingRef = useRef(false);
  const queuedResyncRef = useRef(false);
  const lastPulledAtRef = useRef(0);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const computeDiff = useCallback((currentRoutes: SyncableTrack[]) => {
    const syncedMap = lastSyncedMapRef.current;
    const persistableIds = new Set<string>();
    const toUpsert: SyncableTrack[] = [];

    for (const track of currentRoutes) {
      if (!isPersistableTrack(track)) continue;
      persistableIds.add(track.id);
      const signature = getTrackSignature(track);
      if (pendingUpsertIdsRef.current.has(track.id) || syncedMap.get(track.id) !== signature) {
        toUpsert.push(track);
      }
    }

    const toDeleteIdSet = new Set<string>(pendingDeleteIdsRef.current);
    for (const syncedId of syncedMap.keys()) {
      const matchingRoute = currentRoutes.find((route) => route.id === syncedId);
      const isCurrentlyBusyOrEditing = Boolean(matchingRoute && (matchingRoute.busy || matchingRoute.enabled));
      if (!matchingRoute || (!persistableIds.has(syncedId) && !isCurrentlyBusyOrEditing)) {
        toDeleteIdSet.add(syncedId);
      }
    }

    // 若使用者重新建立同 ID 路線，優先以 upsert 處理
    for (const track of toUpsert) {
      toDeleteIdSet.delete(track.id);
    }

    return { toUpsert, toDeleteIds: Array.from(toDeleteIdSet) };
  }, []);

  const persistOutbox = useCallback(async (
    activeUserId: string,
    toUpsert: SyncableTrack[],
    toDeleteIds: string[],
  ) => {
    for (const track of toUpsert) {
      pendingUpsertIdsRef.current.add(track.id);
      pendingDeleteIdsRef.current.delete(track.id);
    }
    for (const id of toDeleteIds) {
      pendingUpsertIdsRef.current.delete(id);
      pendingDeleteIdsRef.current.add(id);
    }

    if (toUpsert.length > 0 || toDeleteIds.length > 0) {
      setTrackSyncStates((prev) => {
        const next = { ...prev };
        for (const track of toUpsert) {
          next[track.id] = 'pending';
        }
        for (const id of toDeleteIds) {
          delete next[id];
        }
        return next;
      });
    }

    await Promise.all([
      saveOfflineTracks(
        activeUserId,
        toUpsert.map((track) => ({
          track,
          samples: loadTrackSamples(track.id),
          syncState: 'pending_upsert',
        })),
      ),
      deleteOfflineTracks(toDeleteIds),
      saveOfflineTombstones(activeUserId, toDeleteIds),
    ]);
  }, []);

  const flushSync = useCallback(async (options?: { allowDuringHydration?: boolean }) => {
    if (!enabled || !userId || hydratedUserIdRef.current !== userId) return;
    if (!options?.allowDuringHydration && (isHydratingRef.current || pendingHydratedRoutesRef.current !== null)) {
      return;
    }
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const { toUpsert, toDeleteIds } = computeDiff(routesRef.current);
    if (toUpsert.length === 0 && toDeleteIds.length === 0) {
      clearRetryTimer();
      retryAttemptRef.current = 0;
      setSyncStatus((curr) => (curr === 'pending' || curr === 'error' ? 'synced' : curr));
      return;
    }

    // 先將待同步新增／修改／刪除寫入 IndexedDB Outbox，確保離線或強制關閉 App 都不會遺失
    await persistOutbox(userId, toUpsert, toDeleteIds);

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
    clearRetryTimer();
    setSyncStatus('syncing');
    setSyncError(null);
    if (toUpsert.length > 0) {
      setTrackSyncStates((prev) => {
        const next = { ...prev };
        for (const track of toUpsert) {
          next[track.id] = 'syncing';
        }
        return next;
      });
    }

    try {
      const hasValidSession = await ensureActiveCloudSession(supabase, userId);
      if (!hasValidSession) {
        setSyncError('登入憑證已失效，請重新登入以同步雲端軌跡');
        setSyncStatus('error');
        return;
      }

      if (toUpsert.length > 0) {
        const rows = toUpsert.map((track) => trackToRow(track, userId));
        const { error: upsertError } = await supabase
          .from('user_tracks')
          .upsert(rows, { onConflict: 'user_id,id' });
        if (upsertError) throw upsertError;
      }

      if (toDeleteIds.length > 0) {
        const { error: deleteError } = await supabase
          .from('user_tracks')
          .delete()
          .eq('user_id', userId)
          .in('id', toDeleteIds);
        if (deleteError) throw deleteError;
      }

      const nextSyncedMap = new Map(lastSyncedMapRef.current);
      for (const track of toUpsert) {
        nextSyncedMap.set(track.id, getTrackSignature(track));
        pendingUpsertIdsRef.current.delete(track.id);
      }
      for (const id of toDeleteIds) {
        nextSyncedMap.delete(id);
        pendingDeleteIdsRef.current.delete(id);
      }
      lastSyncedMapRef.current = nextSyncedMap;
      retryAttemptRef.current = 0;

      // 雲端確認成功後，更新 IndexedDB 狀態為 synced 並清除對應 tombstone
      await Promise.all([
        saveOfflineTracks(
          userId,
          toUpsert.map((track) => ({
            track,
            samples: loadTrackSamples(track.id),
            syncState: 'synced',
          })),
        ),
        deleteOfflineTombstones(userId, toDeleteIds),
      ]);

      setSyncStatus('synced');
      setTrackSyncStates((prev) => {
        const next = { ...prev };
        for (const track of toUpsert) {
          next[track.id] = 'synced';
        }
        for (const id of toDeleteIds) {
          delete next[id];
        }
        return next;
      });
    } catch (error) {
      console.error('Failed to sync tracks to Supabase:', error);
      setSyncError(error instanceof Error ? error.message : 'Track sync failed');
      setSyncStatus('error');
      if (toUpsert.length > 0) {
        setTrackSyncStates((prev) => {
          const next = { ...prev };
          for (const track of toUpsert) {
            next[track.id] = 'error';
          }
          return next;
        });
      }

      // 網路恢復但暫時失敗時採用指數退避自動重試
      if (typeof navigator === 'undefined' || navigator.onLine) {
        const delay = RETRY_DELAYS_MS[Math.min(retryAttemptRef.current, RETRY_DELAYS_MS.length - 1)];
        retryAttemptRef.current += 1;
        retryTimerRef.current = window.setTimeout(() => {
          retryTimerRef.current = null;
          void flushSync();
        }, delay);
      }
    } finally {
      isSyncingRef.current = false;
      if (queuedResyncRef.current) {
        queuedResyncRef.current = false;
        void flushSync();
      }
    }
  }, [clearRetryTimer, computeDiff, enabled, persistOutbox, supabase, userId]);

  const scheduleSync = useCallback(() => {
    if (
      !enabled
      || !userId
      || hydratedUserIdRef.current !== userId
      || isHydratingRef.current
      || pendingHydratedRoutesRef.current !== null
    ) {
      return;
    }
    const { toUpsert, toDeleteIds } = computeDiff(routesRef.current);
    if (toUpsert.length === 0 && toDeleteIds.length === 0) return;

    // 立即先落地到 IndexedDB，不等 debounce 結束
    void persistOutbox(userId, toUpsert, toDeleteIds);
    setSyncStatus('pending');

    if (isSyncingRef.current) {
      queuedResyncRef.current = true;
      return;
    }

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void flushSync();
    }, SYNC_DEBOUNCE_MS);
  }, [computeDiff, enabled, flushSync, persistOutbox, userId]);

  const pullFromCloud = useCallback(async (mergeLocal: boolean) => {
    if (!enabled || !userId) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const hasPending = pendingUpsertIdsRef.current.size > 0 || pendingDeleteIdsRef.current.size > 0;
      setSyncStatus(hasPending ? 'pending' : 'synced');
      return;
    }

    isHydratingRef.current = true;
    setSyncStatus('loading');
    setSyncError(null);

    try {
      // 確認持有有效 Supabase Session 才拉取，避免 RLS 靜默回傳空陣列清空本機畫面
      const hasValidSession = await ensureActiveCloudSession(supabase, userId);
      if (!hasValidSession) {
        setSyncError('登入憑證已失效，請重新登入以同步雲端軌跡');
        setSyncStatus('error');
        return;
      }

      const { data, error } = await supabase
        .from('user_tracks')
        .select('id, user_id, name, color, profile, allow_private_roads, polyline, elevations, timestamps, anchors_polyline, distance_m, elevation_gain_m, point_count, created_at, updated_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: true });

      if (error) throw error;

      const remoteTracksRaw = (data as UserTrackRow[] | null)?.map(rowToTrack) ?? [];
      const tombstones = pendingDeleteIdsRef.current;
      const pendingUpserts = pendingUpsertIdsRef.current;
      // 保留本次拉取前已知為 synced 的 ID，避免把「已被其他裝置刪除的舊快取」誤判成離線新資料復活
      const previousSyncedIds = new Set(lastSyncedMapRef.current.keys());

      // 過濾掉本機離線已刪除（尚未同步到雲端）的 tombstone 路線，避免復活
      const remoteTracks = remoteTracksRaw.filter((track) => !tombstones.has(track.id));
      const syncedMap = new Map<string, string>();
      for (const track of remoteTracks) {
        syncedMap.set(track.id, getTrackSignature(track));
      }
      lastSyncedMapRef.current = syncedMap;
      lastPulledAtRef.current = Date.now();

      const editingById = new Map<string, SyncableTrack>();
      for (const track of routesRef.current) {
        if (track.enabled) {
          editingById.set(track.id, track);
        }
      }

      const localById = new Map<string, SyncableTrack>();
      for (const track of routesRef.current) {
        if (isPersistableTrack(track)) {
          localById.set(track.id, track);
        }
      }

      // 建立合併結果：編輯中與本機 pending_upsert 路線優先保留，不被雲端舊資料覆蓋
      const merged: SyncableTrack[] = [];
      const includedIds = new Set<string>();

      for (const remoteTrack of remoteTracks) {
        if (editingById.has(remoteTrack.id)) {
          merged.push(editingById.get(remoteTrack.id)!);
        } else if (pendingUpserts.has(remoteTrack.id) && localById.has(remoteTrack.id)) {
          merged.push(localById.get(remoteTrack.id)!);
        } else {
          merged.push(remoteTrack);
        }
        includedIds.add(remoteTrack.id);
      }

      // 保留本機尚未存在於雲端的路線（編輯中、pending_upsert，或從未在雲端同步過的全新本機路線）
      const localOnly: SyncableTrack[] = [];
      for (const track of routesRef.current) {
        if (includedIds.has(track.id)) continue;
        if (tombstones.has(track.id)) continue;
        if (track.enabled) {
          merged.push(track);
          includedIds.add(track.id);
          continue;
        }
        if (!isPersistableTrack(track)) continue;
        const isKnownSyncedCache = previousSyncedIds.has(track.id);
        if (pendingUpserts.has(track.id) || (mergeLocal && !isKnownSyncedCache)) {
          localOnly.push(track);
          includedIds.add(track.id);
        }
      }

      const finalRoutes = [...merged, ...localOnly];
      if (finalRoutes.length > 0) {
        routesRef.current = finalRoutes;
        pendingHydratedRoutesRef.current = finalRoutes;
        hydratedUserIdRef.current = userId;
        setRoutes(finalRoutes);
        setActiveRouteId((currentId) => (
          finalRoutes.some((track) => track.id === currentId) ? currentId : finalRoutes[0].id
        ));
      } else {
        // 若其他裝置已刪除全部路線，清空本地舊路線並保留一筆空白 placeholder 避免 UI 失焦
        const emptyPlaceholder: SyncableTrack = {
          id: 'route-1',
          name: 'Route 1',
          color: '#059669',
          enabled: false,
          allowPrivateRoads: false,
          profile: 'foot',
          anchors: [],
          routedAnchors: [],
          coordinates: [],
          busy: false,
          error: null,
          useOfflineRouting: false,
          createdAt: Date.now(),
        };
        const nextEmpty = [emptyPlaceholder];
        routesRef.current = nextEmpty;
        pendingHydratedRoutesRef.current = nextEmpty;
        hydratedUserIdRef.current = userId;
        setRoutes(nextEmpty);
        setActiveRouteId(emptyPlaceholder.id);
      }

      // 清除已被其他裝置刪除但仍殘留於 IndexedDB 的舊快取，並更新最新雲端快取
      const staleOfflineIds = Array.from(previousSyncedIds).filter(
        (id) => !includedIds.has(id) && !tombstones.has(id),
      );
      const remoteOnlyToCache = merged
        .filter((track) => !track.enabled && !pendingUpserts.has(track.id))
        .map((track) => ({
          track,
          samples: loadTrackSamples(track.id),
          syncState: 'synced' as const,
        }));
      await Promise.all([
        saveOfflineTracks(userId, remoteOnlyToCache),
        staleOfflineIds.length > 0 ? deleteOfflineTracks(staleOfflineIds) : Promise.resolve(),
      ]);

      setTrackSyncStates(() => {
        const next: Record<string, TrackItemSyncStatus> = {};
        for (const track of finalRoutes) {
          if (track.enabled) continue;
          next[track.id] = (pendingUpserts.has(track.id) || localOnly.some((t) => t.id === track.id))
            ? 'pending'
            : 'synced';
        }
        return next;
      });

      const hasPendingChanges = pendingUpserts.size > 0 || tombstones.size > 0 || localOnly.length > 0;
      if (hasPendingChanges) {
        await flushSync({ allowDuringHydration: true });
      } else {
        setSyncStatus('synced');
      }
    } catch (error) {
      console.error('Failed to load tracks from Supabase:', error);
      setSyncError(error instanceof Error ? error.message : 'Unable to load cloud tracks');
      setSyncStatus('error');
    } finally {
      isHydratingRef.current = false;
    }
  }, [enabled, flushSync, setActiveRouteId, setRoutes, supabase, userId]);

  // 啟用同步且登入時：先從 IndexedDB 秒開本機路線（支援完全離線啟動），在線再拉取雲端合併
  useEffect(() => {
    if (!enabled || !userId) {
      hydratedUserIdRef.current = null;
      isHydratingRef.current = false;
      pendingHydratedRoutesRef.current = null;
      lastSyncedMapRef.current = new Map();
      pendingUpsertIdsRef.current = new Set();
      pendingDeleteIdsRef.current = new Set();
      clearRetryTimer();
      retryAttemptRef.current = 0;
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      setSyncStatus('idle');
      setSyncError(null);
      setTrackSyncStates({});
      return;
    }

    if (hydratedUserIdRef.current === userId) return;

    let cancelled = false;
    const hydrate = async () => {
      isHydratingRef.current = true;
      setSyncStatus('loading');
      try {
        const [offlineRows, tombstoneRows] = await Promise.all([
          loadOfflineTracks(userId),
          loadOfflineTombstones(userId),
        ]);
        if (cancelled) return;

        const tombstoneSet = new Set(tombstoneRows.map((row) => row.trackId));
        const pendingUpsertSet = new Set<string>();
        const syncedMap = new Map<string, string>();
        const restoredRoutes: SyncableTrack[] = [];
        const initialItemStates: Record<string, TrackItemSyncStatus> = {};

        for (const row of offlineRows) {
          if (tombstoneSet.has(row.id)) continue;
          if (row.samples && row.samples.length > 0) {
            saveTrackSamples(row.id, row.samples);
          }
          restoredRoutes.push(row.track);
          if (row.syncState === 'pending_upsert') {
            pendingUpsertSet.add(row.id);
            initialItemStates[row.id] = 'pending';
          } else {
            syncedMap.set(row.id, getTrackSignature(row.track));
            initialItemStates[row.id] = 'synced';
          }
        }

        pendingDeleteIdsRef.current = tombstoneSet;
        pendingUpsertIdsRef.current = pendingUpsertSet;
        lastSyncedMapRef.current = syncedMap;
        setTrackSyncStates(initialItemStates);

        if (restoredRoutes.length > 0) {
          const offlineById = new Set(restoredRoutes.map((track) => track.id));
          const currentUnsaved = routesRef.current.filter(
            (track) => isPersistableTrack(track) && !offlineById.has(track.id) && !tombstoneSet.has(track.id),
          );
          const initialMerged = [...restoredRoutes, ...currentUnsaved];
          routesRef.current = initialMerged;
          pendingHydratedRoutesRef.current = initialMerged;
          hydratedUserIdRef.current = userId;
          setRoutes(initialMerged);
          setActiveRouteId((currentId) => (
            initialMerged.some((track) => track.id === currentId) ? currentId : initialMerged[0].id
          ));
        } else {
          hydratedUserIdRef.current = userId;
        }

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          const hasPending = pendingUpsertSet.size > 0 || tombstoneSet.size > 0;
          setSyncStatus(hasPending ? 'pending' : 'synced');
          return;
        }

        await pullFromCloud(true);
      } finally {
        if (!cancelled) {
          isHydratingRef.current = false;
        }
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
      isHydratingRef.current = false;
    };
  }, [clearRetryTimer, enabled, pullFromCloud, setActiveRouteId, setRoutes, userId]);

  // 同步 routesRef 並在確認 React state 已 commit hydrated 結果後才啟動防抖同步，避免以舊的空 routes 誤刪雲端軌跡
  useEffect(() => {
    if (pendingHydratedRoutesRef.current !== null) {
      if (routes === pendingHydratedRoutesRef.current) {
        routesRef.current = routes;
        pendingHydratedRoutesRef.current = null;
      }
      return;
    }

    routesRef.current = routes;
    if (!enabled || !userId || hydratedUserIdRef.current !== userId || isHydratingRef.current) return;
    scheduleSync();
  }, [enabled, routes, scheduleSync, userId]);

  // 切出分頁/關閉時 flush；切回前景有 pending 變更立即補傳，否則超過 60s 拉取更新；恢復連線立即補傳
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
        const { toUpsert, toDeleteIds } = computeDiff(routesRef.current);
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

    let onlineSyncTimer: number | null = null;
    const handleOnline = () => {
      if (onlineSyncTimer !== null) {
        window.clearTimeout(onlineSyncTimer);
      }
      // 稍候裝置網路與 Supabase session 就緒後再同步／拉取，避免飛航模式剛關閉即請求失敗
      onlineSyncTimer = window.setTimeout(() => {
        onlineSyncTimer = null;
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        retryAttemptRef.current = 0;
        const { toUpsert, toDeleteIds } = computeDiff(routesRef.current);
        if (hydratedUserIdRef.current === userId && (toUpsert.length > 0 || toDeleteIds.length > 0)) {
          void flushSync();
        } else {
          void pullFromCloud(true);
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

  useEffect(() => () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    clearRetryTimer();
  }, [clearRetryTimer]);

  const syncNow = useCallback(() => {
    if (!enabled || !userId) return;
    retryAttemptRef.current = 0;
    if (hydratedUserIdRef.current !== userId) {
      void pullFromCloud(true);
      return;
    }
    const { toUpsert, toDeleteIds } = computeDiff(routesRef.current);
    if (toUpsert.length > 0 || toDeleteIds.length > 0) {
      void flushSync();
    } else {
      void pullFromCloud(false);
    }
  }, [computeDiff, enabled, flushSync, pullFromCloud, userId]);

  return {
    syncStatus,
    syncError,
    trackSyncStates,
    syncNow,
    flushSync,
  };
}
