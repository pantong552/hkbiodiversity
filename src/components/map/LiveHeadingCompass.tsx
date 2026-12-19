'use client';

import { useEffect, useRef } from 'react';

interface LiveHeadingCompassProps {
  heading: number | null;
  size?: number;
}

const MAJOR_TICKS = [0, 90, 180, 270];
const MINOR_TICKS = [30, 60, 120, 150, 210, 240, 300, 330];

export function formatCardinalDirection(heading: number, language: 'zh' | 'en'): string {
  const normalized = ((heading % 360) + 360) % 360;
  const labelsZh = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
  const labelsEn = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(normalized / 45) % 8;
  return language === 'zh' ? labelsZh[idx] : labelsEn[idx];
}

/**
 * 專業登山級 SVG 實時指南針：
 * - 內盤依 heading 即時反向旋轉，讓紅針永遠指向真實北方
 * - 採用最短角度差累加，避免 359° ↔ 0° 時發生整圈倒轉
 */
export default function LiveHeadingCompass({
  heading,
  size = 38,
}: LiveHeadingCompassProps) {
  const cumulativeAngleRef = useRef(0);
  const lastNormalizedRef = useRef<number | null>(null);
  const dialRef = useRef<SVGGElement | null>(null);

  useEffect(() => {
    if (heading === null || !Number.isFinite(heading)) return;
    const normalized = ((heading % 360) + 360) % 360;
    const target = -normalized;

    if (lastNormalizedRef.current === null) {
      cumulativeAngleRef.current = target;
    } else {
      let delta = target - (cumulativeAngleRef.current % 360);
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      cumulativeAngleRef.current += delta;
    }
    lastNormalizedRef.current = normalized;

    if (dialRef.current) {
      dialRef.current.style.transform = `rotate(${cumulativeAngleRef.current}deg)`;
    }
  }, [heading]);

  const isActive = heading !== null && Number.isFinite(heading);

  return (
    <div
      className={`relative shrink-0 select-none transition-opacity duration-200 ${
        isActive ? 'opacity-100' : 'opacity-45'
      }`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" width={size} height={size} className="block overflow-visible">
        {/* 外環陰影與錶殼 */}
        <circle cx="32" cy="32" r="30" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.75" />
        <circle cx="32" cy="32" r="26.5" fill="#ffffff" stroke="#e2e8f0" strokeWidth="0.9" />

        {/* 頂部固定方向基準線（Lubber line，代表手機正前方） */}
        <polygon points="32,1 29.2,6.2 34.8,6.2" fill="#0f172a" />

        {/* 隨實時朝向平滑旋轉的刻度盤與磁針 */}
        <g
          ref={dialRef}
          style={{
            transformOrigin: '32px 32px',
            transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {/* 30° 副刻度 */}
          {MINOR_TICKS.map((deg) => (
            <line
              key={deg}
              x1="32"
              y1="6.5"
              x2="32"
              y2="9.5"
              stroke="#94a3b8"
              strokeWidth="1.1"
              strokeLinecap="round"
              transform={`rotate(${deg} 32 32)`}
            />
          ))}

          {/* 90° 主刻度 */}
          {MAJOR_TICKS.map((deg) => (
            <line
              key={deg}
              x1="32"
              y1="6.2"
              x2="32"
              y2="11"
              stroke={deg === 0 ? '#e11d48' : '#334155'}
              strokeWidth={deg === 0 ? '2.1' : '1.5'}
              strokeLinecap="round"
              transform={`rotate(${deg} 32 32)`}
            />
          ))}

          {/* 北向紅色 N 標記 */}
          <text
            x="32"
            y="18.2"
            textAnchor="middle"
            fontSize="7.2"
            fontWeight="800"
            fill="#e11d48"
            style={{ fontFamily: 'ui-sans-serif, system-ui, sans-serif' }}
          >
            N
          </text>

          {/* 菱形磁針：北紅南灰 */}
          <polygon points="32,19.5 35.6,32 28.4,32" fill="#e11d48" />
          <polygon points="32,48.5 35.6,32 28.4,32" fill="#64748b" />
          <polygon points="32,19.5 32,32 28.4,32" fill="#be123c" opacity="0.35" />
          <polygon points="32,48.5 32,32 28.4,32" fill="#334155" opacity="0.3" />

          {/* 中心軸承 */}
          <circle cx="32" cy="32" r="3.1" fill="#ffffff" stroke="#0f172a" strokeWidth="1.2" />
          <circle cx="32" cy="32" r="1.2" fill="#0f172a" />
        </g>
      </svg>
    </div>
  );
}
