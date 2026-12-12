'use client';

import { useMemo, useRef, useState, type PointerEvent } from 'react';
import type { TideSeriesPoint, WeatherTideResponse } from '@/types/weather';

interface InteractiveTideChartProps {
  tideData: WeatherTideResponse;
  language: 'zh' | 'en';
  compact?: boolean;
}

type TimeWindowMode = '24h' | '48h';

function buildSegmentedPath(
  points: { x: number; y: number | null }[],
): string {
  let d = '';
  let inSegment = false;
  for (const pt of points) {
    if (pt.y === null) {
      inSegment = false;
      continue;
    }
    d += `${inSegment ? 'L' : 'M'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)} `;
    inSegment = true;
  }
  return d.trim();
}

function buildBandPath(
  points: { x: number; yLow: number | null; yHigh: number | null }[],
): string {
  const segments: { x: number; yLow: number; yHigh: number }[][] = [];
  let current: { x: number; yLow: number; yHigh: number }[] = [];
  for (const pt of points) {
    if (pt.yLow !== null && pt.yHigh !== null) {
      current.push({ x: pt.x, yLow: pt.yLow, yHigh: pt.yHigh });
    } else if (current.length > 0) {
      segments.push(current);
      current = [];
    }
  }
  if (current.length > 0) segments.push(current);

  return segments
    .filter((seg) => seg.length >= 2)
    .map((seg) => {
      const upper = seg
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yHigh.toFixed(1)}`)
        .join(' ');
      const lower = [...seg]
        .reverse()
        .map((p) => `L ${p.x.toFixed(1)} ${p.yLow.toFixed(1)}`)
        .join(' ');
      return `${upper} ${lower} Z`;
    })
    .join(' ');
}

export default function InteractiveTideChart({
  tideData,
  language,
  compact = false,
}: InteractiveTideChartProps) {
  const [windowMode, setWindowMode] = useState<TimeWindowMode>('24h');
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const fullSeries = tideData.series;

  // 24H 模式：取最後一筆觀測點前後各 12 小時；48H 模式：顯示完整資料
  const visibleSeries = useMemo<TideSeriesPoint[]>(() => {
    if (fullSeries.length === 0) return [];
    if (windowMode === '48h') return fullSeries;

    const fetchedMs = Date.parse(tideData.fetchedAt);
    let anchorMs = Number.isFinite(fetchedMs)
      ? fetchedMs
      : fullSeries[Math.floor(fullSeries.length / 2)].timestampMs;
    for (let i = fullSeries.length - 1; i >= 0; i -= 1) {
      if (fullSeries[i].observation !== null) {
        anchorMs = fullSeries[i].timestampMs;
        break;
      }
    }
    const startMs = anchorMs - 12 * 3600 * 1000;
    const endMs = anchorMs + 12 * 3600 * 1000;
    const sliced = fullSeries.filter((p) => p.timestampMs >= startMs && p.timestampMs <= endMs);
    return sliced.length >= 6 ? sliced : fullSeries;
  }, [fullSeries, tideData.fetchedAt, windowMode]);

  const chartMetrics = useMemo(() => {
    if (visibleSeries.length < 2) return null;

    const allVals: number[] = [];
    for (const p of visibleSeries) {
      if (p.astro !== null) allVals.push(p.astro);
      if (p.observation !== null) allVals.push(p.observation);
      if (p.predicted !== null) allVals.push(p.predicted);
      if (p.lowerBound !== null) allVals.push(p.lowerBound);
      if (p.upperBound !== null) allVals.push(p.upperBound);
    }
    if (allVals.length === 0) return null;

    const minH = Math.min(0, Math.floor(Math.min(...allVals) * 2) / 2);
    const maxH = Math.max(2.5, Math.ceil((Math.max(...allVals) + 0.15) * 2) / 2);
    const rangeH = Math.max(1, maxH - minH);

    const width = compact ? 296 : 292;
    const height = compact ? 132 : 148;
    const padLeft = 26;
    const padRight = 8;
    const padTop = 12;
    const padBottom = 22;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const minT = visibleSeries[0].timestampMs;
    const maxT = visibleSeries[visibleSeries.length - 1].timestampMs;
    const rangeT = Math.max(1, maxT - minT);

    const getX = (ts: number) => padLeft + ((ts - minT) / rangeT) * plotW;
    const getY = (val: number) => padTop + (1 - (val - minH) / rangeH) * plotH;

    const astroPath = buildSegmentedPath(
      visibleSeries.map((p) => ({ x: getX(p.timestampMs), y: p.astro !== null ? getY(p.astro) : null })),
    );
    const obsPoints = visibleSeries.map((p) => ({
      x: getX(p.timestampMs),
      y: p.observation !== null ? getY(p.observation) : null,
      raw: p,
    }));
    const obsPath = buildSegmentedPath(obsPoints);

    // 實時觀測填色區域
    const validObs = obsPoints.filter((pt): pt is { x: number; y: number; raw: TideSeriesPoint } => pt.y !== null);
    const obsAreaPath = validObs.length >= 2
      ? `${buildSegmentedPath(validObs)} L ${validObs[validObs.length - 1].x.toFixed(1)} ${(height - padBottom).toFixed(1)} L ${validObs[0].x.toFixed(1)} ${(height - padBottom).toFixed(1)} Z`
      : '';

    const predPath = buildSegmentedPath(
      visibleSeries.map((p) => ({ x: getX(p.timestampMs), y: p.predicted !== null ? getY(p.predicted) : null })),
    );
    const rangeBandPath = buildBandPath(
      visibleSeries.map((p) => ({
        x: getX(p.timestampMs),
        yLow: p.lowerBound !== null ? getY(p.lowerBound) : null,
        yHigh: p.upperBound !== null ? getY(p.upperBound) : null,
      })),
    );

    const latestObsPt = validObs.at(-1) ?? null;

    // 產生 4–5 個均勻 X 軸時間刻度
    const xTicks: { x: number; label: string }[] = [];
    const tickCount = compact ? 4 : 5;
    for (let i = 0; i < tickCount; i += 1) {
      const idx = Math.round((i / (tickCount - 1)) * (visibleSeries.length - 1));
      const pt = visibleSeries[idx];
      if (pt) {
        xTicks.push({
          x: getX(pt.timestampMs),
          label: i === 0 || pt.label === '00:00' ? `${pt.dayLabel} ${pt.label}` : pt.label,
        });
      }
    }

    const yTicks = [minH, (minH + maxH) / 2, maxH];

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotW,
      plotH,
      getX,
      getY,
      astroPath,
      obsPath,
      obsAreaPath,
      predPath,
      rangeBandPath,
      latestObsPt,
      xTicks,
      yTicks,
    };
  }, [compact, visibleSeries]);

  if (!chartMetrics) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3 py-5 text-center text-[11px] font-medium text-slate-400">
        {language === 'zh' ? '暫無潮汐時間序列數據' : 'No tide time-series available'}
      </div>
    );
  }

  const updatePointerIndex = (event: PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((event.clientX - rect.left) / rect.width) * chartMetrics.width;
    const clampedX = Math.max(chartMetrics.padLeft, Math.min(chartMetrics.width - chartMetrics.padRight, relX));
    const ratio = (clampedX - chartMetrics.padLeft) / Math.max(1, chartMetrics.plotW);
    const idx = Math.round(ratio * (visibleSeries.length - 1));
    setActiveIndex(Math.max(0, Math.min(visibleSeries.length - 1, idx)));
  };

  const inspectedPoint = activeIndex !== null ? visibleSeries[activeIndex] ?? null : null;
  const inspectedX = inspectedPoint ? chartMetrics.getX(inspectedPoint.timestampMs) : null;

  return (
    <div className="space-y-2">
      {/* 頂部狀態列：互動檢視讀數 + 24H/48H 視窗切換 */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          {inspectedPoint ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-bold tabular-nums">
              <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[9.5px] text-white">
                {inspectedPoint.dayLabel} {inspectedPoint.label}
              </span>
              {inspectedPoint.observation !== null && (
                <span className="text-sky-700">
                  {language === 'zh' ? '實測' : 'Obs'} {inspectedPoint.observation.toFixed(2)}m
                </span>
              )}
              {inspectedPoint.observation === null && inspectedPoint.predicted !== null && (
                <span className="text-emerald-700">
                  {language === 'zh' ? '預測' : 'Pred'} {inspectedPoint.predicted.toFixed(2)}m
                </span>
              )}
              {inspectedPoint.astro !== null && (
                <span className="text-slate-500">
                  {language === 'zh' ? '天文' : 'Astro'} {inspectedPoint.astro.toFixed(2)}m
                </span>
              )}
            </div>
          ) : (
            <span className="text-[10px] font-semibold text-slate-400">
              {language === 'zh' ? '左右滑動圖表檢視各時段水位 (m)' : 'Scrub chart to inspect tide height (m)'}
            </span>
          )}
        </div>

        <div className="flex shrink-0 rounded-lg bg-slate-100 p-0.5 text-[9.5px] font-bold">
          {(['24h', '48h'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => {
                setWindowMode(mode);
                setActiveIndex(null);
              }}
              className={`cursor-pointer rounded-md px-1.5 py-0.5 uppercase transition ${
                windowMode === mode
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {/* SVG 互動曲線畫布 */}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${chartMetrics.width} ${chartMetrics.height}`}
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
          <linearGradient id={`tide-obs-grad-${compact ? 'c' : 'f'}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0284C7" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* 水平格線與 Y 軸刻度 */}
        {chartMetrics.yTicks.map((tick) => {
          const y = chartMetrics.getY(tick);
          return (
            <g key={tick}>
              <line
                x1={chartMetrics.padLeft}
                y1={y}
                x2={chartMetrics.width - chartMetrics.padRight}
                y2={y}
                stroke="#F1F5F9"
                strokeWidth="1"
              />
              <text
                x={chartMetrics.padLeft - 4}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[8.5px] font-semibold"
              >
                {tick.toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* 水位預測可能範圍（漸層帶） */}
        {chartMetrics.rangeBandPath && (
          <path d={chartMetrics.rangeBandPath} fill="#10B981" fillOpacity="0.16" />
        )}

        {/* 實時觀測面積 */}
        {chartMetrics.obsAreaPath && (
          <path d={chartMetrics.obsAreaPath} fill={`url(#tide-obs-grad-${compact ? 'c' : 'f'})`} />
        )}

        {/* 天文潮汐虛線 */}
        {chartMetrics.astroPath && (
          <path
            d={chartMetrics.astroPath}
            fill="none"
            stroke="#94A3B8"
            strokeWidth="1.35"
            strokeDasharray="3 2.5"
            strokeLinecap="round"
          />
        )}

        {/* 預測水位實線 */}
        {chartMetrics.predPath && (
          <path
            d={chartMetrics.predPath}
            fill="none"
            stroke="#10B981"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* 實時觀測潮位實線 */}
        {chartMetrics.obsPath && (
          <path
            d={chartMetrics.obsPath}
            fill="none"
            stroke="#0284C7"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* 最新觀測點（現在時刻） */}
        {chartMetrics.latestObsPt && (
          <g>
            <line
              x1={chartMetrics.latestObsPt.x}
              y1={chartMetrics.padTop}
              x2={chartMetrics.latestObsPt.x}
              y2={chartMetrics.height - chartMetrics.padBottom}
              stroke="#0284C7"
              strokeWidth="1"
              strokeOpacity="0.35"
              strokeDasharray="2 2"
            />
            <circle cx={chartMetrics.latestObsPt.x} cy={chartMetrics.latestObsPt.y} r="6" fill="#0284C7" fillOpacity="0.18" />
            <circle
              cx={chartMetrics.latestObsPt.x}
              cy={chartMetrics.latestObsPt.y}
              r="3.3"
              fill="#0284C7"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
          </g>
        )}

        {/* 互動檢視垂直準線與高亮點 */}
        {inspectedPoint && inspectedX !== null && (
          <g>
            <line
              x1={inspectedX}
              y1={chartMetrics.padTop}
              x2={inspectedX}
              y2={chartMetrics.height - chartMetrics.padBottom}
              stroke="#0F172A"
              strokeWidth="1"
              strokeOpacity="0.45"
            />
            {inspectedPoint.astro !== null && (
              <circle
                cx={inspectedX}
                cy={chartMetrics.getY(inspectedPoint.astro)}
                r="2.8"
                fill="#64748B"
                stroke="#FFFFFF"
                strokeWidth="1.2"
              />
            )}
            {inspectedPoint.observation === null && inspectedPoint.predicted !== null && (
              <circle
                cx={inspectedX}
                cy={chartMetrics.getY(inspectedPoint.predicted)}
                r="3.4"
                fill="#10B981"
                stroke="#FFFFFF"
                strokeWidth="1.5"
              />
            )}
            {inspectedPoint.observation !== null && (
              <circle
                cx={inspectedX}
                cy={chartMetrics.getY(inspectedPoint.observation)}
                r="3.8"
                fill="#0284C7"
                stroke="#FFFFFF"
                strokeWidth="1.5"
              />
            )}
          </g>
        )}

        {/* X 軸時間刻度 */}
        {chartMetrics.xTicks.map((tick, idx) => (
          <text
            key={`${tick.label}-${idx}`}
            x={tick.x}
            y={chartMetrics.height - 5}
            textAnchor={idx === 0 ? 'start' : idx === chartMetrics.xTicks.length - 1 ? 'end' : 'middle'}
            className="fill-slate-400 text-[8px] font-semibold"
          >
            {tick.label}
          </text>
        ))}
      </svg>

      {/* 精簡圖例 */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[9.5px] font-semibold text-slate-500">
        <span className="flex items-center gap-1">
          <span className="h-0.5 w-3 rounded-full bg-sky-600" />
          {language === 'zh' ? '實時潮位' : 'Recorded'}
        </span>
        <span className="flex items-center gap-1">
          <span className="h-0.5 w-3 rounded-full bg-emerald-500" />
          {language === 'zh' ? '預測水位' : 'Predicted'}
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2.5 rounded-xs bg-emerald-500/25 ring-1 ring-emerald-400/50" />
          {language === 'zh' ? '可能範圍' : 'Range'}
        </span>
        <span className="flex items-center gap-1">
          <span className="w-3 border-t border-dashed border-slate-400" />
          {language === 'zh' ? '天文潮汐' : 'Astro'}
        </span>
      </div>
    </div>
  );
}
