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
  refreshStatus: () => Promise<void>;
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
      const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
      if (isOfflineNow && !hasAutoEnabledRef.current) {
        hasAutoEnabledRef.current = true;
        await syncPmtilesSource();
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
    if (!next) {
      setIsEnabledState(false);
      return;
    }
    // 先確保 PMTiles protocol 已綁定本機離線檔，避免切換 style 時誤走遠端網路
    void syncPmtilesSource().finally(() => {
      setIsEnabledState(true);
    });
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
    refreshStatus,
  };
}
