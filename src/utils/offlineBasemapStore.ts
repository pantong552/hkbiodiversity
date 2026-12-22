import type { StyleSpecification } from 'maplibre-gl';
import { FileSource, PMTiles, Protocol, type RangeResponse, type Source } from 'pmtiles';

export const HK_PMTILES_URL =
  process.env.NEXT_PUBLIC_HK_PMTILES_URL || 'https://tiles.hkbiodiversity.org/hk.pmtiles';

const OPFS_DIR_NAME = 'hkbiodiversity-offline-maps';
const OPFS_FILE_NAME = 'hk.pmtiles';
const OPFS_META_NAME = 'hk.pmtiles.meta.json';

const IDB_NAME = 'hkbiodiversity-offline-basemap';
const IDB_VERSION = 1;
const IDB_STORE_NAME = 'files';
const IDB_FILE_KEY = 'hk-pmtiles';
const IDB_META_KEY = 'hk-pmtiles-meta';

const STYLE_CACHE_NAME = 'hkbiodiversity-offline-osm-bright-v1';
const SW_STATIC_CACHE_NAMES = ['hkbc-static-v2', 'hkbc-static-v1'];
const STYLE_CACHE_URLS = [
  '/api/map/osm-bright?language=zh&source=offline',
  '/api/map/osm-bright?language=en&source=offline',
  '/map-styles/osm-bright/sprite.json',
  '/map-styles/osm-bright/sprite.png',
  '/map-styles/osm-bright/sprite@2x.json',
  '/map-styles/osm-bright/sprite@2x.png',
];

/**
 * 直接從 Cache API 讀取已快取的離線 OSM Bright StyleSpecification，
 * 讓離線冷啟動時即使 Service Worker 尚未接管也能直接渲染離線底圖。
 */
export async function loadCachedOfflineOsmStyle(
  language: 'zh' | 'en',
): Promise<StyleSpecification | null> {
  if (typeof caches === 'undefined') return null;
  const candidateUrls = [
    `/api/map/osm-bright?language=${language}&source=offline`,
    `/api/map/osm-bright?language=${language === 'zh' ? 'en' : 'zh'}&source=offline`,
  ];
  const cacheNames = [STYLE_CACHE_NAME, ...SW_STATIC_CACHE_NAMES];

  for (const cacheName of cacheNames) {
    try {
      const cache = await caches.open(cacheName);
      for (const url of candidateUrls) {
        const res = await cache.match(url);
        if (res && res.ok) {
          const parsed = (await res.json()) as StyleSpecification;
          if (parsed && typeof parsed === 'object' && parsed.version === 8) {
            return parsed;
          }
        }
      }
    } catch {
      // 忽略單一快取讀取失敗，繼續嘗試下一個快取
    }
  }
  return null;
}

export interface OfflineBasemapMetadata {
  url: string;
  sizeBytes: number;
  updatedAt: string;
  storage: 'opfs' | 'indexeddb';
}

/**
 * 將本機 FileSource 包裝成以遠端 HK_PMTILES_URL 為 key 的 PMTiles Source，
 * 讓 MapLibre 請求 pmtiles://https://tiles.hkbiodiversity.org/hk.pmtiles 時
 * 能無縫改讀本機離線檔案。
 */
class AliasedFileSource implements Source {
  private readonly inner: FileSource;
  private readonly aliasKey: string;

  constructor(file: File, aliasKey: string) {
    this.inner = new FileSource(file);
    this.aliasKey = aliasKey;
  }

  getKey(): string {
    return this.aliasKey;
  }

  async getBytes(
    offset: number,
    length: number,
  ): Promise<RangeResponse> {
    return this.inner.getBytes(offset, length);
  }
}

let pmtilesProtocol: Protocol | null = null;
let protocolRegistered = false;
let syncPromise: Promise<boolean> | null = null;

function isOpfsSupported(): boolean {
  return (
    typeof navigator !== 'undefined'
    && typeof navigator.storage !== 'undefined'
    && typeof navigator.storage.getDirectory === 'function'
  );
}

async function getOpfsDirectory(create: boolean): Promise<FileSystemDirectoryHandle | null> {
  if (!isOpfsSupported()) return null;
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(OPFS_DIR_NAME, { create });
  } catch {
    return null;
  }
}

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(IDB_STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(key: string, value: unknown): Promise<void> {
  const db = await openIdb();
  if (!db) throw new Error('IndexedDB is unavailable');
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
    tx.objectStore(IDB_STORE_NAME).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to write offline basemap'));
  });
}

async function idbDelete(key: string): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
    tx.objectStore(IDB_STORE_NAME).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

/**
 * 將 OSM Bright 樣式與 sprite 圖示預先快取至 Cache API，方便離線環境使用。
 */
async function cacheOfflineStyleAssets(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(STYLE_CACHE_NAME);
    await Promise.allSettled(
      STYLE_CACHE_URLS.map(async (url) => {
        const res = await fetch(url);
        if (res.ok) {
          await cache.put(url, res);
        }
      }),
    );
  } catch (error) {
    console.warn('Unable to cache offline OSM Bright style assets:', error);
  }
}

export async function getOfflineBasemapMetadata(): Promise<OfflineBasemapMetadata | null> {
  // 優先檢查 OPFS
  const dir = await getOpfsDirectory(false);
  if (dir) {
    try {
      const fileHandle = await dir.getFileHandle(OPFS_FILE_NAME, { create: false });
      const file = await fileHandle.getFile();
      if (file.size > 0) {
        let updatedAt = new Date(file.lastModified).toISOString();
        try {
          const metaHandle = await dir.getFileHandle(OPFS_META_NAME, { create: false });
          const metaFile = await metaHandle.getFile();
          const parsed = JSON.parse(await metaFile.text()) as Partial<OfflineBasemapMetadata>;
          if (typeof parsed.updatedAt === 'string') {
            updatedAt = parsed.updatedAt;
          }
        } catch {
          // 忽略 metadata 讀取失敗，改用檔案修改時間
        }
        return {
          url: HK_PMTILES_URL,
          sizeBytes: file.size,
          updatedAt,
          storage: 'opfs',
        };
      }
    } catch {
      // OPFS 尚無檔案，改查 IndexedDB
    }
  }

  const idbMeta = await idbGet<OfflineBasemapMetadata>(IDB_META_KEY);
  if (idbMeta && idbMeta.sizeBytes > 0) {
    return idbMeta;
  }
  return null;
}

export async function getOfflineBasemapFile(): Promise<File | null> {
  const dir = await getOpfsDirectory(false);
  if (dir) {
    try {
      const fileHandle = await dir.getFileHandle(OPFS_FILE_NAME, { create: false });
      const file = await fileHandle.getFile();
      if (file.size > 0) return file;
    } catch {
      // 忽略，改查 IndexedDB
    }
  }

  const blob = await idbGet<Blob>(IDB_FILE_KEY);
  if (blob && blob.size > 0) {
    return new File([blob], OPFS_FILE_NAME, { type: 'application/octet-stream' });
  }
  return null;
}

export async function isOfflineBasemapAvailable(): Promise<boolean> {
  return (await getOfflineBasemapMetadata()) !== null;
}

export async function downloadOfflineBasemap(
  onProgress?: (percent: number | null) => void,
  signal?: AbortSignal,
): Promise<OfflineBasemapMetadata> {
  onProgress?.(0);
  const response = await fetch(HK_PMTILES_URL, { signal });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const totalBytes = Number(response.headers.get('content-length')) || 0;
  const reader = response.body?.getReader();
  const updatedAt = new Date().toISOString();

  // 優先串流寫入 OPFS，避免大檔佔用過多記憶體
  const dir = await getOpfsDirectory(true);
  if (dir && reader) {
    try {
      const fileHandle = await dir.getFileHandle(OPFS_FILE_NAME, { create: true });
      const writable = await fileHandle.createWritable();
      let receivedBytes = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          await writable.write(value);
          receivedBytes += value.byteLength;
          if (totalBytes > 0) {
            onProgress?.(Math.min(99, Math.round((receivedBytes / totalBytes) * 100)));
          } else {
            onProgress?.(null);
          }
        }
        await writable.close();
      } catch (err) {
        await writable.abort();
        throw err;
      }

      const metadata: OfflineBasemapMetadata = {
        url: HK_PMTILES_URL,
        sizeBytes: receivedBytes,
        updatedAt,
        storage: 'opfs',
      };
      const metaHandle = await dir.getFileHandle(OPFS_META_NAME, { create: true });
      const metaWritable = await metaHandle.createWritable();
      await metaWritable.write(JSON.stringify(metadata));
      await metaWritable.close();

      await cacheOfflineStyleAssets();
      await syncPmtilesSource();
      onProgress?.(100);
      return metadata;
    } catch (opfsError) {
      if (signal?.aborted) throw opfsError;
      console.warn('OPFS write failed, falling back to IndexedDB:', opfsError);
    }
  }

  // Fallback：若 OPFS 不可用，重新以 Blob 方式存入 IndexedDB
  const fallbackResponse = reader ? await fetch(HK_PMTILES_URL, { signal }) : response;
  if (!fallbackResponse.ok) {
    throw new Error(`HTTP ${fallbackResponse.status}`);
  }
  const fallbackTotal = Number(fallbackResponse.headers.get('content-length')) || 0;
  const fallbackReader = fallbackResponse.body?.getReader();
  let blob: Blob;

  if (fallbackReader) {
    const chunks: Uint8Array[] = [];
    let receivedBytes = 0;
    while (true) {
      const { done, value } = await fallbackReader.read();
      if (done) break;
      if (!value) continue;
      chunks.push(value);
      receivedBytes += value.byteLength;
      if (fallbackTotal > 0) {
        onProgress?.(Math.min(99, Math.round((receivedBytes / fallbackTotal) * 100)));
      } else {
        onProgress?.(null);
      }
    }
    blob = new Blob(chunks as BlobPart[], { type: 'application/octet-stream' });
  } else {
    blob = await fallbackResponse.blob();
  }

  const metadata: OfflineBasemapMetadata = {
    url: HK_PMTILES_URL,
    sizeBytes: blob.size,
    updatedAt,
    storage: 'indexeddb',
  };
  await idbPut(IDB_FILE_KEY, blob);
  await idbPut(IDB_META_KEY, metadata);
  await cacheOfflineStyleAssets();
  await syncPmtilesSource();
  onProgress?.(100);
  return metadata;
}

export async function deleteOfflineBasemap(): Promise<void> {
  const dir = await getOpfsDirectory(false);
  if (dir) {
    try {
      await dir.removeEntry(OPFS_FILE_NAME);
    } catch {
      // 忽略不存在
    }
    try {
      await dir.removeEntry(OPFS_META_NAME);
    } catch {
      // 忽略不存在
    }
  }

  await idbDelete(IDB_FILE_KEY);
  await idbDelete(IDB_META_KEY);

  if (typeof caches !== 'undefined') {
    try {
      await caches.delete(STYLE_CACHE_NAME);
    } catch {
      // 忽略
    }
  }

  await syncPmtilesSource();
}

/**
 * 依據本機是否已有離線檔案，即時更新 PMTiles protocol 的資料來源。
 * 使用共用 Promise 避免併發呼叫時回傳 false 或發生競態條件。
 */
export async function syncPmtilesSource(): Promise<boolean> {
  if (!pmtilesProtocol) return false;
  if (syncPromise) return syncPromise;

  syncPromise = (async () => {
    try {
      const file = await getOfflineBasemapFile();
      if (file) {
        const localSource = new AliasedFileSource(file, HK_PMTILES_URL);
        pmtilesProtocol.add(new PMTiles(localSource));
        return true;
      }
      pmtilesProtocol.tiles.delete(HK_PMTILES_URL);
      return false;
    } catch (error) {
      console.warn('Failed to sync PMTiles source:', error);
      return false;
    } finally {
      syncPromise = null;
    }
  })();

  return syncPromise;
}

/**
 * 向 MapLibre 註冊全域單例 pmtiles:// 協定，並自動偵測本機離線底圖。
 */
export function ensurePmtilesProtocol(
  addProtocol: (
    customProtocol: string,
    loadFn: Protocol['tile'],
  ) => void,
): void {
  if (typeof window === 'undefined') return;
  if (!protocolRegistered) {
    pmtilesProtocol = new Protocol();
    addProtocol('pmtiles', pmtilesProtocol.tile);
    protocolRegistered = true;
    void syncPmtilesSource();
  }
}
