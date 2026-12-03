'use client';

import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, ArrowLeft, ArrowUpDown, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, LoaderCircle, RotateCcw, Search, X } from 'lucide-react';
import SidebarFilter, { type SelectedFilters } from '@/components/SidebarFilter';
import type { SuggestionItem } from '@/app/api/species/suggest/route';
import { useLanguage } from '@/context/LanguageContext';
import {
  getSpeciesDistributionKey,
  type SpeciesDistributionGridState,
} from '@/utils/speciesDistributionGrid';

interface MapPageSidebarProps {
  selectedSpecies: SuggestionItem[];
  gridStatesBySpeciesKey: Record<string, SpeciesDistributionGridState>;
  isDesktopCollapsed: boolean;
  onSpeciesSelect: (species: SuggestionItem) => void;
  onClearSpecies: () => void;
  onRetryGrid: (species: SuggestionItem) => void;
  onDesktopCollapseChange: (collapsed: boolean) => void;
}

function createEmptyFilters(): SelectedFilters {
  return {
    taxonomy: {
      phylum_eng: [],
      class_eng: [],
      order_eng: [],
      family_eng: [],
      genus_eng: [],
      informal_group_eng: [],
    },
    majorGroup: [],
    iucn: [],
    isCap170: null,
    isCap586: null,
  };
}

function hasActiveFilters(filters: SelectedFilters): boolean {
  return Object.values(filters.taxonomy).some((values) => values.length > 0)
    || filters.majorGroup.length > 0
    || filters.iucn.length > 0
    || filters.isCap170 === true
    || filters.isCap586 === true;
}

function isSuggestionItem(value: unknown): value is SuggestionItem {
  return typeof value === 'object'
    && value !== null
    && 'taxa_id' in value
    && typeof value.taxa_id === 'string'
    && 'scientific_name' in value
    && typeof value.scientific_name === 'string'
    && 'taxa_group' in value
    && (value.taxa_group === 'FAUNA' || value.taxa_group === 'FLORA' || value.taxa_group === 'FUNGI');
}

type SortColumn = 'scientific_name' | 'common_name';
type SortDirection = 'ascending' | 'descending';

export default function MapPageSidebar({
  selectedSpecies,
  gridStatesBySpeciesKey,
  isDesktopCollapsed,
  onSpeciesSelect,
  onClearSpecies,
  onRetryGrid,
  onDesktopCollapseChange,
}: MapPageSidebarProps) {
  const { language } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const [isOpen, setIsOpen] = useState(false);
  const [activeTaxaType, setActiveTaxaType] = useState<'fauna' | 'flora' | 'fungi'>('fauna');
  const [filters, setFilters] = useState<SelectedFilters>(createEmptyFilters);
  const [searchQuery, setSearchQuery] = useState('');
  const [sidebarView, setSidebarView] = useState<'filters' | 'results'>('filters');
  const [searchResults, setSearchResults] = useState<SuggestionItem[]>([]);
  const [sortState, setSortState] = useState<{ column: SortColumn; direction: SortDirection } | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchControllerRef = useRef<AbortController | null>(null);

  const handleSpeciesSelect = (species: SuggestionItem) => {
    onSpeciesSelect(species);
    if (window.innerWidth <= 1100) setIsOpen(false);
  };

  const handleTaxaChange = (nextTaxaType: 'fauna' | 'flora' | 'fungi') => {
    setActiveTaxaType(nextTaxaType);
    setFilters(createEmptyFilters());
    setSearchQuery('');
  };

  const handleSearchPageSubmit = async (value: string) => {
    const query = value.trim();
    setSearchQuery(value);
    setSidebarView('results');
    setSearchResults([]);
    setSearchError(null);
    searchControllerRef.current?.abort();
    if (!query && !hasActiveFilters(filters)) {
      setIsSearching(false);
      return;
    }
    setIsSearching(true);

    const controller = new AbortController();
    searchControllerRef.current = controller;

    try {
      const params = new URLSearchParams({
        q: query,
        type: activeTaxaType,
        limit: '20',
        map: '1',
        filters: JSON.stringify(filters),
      });
      const response = await fetch(`/api/species/suggest?${params}`, { signal: controller.signal });
      const data: unknown = await response.json();
      if (!response.ok) {
        const message = typeof data === 'object'
          && data !== null
          && 'error' in data
          && typeof data.error === 'string'
          ? data.error
          : `Species search failed (${response.status})`;
        throw new Error(message);
      }
      if (
        typeof data !== 'object'
        || data === null
        || !('suggestions' in data)
        || !Array.isArray(data.suggestions)
        || !data.suggestions.every(isSuggestionItem)
      ) {
        throw new Error('Species search returned an invalid response');
      }
      setSearchResults(data.suggestions);
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = error instanceof Error ? error.message : 'Unable to search species';
      console.error('Failed to search species:', error);
      setSearchError(message);
    } finally {
      if (!controller.signal.aborted) setIsSearching(false);
    }
  };

  const handleReturnToFilters = () => {
    searchControllerRef.current?.abort();
    setIsSearching(false);
    setSidebarView('filters');
  };

  const sortedSearchResults = useMemo(() => {
    if (!sortState) return searchResults;

    const locale = language === 'zh' ? 'zh-Hant' : 'en';
    return [...searchResults].sort((a, b) => {
      const aName = sortState.column === 'scientific_name'
        ? a.scientific_name
        : language === 'zh' ? a.common_name_chi || '' : a.common_name_eng || '';
      const bName = sortState.column === 'scientific_name'
        ? b.scientific_name
        : language === 'zh' ? b.common_name_chi || '' : b.common_name_eng || '';
      if (!aName && bName) return 1;
      if (aName && !bName) return -1;

      const comparison = aName.localeCompare(bName, locale, { numeric: true, sensitivity: 'base' });
      if (comparison !== 0) {
        return sortState.direction === 'ascending' ? comparison : -comparison;
      }
      return a.scientific_name.localeCompare(b.scientific_name, 'en', { sensitivity: 'base' });
    });
  }, [language, searchResults, sortState]);

  const toggleSort = (column: SortColumn) => {
    setSortState((current) => ({
      column,
      direction: current?.column === column && current.direction === 'ascending' ? 'descending' : 'ascending',
    }));
  };

  const sortIndicator = (column: SortColumn) => {
    if (sortState?.column !== column) {
      return <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />;
    }
    return sortState.direction === 'ascending'
      ? <ChevronUp className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
      : <ChevronDown className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />;
  };

  const sortAriaValue = (column: SortColumn): 'ascending' | 'descending' | 'none' => (
    sortState?.column === column ? sortState.direction : 'none'
  );

  const hasSearchCriteria = searchQuery.trim().length > 0 || hasActiveFilters(filters);
  const resultPageTitle = language === 'zh' ? '搜尋結果' : 'Search results';

  const selectionSummary = selectedSpecies.length > 0 ? (
    <section className="mb-6 rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50/90 to-white p-4 shadow-sm" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-700">
            {language === 'zh' ? '地圖分布物種' : 'Species on map'}
          </p>
          <p className="mt-1 text-xs font-semibold text-slate-600">
            {selectedSpecies.length} {language === 'zh' ? '個物種' : 'species selected'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClearSpecies}
          aria-label={language === 'zh' ? '清除所有所選物種' : 'Clear all selected species'}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-white hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <ul className="mt-3 max-h-56 space-y-2 overflow-y-auto">
        {selectedSpecies.map((species) => {
          const speciesKey = getSpeciesDistributionKey(species);
          const currentGridState = gridStatesBySpeciesKey[speciesKey]
            ?? { status: 'loading' as const, speciesKey };
          return (
            <li key={speciesKey} className="rounded-xl border border-emerald-100/80 bg-white/80 p-3">
              <p className="truncate text-xs font-bold text-slate-900">
                {language === 'zh'
                  ? species.common_name_chi || species.scientific_name
                  : species.common_name_eng || species.scientific_name}
              </p>
              <p className="mt-0.5 truncate text-[11px] italic text-slate-500">{species.scientific_name}</p>
              {currentGridState.status === 'loading' && (
                <p role="status" className="mt-2 flex items-center gap-2 text-[11px] font-medium text-slate-600">
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin text-emerald-600" aria-hidden="true" />
                  {language === 'zh' ? '正在載入分布網格…' : 'Loading distribution grid…'}
                </p>
              )}
              {currentGridState.status === 'sensitive' && (
                <p role="status" className="mt-2 text-[11px] leading-relaxed text-amber-800">
                  {language === 'zh'
                    ? '位置已隱藏以保護受威脅物種。'
                    : 'Locations hidden to protect this threatened species.'}
                </p>
              )}
              {currentGridState.status === 'error' && (
                <div role="alert" className="mt-2 text-[11px] text-rose-800">
                  <p className="flex items-center gap-1 font-semibold">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {language === 'zh' ? '分布資料載入失敗' : 'Could not load distribution data'}
                  </p>
                  <p className="mt-1 break-words leading-relaxed">{currentGridState.message}</p>
                  <button
                    type="button"
                    onClick={() => onRetryGrid(species)}
                    className="mt-1 inline-flex min-h-8 items-center gap-1 rounded-lg px-1.5 font-bold text-rose-800 underline-offset-2 hover:bg-rose-100 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    {language === 'zh' ? '重試' : 'Retry'}
                  </button>
                </div>
              )}
              {currentGridState.status === 'ready' && (
                currentGridState.data.features.length > 0
                  ? <p className="mt-2 text-[11px] font-semibold text-emerald-800">
                    {language === 'zh'
                      ? `顯示 ${currentGridState.data.features.length} 個分布網格`
                      : `Showing ${currentGridState.data.features.length} distribution grids`}
                  </p>
                  : <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
                    {language === 'zh'
                      ? '目前沒有可顯示的本地分布網格。'
                      : 'No local distribution grids are available for this species.'}
                  </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  ) : null;

  return (
    <>
      <SidebarFilter
        isOpen={sidebarView === 'filters' && isOpen}
        onClose={() => setIsOpen(false)}
        onFilterChange={setFilters}
        onSearchSubmit={setSearchQuery}
        onSearchPageSubmit={handleSearchPageSubmit}
        searchQuery={searchQuery}
        selectedFilters={filters}
        activeTaxaType={activeTaxaType}
        onTaxaChange={handleTaxaChange}
        isMapPage
        suggestionFilters={filters}
        onSpeciesSelect={handleSpeciesSelect}
        selectionSummary={selectionSummary}
        isMapSidebarCollapsed={sidebarView === 'results' || isDesktopCollapsed}
      />
      {sidebarView === 'filters' && (
        <button
          type="button"
          onClick={() => onDesktopCollapseChange(!isDesktopCollapsed)}
          aria-expanded={!isDesktopCollapsed}
          aria-controls="map-page-species-sidebar"
          aria-label={language === 'zh'
            ? (isDesktopCollapsed ? '展開物種篩選側欄' : '收合物種篩選側欄')
            : (isDesktopCollapsed ? 'Expand species filter sidebar' : 'Collapse species filter sidebar')}
          title={language === 'zh'
            ? (isDesktopCollapsed ? '展開側欄' : '收合側欄')
            : (isDesktopCollapsed ? 'Expand sidebar' : 'Collapse sidebar')}
          className={`fixed top-1/2 z-[102] hidden h-11 w-5 -translate-y-1/2 items-center justify-center rounded-r-md border border-l-0 border-slate-200/70 bg-white/75 text-slate-400 shadow-sm backdrop-blur-sm transition-[left,color,background-color,box-shadow] duration-300 hover:bg-white hover:text-emerald-700 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600 min-[1101px]:flex ${
            isDesktopCollapsed ? 'left-0' : 'left-[340px]'
          }`}
        >
          {isDesktopCollapsed
            ? <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            : <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />}
        </button>
      )}
      {sidebarView === 'results' && isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(false)}
          aria-label={language === 'zh' ? '關閉搜尋結果' : 'Close search results'}
          className="fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-sm min-[1101px]:hidden"
        />
      )}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-expanded={false}
          aria-label={language === 'zh'
            ? (sidebarView === 'results' ? '開啟搜尋結果' : '開啟物種篩選')
            : (sidebarView === 'results' ? 'Open search results' : 'Open species filters')}
          title={language === 'zh'
            ? (sidebarView === 'results' ? '開啟搜尋結果' : '開啟物種篩選')
            : (sidebarView === 'results' ? 'Open search results' : 'Open species filters')}
          className="fixed left-3 top-16 z-[60] flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-lg shadow-slate-900/15 transition hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 min-[1101px]:hidden"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <rect x="1" y="4" width="22" height="2.5" rx="1.25" />
            <rect x="5" y="10.75" width="14" height="2.5" rx="1.25" />
            <rect x="9" y="17.5" width="6" height="2.5" rx="1.25" />
          </svg>
        </button>
      )}
      <AnimatePresence initial={false} mode="wait">
        {sidebarView === 'results' && (
          <motion.aside
            key="search-results"
            initial={{ opacity: 0, x: -18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.22, ease: 'easeOut' }}
            aria-label={resultPageTitle}
            className={`fixed inset-y-0 left-0 z-[101] flex h-dvh w-[340px] max-w-[calc(100vw-24px)] flex-col border-r border-slate-200 bg-white shadow-[8px_0_24px_rgba(15,23,42,0.08)] transition-transform duration-300 ease-in-out sidebar-scrollbar ${
              isOpen ? 'translate-x-0' : '-translate-x-full'
            } ${isDesktopCollapsed ? 'min-[1101px]:-translate-x-full' : 'min-[1101px]:translate-x-0'}`}
          >
            <header className="border-b border-slate-100 bg-white px-5 pb-3 pt-4">
              <button
                type="button"
                onClick={handleReturnToFilters}
                className="mb-1 inline-flex min-h-10 items-center gap-2 rounded-xl px-2.5 text-sm font-semibold text-slate-600 transition-colors hover:bg-emerald-50 hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 motion-reduce:transition-none"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                {language === 'zh' ? '返回篩選' : 'Back to filters'}
              </button>
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-xl font-bold tracking-tight text-slate-900">{resultPageTitle}</h2>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold tabular-nums text-emerald-800">
                  {isSearching ? '…' : searchResults.length}
                </span>
              </div>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
              {isSearching && (
                <div role="status" className="space-y-3 rounded-2xl border border-slate-100 p-4">
                  <span className="flex items-center gap-2 text-sm font-medium text-slate-600">
                    <LoaderCircle className="h-4 w-4 animate-spin text-emerald-600" aria-hidden="true" />
                    {language === 'zh' ? '正在搜尋物種…' : 'Searching species…'}
                  </span>
                  {[0, 1, 2].map((item) => (
                    <div key={item} className="h-11 animate-pulse rounded-lg bg-slate-100" />
                  ))}
                </div>
              )}
              {searchError && !isSearching && (
                <div role="alert" className="rounded-2xl border border-rose-100 bg-rose-50 p-4">
                  <p className="flex items-center gap-2 text-sm font-semibold text-rose-800">
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {language === 'zh' ? '搜尋失敗' : 'Search failed'}
                  </p>
                  <p className="mt-2 break-words text-xs leading-relaxed text-rose-700">{searchError}</p>
                  <button
                    type="button"
                    onClick={() => void handleSearchPageSubmit(searchQuery)}
                    className="mt-3 min-h-9 rounded-lg px-2 text-xs font-bold text-rose-800 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
                  >
                    {language === 'zh' ? '重試搜尋' : 'Try again'}
                  </button>
                </div>
              )}
              {!isSearching && !searchError && searchResults.length === 0 && !hasSearchCriteria && (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-5 py-10 text-center">
                  <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-slate-400 shadow-sm">
                    <Search className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-3 text-sm font-semibold text-slate-800">
                    {language === 'zh' ? '選擇篩選條件' : 'Choose filters to search'}
                  </h3>
                  <p className="mx-auto mt-1 max-w-[24ch] text-xs leading-relaxed text-slate-500">
                    {language === 'zh'
                      ? '返回選擇分類或保護狀態，亦可輸入關鍵字搜尋。'
                      : 'Go back to choose taxonomy or protection filters, or search by keyword.'}
                  </p>
                </div>
              )}
              {!isSearching && !searchError && searchResults.length === 0 && hasSearchCriteria && (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-5 py-10 text-center">
                  <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-slate-400 shadow-sm">
                    <Search className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-3 text-sm font-semibold text-slate-800">
                    {language === 'zh' ? '找不到符合的物種' : 'No matching species'}
                  </h3>
                  <p className="mx-auto mt-1 max-w-[24ch] text-xs leading-relaxed text-slate-500">
                    {language === 'zh'
                      ? '試試其他關鍵字，或返回調整篩選條件。'
                      : 'Try another keyword or go back to adjust your filters.'}
                  </p>
                </div>
              )}
              {!isSearching && !searchError && searchResults.length > 0 && (
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <table className="w-full table-fixed text-left">
                    <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">
                      <tr>
                        <th scope="col" aria-sort={sortAriaValue('scientific_name')} className="w-[57%] px-3 py-3">
                          <button
                            type="button"
                            onClick={() => toggleSort('scientific_name')}
                            aria-label={language === 'zh' ? '依學名排序' : 'Sort by scientific name'}
                            className="inline-flex min-h-8 items-center gap-1.5 text-left text-slate-600 transition-colors hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 motion-reduce:transition-none"
                          >
                            {language === 'zh' ? '學名' : 'Scientific name'}
                            {sortIndicator('scientific_name')}
                          </button>
                        </th>
                        <th scope="col" aria-sort={sortAriaValue('common_name')} className="px-3 py-3">
                          <button
                            type="button"
                            onClick={() => toggleSort('common_name')}
                            aria-label={language === 'zh' ? '依中文名排序' : 'Sort by English name'}
                            className="inline-flex min-h-8 items-center gap-1.5 text-left text-slate-600 transition-colors hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 motion-reduce:transition-none"
                          >
                            {language === 'zh' ? '中文名' : 'English name'}
                            {sortIndicator('common_name')}
                          </button>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sortedSearchResults.map((species) => {
                        const isSelected = selectedSpecies.some(({ taxa_id }) => taxa_id === species.taxa_id);
                        const commonName = language === 'zh' ? species.common_name_chi : species.common_name_eng;
                        return (
                          <tr key={species.taxa_id} className={isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50/80'}>
                            <td colSpan={2} className="p-0">
                              <button
                                type="button"
                                onClick={() => handleSpeciesSelect(species)}
                                aria-label={`${language === 'zh' ? '在地圖顯示' : 'Show on map'}: ${species.scientific_name}`}
                                aria-pressed={isSelected}
                                className="grid min-h-10 w-full grid-cols-[57%_1fr] items-stretch text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600 motion-reduce:transition-none"
                              >
                                <span className="flex items-center px-3 py-1.5 text-xs font-semibold italic leading-snug text-slate-800">
                                  <span className="line-clamp-2">{species.scientific_name}</span>
                                </span>
                                <span className={`flex items-center px-3 py-1.5 text-xs leading-snug ${
                                  isSelected ? 'font-semibold text-emerald-800' : 'text-slate-600'
                                }`}>
                                  <span className="line-clamp-2">{commonName || '—'}</span>
                                </span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <footer className="border-t border-slate-100 px-5 py-3 text-[11px] leading-relaxed text-slate-500">
              {language === 'zh'
                ? '選擇物種即可在地圖查看其分布。'
                : 'Select a species to view its distribution on the map.'}
            </footer>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
