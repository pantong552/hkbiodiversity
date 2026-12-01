'use client';

import { useState } from 'react';
import { AlertCircle, ChevronLeft, ChevronRight, LoaderCircle, RotateCcw, X } from 'lucide-react';
import SidebarFilter, { type SelectedFilters } from '@/components/SidebarFilter';
import type { SuggestionItem } from '@/app/api/species/suggest/route';
import { useLanguage } from '@/context/LanguageContext';
import {
  getSpeciesDistributionKey,
  isSensitiveSpecies,
  type SpeciesDistributionGridState,
} from '@/utils/speciesDistributionGrid';

interface MapPageSidebarProps {
  selectedSpecies: SuggestionItem | null;
  gridState: SpeciesDistributionGridState;
  isDesktopCollapsed: boolean;
  onSpeciesSelect: (species: SuggestionItem) => void;
  onClearSpecies: () => void;
  onRetryGrid: () => void;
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

export default function MapPageSidebar({
  selectedSpecies,
  gridState,
  isDesktopCollapsed,
  onSpeciesSelect,
  onClearSpecies,
  onRetryGrid,
  onDesktopCollapseChange,
}: MapPageSidebarProps) {
  const { language } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [activeTaxaType, setActiveTaxaType] = useState<'fauna' | 'flora' | 'fungi'>('fauna');
  const [filters, setFilters] = useState<SelectedFilters>(createEmptyFilters);
  const [searchQuery, setSearchQuery] = useState('');
  const speciesKey = selectedSpecies ? getSpeciesDistributionKey(selectedSpecies) : '';
  const currentGridState = !selectedSpecies
    ? { status: 'idle' as const }
    : isSensitiveSpecies(selectedSpecies.iucn)
      ? { status: 'sensitive' as const, speciesKey }
      : gridState.status !== 'idle' && gridState.speciesKey === speciesKey
        ? gridState
        : { status: 'loading' as const, speciesKey };

  const handleSpeciesSelect = (species: SuggestionItem) => {
    onSpeciesSelect(species);
    if (window.innerWidth <= 1100) setIsOpen(false);
  };

  const handleTaxaChange = (nextTaxaType: 'fauna' | 'flora' | 'fungi') => {
    setActiveTaxaType(nextTaxaType);
    setFilters(createEmptyFilters());
    setSearchQuery('');
  };

  const selectionSummary = selectedSpecies ? (
    <section className="mb-6 rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50/90 to-white p-4 shadow-sm" aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-700">
            {language === 'zh' ? '地圖分佈物種' : 'Species on map'}
          </p>
          <h2 className="mt-1 truncate text-sm font-bold text-slate-900">
            {language === 'zh'
              ? selectedSpecies.common_name_chi || selectedSpecies.scientific_name
              : selectedSpecies.common_name_eng || selectedSpecies.scientific_name}
          </h2>
          <p className="mt-0.5 truncate text-xs italic text-slate-500">{selectedSpecies.scientific_name}</p>
        </div>
        <button
          type="button"
          onClick={onClearSpecies}
          aria-label={language === 'zh' ? '清除所選物種' : 'Clear selected species'}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-white hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {currentGridState.status === 'loading' && (
        <p role="status" className="mt-3 flex items-center gap-2 text-xs font-medium text-slate-600">
          <LoaderCircle className="h-4 w-4 animate-spin text-emerald-600" aria-hidden="true" />
          {language === 'zh' ? '正在載入分佈網格…' : 'Loading distribution grid…'}
        </p>
      )}
      {currentGridState.status === 'sensitive' && (
        <p role="status" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
          {language === 'zh'
            ? '此物種屬高度受威脅類別，為保護其位置，不會顯示本地分佈網格。'
            : 'Local grid locations are hidden to protect this highly threatened species.'}
        </p>
      )}
      {currentGridState.status === 'error' && (
        <div role="alert" className="mt-3 rounded-xl bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {language === 'zh' ? '分佈資料載入失敗' : 'Could not load distribution data'}
          </p>
          <p className="mt-1 break-words leading-relaxed">{currentGridState.message}</p>
          <button
            type="button"
            onClick={onRetryGrid}
            className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 font-bold text-rose-800 underline-offset-2 hover:bg-rose-100 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {language === 'zh' ? '重試' : 'Retry'}
          </button>
        </div>
      )}
      {currentGridState.status === 'ready' && (
        currentGridState.data.features.length > 0
          ? <p className="mt-3 text-xs font-semibold text-emerald-800">
            {language === 'zh'
              ? `顯示 ${currentGridState.data.features.length} 個分佈網格`
              : `Showing ${currentGridState.data.features.length} distribution grids`}
          </p>
          : <p className="mt-3 text-xs leading-relaxed text-slate-600">
            {language === 'zh'
              ? '目前沒有可顯示的本地分佈網格。'
              : 'No local distribution grids are available for this species.'}
          </p>
      )}
    </section>
  ) : null;

  return (
    <>
      <SidebarFilter
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        onFilterChange={setFilters}
        onSearchSubmit={setSearchQuery}
        searchQuery={searchQuery}
        selectedFilters={filters}
        activeTaxaType={activeTaxaType}
        onTaxaChange={handleTaxaChange}
        isMapPage
        isMapSidebarCollapsed={isDesktopCollapsed}
        suggestionFilters={filters}
        onSpeciesSelect={handleSpeciesSelect}
        selectionSummary={selectionSummary}
      />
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
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-expanded={false}
          aria-label={language === 'zh' ? '開啟物種篩選' : 'Open species filters'}
          title={language === 'zh' ? '開啟物種篩選' : 'Open species filters'}
          className="fixed left-3 top-16 z-[60] flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-lg shadow-slate-900/15 transition hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 min-[1101px]:hidden"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <rect x="1" y="4" width="22" height="2.5" rx="1.25" />
            <rect x="5" y="10.75" width="14" height="2.5" rx="1.25" />
            <rect x="9" y="17.5" width="6" height="2.5" rx="1.25" />
          </svg>
        </button>
      )}
    </>
  );
}
