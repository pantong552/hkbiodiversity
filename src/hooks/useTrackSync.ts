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

export type TrackSyncStatus = 'idle' | 'loading' | 'pending' | 'syncing' | 'synced' | 'error';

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
  return !track.busy && track.coordinates.length > 1;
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

  const hydratedUserIdRef = useRef<string | null>(null);
  const routesRef = useRef<SyncableTrack[]>(routes);
  const lastSyncedMapRef = useRef<Map<string, string>>(new Map());
  const debounceTimerRef = useRef<number | null>(null);
  const isSyncingRef = useRef(false);
  const queuedResyncRef = useRef(false);
  const lastPulledAtRef = useRef(0);

  useEffect(() => {
    routesRef.current = routes;
  }, [routes]);

  const computeDiff = useCallback((currentRoutes: SyncableTrack[]) => {
    const syncedMap = lastSyncedMapRef.current;
    const persistableIds = new Set<string>();
    const toUpsert: SyncableTrack[] = [];

    for (const track of currentRoutes) {
      if (!isPersistableTrack(track)) continue;
      persistableIds.add(track.id);
      const signature = getTrackSignature(track);
      if (syncedMap.get(track.id) !== signature) {
        toUpsert.push(track);
      }
    }

    const toDeleteIds: string[] = [];
    for (const syncedId of syncedMap.keys()) {
      const stillExistsInState = currentRoutes.some((route) => route.id === syncedId);
      const isCurrentlyBusy = currentRoutes.some((route) => route.id === syncedId && route.busy);
      if (!stillExistsInState || (!persistableIds.has(syncedId) && !isCurrentlyBusy)) {
        toDeleteIds.push(syncedId);
      }
    }

    return { toUpsert, toDeleteIds };
  }, []);

  const flushSync = useCallback(async () => {
    if (!enabled || !userId || hydratedUserIdRef.current !== userId) return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const { toUpsert, toDeleteIds } = computeDiff(routesRef.current);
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
      }
      for (const id of toDeleteIds) {
        nextSyncedMap.delete(id);
      }
      lastSyncedMapRef.current = nextSyncedMap;
      setSyncStatus('synced');
    } catch (error) {
      console.error('Failed to sync tracks to Supabase:', error);
      setSyncError(error instanceof Error ? error.message : 'Track sync failed');
      setSyncStatus('error');
    } finally {
      isSyncingRef.current = false;
      if (queuedResyncRef.current) {
        queuedResyncRef.current = false;
        void flushSync();
      }
    }
  }, [computeDiff, enabled, supabase, userId]);

  const scheduleSync = useCallback(() => {
    if (!enabled || !userId || hydratedUserIdRef.current !== userId) return;
    if (isSyncingRef.current) return;
    const { toUpsert, toDeleteIds } = computeDiff(routesRef.current);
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

  const pullFromCloud = useCallback(async (mergeLocal: boolean) => {
    if (!enabled || !userId) return;
    setSyncStatus('loading');
    setSyncError(null);

    try {
      const { data, error } = await supabase
        .from('user_tracks')
        .select('id, user_id, name, color, profile, allow_private_roads, polyline, elevations, timestamps, anchors_polyline, distance_m, elevation_gain_m, point_count, created_at, updated_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: true });

      if (error) throw error;

      const remoteTracks = (data as UserTrackRow[] | null)?.map(rowToTrack) ?? [];
      const syncedMap = new Map<string, string>();
      for (const track of remoteTracks) {
        syncedMap.set(track.id, getTrackSignature(track));
      }
      lastSyncedMapRef.current = syncedMap;
      lastPulledAtRef.current = Date.now();
      hydratedUserIdRef.current = userId;

      if (remoteTracks.length > 0) {
        if (mergeLocal) {
          const remoteById = new Map(remoteTracks.map((track) => [track.id, track]));
          const localOnly: SyncableTrack[] = [];
          for (const track of routesRef.current) {
            if (!isPersistableTrack(track)) continue;
            const remoteMatch = remoteById.get(track.id);
            if (!remoteMatch) {
              localOnly.push(track);
            } else if (getTrackSignature(remoteMatch) !== getTrackSignature(track)) {
              // 若同 id（例如預設 route-1）但內容不同，為當前 session 路線賦予新 id 避免被覆蓋
              localOnly.push({
                ...track,
                id: `route-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              });
            }
          }
          const merged = [...remoteTracks, ...localOnly];
          routesRef.current = merged;
          setRoutes(merged);
          setActiveRouteId((currentId) => (
            merged.some((track) => track.id === currentId) ? currentId : merged[0].id
          ));

          if (localOnly.length > 0) {
            // 啟用雲端同步時，立即將當前 session 的路線推送至雲端
            await flushSync();
          } else {
            setSyncStatus('synced');
          }
        } else {
          routesRef.current = remoteTracks;
          setRoutes(remoteTracks);
          setActiveRouteId((currentId) => (
            remoteTracks.some((track) => track.id === currentId) ? currentId : remoteTracks[0].id
          ));
          setSyncStatus('synced');
        }
      } else {
        // 雲端尚無資料，保留目前狀態；若本地已有完成路線則立即上傳至雲端
        const hasLocalTracks = routesRef.current.some(isPersistableTrack);
        if (hasLocalTracks) {
          await flushSync();
        } else {
          setSyncStatus('synced');
        }
      }
    } catch (error) {
      console.error('Failed to load tracks from Supabase:', error);
      setSyncError(error instanceof Error ? error.message : 'Unable to load cloud tracks');
      setSyncStatus('error');
    }
  }, [enabled, flushSync, setActiveRouteId, setRoutes, supabase, userId]);

  // 啟用同步且登入時自動從 Supabase 拉取已儲存的路線；停用時停止同步（保留當前 session 路線）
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

  // 路線變更且非計算中時，自動啟動防抖同步
  useEffect(() => {
    if (!enabled || !userId || hydratedUserIdRef.current !== userId) return;
    scheduleSync();
  }, [enabled, routes, scheduleSync, userId]);

  // 切出分頁/關閉時 flush；切回前景超過 60s 自動拉取跨裝置更新；恢復連線補傳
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

    const handleOnline = () => {
      const { toUpsert, toDeleteIds } = computeDiff(routesRef.current);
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

  useEffect(() => () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
  }, []);

  const syncNow = useCallback(() => {
    if (!enabled || !userId) return;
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
    syncNow,
    flushSync,
  };
}
