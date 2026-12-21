'use client';

import { useMemo, useRef, useState, type PointerEvent } from 'react';
import { getTemperatureColor } from '@/constants/hko-stations';
import type { WeatherTempHistoryResponse } from '@/types/weather';

interface InteractiveTempChartProps {
  tempHistory: WeatherTempHistoryResponse;
  language: 'zh' | 'en';
}

export default function InteractiveTempChart({
  tempHistory,
  language,
}: InteractiveTempChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const series = tempHistory.series;

  const metrics = useMemo(() => {
    if (series.length < 2) return null;

    const temps = series.map((p) => p.temp);
    const rawMin = Math.min(...temps);
    const rawMax = Math.max(...temps);
    const minVal = Math.floor(rawMin - 1);
    const maxVal = Math.ceil(rawMax + 1);
    const rangeVal = Math.max(2, maxVal - minVal);

    const width = 296;
    const height = 122;
    const padLeft = 28;
    const padRight = 10;
    const padTop = 14;
    const padBottom = 22;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const minT = series[0].timestampMs;
    const maxT = series[series.length - 1].timestampMs;
    const rangeT = Math.max(1, maxT - minT);

    const getX = (ts: number) => padLeft + ((ts - minT) / rangeT) * plotW;
    const getY = (val: number) => padTop + (1 - (val - minVal) / rangeVal) * plotH;

    const pts = series.map((p) => ({
      x: getX(p.timestampMs),
      y: getY(p.temp),
      raw: p,
    }));

    const linePath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${(height - padBottom).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(height - padBottom).toFixed(1)} Z`;

    let maxIdx = 0;
    let minIdx = 0;
    pts.forEach((p, idx) => {
      if (p.raw.temp > pts[maxIdx].raw.temp) maxIdx = idx;
      if (p.raw.temp < pts[minIdx].raw.temp) minIdx = idx;
    });

    const latestPt = pts[pts.length - 1];
    const strokeColor = getTemperatureColor(latestPt.raw.temp);

    const xTicks: { x: number; label: string }[] = [];
    const tickCount = 4;
    for (let i = 0; i < tickCount; i += 1) {
      const idx = Math.round((i / (tickCount - 1)) * (series.length - 1));
      const p = series[idx];
      if (p) {
        xTicks.push({
          x: getX(p.timestampMs),
          label: i === 0 || i === tickCount - 1 ? p.label : p.label,
        });
      }
    }

    const yTicks = [minVal, Math.round((minVal + maxVal) / 2), maxVal];

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotW,
      pts,
      linePath,
      areaPath,
      maxPt: pts[maxIdx],
      minPt: pts[minIdx],
      latestPt,
      strokeColor,
      xTicks,
      yTicks,
      getY,
    };
  }, [series]);

  if (!metrics) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3 py-4 text-center text-[11px] font-medium text-slate-400">
        {language === 'zh' ? '暫無過去 24 小時氣溫紀錄' : 'No past 24h temperature history'}
      </div>
    );
  }

  const updatePointerIndex = (event: PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((event.clientX - rect.left) / rect.width) * metrics.width;
    const clampedX = Math.max(metrics.padLeft, Math.min(metrics.width - metrics.padRight, relX));
    const ratio = (clampedX - metrics.padLeft) / Math.max(1, metrics.plotW);
    const idx = Math.round(ratio * (series.length - 1));
    setActiveIndex(Math.max(0, Math.min(series.length - 1, idx)));
  };

  const inspected = activeIndex !== null ? metrics.pts[activeIndex] ?? null : null;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        {inspected ? (
          <div className="flex items-center gap-2 text-[10px] font-bold tabular-nums">
            <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[9.5px] text-white">
              {inspected.raw.dayLabel} {inspected.raw.label}
            </span>
            <span style={{ color: getTemperatureColor(inspected.raw.temp) }}>
              {inspected.raw.temp.toFixed(1)} °C
            </span>
          </div>
        ) : (
          <span className="text-[10px] font-semibold text-slate-400">
            {language === 'zh' ? '過去 24 小時氣溫走勢（滑動檢視）' : 'Past 24h temperature (scrub to inspect)'}
          </span>
        )}
        <span className="text-[9.5px] font-bold tabular-nums text-slate-400">
          {metrics.minPt.raw.temp.toFixed(1)}°–{metrics.maxPt.raw.temp.toFixed(1)}°
        </span>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${metrics.width} ${metrics.height}`}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          updatePointerIndex(e);
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' || e.buttons > 0) {
            e.stopPropagation();
            updatePointerIndex(e);
          }
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onPointerLeave={() => setActiveIndex(null)}
        className="w-full cursor-crosshair select-none overflow-visible touch-none"
      >
        <defs>
          <linearGradient id="aws-temp-area-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={metrics.strokeColor} stopOpacity="0.28" />
            <stop offset="100%" stopColor={metrics.strokeColor} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* 水平格線與 Y 軸 */}
        {metrics.yTicks.map((tick) => {
          const y = metrics.getY(tick);
          return (
            <g key={tick}>
              <line
                x1={metrics.padLeft}
                y1={y}
                x2={metrics.width - metrics.padRight}
                y2={y}
                stroke="#F1F5F9"
                strokeWidth="1"
              />
              <text
                x={metrics.padLeft - 4}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[8.5px] font-semibold"
              >
                {tick}°
              </text>
            </g>
          );
        })}

        {/* 面積與曲線 */}
        <path d={metrics.areaPath} fill="url(#aws-temp-area-grad)" />
        <path
          d={metrics.linePath}
          fill="none"
          stroke={metrics.strokeColor}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 最新實時點 */}
        <circle cx={metrics.latestPt.x} cy={metrics.latestPt.y} r="6" fill={metrics.strokeColor} fillOpacity="0.2" />
        <circle
          cx={metrics.latestPt.x}
          cy={metrics.latestPt.y}
          r="3.2"
          fill={metrics.strokeColor}
          stroke="#FFFFFF"
          strokeWidth="1.5"
        />

        {/* 互動十字準線 */}
        {inspected && (
          <g>
            <line
              x1={inspected.x}
              y1={metrics.padTop}
              x2={inspected.x}
              y2={metrics.height - metrics.padBottom}
              stroke="#0F172A"
              strokeWidth="1"
              strokeOpacity="0.4"
            />
            <circle
              cx={inspected.x}
              cy={inspected.y}
              r="3.8"
              fill={getTemperatureColor(inspected.raw.temp)}
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
          </g>
        )}

        {/* X 軸時間刻度 */}
        {metrics.xTicks.map((tick, idx) => (
          <text
            key={`${tick.label}-${idx}`}
            x={tick.x}
            y={metrics.height - 5}
            textAnchor={idx === 0 ? 'start' : idx === metrics.xTicks.length - 1 ? 'end' : 'middle'}
            className="fill-slate-400 text-[8.5px] font-semibold"
          >
            {tick.label}
          </text>
        ))}
      </svg>
    </div>
  );
}
