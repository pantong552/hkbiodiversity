'use client';

import { motion, useDragControls } from 'framer-motion';
import { BatteryCharging, ChevronDown, Pause, Play, ShieldAlert, Square, Trash2 } from 'lucide-react';
import type { TrailRecorderSnapshot } from '@/hooks/useTrailRecorder';

interface TrailRecorderCardProps {
  language: 'zh' | 'en';
  isMobileViewport?: boolean;
  isLocationTracking?: boolean;
  recorder: TrailRecorderSnapshot;
  onCollapse: () => void;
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
  isMobileViewport = false,
  isLocationTracking = false,
  recorder,
  onCollapse,
  onStart,
  onPause,
  onResume,
  onStopAndSave,
  onDiscard,
  onRequestBackgroundPermission,
  onOpenBatterySettings,
}: TrailRecorderCardProps) {
  const isZh = language === 'zh';
  const dragControls = useDragControls();
  const isIdle = recorder.state === 'idle';
  const isRecording = recorder.state === 'recording';
  const isPaused = recorder.state === 'paused';
  const distanceKm = (recorder.distanceMeters / 1000).toFixed(2);
  const elevGain = Math.round(recorder.elevationGainMeters);

  return (
    <motion.section
      aria-label={isZh ? '路線追蹤控制面板' : 'Trail tracking panel'}
      style={{ transformOrigin: 'center bottom' }}
      initial={
        isMobileViewport
          ? { y: '100%', opacity: 0 }
          : { opacity: 0, y: 18, scaleX: 0.42, scaleY: 0.35 }
      }
      animate={
        isMobileViewport
          ? { y: 0, opacity: 1 }
          : { opacity: 1, y: 0, scaleX: 1, scaleY: 1 }
      }
      exit={
        isMobileViewport
          ? { y: '100%', opacity: 0, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } }
          : { opacity: 0, y: 18, scaleX: 0.42, scaleY: 0.35, transition: { duration: 0.22, ease: [0.4, 0, 1, 1] } }
      }
      transition={
        isMobileViewport
          ? { type: 'spring', damping: 26, stiffness: 240 }
          : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }
      }
      drag={isMobileViewport ? 'y' : false}
      dragControls={dragControls}
      dragListener={false}
      dragConstraints={isMobileViewport ? { top: 0, bottom: 0 } : undefined}
      dragMomentum={false}
      dragElastic={isMobileViewport ? { top: 0.05, bottom: 0.8 } : undefined}
      onDragEnd={(_, info) => {
        if (isMobileViewport && (info.offset.y > 72 || info.velocity.y > 260)) {
          onCollapse();
        }
      }}
      onWheel={(event) => event.stopPropagation()}
      className={
        isMobileViewport
          ? `pointer-events-auto fixed inset-x-0 z-[25] rounded-t-[2rem] border-t border-slate-200/80 bg-white/98 px-4 pb-3.5 pt-2 text-slate-900 shadow-2xl shadow-slate-950/20 backdrop-blur-xl transition-[bottom] duration-300 ease-in-out ${
            isLocationTracking
              ? 'bottom-[calc(6.5rem+env(safe-area-inset-bottom))]'
              : 'bottom-[calc(3rem+env(safe-area-inset-bottom))]'
          }`
          : 'pointer-events-auto fixed inset-x-6 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-[25] mx-auto max-w-md rounded-2xl border border-slate-200/80 bg-white/95 px-4 py-3 text-slate-900 shadow-xl shadow-slate-950/12 backdrop-blur-xl min-[1101px]:bottom-5 min-[1101px]:z-[19]'
      }
    >
      {/* Mobile 抽屜拖曳把手 */}
      {isMobileViewport && (
        <div
          onPointerDown={(event) => {
            event.stopPropagation();
            dragControls.start(event);
          }}
          className="-mx-4 mb-1.5 flex cursor-grab touch-none justify-center py-1 active:cursor-grabbing"
          aria-hidden="true"
        >
          <span className="h-1.5 w-12 rounded-full bg-slate-200" />
        </div>
      )}

      {/* 標題列 */}
      <div
        onPointerDown={(event) => {
          if (!isMobileViewport) return;
          if (event.target instanceof Element && event.target.closest('button')) return;
          event.stopPropagation();
          dragControls.start(event);
        }}
        className={`flex items-center justify-between gap-2 ${isMobileViewport ? 'cursor-grab touch-none active:cursor-grabbing' : ''}`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`relative flex h-2.5 w-2.5 shrink-0 items-center justify-center rounded-full ${
              isRecording ? 'bg-rose-500' : isPaused ? 'bg-amber-500' : 'bg-slate-300'
            }`}
            aria-hidden="true"
          >
            {isRecording && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
            )}
          </span>
          <span className="truncate text-xs font-extrabold tracking-tight text-slate-900">
            {isRecording
              ? (isZh ? '路線追蹤中' : 'Tracking Active')
              : isPaused
                ? (isZh ? '已暫停追蹤' : 'Tracking Paused')
                : (isZh ? '路線追蹤' : 'Track Recording')}
          </span>
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
            {recorder.isNative
              ? (isZh ? '背景定位' : 'BG GPS')
              : (isZh ? '瀏覽器' : 'Web')}
          </span>
        </div>

        <button
          type="button"
          onClick={onCollapse}
          title={isZh ? '收合面板（不中斷記錄）' : 'Minimize panel'}
          aria-label={isZh ? '收合面板' : 'Minimize panel'}
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* 精簡 3 欄數據（保留文字標籤） */}
      <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
        <div>
          <div className="text-[10px] font-medium text-slate-400">{isZh ? '距離' : 'Dist'}</div>
          <div className="font-mono text-xs font-bold tabular-nums text-emerald-700">{distanceKm} km</div>
        </div>
        <div className="border-l border-slate-100">
          <div className="text-[10px] font-medium text-slate-400">{isZh ? '時間' : 'Time'}</div>
          <div className="font-mono text-xs font-bold tabular-nums text-slate-900">{formatDuration(recorder.elapsedMs)}</div>
        </div>
        <div className="border-l border-slate-100">
          <div className="text-[10px] font-medium text-slate-400">{isZh ? '爬升' : 'Gain'}</div>
          <div className="font-mono text-xs font-bold tabular-nums text-amber-700">+{elevGain} m</div>
        </div>
      </div>

      {/* 精簡點數 / 精度資訊 */}
      <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
        <span>{isZh ? `已記錄 ${recorder.points.length} 點` : `${recorder.points.length} pts`}</span>
        {recorder.accuracy !== null && (
          <span className="tabular-nums">
            {isZh ? `精度 ±${Math.round(recorder.accuracy)} m` : `±${Math.round(recorder.accuracy)} m`}
          </span>
        )}
      </div>

      {/* 操作列 */}
      {isIdle ? (
        <button
          type="button"
          onClick={onStart}
          className="mt-2.5 flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-rose-600 px-3 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700"
        >
          <span className="h-2.5 w-2.5 rounded-full bg-white" aria-hidden="true" />
          <span>{isZh ? '開始追蹤' : 'Start Tracking'}</span>
        </button>
      ) : (
        <div className="mt-2.5 flex items-center gap-1.5">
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
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>{isZh ? '繼續' : 'Resume'}</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onStopAndSave}
            className="flex h-8 flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl bg-emerald-600 px-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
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
      )}

      {/* 原生 APK 背景權限與電池設定提醒 */}
      {recorder.isNative && (!recorder.hasBackgroundLocation || !recorder.ignoringBatteryOptimizations) && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {!recorder.hasBackgroundLocation && (
            <button
              type="button"
              onClick={onRequestBackgroundPermission}
              className="flex cursor-pointer items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800 ring-1 ring-amber-200 transition hover:bg-amber-100"
            >
              <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{isZh ? '永遠允許定位' : 'Allow BG GPS'}</span>
            </button>
          )}
          {!recorder.ignoringBatteryOptimizations && (
            <button
              type="button"
              onClick={onOpenBatterySettings}
              className="flex cursor-pointer items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-700 transition hover:bg-slate-200"
            >
              <BatteryCharging className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{isZh ? '電池無限制' : 'Unrestricted Battery'}</span>
            </button>
          )}
        </div>
      )}

      {recorder.error && (
        <p className="mt-1.5 text-[10px] font-medium text-rose-600">{recorder.error}</p>
      )}
      {isMobileViewport && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-full -mt-px h-32 bg-white/98"
        />
      )}
    </motion.section>
  );
}
