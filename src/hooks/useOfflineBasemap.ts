'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  deleteOfflineBasemap,
  downloadOfflineBasemap,
  getOfflineBasemapMetadata,
  type OfflineBasemapMetadata,
} from '@/utils/offlineBasemapStore';

export interface OfflineBasemapControlState {
  isChecking: boolean;
  isAvailable: boolean;
  isDownloading: boolean;
  downloadProgress: number | null;
  metadata: OfflineBasemapMetadata | null;
  error: string | null;
  download: () => Promise<boolean>;
  remove: () => Promise<void>;
  refreshStatus: () => Promise<void>;
}

export function useOfflineBasemap(): OfflineBasemapControlState {
  const [isChecking, setIsChecking] = useState(true);
  const [metadata, setMetadata] = useState<OfflineBasemapMetadata | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const refreshStatus = useCallback(async () => {
    setIsChecking(true);
    try {
      const meta = await getOfflineBasemapMetadata();
      setMetadata(meta);
    } catch {
      setMetadata(null);
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [refreshStatus]);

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
  }, []);

  return {
    isChecking,
    isAvailable: metadata !== null,
    isDownloading,
    downloadProgress,
    metadata,
    error,
    download,
    remove,
    refreshStatus,
  };
}
