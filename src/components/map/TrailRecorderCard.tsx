'use client';

import { BatteryCharging, Pause, Play, Radio, ShieldAlert, Square, Trash2 } from 'lucide-react';
import type { TrailRecorderSnapshot } from '@/hooks/useTrailRecorder';

interface TrailRecorderCardProps {
  language: 'zh' | 'en';
  recorder: TrailRecorderSnapshot;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onStopAndSave: () => void;
  onDiscard: () => void;
  onRequestBackgroundPermission: () => void;
  onOpenBatterySettings: () => void;
}

function formatDuration(elapsedMs: number): string {
  const totalSec = Math.floor(Math.max(0, elapsedMs) / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export default function TrailRecorderCard({
  language,
  recorder,
  onStart,
  onPause,
  onResume,
  onStopAndSave,
  onDiscard,
  onRequestBackgroundPermission,
  onOpenBatterySettings,
}: TrailRecorderCardProps) {
  const isZh = language === 'zh';
  const isIdle = recorder.state === 'idle';
  const isRecording = recorder.state === 'recording';
  const isPaused = recorder.state === 'paused';
  const distanceKm = (recorder.distanceMeters / 1000).toFixed(2);
  const elevGain = Math.round(recorder.elevationGainMeters);

  return (
    <div
      className={`mt-2.5 rounded-2xl border p-2.5 shadow-xs transition ${
        isRecording
          ? 'border-rose-200 bg-rose-50/70'
          : isPaused
            ? 'border-amber-200 bg-amber-50/70'
            : 'border-emerald-200/80 bg-emerald-50/40'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className={`relative flex h-2.5 w-2.5 shrink-0 items-center justify-center rounded-full ${
              isRecording ? 'bg-rose-500' : isPaused ? 'bg-amber-500' : 'bg-emerald-500'
            }`}
            aria-hidden="true"
          >
            {isRecording && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
            )}
          </span>
          <span className="truncate text-[11px] font-bold text-slate-800">
            {isRecording
              ? (isZh ? '正在記錄步行路線' : 'Recording Track')
              : isPaused
                ? (isZh ? '已暫停記錄' : 'Recording Paused')
                : (isZh ? '戶外步行記錄' : 'Live Track Recorder')}
          </span>
        </div>

        <span className="shrink-0 rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
          {recorder.isNative
            ? (isZh ? '背景定位' : 'BG GPS')
            : (isZh ? '瀏覽器定位' : 'Web GPS')}
        </span>
      </div>

      {isIdle ? (
        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={onStart}
            className="flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white transition hover:bg-slate-800"
          >
            <Radio className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
            <span>{isZh ? '開始記錄' : 'Start Recording'}</span>
          </button>
        </div>
      ) : (
        <>
          <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-xl bg-white/85 px-2 py-1.5 text-center">
            <div>
              <div className="text-[10px] font-medium text-slate-500">{isZh ? '距離' : 'Dist'}</div>
              <div className="font-mono text-xs font-bold text-slate-900">{distanceKm} km</div>
            </div>
            <div className="border-x border-slate-100">
              <div className="text-[10px] font-medium text-slate-500">{isZh ? '時間' : 'Time'}</div>
              <div className="font-mono text-xs font-bold text-slate-900">{formatDuration(recorder.elapsedMs)}</div>
            </div>
            <div>
              <div className="text-[10px] font-medium text-slate-500">{isZh ? '爬升' : 'Gain'}</div>
              <div className="font-mono text-xs font-bold text-slate-900">+{elevGain} m</div>
            </div>
          </div>

          <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
            <span>
              {isZh ? `已記錄 ${recorder.points.length} 點` : `${recorder.points.length} pts`}
            </span>
            {recorder.accuracy !== null && (
              <span>
                {isZh ? `精度 ±${Math.round(recorder.accuracy)} m` : `±${Math.round(recorder.accuracy)} m`}
              </span>
            )}
          </div>

          <div className="mt-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={isRecording ? onPause : onResume}
              className="flex h-8 flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
            >
              {isRecording ? (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isZh ? '暫停' : 'Pause'}</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isZh ? '繼續' : 'Resume'}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onStopAndSave}
              className="flex h-8 flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl bg-emerald-600 px-2.5 text-xs font-bold text-white transition hover:bg-emerald-700"
            >
              <Square className="h-3 w-3 fill-current" aria-hidden="true" />
              <span>{isZh ? '停止並儲存' : 'Save'}</span>
            </button>
            <button
              type="button"
              onClick={onDiscard}
              title={isZh ? '放棄本次記錄' : 'Discard recording'}
              aria-label={isZh ? '放棄本次記錄' : 'Discard recording'}
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-rose-200 bg-white text-rose-600 transition hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </>
      )}

      {recorder.isNative && (!recorder.hasBackgroundLocation || !recorder.ignoringBatteryOptimizations) && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {!recorder.hasBackgroundLocation && (
            <button
              type="button"
              onClick={onRequestBackgroundPermission}
              className="flex cursor-pointer items-center gap-1 rounded-lg bg-amber-100/90 px-2 py-1 text-[10px] font-semibold text-amber-900 transition hover:bg-amber-200/80"
            >
              <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{isZh ? '啟用背景永遠定位' : 'Allow BG Location'}</span>
            </button>
          )}
          {!recorder.ignoringBatteryOptimizations && (
            <button
              type="button"
              onClick={onOpenBatterySettings}
              className="flex cursor-pointer items-center gap-1 rounded-lg bg-slate-200/80 px-2 py-1 text-[10px] font-semibold text-slate-800 transition hover:bg-slate-300/80"
            >
              <BatteryCharging className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{isZh ? '關閉電池最佳化' : 'Battery Unrestricted'}</span>
            </button>
          )}
        </div>
      )}

      {recorder.error && (
        <p className="mt-1.5 text-[10px] font-medium text-rose-600">{recorder.error}</p>
      )}
    </div>
  );
}
