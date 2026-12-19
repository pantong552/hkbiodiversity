'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Pause, Play, RotateCcw, X } from 'lucide-react';
import {
  interpolatePlaybackAtTime,
  type PlaybackFrame,
  type PlaybackTimeline,
} from '@/utils/gpx';

const SPEED_OPTIONS = [1, 2, 5, 10, 30, 60, 120] as const;

interface TrackPlaybackBarProps {
  trackName: string;
  timeline: PlaybackTimeline;
  language: 'zh' | 'en';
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
  followCamera,
  onToggleFollowCamera,
  onFrameChange,
  onClose,
}: TrackPlaybackBarProps) {
  const isZh = language === 'zh';
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<number>(10);
  const [elapsedMs, setElapsedMs] = useState(0);
  const lastRafTimeRef = useRef<number | null>(null);

  const frame = useMemo(
    () => interpolatePlaybackAtTime(timeline, elapsedMs),
    [timeline, elapsedMs],
  );

  // 每次 frame 變更通知地圖更新已完成路段與動態游標
  useEffect(() => {
    onFrameChange(frame);
  }, [frame, onFrameChange]);

  // 切換路線時重設至起點並自動播放
  useEffect(() => {
    setElapsedMs(0);
    setIsPlaying(true);
    lastRafTimeRef.current = null;
  }, [timeline]);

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
      const deltaRealMs = now - lastRafTimeRef.current;
      lastRafTimeRef.current = now;

      setElapsedMs((prev) => {
        const next = prev + deltaRealMs * speed;
        if (next >= timeline.totalDurationMs) {
          setIsPlaying(false);
          return timeline.totalDurationMs;
        }
        return next;
      });
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, speed, timeline.totalDurationMs]);

  const progressRatio = timeline.totalDurationMs > 0
    ? Math.min(1, Math.max(0, elapsedMs / timeline.totalDurationMs))
    : 0;

  return (
    <div className="pointer-events-auto fixed inset-x-3 bottom-4 z-[900] mx-auto max-w-2xl rounded-2xl border border-white/15 bg-slate-900/92 p-3 text-white shadow-2xl backdrop-blur-xl sm:inset-x-6 sm:bottom-5">
      {/* 標題列 */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-xs font-bold text-white">{trackName}</span>
          <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-slate-300">
            {timeline.hasRealTimestamps
              ? (isZh ? '真實時間軸' : 'Real Time')
              : (isZh ? '估算時間軸' : 'Estimated')}
          </span>
          {frame.stationary && (
            <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
              {isZh ? '停留中' : 'Stopped'}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onToggleFollowCamera}
            title={isZh ? '鏡頭跟隨游標' : 'Follow marker'}
            className={`flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[10px] font-semibold transition ${
              followCamera
                ? 'bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/50'
                : 'bg-white/10 text-slate-300 hover:bg-white/15'
            }`}
          >
            <Crosshair className="h-3 w-3" aria-hidden="true" />
            <span className="hidden sm:inline">{isZh ? '跟隨' : 'Follow'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={isZh ? '關閉播放器' : 'Close playback'}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 即時數據 HUD */}
      <div className="mt-2 grid grid-cols-4 gap-1.5 rounded-xl bg-white/5 px-2.5 py-1.5 text-center">
        <div>
          <div className="text-[9px] font-medium text-slate-400">{isZh ? '時間' : 'Clock'}</div>
          <div className="font-mono text-xs font-bold text-white">{formatClockTime(frame.currentTimeMs)}</div>
        </div>
        <div>
          <div className="text-[9px] font-medium text-slate-400">{isZh ? '距離' : 'Dist'}</div>
          <div className="font-mono text-xs font-bold text-emerald-300">
            {(frame.distanceMeters / 1000).toFixed(2)} km
          </div>
        </div>
        <div>
          <div className="text-[9px] font-medium text-slate-400">{isZh ? '速度' : 'Speed'}</div>
          <div className="font-mono text-xs font-bold text-sky-300">
            {frame.speedKmh.toFixed(1)} km/h
          </div>
        </div>
        <div>
          <div className="text-[9px] font-medium text-slate-400">{isZh ? '海拔' : 'Elev'}</div>
          <div className="font-mono text-xs font-bold text-amber-300">
            {frame.alt !== undefined ? `${Math.round(frame.alt)} m` : '--'}
          </div>
        </div>
      </div>

      {/* 時間軸進度條 */}
      <div className="mt-2.5 flex items-center gap-2">
        <span className="w-11 shrink-0 font-mono text-[10px] text-slate-300">
          {formatDuration(elapsedMs)}
        </span>
        <input
          type="range"
          min={0}
          max={timeline.totalDurationMs}
          step={100}
          value={elapsedMs}
          aria-label={isZh ? '軌跡播放進度' : 'Track playback progress'}
          onChange={(e) => setElapsedMs(Number(e.target.value))}
          className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-white/20 accent-emerald-400"
          style={{
            background: `linear-gradient(to right, #34d399 ${progressRatio * 100}%, rgba(255,255,255,0.2) ${progressRatio * 100}%)`,
          }}
        />
        <span className="w-11 shrink-0 text-right font-mono text-[10px] text-slate-400">
          {formatDuration(timeline.totalDurationMs)}
        </span>
      </div>

      {/* 播放控制與倍速選擇 */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (!isPlaying && elapsedMs >= timeline.totalDurationMs) {
                setElapsedMs(0);
              }
              setIsPlaying((playing) => !playing);
            }}
            className="flex h-8 cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>{isZh ? '暫停' : 'Pause'}</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>{isZh ? '播放' : 'Play'}</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setElapsedMs(0);
              setIsPlaying(true);
            }}
            title={isZh ? '重新播放' : 'Restart'}
            aria-label={isZh ? '重新播放' : 'Restart'}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-white/10 text-slate-200 transition hover:bg-white/20"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto">
          {SPEED_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setSpeed(opt)}
              className={`h-7 shrink-0 cursor-pointer rounded-lg px-2 font-mono text-[10px] font-bold transition ${
                speed === opt
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'bg-white/10 text-slate-300 hover:bg-white/20 hover:text-white'
              }`}
            >
              {opt}x
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
