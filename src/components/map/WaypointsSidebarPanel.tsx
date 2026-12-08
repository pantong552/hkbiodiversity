'use client';

import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  MapPin,
  Pencil,
  Route as RouteIcon,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  type CustomWaypoint,
  WAYPOINT_COLOR_PRESETS,
} from '@/components/map/CustomWaypointMarker';

interface WaypointsSidebarPanelProps {
  isOpen: boolean;
  waypoints: CustomWaypoint[];
  language: 'zh' | 'en';
  formatCoordinates: (longitude: number, latitude: number) => string;
  onClose: () => void;
  onZoomTo: (coordinates: [number, number]) => void;
  onUpdate: (id: string, patch: Partial<Pick<CustomWaypoint, 'name' | 'note' | 'color'>>) => void;
  onAddToRoute: (coordinates: [number, number]) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function exportWaypointsGpx(waypoints: CustomWaypoint[]) {
  const wptNodes = waypoints
    .map((wp, index) => {
      const name = wp.name.trim() || `Waypoint ${index + 1}`;
      const desc = wp.note.trim() ? `\n    <desc>${escapeXml(wp.note.trim())}</desc>` : '';
      return `  <wpt lat="${wp.coordinates[1].toFixed(6)}" lon="${wp.coordinates[0].toFixed(6)}">\n    <name>${escapeXml(name)}</name>${desc}\n  </wpt>`;
    })
    .join('\n');

  const gpx = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="HK Biodiversity Map" xmlns="http://www.topografix.com/GPX/1/1">\n${wptNodes}\n</gpx>`;
  const blob = new Blob([gpx], { type: 'application/gpx+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `hk-waypoints-${new Date().toISOString().slice(0, 10)}.gpx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function WaypointsSidebarPanel({
  isOpen,
  waypoints,
  language,
  formatCoordinates,
  onClose,
  onZoomTo,
  onUpdate,
  onAddToRoute,
  onDelete,
  onClearAll,
}: WaypointsSidebarPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [colorFilter, setColorFilter] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftNote, setDraftNote] = useState('');

  const filteredWaypoints = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return waypoints.filter((wp) => {
      if (colorFilter && wp.color.toLowerCase() !== colorFilter.toLowerCase()) return false;
      if (!query) return true;
      return (
        wp.name.toLowerCase().includes(query)
        || wp.note.toLowerCase().includes(query)
        || formatCoordinates(wp.coordinates[0], wp.coordinates[1]).toLowerCase().includes(query)
      );
    });
  }, [colorFilter, formatCoordinates, searchQuery, waypoints]);

  const handleCopy = async (wp: CustomWaypoint) => {
    try {
      await navigator.clipboard.writeText(formatCoordinates(wp.coordinates[0], wp.coordinates[1]));
      setCopiedId(wp.id);
      window.setTimeout(() => setCopiedId((curr) => (curr === wp.id ? null : curr)), 1600);
    } catch {
      // 忽略剪貼簿錯誤
    }
  };

  const startEditing = (wp: CustomWaypoint) => {
    setEditingId(wp.id);
    setDraftName(wp.name);
    setDraftNote(wp.note);
  };

  const saveEditing = (id: string) => {
    onUpdate(id, {
      name: draftName.trim(),
      note: draftNote.trim(),
    });
    setEditingId(null);
  };

  return (
    <>
      {isOpen && (
        <div
          className="fixed top-0 bottom-16 left-0 right-0 z-[100] bg-slate-900/35 backdrop-blur-sm min-[1101px]:hidden"
          onClick={onClose}
        />
      )}

      <aside
        aria-label={language === 'zh' ? '標記點管理' : 'Waypoints'}
        aria-hidden={!isOpen}
        inert={!isOpen}
        className={`fixed top-0 bottom-16 left-0 min-[1101px]:inset-y-0 min-[1101px]:left-14 min-[1101px]:h-dvh z-[101] min-[1101px]:z-20 flex w-[340px] max-w-[calc(100vw-24px)] min-[1101px]:max-w-[calc(100vw-56px)] flex-col border-r border-slate-200 bg-white transition-transform duration-300 ease-in-out ${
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
                      <span>我的</span>
                      <span className="text-emerald-700">標記點</span>
                    </>
                  ) : (
                    <>
                      <span>MY</span>{' '}
                      <span className="text-emerald-700">WAYPOINTS</span>
                    </>
                  )}
                </h2>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold tabular-nums text-emerald-700">
                  {waypoints.length}
                </span>
              </div>
              <span
                className="mt-1.5 block h-0.5 w-16 rounded-full bg-gradient-to-r from-emerald-600 via-emerald-400/60 to-transparent"
                aria-hidden="true"
              />
            </div>

            <button
              type="button"
              aria-label={language === 'zh' ? '關閉標記點面板' : 'Close waypoints panel'}
              onClick={onClose}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* 搜尋與色票篩選 */}
          {waypoints.length > 0 && (
            <div className="mt-3.5 space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder={language === 'zh' ? '搜尋名稱、備註或座標…' : 'Search name, note, or coordinates…'}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-1.5 pl-8 pr-8 text-xs font-medium text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/15"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label={language === 'zh' ? '清除搜尋' : 'Clear search'}
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setColorFilter(null)}
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold transition ${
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
                      className={`h-4 w-4 rounded-full transition-transform hover:scale-110 ${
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

        {/* 內容列表區 */}
        <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3 sidebar-scrollbar">
          {waypoints.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-12 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
                <MapPin className="h-6 w-6" aria-hidden="true" />
              </div>
              <p className="text-sm font-bold text-slate-800">
                {language === 'zh' ? '尚未建立任何標記點' : 'No waypoints yet'}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                {language === 'zh'
                  ? '直接點擊地圖任意位置即可建立標記點，並可拖曳微調、加上名稱備註或匯出 GPX。'
                  : 'Click anywhere on the map to drop a waypoint. Drag to adjust, add field notes, or export as GPX.'}
              </p>
            </div>
          ) : filteredWaypoints.length === 0 ? (
            <div className="rounded-2xl border border-slate-100 bg-slate-50/60 px-4 py-8 text-center text-xs font-medium text-slate-500">
              {language === 'zh' ? '找不到符合條件的標記點' : 'No matching waypoints found'}
            </div>
          ) : (
            <ul className="space-y-1.5">
              {filteredWaypoints.map((wp) => {
                const coordsText = formatCoordinates(wp.coordinates[0], wp.coordinates[1]);
                const hasName = wp.name.trim().length > 0;
                const isCopied = copiedId === wp.id;
                const isEditing = editingId === wp.id;

                return (
                  <li
                    key={wp.id}
                    className={`group rounded-xl border bg-white px-2.5 py-2 transition-all ${
                      isEditing
                        ? 'border-emerald-400 shadow-md shadow-emerald-900/5'
                        : 'border-slate-200/80 shadow-xs hover:border-emerald-300 hover:shadow-sm'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            {WAYPOINT_COLOR_PRESETS.map((preset) => {
                              const active = wp.color.toLowerCase() === preset.hex.toLowerCase();
                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  aria-label={language === 'zh' ? `切換為${preset.zh}` : `Switch to ${preset.en}`}
                                  aria-pressed={active}
                                  onClick={() => onUpdate(wp.id, { color: preset.hex })}
                                  className={`flex h-4 w-4 items-center justify-center rounded-full transition-transform hover:scale-110 ${
                                    active ? 'ring-2 ring-slate-900 ring-offset-1' : 'ring-1 ring-black/10'
                                  }`}
                                  style={{ backgroundColor: preset.hex }}
                                >
                                  {active && <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} />}
                                </button>
                              );
                            })}
                          </div>
                          <span className="truncate font-mono text-[10px] text-slate-400">
                            {coordsText}
                          </span>
                        </div>

                        <input
                          type="text"
                          value={draftName}
                          onChange={(event) => setDraftName(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') saveEditing(wp.id);
                            if (event.key === 'Escape') setEditingId(null);
                          }}
                          autoFocus
                          maxLength={48}
                          placeholder={language === 'zh' ? '標記點名稱（留空則不顯示標籤）' : 'Waypoint name (optional)'}
                          className="w-full rounded-lg border border-slate-200 bg-slate-50/60 px-2 py-1 text-xs font-semibold text-slate-800 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/15"
                        />

                        <textarea
                          value={draftNote}
                          onChange={(event) => setDraftNote(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Escape') setEditingId(null);
                          }}
                          rows={2}
                          maxLength={500}
                          placeholder={language === 'zh' ? '備註（支援 Enter 換行）…' : 'Remark (Enter for new line)…'}
                          className="w-full resize-y rounded-lg border border-slate-200 bg-slate-50/60 px-2 py-1 text-xs leading-relaxed text-slate-700 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/15"
                        />

                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                          >
                            {language === 'zh' ? '取消' : 'Cancel'}
                          </button>
                          <button
                            type="button"
                            onClick={() => saveEditing(wp.id)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                          >
                            {language === 'zh' ? '儲存' : 'Save'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => onZoomTo(wp.coordinates)}
                            className="flex min-w-0 flex-1 items-center gap-1.5 text-left focus-visible:outline-none"
                          >
                            <span
                              aria-hidden="true"
                              className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-slate-100"
                              style={{ backgroundColor: wp.color }}
                            />
                            <span
                              className={`truncate text-xs font-bold leading-snug ${
                                hasName ? 'text-slate-900 group-hover:text-emerald-700' : 'text-slate-400'
                              }`}
                            >
                              {hasName
                                ? wp.name.trim()
                                : (language === 'zh' ? '未命名標記點' : 'Untitled waypoint')}
                            </span>
                          </button>

                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              aria-label={language === 'zh' ? '編輯名稱與備註' : 'Edit name and remark'}
                              title={language === 'zh' ? '編輯名稱與備註' : 'Edit name & remark'}
                              onClick={() => startEditing(wp)}
                              className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-800"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={language === 'zh' ? '複製座標' : 'Copy coordinates'}
                              title={isCopied ? (language === 'zh' ? '已複製' : 'Copied') : (language === 'zh' ? '複製座標' : 'Copy coordinates')}
                              onClick={() => handleCopy(wp)}
                              className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-800"
                            >
                              {isCopied
                                ? <Check className="h-3.5 w-3.5 text-emerald-600" />
                                : <Copy className="h-3.5 w-3.5" />}
                            </button>
                            <button
                              type="button"
                              aria-label={language === 'zh' ? '加入路線規劃' : 'Add to route'}
                              title={language === 'zh' ? '加入路線規劃' : 'Add to route'}
                              onClick={() => onAddToRoute(wp.coordinates)}
                              className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-700"
                            >
                              <RouteIcon className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={language === 'zh' ? '刪除標記點' : 'Delete waypoint'}
                              title={language === 'zh' ? '刪除標記點' : 'Delete waypoint'}
                              onClick={() => onDelete(wp.id)}
                              className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => onZoomTo(wp.coordinates)}
                          className="mt-0.5 block w-full pl-4 text-left focus-visible:outline-none"
                        >
                          <p className="truncate font-mono text-[10px] font-medium leading-tight text-slate-500">
                            {coordsText}
                          </p>
                          {wp.note && (
                            <p className="mt-1 line-clamp-2 whitespace-pre-wrap break-words text-[11px] leading-snug text-slate-600">
                              {wp.note}
                            </p>
                          )}
                        </button>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* 底部操作列 */}
        {waypoints.length > 0 && (
          <footer className="shrink-0 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
            {confirmClearAll ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-red-600">
                  {language === 'zh' ? '確定清空全部標記點？' : 'Clear all waypoints?'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200/70"
                  >
                    {language === 'zh' ? '取消' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAll();
                      setConfirmClearAll(false);
                    }}
                    className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-red-700"
                  >
                    {language === 'zh' ? '清空' : 'Clear'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportWaypointsGpx(waypoints)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{language === 'zh' ? '匯出 GPX' : 'Export GPX'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{language === 'zh' ? '清空' : 'Clear'}</span>
                </button>
              </div>
            )}
          </footer>
        )}
      </aside>
    </>
  );
}
