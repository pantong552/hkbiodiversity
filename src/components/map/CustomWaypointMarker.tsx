'use client';

import { useRef, useState } from 'react';
import { Marker } from 'react-map-gl/maplibre';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

export interface CustomWaypoint {
  id: string;
  name: string;
  note: string;
  coordinates: [number, number];
  color: string;
  createdAt: number;
}

export const WAYPOINT_COLOR_PRESETS = [
  { id: 'emerald', hex: '#059669', zh: '翡翠綠', en: 'Emerald' },
  { id: 'blue', hex: '#2563eb', zh: '晴空藍', en: 'Blue' },
  { id: 'amber', hex: '#d97706', zh: '琥珀橘', en: 'Amber' },
  { id: 'rose', hex: '#e11d48', zh: '玫瑰紅', en: 'Rose' },
  { id: 'violet', hex: '#7c3aed', zh: '紫羅蘭', en: 'Violet' },
  { id: 'slate', hex: '#334155', zh: '石板灰', en: 'Slate' },
  { id: 'cyan', hex: '#0891b2', zh: '青碧藍', en: 'Cyan' },
  { id: 'lime', hex: '#65a30d', zh: '青檸綠', en: 'Lime' },
  { id: 'fuchsia', hex: '#c026d3', zh: '洋紅', en: 'Fuchsia' },
  { id: 'brown', hex: '#92400e', zh: '赭褐', en: 'Brown' },
] as const;

interface CustomWaypointMarkerProps {
  waypoint: CustomWaypoint;
  index: number;
  isSelected: boolean;
  draggable?: boolean;
  language: 'zh' | 'en';
  onSelect: (waypoint: CustomWaypoint, anchorRect: DOMRect) => void;
  onDragEnd: (id: string, coordinates: [number, number]) => void;
}

export default function CustomWaypointMarker({
  waypoint,
  index,
  isSelected,
  draggable = false,
  language,
  onSelect,
  onDragEnd,
}: CustomWaypointMarkerProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const isDraggingRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  const trimmedName = waypoint.name.trim();
  const ariaLabel = trimmedName || (language === 'zh' ? `標記點 ${index + 1}` : `Waypoint ${index + 1}`);
  const gradientId = `waypoint-pin-grad-${waypoint.id}`;
  const isNameTooltipVisible = Boolean(trimmedName) && isHovered && !isDragging;

  return (
    <Marker
      longitude={waypoint.coordinates[0]}
      latitude={waypoint.coordinates[1]}
      anchor="bottom"
      draggable={draggable}
      subpixelPositioning
      style={{ zIndex: isSelected ? 40 : isDragging ? 35 : isHovered ? 30 : 20 }}
      onDragStart={() => {
        if (!draggable) return;
        isDraggingRef.current = true;
        setIsDragging(true);
        setIsHovered(false);
      }}
      onDragEnd={(event) => {
        if (!draggable) return;
        setIsDragging(false);
        onDragEnd(waypoint.id, [event.lngLat.lng, event.lngLat.lat]);
        window.setTimeout(() => {
          isDraggingRef.current = false;
        }, 120);
      }}
    >
      <motion.div
        initial={{ scale: 0.4, opacity: 0, y: -14 }}
        animate={{
          scale: isDragging ? 1.18 : isSelected ? 1.12 : 1,
          opacity: 1,
          y: isDragging ? -6 : 0,
        }}
        transition={{ type: 'spring', stiffness: 460, damping: 26 }}
        className="group relative flex flex-col items-center select-none"
      >
        {/* 標記點名稱浮動 tooltip（預設隱藏，僅於滑鼠 hover 時以過渡動畫顯示） */}
        <div className="pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2">
          <AnimatePresence>
            {isNameTooltipVisible && (
              <motion.div
                role="tooltip"
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.94 }}
                animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.94 }}
                transition={{ duration: prefersReducedMotion ? 0.08 : 0.16, ease: 'easeOut' }}
                style={{ transformOrigin: 'bottom center' }}
                className={`max-w-[160px] truncate whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-tight shadow-md backdrop-blur-md ${isSelected
                  ? 'border-slate-900/15 bg-slate-900/90 text-white'
                  : 'border-white/80 bg-white/95 text-slate-800'
                  }`}
              >
                {trimmedName}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* 標記點本體按鈕 */}
        <button
          ref={buttonRef}
          type="button"
          aria-label={language === 'zh' ? `標記點：${ariaLabel}` : `Waypoint: ${ariaLabel}`}
          aria-expanded={isSelected}
          aria-haspopup="menu"
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          onClick={(event) => {
            event.stopPropagation();
            if (isDraggingRef.current) return;
            const rect = buttonRef.current?.getBoundingClientRect();
            if (rect) {
              onSelect(waypoint, rect);
            }
          }}
          className={`relative flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 ${isDragging ? 'cursor-grabbing' : 'cursor-pointer'
            }`}
        >
          {/* 選中時的脈動光環 */}
          {isSelected && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-1 h-4 w-4 animate-ping rounded-full opacity-45"
              style={{ backgroundColor: waypoint.color }}
            />
          )}

          {/* 地面投影 */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute -bottom-0.5 h-1.5 rounded-full bg-slate-900/25 blur-[2px] transition-all duration-150 ${isDragging ? 'w-2.5 opacity-40' : 'w-4 opacity-70 group-hover:w-5'
              }`}
          />

          {/* 現代化幾何水滴 Pin SVG */}
          <svg
            width="26"
            height="32"
            viewBox="0 0 36 44"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="drop-shadow-[0_4px_8px_rgba(15,23,42,0.28)] transition-transform duration-150 group-hover:-translate-y-0.5"
          >
            <defs>
              <linearGradient id={gradientId} x1="18" y1="2" x2="18" y2="42" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={waypoint.color} stopOpacity="1" />
                <stop offset="100%" stopColor="#0f172a" stopOpacity="0.28" />
              </linearGradient>
            </defs>
            {/* 外層純白描邊與主體 */}
            <path
              d="M18 2C9.71573 2 3 8.71573 3 17C3 26.8 14.3 37.9 17.08 40.52C17.6 41.01 18.4 41.01 18.92 40.52C21.7 37.9 33 26.8 33 17C33 8.71573 26.2843 2 18 2Z"
              fill={waypoint.color}
              stroke="#ffffff"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            {/* 柔和高光層 */}
            <path
              d="M18 3.25C10.4061 3.25 4.25 9.40608 4.25 17C4.25 25.92 14.74 36.44 17.65 39.2C17.85 39.39 18.15 39.39 18.35 39.2C21.26 36.44 31.75 25.92 31.75 17C31.75 9.40608 25.5939 3.25 18 3.25Z"
              fill={`url(#${gradientId})`}
              fillOpacity="0.22"
            />
            {/* 中心白色圓環 */}
            <circle cx="18" cy="16.5" r="6.5" fill="#ffffff" />
            {/* 中心精準色彩點 */}
            <circle cx="18" cy="16.5" r="2.8" fill={waypoint.color} />
          </svg>
        </button>
      </motion.div>
    </Marker>
  );
}
