import type { TrackSamplePoint } from '@/utils/gpx';
import type { TrackCoordinate, TrackPoint2D } from '@/utils/trackCodec';

export interface OfflineSyncableTrack {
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

export type OfflineTrackSyncState = 'pending_upsert' | 'synced';

export interface StoredOfflineTrack {
  id: string;
  userId: string;
  track: OfflineSyncableTrack;
  samples: TrackSamplePoint[] | null;
  syncState: OfflineTrackSyncState;
  updatedAt: number;
}

export interface StoredTrackTombstone {
  key: string;
  userId: string;
  trackId: string;
  deletedAt: number;
}

const DB_NAME = 'hkbc-track-offline-db';
const DB_VERSION = 1;
const STORE_TRACKS = 'tracks';
const STORE_TOMBSTONES = 'tombstones';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function isIndexedDbSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbSupported()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_TRACKS)) {
          const trackStore = db.createObjectStore(STORE_TRACKS, { keyPath: 'id' });
          trackStore.createIndex('userId', 'userId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_TOMBSTONES)) {
          const tombstoneStore = db.createObjectStore(STORE_TOMBSTONES, { keyPath: 'key' });
          tombstoneStore.createIndex('userId', 'userId', { unique: false });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        console.warn('Failed to open track offline IndexedDB:', request.error);
        resolve(null);
      };
      request.onblocked = () => {
        resolve(null);
      };
    } catch (error) {
      console.warn('IndexedDB unavailable for track offline storage:', error);
      resolve(null);
    }
  });

  return dbPromise;
}

export function makeTombstoneKey(userId: string, trackId: string): string {
  return `${userId}:${trackId}`;
}

export async function loadOfflineTracks(userId: string): Promise<StoredOfflineTrack[]> {
  const db = await openOfflineDb();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_TRACKS, 'readonly');
      const store = tx.objectStore(STORE_TRACKS);
      const index = store.index('userId');
      const request = index.getAll(IDBKeyRange.only(userId));
      request.onsuccess = () => {
        const rows = Array.isArray(request.result) ? (request.result as StoredOfflineTrack[]) : [];
        rows.sort((a, b) => (a.track.createdAt || 0) - (b.track.createdAt || 0));
        resolve(rows);
      };
      request.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveOfflineTracks(
  userId: string,
  entries: Array<{
    track: OfflineSyncableTrack;
    samples: TrackSamplePoint[] | null;
    syncState: OfflineTrackSyncState;
  }>,
): Promise<void> {
  if (entries.length === 0) return;
  const db = await openOfflineDb();
  if (!db) return;

  const now = Date.now();
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_TRACKS, 'readwrite');
      const store = tx.objectStore(STORE_TRACKS);
      for (const entry of entries) {
        const record: StoredOfflineTrack = {
          id: entry.track.id,
          userId,
          track: { ...entry.track, busy: false, error: null },
          samples: entry.samples && entry.samples.length > 0 ? entry.samples : null,
          syncState: entry.syncState,
          updatedAt: now,
        };
        store.put(record);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteOfflineTracks(trackIds: string[]): Promise<void> {
  if (trackIds.length === 0) return;
  const db = await openOfflineDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_TRACKS, 'readwrite');
      const store = tx.objectStore(STORE_TRACKS);
      for (const id of trackIds) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadOfflineTombstones(userId: string): Promise<StoredTrackTombstone[]> {
  const db = await openOfflineDb();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_TOMBSTONES, 'readonly');
      const store = tx.objectStore(STORE_TOMBSTONES);
      const index = store.index('userId');
      const request = index.getAll(IDBKeyRange.only(userId));
      request.onsuccess = () => {
        resolve(Array.isArray(request.result) ? (request.result as StoredTrackTombstone[]) : []);
      };
      request.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveOfflineTombstones(userId: string, trackIds: string[]): Promise<void> {
  if (trackIds.length === 0) return;
  const db = await openOfflineDb();
  if (!db) return;

  const now = Date.now();
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_TOMBSTONES, 'readwrite');
      const store = tx.objectStore(STORE_TOMBSTONES);
      for (const trackId of trackIds) {
        const tombstone: StoredTrackTombstone = {
          key: makeTombstoneKey(userId, trackId),
          userId,
          trackId,
          deletedAt: now,
        };
        store.put(tombstone);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteOfflineTombstones(userId: string, trackIds: string[]): Promise<void> {
  if (trackIds.length === 0) return;
  const db = await openOfflineDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_TOMBSTONES, 'readwrite');
      const store = tx.objectStore(STORE_TOMBSTONES);
      for (const trackId of trackIds) {
        store.delete(makeTombstoneKey(userId, trackId));
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
