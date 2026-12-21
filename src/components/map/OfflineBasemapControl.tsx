'use client';

import { Download, HardDrive, LoaderCircle, RefreshCw, Trash2 } from 'lucide-react';
import type { OfflineBasemapControlState } from '@/hooks/useOfflineBasemap';

interface OfflineBasemapControlProps {
  language: 'zh' | 'en';
  state: OfflineBasemapControlState;
  onUpdated?: () => void;
}

function formatBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export function OfflineBasemapControl({
  language,
  state,
  onUpdated,
}: OfflineBasemapControlProps) {
  const {
    isChecking,
    isAvailable,
    isDownloading,
    downloadProgress,
    metadata,
    error,
    download,
    remove,
  } = state;

  const isZh = language === 'zh';

  const handleDownload = async () => {
    const ok = await download();
    if (ok) onUpdated?.();
  };

  const handleRemove = async () => {
    await remove();
    onUpdated?.();
  };

  return (
    <div className="mb-3 rounded-2xl border border-slate-200/90 bg-slate-50/90 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${
              isAvailable ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200/80 text-slate-600'
            }`}
          >
            {isChecking || isDownloading
              ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
              : <HardDrive className="h-3.5 w-3.5" />}
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-slate-800">
              {isZh ? '香港離線底圖' : 'HK Offline Map'}
            </p>
            <p className="truncate text-[10px] font-medium text-slate-500">
              {isChecking
                ? (isZh ? '檢查裝置快取…' : 'Checking cache…')
                : isDownloading
                  ? (downloadProgress !== null
                    ? `${isZh ? '下載中' : 'Downloading'} ${downloadProgress}%`
                    : (isZh ? '下載中…' : 'Downloading…'))
                  : isAvailable && metadata
                    ? (isZh
                      ? `已離線儲存（${formatBytes(metadata.sizeBytes)}）`
                      : `Saved offline (${formatBytes(metadata.sizeBytes)})`)
                    : (isZh ? 'OpenMapTiles 向量（約 63 MB）' : 'OpenMapTiles vector (~63 MB)')}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {!isChecking && isAvailable && !isDownloading && (
            <>
              <button
                type="button"
                onClick={handleDownload}
                title={isZh ? '更新香港離線底圖' : 'Update offline map'}
                aria-label={isZh ? '更新香港離線底圖' : 'Update offline map'}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-emerald-300 hover:text-emerald-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRemove}
                title={isZh ? '刪除離線底圖' : 'Delete offline map'}
                aria-label={isZh ? '刪除離線底圖' : 'Delete offline map'}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          {!isChecking && !isAvailable && !isDownloading && (
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-xl bg-emerald-600 px-2.5 text-[11px] font-bold text-white shadow-sm transition hover:bg-emerald-700"
            >
              <Download className="h-3 w-3" />
              {isZh ? '下載' : 'Download'}
            </button>
          )}
        </div>
      </div>

      {isDownloading && (
        <div
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={downloadProgress ?? undefined}
        >
          <div
            className={`h-full rounded-full bg-emerald-600 transition-[width] duration-200 ${
              downloadProgress === null ? 'w-1/3 animate-pulse' : ''
            }`}
            style={downloadProgress === null ? undefined : { width: `${downloadProgress}%` }}
          />
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 px-2 py-1 text-[10px] font-medium text-red-700">
          {isZh ? `下載失敗：${error}` : `Download failed: ${error}`}
        </p>
      )}
    </div>
  );
}
