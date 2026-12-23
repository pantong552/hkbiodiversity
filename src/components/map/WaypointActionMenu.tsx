'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  Check,
  Clock,
  Compass,
  Copy,
  Crosshair,
  ExternalLink,
  Pencil,
  Route as RouteIcon,
  Trash2,
  X,
} from 'lucide-react';
import {
  type CustomWaypoint,
  WAYPOINT_COLOR_PRESETS,
} from '@/components/map/CustomWaypointMarker';

interface WaypointActionMenuProps {
  waypoint: CustomWaypoint;
  anchorRect: DOMRect;
  language: 'zh' | 'en';
  coordinateSystem: 'wgs84' | 'hk1980';
  formattedCoordinates: string;
  liveLocation: { longitude: number; latitude: number } | null;
  onCoordinateSystemChange: (system: 'wgs84' | 'hk1980') => void;
  onUpdate: (id: string, patch: Partial<Pick<CustomWaypoint, 'name' | 'note' | 'color'>>) => void;
  onAddToRoute: (coordinates: [number, number]) => void;
  onZoomTo: (coordinates: [number, number]) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

function calculateDistanceAndBearing(
  from: [number, number],
  to: [number, number],
): { distanceMeters: number; bearingDegrees: number; compassLabel: string } {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const earthRadius = 6371000;

  const lat1 = toRad(from[1]);
  const lat2 = toRad(to[1]);
  const deltaLat = toRad(to[1] - from[1]);
  const deltaLng = toRad(to[0] - from[0]);

  const a = Math.sin(deltaLat / 2) ** 2
    + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLng / 2) ** 2;
  const distanceMeters = 2 * earthRadius * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  const y = Math.sin(deltaLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2)
    - Math.sin(lat1) * Math.cos(lat2) * Math.cos(deltaLng);
  const bearingDegrees = (Math.round(toDeg(Math.atan2(y, x))) + 360) % 360;

  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const compassLabel = directions[Math.round(bearingDegrees / 45) % 8];

  return { distanceMeters, bearingDegrees, compassLabel };
}

function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

function formatCreatedAt(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

export default function WaypointActionMenu({
  waypoint,
  anchorRect,
  language,
  coordinateSystem,
  formattedCoordinates,
  liveLocation,
  onCoordinateSystemChange,
  onUpdate,
  onAddToRoute,
  onZoomTo,
  onDelete,
  onClose,
}: WaypointActionMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const colorScrollRef = useRef<HTMLDivElement>(null);
  const colorDragRef = useRef({
    isDown: false,
    startX: 0,
    startScrollLeft: 0,
    hasDragged: false,
    capturedPointerId: null as number | null,
  });
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState(waypoint.name);
  const [draftNote, setDraftNote] = useState(waypoint.note);
  const [copied, setCopied] = useState(false);

  // 當切換到不同 waypoint 時重設表單狀態
  useEffect(() => {
    setDraftName(waypoint.name);
    setDraftNote(waypoint.note);
    setIsEditing(false);
    setCopied(false);
  }, [waypoint.id, waypoint.name, waypoint.note]);

  // 監聽 Escape 鍵關閉
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (isEditing) {
          setIsEditing(false);
          setDraftName(waypoint.name);
          setDraftNote(waypoint.note);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEditing, onClose, waypoint.name, waypoint.note]);

  // 自動計算不超出視窗邊界的彈出位置
  useLayoutEffect(() => {
    const updatePosition = () => {
      const menuElement = menuRef.current;
      const menuWidth = menuElement?.offsetWidth || 196;
      const menuHeight = menuElement?.offsetHeight || 340;
      const margin = 12;
      const gap = 12;

      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;

      // 優先放在標記右側；若右側空間不足，放左側；若兩側都不足則水平置中於標記
      let left: number;
      if (anchorRect.right + gap + menuWidth + margin <= viewportWidth) {
        left = anchorRect.right + gap;
      } else if (anchorRect.left - gap - menuWidth >= margin) {
        left = anchorRect.left - gap - menuWidth;
      } else {
        left = Math.min(
          Math.max(anchorRect.left + anchorRect.width / 2 - menuWidth / 2, margin),
          Math.max(margin, viewportWidth - menuWidth - margin),
        );
      }

      const preferredTop = anchorRect.top - 16;
      const maxTop = Math.max(margin, viewportHeight - menuHeight - margin);
      const top = Math.min(Math.max(preferredTop, margin), maxTop);

      setPosition({ left, top });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [anchorRect, isEditing]);

  const handleCopyCoordinates = async () => {
    try {
      await navigator.clipboard.writeText(formattedCoordinates);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // 忽略瀏覽器剪貼簿權限失敗
    }
  };

  const handleSaveEdit = () => {
    onUpdate(waypoint.id, {
      name: draftName.trim(),
      note: draftNote.trim(),
    });
    setIsEditing(false);
  };

  const distanceInfo = liveLocation
    ? calculateDistanceAndBearing(
      [liveLocation.longitude, liveLocation.latitude],
      waypoint.coordinates,
    )
    : null;

  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${waypoint.coordinates[1].toFixed(6)},${waypoint.coordinates[0].toFixed(6)}`;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <motion.div
      ref={menuRef}
      role="menu"
      aria-label={language === 'zh' ? '標記點功能表' : 'Waypoint menu'}
      initial={{ opacity: 0, scale: 0.94, y: 6 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.94, y: 6 }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
      style={{
        position: 'fixed',
        left: position?.left ?? -9999,
        top: position?.top ?? -9999,
        zIndex: 120,
      }}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
      className="w-[min(12.25rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-2xl shadow-slate-900/20 ring-1 ring-white/80 backdrop-blur-xl"
    >
      {/* 頂部資訊區塊 */}
      <div className="border-b border-slate-100 bg-slate-50/75 px-2.5 pb-2.5 pt-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              aria-hidden="true"
              className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white shadow-sm"
              style={{ backgroundColor: waypoint.color }}
            />
            <h3
              className={`truncate text-sm font-black tracking-tight ${
                waypoint.name.trim() ? 'text-slate-900' : 'text-slate-400'
              }`}
            >
              {waypoint.name.trim() || (language === 'zh' ? '未命名標記點' : 'Untitled waypoint')}
            </h3>
          </div>
          <button
            type="button"
            aria-label={language === 'zh' ? '關閉功能表' : 'Close menu'}
            onClick={onClose}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {waypoint.note && !isEditing && (
          <p className="mt-1.5 max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-600">
            {waypoint.note}
          </p>
        )}

        {/* 建立時間 */}
        {waypoint.createdAt > 0 && (
          <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">{formatCreatedAt(waypoint.createdAt)}</span>
          </div>
        )}

        {/* 座標資訊列（支援切換 WGS84 / HK1980） */}
        <div className="mt-2 flex items-center justify-between gap-1 rounded-xl border border-slate-200/80 bg-white px-2 py-1">
          <span className="min-w-0 truncate font-mono text-[10px] font-medium text-slate-700">
            {formattedCoordinates}
          </span>
          <div className="flex shrink-0 items-center">
            <button
              type="button"
              onClick={() => onCoordinateSystemChange(coordinateSystem === 'wgs84' ? 'hk1980' : 'wgs84')}
              title={language === 'zh' ? '切換座標系統' : 'Switch coordinate system'}
              className="rounded bg-slate-100 px-1 py-0.5 text-[9px] font-bold text-slate-600 transition hover:bg-slate-200 hover:text-slate-900"
            >
              {coordinateSystem === 'wgs84' ? 'WGS84' : 'HK1980'}
            </button>
          </div>
        </div>

        {/* 若有即時 GPS，顯示距離與方位 */}
        {distanceInfo && (
          <div className="mt-1.5 flex items-center gap-1 px-0.5 text-[10px] font-semibold text-emerald-700">
            <Compass className="h-3 w-3 shrink-0" />
            <span className="truncate">
              {formatDistance(distanceInfo.distanceMeters)} · {distanceInfo.compassLabel} {distanceInfo.bearingDegrees}°
            </span>
          </div>
        )}

        {/* 快速色票切換 */}
        <div
          ref={colorScrollRef}
          onPointerDown={(event) => {
            if (event.pointerType !== 'mouse' || event.button !== 0) return;
            const container = colorScrollRef.current;
            if (!container) return;
            colorDragRef.current = {
              isDown: true,
              startX: event.clientX,
              startScrollLeft: container.scrollLeft,
              hasDragged: false,
              capturedPointerId: null,
            };
          }}
          onPointerMove={(event) => {
            const drag = colorDragRef.current;
            if (!drag.isDown) return;
            const container = colorScrollRef.current;
            if (!container) return;
            const deltaX = event.clientX - drag.startX;
            if (!drag.hasDragged && Math.abs(deltaX) > 4) {
              drag.hasDragged = true;
              drag.capturedPointerId = event.pointerId;
              container.setPointerCapture?.(event.pointerId);
            }
            if (drag.hasDragged) {
              container.scrollLeft = drag.startScrollLeft - deltaX;
            }
          }}
          onPointerUp={() => {
            const drag = colorDragRef.current;
            const container = colorScrollRef.current;
            if (drag.capturedPointerId !== null) {
              container?.releasePointerCapture?.(drag.capturedPointerId);
            }
            drag.isDown = false;
            drag.capturedPointerId = null;
            if (drag.hasDragged) {
              window.setTimeout(() => {
                colorDragRef.current.hasDragged = false;
              }, 0);
            }
          }}
          onPointerCancel={() => {
            const drag = colorDragRef.current;
            const container = colorScrollRef.current;
            if (drag.capturedPointerId !== null) {
              container?.releasePointerCapture?.(drag.capturedPointerId);
            }
            drag.isDown = false;
            drag.capturedPointerId = null;
            drag.hasDragged = false;
          }}
          onWheel={(event) => {
            const container = colorScrollRef.current;
            if (!container || container.scrollWidth <= container.clientWidth) return;
            if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
              event.preventDefault();
              container.scrollLeft += event.deltaY;
            }
          }}
          className="mt-1.5 flex flex-nowrap items-center gap-2 overflow-x-auto px-1 py-1 no-scrollbar select-none cursor-grab active:cursor-grabbing"
        >
          {WAYPOINT_COLOR_PRESETS.map((preset) => {
            const active = waypoint.color.toLowerCase() === preset.hex.toLowerCase();
            return (
              <button
                key={preset.id}
                type="button"
                aria-label={language === 'zh' ? `切換為${preset.zh}` : `Switch to ${preset.en}`}
                title={language === 'zh' ? preset.zh : preset.en}
                aria-pressed={active}
                onClick={(event) => {
                  if (colorDragRef.current.hasDragged) {
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                  }
                  onUpdate(waypoint.id, { color: preset.hex });
                }}
                className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full transition-transform hover:scale-110 ${
                  active ? 'ring-2 ring-slate-900 ring-offset-1' : 'ring-1 ring-black/10'
                }`}
                style={{ backgroundColor: preset.hex }}
              >
                {active && <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} />}
              </button>
            );
          })}
        </div>
      </div>

      {/* 行內編輯表單 */}
      {isEditing ? (
        <div className="space-y-2.5 p-3">
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-600">
              {language === 'zh' ? '名稱' : 'Label'}
            </label>
            <input
              type="text"
              value={draftName}
              onChange={(event) => setDraftName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') handleSaveEdit();
              }}
              maxLength={48}
              autoFocus
              placeholder={language === 'zh' ? '輸入標記名稱…' : 'Enter waypoint name…'}
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-600">
              {language === 'zh' ? '備註' : 'Note'}
            </label>
            <textarea
              value={draftNote}
              onChange={(event) => setDraftNote(event.target.value)}
              rows={3}
              maxLength={500}
              placeholder={language === 'zh' ? '紀錄生境、物種或注意事項（支援 Enter 換行）…' : 'Add habitat, species, or field notes (Enter for new line)…'}
              className="w-full resize-y rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs leading-relaxed text-slate-700 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
          <div className="flex items-center justify-end gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => {
                setIsEditing(false);
                setDraftName(waypoint.name);
                setDraftNote(waypoint.note);
              }}
              className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100"
            >
              {language === 'zh' ? '取消' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={handleSaveEdit}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700"
            >
              {language === 'zh' ? '儲存' : 'Save'}
            </button>
          </div>
        </div>
      ) : (
        /* 功能清單 */
        <div className="p-1.5">
          <button
            type="button"
            role="menuitem"
            onClick={() => setIsEditing(true)}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            <Pencil className="h-4 w-4 shrink-0 text-slate-500" />
            <span>{language === 'zh' ? '編輯名稱與備註' : 'Edit label & note'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={handleCopyCoordinates}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            {copied ? (
              <Check className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <Copy className="h-4 w-4 shrink-0 text-slate-500" />
            )}
            <span className={copied ? 'text-emerald-700' : undefined}>
              {copied
                ? (language === 'zh' ? '已複製座標' : 'Coordinates copied')
                : (language === 'zh' ? '複製座標' : 'Copy coordinates')}
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onAddToRoute(waypoint.coordinates);
              onClose();
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-800"
          >
            <RouteIcon className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{language === 'zh' ? '加入路線規劃' : 'Add to route planning'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onZoomTo(waypoint.coordinates);
              onClose();
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            <Crosshair className="h-4 w-4 shrink-0 text-slate-500" />
            <span>{language === 'zh' ? '縮放至此處' : 'Center & zoom here'}</span>
          </button>

          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            role="menuitem"
            onClick={onClose}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            <ExternalLink className="h-4 w-4 shrink-0 text-slate-500" />
            <span>{language === 'zh' ? '在 Google Maps 開啟' : 'Open in Google Maps'}</span>
          </a>

          <div className="my-1 border-t border-slate-100" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDelete(waypoint.id);
              onClose();
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-red-600 transition hover:bg-red-50"
          >
            <Trash2 className="h-4 w-4 shrink-0" />
            <span>{language === 'zh' ? '刪除標記點' : 'Delete waypoint'}</span>
          </button>
        </div>
      )}
    </motion.div>,
    document.body,
  );
}
