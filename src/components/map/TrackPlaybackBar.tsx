'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useDragControls } from 'framer-motion';
import { Crosshair, Pause, Play, RotateCcw, X } from 'lucide-react';
import {
  interpolatePlaybackAtTime,
  type PlaybackFrame,
  type PlaybackTimeline,
} from '@/utils/gpx';

const SPEED_STEPS = [1, 2, 5, 10, 20, 30, 60, 120] as const;
// HUD 文字與進度條節流至 ~8.3 FPS (120ms)，而地圖游標與鏡頭跟隨走 requestAnimationFrame 60FPS 原生 API
const HUD_UPDATE_INTERVAL_MS = 120;

interface TrackPlaybackBarProps {
  trackName: string;
  timeline: PlaybackTimeline;
  language: 'zh' | 'en';
  isMobileViewport?: boolean;
  followCamera: boolean;
  onToggleFollowCamera: () => void;
  onFrameChange: (frame: PlaybackFrame) => void;
  onClose: () => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function formatClockTime(timestampMs: number): string {
  const date = new Date(timestampMs);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
}

export default function TrackPlaybackBar({
  trackName,
  timeline,
  language,
  isMobileViewport = false,
  followCamera,
  onToggleFollowCamera,
  onFrameChange,
  onClose,
}: TrackPlaybackBarProps) {
  const isZh = language === 'zh';
  const dragControls = useDragControls();
  const [isPlaying, setIsPlaying] = useState(true);
  const [speedIndex, setSpeedIndex] = useState<number>(3); // 預設 10x
  const speed = SPEED_STEPS[speedIndex];
  const [hudElapsedMs, setHudElapsedMs] = useState(0);

  const lastRafTimeRef = useRef<number | null>(null);
  const lastHudUpdateRef = useRef(0);
  const elapsedMsRef = useRef(0);
  const onFrameChangeRef = useRef(onFrameChange);

  useEffect(() => {
    onFrameChangeRef.current = onFrameChange;
  }, [onFrameChange]);

  const frame = useMemo(
    () => interpolatePlaybackAtTime(timeline, hudElapsedMs),
    [timeline, hudElapsedMs],
  );

  // 立即更新 MapLibre 原生游標/鏡頭，並視情況同步 HUD
  const commitElapsed = useCallback((nextElapsed: number, forceHud: boolean, nowMs?: number) => {
    const clamped = Math.max(0, Math.min(nextElapsed, timeline.totalDurationMs));
    elapsedMsRef.current = clamped;
    onFrameChangeRef.current(interpolatePlaybackAtTime(timeline, clamped));

    const now = nowMs ?? performance.now();
    if (forceHud || now - lastHudUpdateRef.current >= HUD_UPDATE_INTERVAL_MS) {
      lastHudUpdateRef.current = now;
      setHudElapsedMs(clamped);
    }
    return clamped;
  }, [timeline]);

  // 切換路線時重設至起點並通知地圖
  useEffect(() => {
    lastRafTimeRef.current = null;
    lastHudUpdateRef.current = 0;
    elapsedMsRef.current = 0;
    setHudElapsedMs(0);
    setIsPlaying(true);
    onFrameChangeRef.current(interpolatePlaybackAtTime(timeline, 0));
  }, [timeline]);

  // 60FPS requestAnimationFrame 驅動原生 MapLibre 游標與鏡頭跟隨（零 React 全頁重繪）
  useEffect(() => {
    if (!isPlaying) {
      lastRafTimeRef.current = null;
      return;
    }

    let rafId = 0;
    const step = (now: number) => {
      if (lastRafTimeRef.current === null) {
        lastRafTimeRef.current = now;
      }
      const deltaRealMs = Math.max(0, now - lastRafTimeRef.current);
      lastRafTimeRef.current = now;
      const next = elapsedMsRef.current + deltaRealMs * speed;

      if (next >= timeline.totalDurationMs) {
        commitElapsed(timeline.totalDurationMs, true, now);
        setIsPlaying(false);
        return;
      }

      commitElapsed(next, false, now);
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [commitElapsed, isPlaying, speed, timeline.totalDurationMs]);

  const progressRatio = timeline.totalDurationMs > 0
    ? Math.min(1, Math.max(0, hudElapsedMs / timeline.totalDurationMs))
    : 0;
  const speedRatio = SPEED_STEPS.length > 1
    ? speedIndex / (SPEED_STEPS.length - 1)
    : 0;

  return (
    <motion.section
      aria-label={isZh ? '軌跡時間進程播放器' : 'Track timeline player'}
      initial={isMobileViewport ? { y: '100%' } : { opacity: 0, y: 16, scale: 0.98 }}
      animate={isMobileViewport ? { y: 0 } : { opacity: 1, y: 0, scale: 1 }}
      exit={isMobileViewport ? { y: '100%' } : { opacity: 0, y: 16, scale: 0.98 }}
      transition={{ type: 'spring', damping: 26, stiffness: 240 }}
      drag={isMobileViewport ? 'y' : false}
      dragControls={dragControls}
      dragListener={false}
      dragConstraints={isMobileViewport ? { top: 0, bottom: 0 } : undefined}
      dragMomentum={false}
      dragElastic={isMobileViewport ? { top: 0.05, bottom: 0.8 } : undefined}
      onDragEnd={(_, info) => {
        if (isMobileViewport && (info.offset.y > 72 || info.velocity.y > 260)) {
          onClose();
        }
      }}
      onWheel={(event) => event.stopPropagation()}
      className={
        isMobileViewport
          ? 'pointer-events-auto fixed inset-x-0 bottom-[calc(3rem+env(safe-area-inset-bottom))] z-[100] rounded-t-[2rem] border-t border-slate-200/80 bg-white/98 px-4 pb-3.5 pt-2 text-slate-900 shadow-2xl shadow-slate-950/20 backdrop-blur-xl'
          : 'pointer-events-auto fixed inset-x-6 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-[105] mx-auto max-w-lg rounded-2xl border border-slate-200/80 bg-white/95 px-4 py-3 text-slate-900 shadow-xl shadow-slate-950/12 backdrop-blur-xl min-[1101px]:bottom-5 min-[1101px]:z-[900]'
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
          if (event.target instanceof Element && event.target.closest('button, input')) return;
          event.stopPropagation();
          dragControls.start(event);
        }}
        className={`flex items-center justify-between gap-2 ${isMobileViewport ? 'cursor-grab touch-none active:cursor-grabbing' : ''}`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-xs font-extrabold tracking-tight text-slate-900">
            {trackName}
          </span>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              timeline.hasRealTimestamps
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            {timeline.hasRealTimestamps
              ? (isZh ? '真實時間' : 'Real')
              : (isZh ? '估算時間' : 'Est.')}
          </span>
          {frame.stationary && (
            <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
              {isZh ? '停留中' : 'Stopped'}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onToggleFollowCamera}
            title={isZh ? '鏡頭跟隨游標' : 'Follow marker'}
            aria-label={isZh ? '鏡頭跟隨游標' : 'Follow marker'}
            aria-pressed={followCamera}
            className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition ${
              followCamera
                ? 'bg-emerald-50 text-emerald-700'
                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={isZh ? '關閉播放器' : 'Close playback'}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 數據列（保留文字標籤） */}
      <div className="mt-2 grid grid-cols-4 gap-1.5 text-center">
        <div>
          <div className="text-[10px] font-medium text-slate-400">{isZh ? '時間' : 'Clock'}</div>
          <div className="font-mono text-xs font-bold tabular-nums text-slate-900">
            {formatClockTime(frame.currentTimeMs)}
          </div>
        </div>
        <div className="border-l border-slate-100">
          <div className="text-[10px] font-medium text-slate-400">{isZh ? '距離' : 'Dist'}</div>
          <div className="font-mono text-xs font-bold tabular-nums text-emerald-700">
            {(frame.distanceMeters / 1000).toFixed(2)} km
          </div>
        </div>
        <div className="border-l border-slate-100">
          <div className="text-[10px] font-medium text-slate-400">{isZh ? '速度' : 'Speed'}</div>
          <div className="font-mono text-xs font-bold tabular-nums text-sky-700">
            {frame.speedKmh.toFixed(1)} km/h
          </div>
        </div>
        <div className="border-l border-slate-100">
          <div className="text-[10px] font-medium text-slate-400">{isZh ? '海拔' : 'Elev'}</div>
          <div className="font-mono text-xs font-bold tabular-nums text-amber-700">
            {frame.alt !== undefined ? `${Math.round(frame.alt)} m` : '--'}
          </div>
        </div>
      </div>

      {/* 時間軸進度條 */}
      <div className="mt-2 flex items-center gap-2">
        <span className="w-10 shrink-0 font-mono text-[10px] tabular-nums text-slate-500">
          {formatDuration(hudElapsedMs)}
        </span>
        <input
          type="range"
          min={0}
          max={timeline.totalDurationMs}
          step={100}
          value={hudElapsedMs}
          aria-label={isZh ? '軌跡播放進度' : 'Track playback progress'}
          onChange={(e) => {
            commitElapsed(Number(e.target.value), true);
          }}
          className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-slate-200 accent-emerald-600"
          style={{
            background: `linear-gradient(to right, #059669 ${progressRatio * 100}%, #e2e8f0 ${progressRatio * 100}%)`,
          }}
        />
        <span className="w-10 shrink-0 text-right font-mono text-[10px] tabular-nums text-slate-400">
          {formatDuration(timeline.totalDurationMs)}
        </span>
      </div>

      {/* 播放控制與精簡倍速拉條 */}
      <div className="mt-2.5 flex items-center justify-between gap-3">
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (!isPlaying && elapsedMsRef.current >= timeline.totalDurationMs) {
                commitElapsed(0, true);
              }
              setIsPlaying((playing) => !playing);
            }}
            aria-label={isPlaying ? (isZh ? '暫停' : 'Pause') : (isZh ? '播放' : 'Play')}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-emerald-600 text-white shadow-xs transition hover:bg-emerald-700"
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            ) : (
              <Play className="ml-0.5 h-3.5 w-3.5 fill-current" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              commitElapsed(0, true);
              setIsPlaying(true);
            }}
            title={isZh ? '重新播放' : 'Restart'}
            aria-label={isZh ? '重新播放' : 'Restart'}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="text-[10px] font-semibold text-slate-400">
            {isZh ? '倍速' : 'Speed'}
          </span>
          <input
            type="range"
            min={0}
            max={SPEED_STEPS.length - 1}
            step={1}
            value={speedIndex}
            aria-label={isZh ? '播放倍速' : 'Playback speed'}
            onChange={(e) => setSpeedIndex(Number(e.target.value))}
            className="h-1.5 w-24 cursor-pointer appearance-none rounded-full bg-slate-200 accent-slate-900 sm:w-28"
            style={{
              background: `linear-gradient(to right, #0f172a ${speedRatio * 100}%, #e2e8f0 ${speedRatio * 100}%)`,
            }}
          />
          <span className="w-8 text-right font-mono text-[11px] font-bold tabular-nums text-slate-900">
            {speed}x
          </span>
        </div>
      </div>
    </motion.section>
  );
}
