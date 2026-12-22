'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bike,
  Check,
  Clock,
  Cloud,
  CloudOff,
  Download,
  Footprints,
  Info,
  LoaderCircle,
  Mountain,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Route as RouteIcon,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { WAYPOINT_COLOR_PRESETS } from '@/components/map/CustomWaypointMarker';
import type { TrackItemSyncStatus, TrackSyncStatus } from '@/hooks/useTrackSync';
import { parseCommercialGpx, type TrackSamplePoint } from '@/utils/gpx';

export interface TrackSummaryItem {
  id: string;
  name: string;
  color: string;
  enabled: boolean;
  profile: 'foot' | 'bike';
  anchorCount: number;
  coordinates: ([number, number] | [number, number, number])[];
  createdAt: number;
  syncState?: TrackItemSyncStatus;
}

export interface OfflineRoutingControlState {
  isAvailable: boolean;
  isChecking: boolean;
  isDownloading: boolean;
  downloadProgress: number | null;
  downloadAttempt: number;
  maxDownloadAttempts: number;
  error: string | null;
  download: (forceRefresh?: boolean) => Promise<boolean>;
}

interface TracksSidebarPanelProps {
  isOpen: boolean;
  tracks: TrackSummaryItem[];
  activeTrackId: string;
  language: 'zh' | 'en';
  syncStatus: TrackSyncStatus;
  syncError: string | null;
  onSyncNow: () => void;
  // 路線規劃設定（原右側路線規劃面板功能整合至此）
  isRouting: boolean;
  routeProfile: 'foot' | 'bike';
  allowPrivateRoads: boolean;
  useOfflineRouting: boolean;
  routeBusy: boolean;
  routeError: string | null;
  activeAnchorCount: number;
  offlineRouting: OfflineRoutingControlState;
  onProfileChange: (profile: 'foot' | 'bike') => void;
  onAllowPrivateRoadsChange: (allowed: boolean) => void;
  onOfflineModeChange: (enabled: boolean) => void;
  onClearActiveAnchors: () => void;
  isElevationPanelVisible: boolean;
  onToggleElevationPanel: () => void;
  onClose: () => void;
  onSelectTrack: (id: string) => void;
  onFocusTrack: (coordinates: ([number, number] | [number, number, number])[]) => void;
  onToggleTrackRouting: (id: string) => void;
  onCancelTrackEdit: (id: string) => void;
  onAddTrack: () => void;
  onRenameTrack: (id: string, name: string) => void;
  onChangeTrackColor: (id: string, color: string) => void;
  onDeleteTrack: (id: string) => void;
  onExportTrackGpx: (
    coordinates: ([number, number] | [number, number, number])[],
    name?: string,
    createdAt?: number,
    trackId?: string,
    profile?: 'foot' | 'bike',
  ) => void;
  onImportGpxTrack: (
    name: string,
    coordinates: ([number, number] | [number, number, number])[],
    createdAt?: number,
    samples?: TrackSamplePoint[],
  ) => void;
  onPlayTrack?: (track: TrackSummaryItem) => void;
  playingTrackId?: string | null;
}

type DatePreset = 'all' | 'today' | '7d' | '30d' | 'custom';

function haversineMeters(a: [number, number], b: [number, number]): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function computeTrackStats(coordinates: ([number, number] | [number, number, number])[]) {
  let distanceMeters = 0;
  let elevationGain = 0;
  let elevationLoss = 0;
  let hasElevation = false;

  for (let i = 1; i < coordinates.length; i += 1) {
    const prev = coordinates[i - 1];
    const curr = coordinates[i];
    distanceMeters += haversineMeters([prev[0], prev[1]], [curr[0], curr[1]]);
    if (prev[2] !== undefined && curr[2] !== undefined) {
      hasElevation = true;
      const diff = curr[2] - prev[2];
      if (diff > 0) elevationGain += diff;
      else if (diff < 0) elevationLoss += -diff;
    }
  }

  return {
    distanceMeters,
    elevationGain: hasElevation ? Math.round(elevationGain) : null,
    elevationLoss: hasElevation ? Math.round(elevationLoss) : null,
  };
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

function formatShortDate(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[1]}/${parts[2]}`;
}

function parseGpxTrack(xmlText: string, fallbackName: string): {
  name: string;
  coordinates: ([number, number] | [number, number, number])[];
  createdAt?: number;
} | null {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) return null;

  const trackName = doc.querySelector('trk > name, rte > name, metadata > name')?.textContent?.trim()
    || fallbackName;
  const timeText = doc.querySelector('metadata > time, trk > time, trkpt > time, rtept > time')?.textContent?.trim();
  const parsedTime = timeText ? Date.parse(timeText) : Number.NaN;

  const pointNodes = Array.from(doc.querySelectorAll('trkpt, rtept'));
  const coordinates: ([number, number] | [number, number, number])[] = [];

  for (const node of pointNodes) {
    const lat = Number.parseFloat(node.getAttribute('lat') || '');
    const lon = Number.parseFloat(node.getAttribute('lon') || '');
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const eleText = node.querySelector('ele')?.textContent;
    const ele = eleText ? Number.parseFloat(eleText) : Number.NaN;
    if (Number.isFinite(ele)) {
      coordinates.push([lon, lat, ele]);
    } else {
      coordinates.push([lon, lat]);
    }
  }

  if (coordinates.length < 2) return null;
  return {
    name: trackName,
    coordinates,
    createdAt: Number.isFinite(parsedTime) ? parsedTime : undefined,
  };
}

export default function TracksSidebarPanel({
  isOpen,
  tracks,
  activeTrackId,
  language,
  syncStatus,
  syncError,
  onSyncNow,
  isRouting,
  routeProfile,
  allowPrivateRoads,
  useOfflineRouting,
  routeBusy,
  routeError,
  activeAnchorCount,
  offlineRouting,
  onProfileChange,
  onAllowPrivateRoadsChange,
  onOfflineModeChange,
  onClearActiveAnchors,
  isElevationPanelVisible,
  onToggleElevationPanel,
  onClose,
  onSelectTrack,
  onFocusTrack,
  onToggleTrackRouting,
  onCancelTrackEdit,
  onAddTrack,
  onRenameTrack,
  onChangeTrackColor,
  onDeleteTrack,
  onExportTrackGpx,
  onImportGpxTrack,
  onPlayTrack,
  playingTrackId,
}: TracksSidebarPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dateFilterContainerRef = useRef<HTMLDivElement>(null);
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [colorPickerTrackId, setColorPickerTrackId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isOfflineInfoOpen, setIsOfflineInfoOpen] = useState(false);

  // 搜尋、顏色與日期篩選狀態（與 WaypointsSidebarPanel 一致）
  const [searchQuery, setSearchQuery] = useState('');
  const [colorFilter, setColorFilter] = useState<string | null>(null);
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [isDatePopoverOpen, setIsDatePopoverOpen] = useState(false);

  useEffect(() => {
    if (!isDatePopoverOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        dateFilterContainerRef.current
        && event.target instanceof Node
        && !dateFilterContainerRef.current.contains(event.target)
      ) {
        setIsDatePopoverOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsDatePopoverOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDatePopoverOpen]);

  const hasActiveDateFilter = datePreset !== 'all';

  const activeDateBadgeLabel = useMemo(() => {
    if (datePreset === 'today') return language === 'zh' ? '今天' : 'Today';
    if (datePreset === '7d') return language === 'zh' ? '7天' : '7d';
    if (datePreset === '30d') return language === 'zh' ? '30天' : '30d';
    if (datePreset === 'custom') {
      if (dateFrom && dateTo) {
        return dateFrom === dateTo
          ? formatShortDate(dateFrom)
          : `${formatShortDate(dateFrom)}–${formatShortDate(dateTo)}`;
      }
      if (dateFrom) return `${formatShortDate(dateFrom)}+`;
      if (dateTo) return `≤${formatShortDate(dateTo)}`;
    }
    return '';
  }, [dateFrom, datePreset, dateTo, language]);

  const clearDateFilter = () => {
    setDatePreset('all');
    setDateFrom('');
    setDateTo('');
  };

  const selectDatePreset = (preset: Exclude<DatePreset, 'custom'>) => {
    setDatePreset(preset);
    setDateFrom('');
    setDateTo('');
    if (preset === 'all') setIsDatePopoverOpen(false);
  };

  const filteredTracks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const fromMs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toMs = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;

    return tracks.filter((track) => {
      // 編輯中的路線一律保持顯示，避免篩選隱藏掉正在畫的路線
      if (track.enabled && track.id === activeTrackId) return true;

      if (colorFilter && track.color.toLowerCase() !== colorFilter.toLowerCase()) return false;

      if (datePreset === 'today' && track.createdAt < startOfToday) return false;
      if (datePreset === '7d' && track.createdAt < now.getTime() - 7 * 24 * 60 * 60 * 1000) return false;
      if (datePreset === '30d' && track.createdAt < now.getTime() - 30 * 24 * 60 * 60 * 1000) return false;
      if (datePreset === 'custom') {
        if (fromMs !== null && Number.isFinite(fromMs) && track.createdAt < fromMs) return false;
        if (toMs !== null && Number.isFinite(toMs) && track.createdAt > toMs) return false;
      }

      if (!query) return true;
      const profileLabel = track.profile === 'bike'
        ? (language === 'zh' ? '單車 cycling bike' : 'cycling bike')
        : (language === 'zh' ? '步行 行山 hiking foot' : 'hiking walking foot');
      return (
        track.name.toLowerCase().includes(query)
        || profileLabel.includes(query)
        || formatCreatedAt(track.createdAt).includes(query)
      );
    });
  }, [activeTrackId, colorFilter, dateFrom, datePreset, dateTo, language, searchQuery, tracks]);

  const handleFileImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      setImportError(null);
      const text = await file.text();
      const parsed = parseCommercialGpx(text, file.name.replace(/\.gpx$/i, ''));
      if (!parsed) {
        setImportError(
          language === 'zh'
            ? '無法解析此 GPX 檔案，請確認內容包含至少兩個軌跡點。'
            : 'Unable to parse this GPX file. Make sure it contains at least two track points.',
        );
        return;
      }
      onImportGpxTrack(parsed.name, parsed.coordinates, parsed.createdAt, parsed.samples);
    } catch {
      setImportError(
        language === 'zh'
          ? '讀取 GPX 檔案失敗，請再試一次。'
          : 'Failed to read the GPX file. Please try again.',
      );
    }
  };

  const commitRename = (id: string) => {
    const trimmed = draftName.trim();
    if (trimmed) onRenameTrack(id, trimmed);
    setEditingTrackId(null);
  };

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="tracks-sidebar-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: 'easeInOut' }}
            className="fixed top-0 bottom-12 left-0 right-0 z-[100] bg-slate-900/35 backdrop-blur-sm min-[1101px]:hidden"
            onClick={onClose}
          />
        )}
      </AnimatePresence>

      <aside
        aria-label={language === 'zh' ? '路線軌跡' : 'Tracks'}
        aria-hidden={!isOpen}
        inert={!isOpen}
        className={`fixed top-0 bottom-12 left-0 min-[1101px]:inset-y-0 min-[1101px]:left-14 min-[1101px]:h-dvh z-[101] min-[1101px]:z-20 flex w-[340px] max-w-[calc(100vw-24px)] min-[1101px]:max-w-[calc(100vw-56px)] flex-col border-r border-slate-200 bg-white transition-transform duration-300 ease-in-out ${
          isOpen ? 'translate-x-0 shadow-2xl min-[1101px]:shadow-none' : '-translate-x-full pointer-events-none'
        }`}
      >
        {/* 頂部標題列 */}
        <header className="shrink-0 border-b border-slate-100 px-5 pb-3.5 pt-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className={language === 'zh'
                  ? 'text-xl font-black tracking-[0.06em] text-slate-900'
                  : 'text-sm font-black uppercase tracking-[0.12em] text-slate-900'
                }>
                  {language === 'zh' ? (
                    <>
                      <span>路線</span>
                      <span className="text-emerald-700">軌跡</span>
                    </>
                  ) : (
                    <>
                      <span>MY</span>{' '}
                      <span className="text-emerald-700">TRACKS</span>
                    </>
                  )}
                </h2>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold tabular-nums text-emerald-700">
                  {tracks.length}
                </span>
                {syncStatus !== 'idle' && (
                  <button
                    type="button"
                    onClick={onSyncNow}
                    disabled={syncStatus === 'syncing' || syncStatus === 'loading'}
                    title={
                      syncError
                        ? `${language === 'zh' ? '同步失敗，點擊重試：' : 'Sync failed, click to retry: '}${syncError}`
                        : syncStatus === 'pending'
                          ? (language === 'zh' ? '有待同步的路線，點擊立即同步' : 'Pending track changes — click to sync now')
                          : (language === 'zh' ? '已與雲端同步，點擊重新整理' : 'Synced with cloud — click to refresh')
                    }
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold transition disabled:cursor-wait ${
                      syncStatus === 'error'
                        ? 'bg-red-50 text-red-600 ring-1 ring-red-200 hover:bg-red-100'
                        : syncStatus === 'pending'
                          ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 hover:bg-amber-100'
                          : syncStatus === 'syncing' || syncStatus === 'loading'
                            ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
                            : 'bg-slate-100 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700'
                    }`}
                  >
                    {syncStatus === 'syncing' || syncStatus === 'loading' ? (
                      <LoaderCircle className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : syncStatus === 'error' ? (
                      <CloudOff className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Cloud className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>
                      {syncStatus === 'syncing' || syncStatus === 'loading'
                        ? (language === 'zh' ? '同步中' : 'Syncing')
                        : syncStatus === 'pending'
                          ? (language === 'zh' ? '待同步' : 'Pending')
                          : syncStatus === 'error'
                            ? (language === 'zh' ? '重試' : 'Retry')
                            : (language === 'zh' ? '已同步' : 'Synced')}
                    </span>
                  </button>
                )}
              </div>
              <span
                className="mt-1.5 block h-0.5 w-16 rounded-full bg-gradient-to-r from-emerald-600 via-emerald-400/60 to-transparent"
                aria-hidden="true"
              />
            </div>

            <button
              type="button"
              aria-label={language === 'zh' ? '關閉路線軌跡面板' : 'Close tracks panel'}
              onClick={onClose}
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* 精簡單行工具列：新增路線 + 匯入 GPX + 高度圖開關 + 規劃設定 */}
          <div className="mt-3.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={onAddTrack}
              className="flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{language === 'zh' ? '新增路線' : 'New Track'}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title={language === 'zh' ? '匯入 GPX 檔案' : 'Import GPX file'}
              className="flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-700 shadow-xs transition hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-emerald-800"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>GPX</span>
            </button>
            <button
              type="button"
              aria-label={language === 'zh'
                ? (isElevationPanelVisible ? '隱藏高度圖' : '顯示高度圖')
                : (isElevationPanelVisible ? 'Hide elevation profile' : 'Show elevation profile')}
              aria-pressed={isElevationPanelVisible}
              title={language === 'zh'
                ? (isElevationPanelVisible ? '隱藏高度圖' : '顯示高度圖')
                : (isElevationPanelVisible ? 'Hide elevation profile' : 'Show elevation profile')}
              onClick={onToggleElevationPanel}
              className={`flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border shadow-xs transition ${
                isElevationPanelVisible
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Mountain className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={language === 'zh' ? '路線規劃設定' : 'Routing settings'}
              aria-expanded={isSettingsOpen}
              title={language === 'zh' ? '路線規劃設定' : 'Routing settings'}
              onClick={() => setIsSettingsOpen((open) => !open)}
              className={`relative flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border shadow-xs transition ${
                isSettingsOpen
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              {useOfflineRouting && !isSettingsOpen && (
                <span
                  aria-hidden="true"
                  className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-emerald-500"
                />
              )}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".gpx,application/gpx+xml,text/xml"
              onChange={handleFileImport}
              className="hidden"
            />
          </div>

          {importError && (
            <p role="alert" className="mt-2.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-700">
              {importError}
            </p>
          )}

          {/* 展開後的路線規劃設定卡片（平滑高度與透明度轉場動畫） */}
          <AnimatePresence initial={false}>
            {isSettingsOpen && (
              <motion.div
                key="track-routing-settings"
                initial={{ height: 0, opacity: 0, y: -6 }}
                animate={{ height: 'auto', opacity: 1, y: 0 }}
                exit={{ height: 0, opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <div className="mt-2.5 space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/75 p-2.5">
                  {/* 活動類型：步行／行山 vs 單車 */}
                  <div
                    role="group"
                    aria-label={language === 'zh' ? '活動類型' : 'Activity'}
                    className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/60 p-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={routeProfile === 'foot'}
                      onClick={() => onProfileChange('foot')}
                      className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
                        routeProfile === 'foot'
                          ? 'bg-white text-emerald-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Footprints className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{language === 'zh' ? '步行／行山' : 'Hiking'}</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={routeProfile === 'bike'}
                      onClick={() => onProfileChange('bike')}
                      className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
                        routeProfile === 'bike'
                          ? 'bg-white text-emerald-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Bike className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{language === 'zh' ? '單車' : 'Cycling'}</span>
                    </button>
                  </div>

                  {/* 允許私人道路 */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={allowPrivateRoads}
                    onClick={() => onAllowPrivateRoadsChange(!allowPrivateRoads)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-lg px-1 py-1 text-left text-xs font-semibold text-slate-700"
                  >
                    <span>{language === 'zh' ? '允許私人道路' : 'Allow private roads'}</span>
                    <span className={`relative h-5 w-9 shrink-0 rounded-full transition ${allowPrivateRoads ? 'bg-emerald-600' : 'bg-slate-300'}`}>
                      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${allowPrivateRoads ? 'left-[18px]' : 'left-0.5'}`} />
                    </span>
                  </button>

                  {/* 離線路線規劃 */}
                  <div
                    className={`flex w-full items-stretch rounded-xl border transition ${
                      useOfflineRouting
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <button
                      type="button"
                      aria-label={offlineRouting.isAvailable
                        ? (language === 'zh' ? '更新香港離線路網' : 'Update Hong Kong offline network')
                        : (language === 'zh' ? '下載路網並啟用離線路線規劃' : 'Download network and enable offline routing')}
                      title={offlineRouting.isAvailable
                        ? (language === 'zh' ? '更新香港離線路網' : 'Update Hong Kong offline network')
                        : (language === 'zh' ? '下載路網並啟用離線路線規劃' : 'Download network and enable offline routing')}
                      disabled={offlineRouting.isChecking || offlineRouting.isDownloading}
                      onClick={async () => {
                        if (offlineRouting.isAvailable) {
                          await offlineRouting.download(true);
                          return;
                        }
                        if (await offlineRouting.download()) onOfflineModeChange(true);
                      }}
                      className={`inline-flex w-8 shrink-0 cursor-pointer items-center justify-center rounded-l-xl transition hover:bg-black/5 disabled:cursor-wait disabled:opacity-70 ${
                        useOfflineRouting ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      {offlineRouting.isChecking || (offlineRouting.isDownloading && !offlineRouting.isAvailable)
                        ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                        : offlineRouting.isAvailable
                          ? <RefreshCw className={`h-3.5 w-3.5 ${offlineRouting.isDownloading ? 'animate-spin' : ''}`} />
                          : <Download className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={useOfflineRouting}
                      disabled={offlineRouting.isChecking || offlineRouting.isDownloading}
                      onClick={async () => {
                        if (useOfflineRouting) {
                          onOfflineModeChange(false);
                          return;
                        }
                        if (!offlineRouting.isAvailable && !(await offlineRouting.download())) return;
                        onOfflineModeChange(true);
                      }}
                      className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 px-2 py-1.5 text-left text-xs font-bold disabled:cursor-wait disabled:opacity-70"
                    >
                      <span className="min-w-0 truncate">
                        {offlineRouting.isChecking
                          ? (language === 'zh' ? '檢查離線路網…' : 'Checking network…')
                          : offlineRouting.isDownloading
                            ? (language === 'zh'
                              ? (offlineRouting.isAvailable ? '更新離線路網…' : '下載離線路網…')
                              : (offlineRouting.isAvailable ? 'Updating network…' : 'Downloading…'))
                            : useOfflineRouting
                              ? (language === 'zh' ? '離線規劃已啟用' : 'Offline routing on')
                              : offlineRouting.isAvailable
                                ? (language === 'zh' ? '啟用離線規劃' : 'Enable offline')
                                : (language === 'zh' ? '下載離線路網' : 'Download offline')}
                      </span>
                      {!offlineRouting.isChecking && !offlineRouting.isDownloading && (
                        <span className={`relative h-4 w-8 shrink-0 rounded-full transition ${useOfflineRouting ? 'bg-emerald-600' : 'bg-slate-300'}`}>
                          <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition ${useOfflineRouting ? 'left-[18px]' : 'left-0.5'}`} />
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={language === 'zh' ? '離線路網資料說明' : 'Offline routing info'}
                      aria-expanded={isOfflineInfoOpen}
                      onClick={() => setIsOfflineInfoOpen((open) => !open)}
                      className={`inline-flex h-full w-8 shrink-0 cursor-pointer items-center justify-center rounded-r-xl transition hover:bg-slate-100 hover:text-slate-700 ${
                        isOfflineInfoOpen ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      <Info className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* 離線路網說明 */}
                  <AnimatePresence initial={false}>
                    {isOfflineInfoOpen && (
                      <motion.p
                        key="offline-routing-info-inline"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.18, ease: 'easeOut' }}
                        className="overflow-hidden rounded-lg bg-white/90 px-2.5 py-2 text-[11px] leading-4 text-slate-600 ring-1 ring-slate-200/80"
                      >
                        {language === 'zh'
                          ? '首次使用會下載香港 OpenStreetMap 路網及高程資料並儲存於此裝置；離線路線與線上結果可能不同。'
                          : 'Downloads Hong Kong OpenStreetMap roads and elevation data to this device. Offline routes may differ from online results.'}
                      </motion.p>
                    )}
                  </AnimatePresence>

                  {/* 離線路網下載進度條 */}
                  {offlineRouting.isDownloading && (
                    <div className="px-0.5" role="status" aria-live="polite">
                      <div
                        className="h-1.5 overflow-hidden rounded-full bg-slate-200"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={offlineRouting.downloadProgress ?? undefined}
                      >
                        <div
                          className={`h-full rounded-full bg-emerald-600 transition-[width] duration-300 ${
                            offlineRouting.downloadProgress === null ? 'w-1/3 animate-pulse' : ''
                          }`}
                          style={offlineRouting.downloadProgress === null ? undefined : { width: `${offlineRouting.downloadProgress}%` }}
                        />
                      </div>
                      <p className="mt-1 text-right text-[10px] font-semibold text-slate-500">
                        {offlineRouting.downloadAttempt > 1
                          ? (language === 'zh'
                            ? `連線不穩，重試中（${offlineRouting.downloadAttempt}/${offlineRouting.maxDownloadAttempts}）…`
                            : `Retrying (${offlineRouting.downloadAttempt}/${offlineRouting.maxDownloadAttempts})…`)
                          : offlineRouting.downloadProgress !== null && offlineRouting.downloadProgress < 90
                            ? `${offlineRouting.downloadProgress}%`
                            : offlineRouting.downloadProgress !== null && offlineRouting.downloadProgress < 95
                              ? (language === 'zh' ? '解碼路網與高程…' : 'Decoding data…')
                              : offlineRouting.downloadProgress !== null && offlineRouting.downloadProgress < 97
                                ? (language === 'zh' ? '整理路網…' : 'Processing…')
                                : offlineRouting.downloadProgress !== null
                                  ? (language === 'zh' ? '儲存至裝置…' : 'Saving…')
                                  : (language === 'zh' ? '下載中…' : 'Downloading…')}
                      </p>
                    </div>
                  )}

                  {offlineRouting.error && (
                    <p role="alert" className="rounded-lg bg-red-50 px-2 py-1.5 text-[11px] font-medium text-red-700">
                      {language === 'zh' ? '離線路線規劃失敗：' : 'Offline routing failed: '}{offlineRouting.error}
                    </p>
                  )}

                  {/* 編輯中的即時狀態與清除點位 */}
                  {isRouting && (
                    <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2">
                      <span className="min-w-0 truncate text-[11px] font-semibold text-slate-600">
                        {routeBusy
                          ? (language === 'zh' ? '正在尋找路線…' : 'Finding route…')
                          : (language === 'zh' ? `點擊地圖新增途經點（${activeAnchorCount}）` : `Click map to add points (${activeAnchorCount})`)}
                      </span>
                      {activeAnchorCount > 0 && (
                        <button
                          type="button"
                          onClick={onClearActiveAnchors}
                          className="shrink-0 cursor-pointer rounded-lg px-2 py-0.5 text-[11px] font-bold text-red-600 transition hover:bg-red-50"
                        >
                          {language === 'zh' ? '清除點位' : 'Clear pts'}
                        </button>
                      )}
                    </div>
                  )}

                  {routeError && (
                    <p role="alert" className="rounded-lg bg-red-50 px-2 py-1.5 text-[11px] font-medium text-red-700">
                      {language === 'zh' ? '尋路失敗：' : 'Routing failed: '}{routeError}
                    </p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* 融合式搜尋列（關鍵字 + 日期篩選）與色票篩選 */}
          {tracks.length > 0 && (
            <div className="mt-3 space-y-2">
              <div ref={dateFilterContainerRef} className="relative">
                <div
                  className={`flex items-center rounded-xl border bg-slate-50/70 transition focus-within:border-emerald-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-emerald-500/15 ${
                    isDatePopoverOpen ? 'border-emerald-500 bg-white ring-2 ring-emerald-500/15' : 'border-slate-200'
                  }`}
                >
                  <Search className="ml-2.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder={language === 'zh' ? '搜尋路線名稱或類型…' : 'Search track name or type…'}
                    className="min-w-0 flex-1 bg-transparent py-1.5 pl-2 pr-1 text-xs font-medium text-slate-800 outline-none placeholder:text-slate-400"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      aria-label={language === 'zh' ? '清除搜尋' : 'Clear search'}
                      onClick={() => setSearchQuery('')}
                      className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-400 transition hover:text-slate-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}

                  <span className="mx-1 h-4 w-px shrink-0 bg-slate-200" aria-hidden="true" />

                  <button
                    type="button"
                    aria-label={language === 'zh' ? '依日期篩選' : 'Filter by date'}
                    aria-expanded={isDatePopoverOpen}
                    title={language === 'zh' ? '依建立日期篩選' : 'Filter by created date'}
                    onClick={() => setIsDatePopoverOpen((open) => !open)}
                    className={`mr-1 flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-bold transition ${
                      hasActiveDateFilter || isDatePopoverOpen
                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                        : 'text-slate-500 hover:bg-slate-200/60 hover:text-slate-800'
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {hasActiveDateFilter && activeDateBadgeLabel && (
                      <span className="max-w-[5.5rem] truncate tabular-nums">
                        {activeDateBadgeLabel}
                      </span>
                    )}
                  </button>
                </div>

                {isDatePopoverOpen && (
                  <div
                    role="dialog"
                    aria-label={language === 'zh' ? '日期篩選' : 'Date filter'}
                    className="absolute left-0 right-0 top-full z-30 mt-1.5 rounded-2xl border border-slate-200/90 bg-white/98 p-3 shadow-xl shadow-slate-900/12 backdrop-blur-xl"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-500">
                        {language === 'zh' ? '建立日期篩選' : 'Created date'}
                      </span>
                      {hasActiveDateFilter && (
                        <button
                          type="button"
                          onClick={clearDateFilter}
                          className="cursor-pointer text-[11px] font-bold text-emerald-700 hover:underline"
                        >
                          {language === 'zh' ? '重設' : 'Reset'}
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-4 gap-1">
                      {([
                        { id: 'all', zh: '全部', en: 'All' },
                        { id: 'today', zh: '今天', en: 'Today' },
                        { id: '7d', zh: '近 7 天', en: '7 days' },
                        { id: '30d', zh: '近 30 天', en: '30 days' },
                      ] as const).map((preset) => {
                        const active = datePreset === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => selectDatePreset(preset.id)}
                            className={`cursor-pointer rounded-lg py-1 text-[11px] font-bold transition ${
                              active
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                            }`}
                          >
                            {preset[language]}
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2.5">
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-slate-500">
                          {language === 'zh' ? '開始日期' : 'From'}
                        </label>
                        <input
                          type="date"
                          value={dateFrom}
                          max={dateTo || undefined}
                          onChange={(event) => {
                            const val = event.target.value;
                            setDateFrom(val);
                            setDatePreset(val || dateTo ? 'custom' : 'all');
                          }}
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 outline-none transition focus:border-emerald-500 focus:bg-white"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-slate-500">
                          {language === 'zh' ? '結束日期' : 'To'}
                        </label>
                        <input
                          type="date"
                          value={dateTo}
                          min={dateFrom || undefined}
                          onChange={(event) => {
                            const val = event.target.value;
                            setDateTo(val);
                            setDatePreset(dateFrom || val ? 'custom' : 'all');
                          }}
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 outline-none transition focus:border-emerald-500 focus:bg-white"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setColorFilter(null)}
                  className={`cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-bold transition ${
                    colorFilter === null
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {language === 'zh' ? '全部' : 'All'}
                </button>
                {WAYPOINT_COLOR_PRESETS.map((preset) => {
                  const active = colorFilter?.toLowerCase() === preset.hex.toLowerCase();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-label={language === 'zh' ? `篩選${preset.zh}` : `Filter by ${preset.en}`}
                      aria-pressed={active}
                      onClick={() => setColorFilter((curr) => (curr === preset.hex ? null : preset.hex))}
                      className={`h-4 w-4 cursor-pointer rounded-full transition-transform hover:scale-110 ${
                        active ? 'ring-2 ring-slate-900 ring-offset-1' : 'opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </header>

        {/* 路線列表區 */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sidebar-scrollbar">
          {tracks.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-12 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
                <RouteIcon className="h-6 w-6" aria-hidden="true" />
              </div>
              <p className="text-sm font-bold text-slate-800">
                {language === 'zh' ? '尚未建立任何路線軌跡' : 'No tracks yet'}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                {language === 'zh'
                  ? '可以點擊上方「新增路線」在地圖上開始繪製，或點擊「匯入 GPX」載入現有軌跡。'
                  : 'Click "New Track" above to start drawing on the map, or "Import GPX" to load an existing track.'}
              </p>
            </div>
          ) : filteredTracks.length === 0 ? (
            <div className="rounded-2xl border border-slate-100 bg-slate-50/60 px-4 py-8 text-center text-xs font-medium text-slate-500">
              {language === 'zh' ? '找不到符合條件的路線軌跡' : 'No matching tracks found'}
            </div>
          ) : (
            <ul className="space-y-2">
              {filteredTracks.map((track) => {
                const isActive = track.id === activeTrackId;
                const isEditingName = editingTrackId === track.id;
                const isColorPickerOpen = colorPickerTrackId === track.id;
                const hasGeometry = track.coordinates.length > 1;
                const stats = hasGeometry ? computeTrackStats(track.coordinates) : null;

                return (
                  <li
                    key={track.id}
                    onClick={!isActive ? () => {
                      onSelectTrack(track.id);
                      if (hasGeometry) onFocusTrack(track.coordinates);
                    } : undefined}
                    style={isActive ? {
                      borderColor: track.color,
                      backgroundColor: `${track.color}12`,
                      boxShadow: `0 0 0 1px ${track.color}38, 0 4px 12px -2px ${track.color}22`,
                    } : undefined}
                    className={`rounded-2xl border px-3 transition-all duration-200 ease-out ${
                      isActive
                        ? 'py-2.5'
                        : 'cursor-pointer border-slate-200/80 bg-white py-2 shadow-sm hover:border-slate-300 hover:shadow-md'
                    }`}
                  >
                    <div
                      onClick={!isEditingName ? () => {
                        onSelectTrack(track.id);
                        if (hasGeometry) onFocusTrack(track.coordinates);
                      } : undefined}
                      className={`flex items-center justify-between gap-2 ${!isEditingName ? 'cursor-pointer' : ''}`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={`shrink-0 rounded-full transition-all duration-200 ${isActive ? 'h-4 w-1.5' : 'h-3.5 w-1'}`}
                          style={{ backgroundColor: track.color }}
                        />
                        {isEditingName ? (
                          <div className="flex min-w-0 flex-1 items-center gap-1" onClick={(event) => event.stopPropagation()}>
                            <input
                              type="text"
                              value={draftName}
                              onChange={(event) => setDraftName(event.target.value)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') commitRename(track.id);
                                if (event.key === 'Escape') setEditingTrackId(null);
                              }}
                              autoFocus
                              maxLength={48}
                              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-xs font-bold text-slate-900 outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-900/10"
                            />
                            <button
                              type="button"
                              aria-label={language === 'zh' ? '儲存名稱' : 'Save name'}
                              onClick={() => commitRename(track.id)}
                              style={{ backgroundColor: track.color }}
                              className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg text-white transition hover:brightness-95"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              onSelectTrack(track.id);
                              if (hasGeometry) onFocusTrack(track.coordinates);
                            }}
                            style={isActive ? { color: track.color } : undefined}
                            className="min-w-0 flex-1 cursor-pointer truncate text-left text-sm font-bold text-slate-900 transition-colors duration-200 hover:opacity-85"
                          >
                            {track.name}
                          </button>
                        )}
                      </div>

                      {!isEditingName && (
                        <div className="flex shrink-0 items-center gap-1">
                          {track.enabled && isActive && (
                            <span
                              style={{ backgroundColor: track.color }}
                              className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white shadow-xs"
                            >
                              {language === 'zh' ? '編輯中' : 'Editing'}
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={!isActive}
                            aria-label={language === 'zh' ? '切換路線顏色' : 'Change track color'}
                            aria-expanded={isActive && isColorPickerOpen}
                            title={language === 'zh' ? '切換路線顏色' : 'Change track color'}
                            onClick={(event) => {
                              event.stopPropagation();
                              setColorPickerTrackId((curr) => (curr === track.id ? null : track.id));
                            }}
                            className={`flex h-6 w-6 items-center justify-center rounded-lg transition ${
                              isActive
                                ? `cursor-pointer hover:bg-slate-100 ${isColorPickerOpen ? 'bg-slate-100' : ''}`
                                : 'pointer-events-none opacity-75'
                            }`}
                          >
                            <span
                              className={`rounded-full ring-2 ring-white shadow-xs transition-all duration-200 ${
                                isActive ? 'h-3.5 w-3.5' : 'h-2.5 w-2.5'
                              }`}
                              style={{ backgroundColor: track.color }}
                            />
                          </button>
                          {isActive && (
                            <button
                              type="button"
                              aria-label={language === 'zh' ? '重新命名路線' : 'Rename track'}
                              onClick={(event) => {
                                event.stopPropagation();
                                setEditingTrackId(track.id);
                                setDraftName(track.name);
                              }}
                              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 資訊列：未選取時單行顯示；選取時第 1 行為日期時間＋同步狀態，第 2 行為距離、上坡、下坡、點數 */}
                    {isActive ? (
                      <>
                        {(track.createdAt > 0 || (syncStatus !== 'idle' && track.syncState)) && (
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-3 text-[10px] font-medium tabular-nums text-slate-400">
                            {track.createdAt > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                {formatCreatedAt(track.createdAt)}
                              </span>
                            )}
                            {syncStatus !== 'idle' && track.syncState && (
                              track.syncState === 'error' || track.syncState === 'pending' ? (
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    onSyncNow();
                                  }}
                                  title={
                                    track.syncState === 'error'
                                      ? `${language === 'zh' ? '同步失敗，點擊立即重試' : 'Sync failed — tap to retry'}${syncError ? `: ${syncError}` : ''}`
                                      : (language === 'zh' ? '已儲存於裝置，待連線後自動同步（點擊立即重試）' : 'Saved locally — waiting to sync (tap to retry)')
                                  }
                                  className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none transition ${
                                    track.syncState === 'error'
                                      ? 'bg-red-50 text-red-600 ring-1 ring-red-200 hover:bg-red-100'
                                      : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 hover:bg-amber-100'
                                  }`}
                                >
                                  <CloudOff className="h-2.5 w-2.5" aria-hidden="true" />
                                  <span>
                                    {track.syncState === 'error'
                                      ? (language === 'zh' ? '失敗 · 重試' : 'Failed · Retry')
                                      : (language === 'zh' ? '待同步' : 'Pending')}
                                  </span>
                                </button>
                              ) : (
                                <span
                                  title={
                                    track.syncState === 'syncing'
                                      ? (language === 'zh' ? '正在同步至雲端' : 'Syncing to cloud')
                                      : (language === 'zh' ? '已與雲端同步' : 'Synced with cloud')
                                  }
                                  className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                                    track.syncState === 'syncing'
                                      ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
                                      : 'bg-slate-100 text-slate-500'
                                  }`}
                                >
                                  {track.syncState === 'syncing' ? (
                                    <LoaderCircle className="h-2.5 w-2.5 animate-spin" aria-hidden="true" />
                                  ) : (
                                    <Cloud className="h-2.5 w-2.5" aria-hidden="true" />
                                  )}
                                  <span>
                                    {track.syncState === 'syncing'
                                      ? (language === 'zh' ? '同步中' : 'Syncing')
                                      : (language === 'zh' ? '已同步' : 'Synced')}
                                  </span>
                                </span>
                              )
                            )}
                          </div>
                        )}

                        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 pl-3 text-[10.5px] font-semibold text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            {track.profile === 'bike'
                              ? <Bike className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                              : <Footprints className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />}
                            {stats ? formatDistance(stats.distanceMeters) : (language === 'zh' ? '尚未繪製' : 'Empty')}
                          </span>
                          {stats?.elevationGain !== null && stats?.elevationGain !== undefined && (
                            <span className="inline-flex items-center gap-0.5 tabular-nums" title={language === 'zh' ? '累積上坡' : 'Elevation gain'}>
                              <Mountain className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                              ↑{stats.elevationGain}m
                            </span>
                          )}
                          {stats?.elevationLoss !== null && stats?.elevationLoss !== undefined && (
                            <span className="inline-flex items-center gap-0.5 tabular-nums" title={language === 'zh' ? '累積下坡' : 'Elevation loss'}>
                              ↓{stats.elevationLoss}m
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <RouteIcon className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                            {track.anchorCount > 0
                              ? (language === 'zh' ? `${track.anchorCount} 點` : `${track.anchorCount} pts`)
                              : hasGeometry
                                ? (language === 'zh' ? `${track.coordinates.length} 點` : `${track.coordinates.length} pts`)
                                : (language === 'zh' ? '0 點' : '0 pts')}
                          </span>
                        </div>
                      </>
                    ) : (
                      <div className="mt-1 flex flex-nowrap items-center gap-x-2.5 overflow-hidden whitespace-nowrap pl-3 text-[10px] font-medium text-slate-500">
                        {track.createdAt > 0 && (
                          <span className="inline-flex shrink-0 items-center gap-1 tabular-nums text-slate-400">
                            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            {formatCreatedAt(track.createdAt)}
                          </span>
                        )}
                        <span className="inline-flex shrink-0 items-center gap-1 font-semibold">
                          {track.profile === 'bike'
                            ? <Bike className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                            : <Footprints className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />}
                          {stats ? formatDistance(stats.distanceMeters) : (language === 'zh' ? '尚未繪製' : 'Empty')}
                        </span>
                        <span className="inline-flex min-w-0 items-center gap-1 truncate font-semibold tabular-nums">
                          <RouteIcon className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                          {track.anchorCount > 0
                            ? (language === 'zh' ? `${track.anchorCount} 點` : `${track.anchorCount} pts`)
                            : hasGeometry
                              ? (language === 'zh' ? `${track.coordinates.length} 點` : `${track.coordinates.length} pts`)
                              : (language === 'zh' ? '0 點' : '0 pts')}
                        </span>
                      </div>
                    )}

                    {/* 展開式 10 色快速分類色票列 */}
                    <AnimatePresence initial={false}>
                      {isActive && isColorPickerOpen && (
                        <motion.div
                          key={`color-picker-${track.id}`}
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.16, ease: 'easeOut' }}
                          className="overflow-hidden"
                        >
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white/90 px-2.5 py-1.5">
                            <span className="shrink-0 text-[10px] font-bold text-slate-500">
                              {language === 'zh' ? '路線顏色' : 'Color'}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {WAYPOINT_COLOR_PRESETS.map((preset) => {
                                const active = track.color.toLowerCase() === preset.hex.toLowerCase();
                                return (
                                  <button
                                    key={preset.id}
                                    type="button"
                                    aria-label={language === 'zh' ? `切換為${preset.zh}` : `Switch to ${preset.en}`}
                                    aria-pressed={active}
                                    onClick={() => {
                                      onChangeTrackColor(track.id, preset.hex);
                                      setColorPickerTrackId(null);
                                    }}
                                    className={`flex h-4 w-4 cursor-pointer items-center justify-center rounded-full transition-transform hover:scale-110 ${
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
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* 選取時展開卡片動作列，未選取時摺疊隱藏 */}
                    <AnimatePresence initial={false}>
                      {isActive && (
                        <motion.div
                          key={`track-details-${track.id}`}
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                          className="overflow-hidden"
                        >
                          {/* 卡片動作列 */}
                          <div className="mt-2 flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onToggleTrackRouting(track.id)}
                                style={track.enabled ? { backgroundColor: track.color } : undefined}
                                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                                  track.enabled
                                    ? 'text-white shadow-xs hover:brightness-95'
                                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                                }`}
                              >
                                {track.enabled ? (
                                  <>
                                    <Save className="h-3 w-3" />
                                    <span>{language === 'zh' ? '儲存' : 'Save'}</span>
                                  </>
                                ) : (
                                  <>
                                    <Pencil className="h-3 w-3" />
                                    <span>{language === 'zh' ? '編輯' : 'Edit'}</span>
                                  </>
                                )}
                              </button>
                              {track.enabled && (
                                <button
                                  type="button"
                                  onClick={() => onCancelTrackEdit(track.id)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                                >
                                  <X className="h-3 w-3" />
                                  <span>{language === 'zh' ? '取消' : 'Cancel'}</span>
                                </button>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              {onPlayTrack && (
                                <button
                                  type="button"
                                  disabled={!hasGeometry}
                                  onClick={() => onPlayTrack(track)}
                                  title={language === 'zh' ? '播放軌跡' : 'Play track'}
                                  aria-label={language === 'zh' ? '播放軌跡' : 'Play track'}
                                  className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition disabled:pointer-events-none disabled:opacity-35 ${
                                    playingTrackId === track.id
                                      ? 'bg-emerald-600 text-white'
                                      : 'text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800'
                                  }`}
                                >
                                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={!hasGeometry}
                                onClick={() => onExportTrackGpx(track.coordinates, track.name, track.createdAt, track.id, track.profile)}
                                title={language === 'zh' ? '下載 GPX' : 'Download GPX'}
                                aria-label={language === 'zh' ? '下載 GPX' : 'Download GPX'}
                                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-35"
                              >
                                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                aria-label={language === 'zh' ? '刪除路線' : 'Delete track'}
                                onClick={() => onDeleteTrack(track.id)}
                                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </>
  );
}
