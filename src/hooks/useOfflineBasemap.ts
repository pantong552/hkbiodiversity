'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  deleteOfflineBasemap,
  downloadOfflineBasemap,
  getOfflineBasemapMetadata,
  syncPmtilesSource,
  type OfflineBasemapMetadata,
} from '@/utils/offlineBasemapStore';

export interface OfflineBasemapControlState {
  isChecking: boolean;
  isAvailable: boolean;
  isEnabled: boolean;
  isDownloading: boolean;
  downloadProgress: number | null;
  metadata: OfflineBasemapMetadata | null;
  error: string | null;
  download: () => Promise<boolean>;
  remove: () => Promise<void>;
  setEnabled: (enabled: boolean) => void;
  autoEnableIfAvailable: () => void;
  reportError: (message: string | null) => void;
  refreshStatus: () => Promise<void>;
}

async function isEffectivelyOffline(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  if (!navigator.onLine) return true;
  // 部分 Android WebView 在飛航模式下仍會回報 navigator.onLine = true，
  // 透過 1.5 秒逾時的輕量探測確認是否處於真實離線狀態。
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch('/api/offline-manifest', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    return !res.ok;
  } catch {
    return true;
  } finally {
    window.clearTimeout(timer);
  }
}

export function useOfflineBasemap(): OfflineBasemapControlState {
  const [isChecking, setIsChecking] = useState(true);
  const [metadata, setMetadata] = useState<OfflineBasemapMetadata | null>(null);
  const [isEnabled, setIsEnabledState] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const hasAutoEnabledRef = useRef(false);

  const refreshStatus = useCallback(async () => {
    setIsChecking(true);
    try {
      const meta = await getOfflineBasemapMetadata();
      setMetadata(meta);
      if (!meta) {
        setIsEnabledState(false);
        return;
      }
      // 離線開啟 GIS 時，若已下載離線底圖則預設自動啟用（並先確保 PMTiles 本機來源就緒）
      if (!hasAutoEnabledRef.current && (await isEffectivelyOffline())) {
        hasAutoEnabledRef.current = true;
        const synced = await syncPmtilesSource();
        if (!synced) {
          setError('找不到本機離線底圖檔案，請重新下載');
        }
        setIsEnabledState(true);
      }
    } catch {
      setMetadata(null);
      setIsEnabledState(false);
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
    const handleOffline = () => {
      if (!hasAutoEnabledRef.current) {
        void refreshStatus();
      }
    };
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      abortControllerRef.current?.abort();
    };
  }, [refreshStatus]);

  const setEnabled = useCallback((next: boolean) => {
    hasAutoEnabledRef.current = true;
    setError(null);
    if (!next) {
      setIsEnabledState(false);
      return;
    }
    // 先確保 PMTiles protocol 已綁定本機離線檔，避免切換 style 時誤走遠端網路
    void syncPmtilesSource().then((synced) => {
      if (!synced) {
        setError('找不到本機離線底圖檔案，請重新下載');
      }
      setIsEnabledState(true);
    });
  }, []);

  const autoEnableIfAvailable = useCallback(() => {
    if (hasAutoEnabledRef.current || !metadata) return;
    hasAutoEnabledRef.current = true;
    setError(null);
    void syncPmtilesSource().then((synced) => {
      if (!synced) {
        setError('找不到本機離線底圖檔案，請重新下載');
      }
      setIsEnabledState(true);
    });
  }, [metadata]);

  const reportError = useCallback((message: string | null) => {
    setError(message);
  }, []);

  const download = useCallback(async (): Promise<boolean> => {
    if (isDownloading) return false;
    setError(null);
    setIsDownloading(true);
    setDownloadProgress(0);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const nextMeta = await downloadOfflineBasemap(
        (progress) => setDownloadProgress(progress),
        controller.signal,
      );
      setMetadata(nextMeta);
      return true;
    } catch (err) {
      if (controller.signal.aborted) {
        return false;
      }
      const message = err instanceof Error ? err.message : 'Download failed';
      setError(message);
      return false;
    } finally {
      abortControllerRef.current = null;
      setIsDownloading(false);
      setDownloadProgress(null);
    }
  }, [isDownloading]);

  const remove = useCallback(async () => {
    setError(null);
    await deleteOfflineBasemap();
    setMetadata(null);
    setIsEnabledState(false);
  }, []);

  return {
    isChecking,
    isAvailable: metadata !== null,
    isEnabled: metadata !== null && isEnabled,
    isDownloading,
    downloadProgress,
    metadata,
    error,
    download,
    remove,
    setEnabled,
    autoEnableIfAvailable,
    reportError,
    refreshStatus,
  };
}
