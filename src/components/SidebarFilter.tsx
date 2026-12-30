import { useState, useMemo, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Info, Search, X } from 'lucide-react';
import { TaxonomyLevel } from '../types/species';
import { useLanguage } from '../context/LanguageContext';
import { useTaxonomy } from '../context/TaxonomyContext';
import {
  computeFaunaFungiFacets,
  computePlantFacets,
  type FacetOption,
} from '@/utils/speciesFacets';
import {
  fetchFaunaFungiFacetRows,
  fetchPlantFacetRows,
} from '@/utils/speciesFacetsLoader';
import QuickFilterSearch from './ui/QuickFilterSearch';
import type { SuggestionItem } from '@/app/api/species/suggest/route';
import { getIUCNConfig, IUCN_CONFIG } from '../constants/statusStyles';
import MultiSelectDropdown from './ui/MultiSelectDropdown';
import TaxaGroupSwitcher from './search/TaxaGroupSwitcher';
import { useMobileBackHandler } from '../hooks/useMobileBackHandler';
import PlantFilterPanel, { PlantCategoryFilter, type PlantFilterPanelProps } from './plants/PlantFilterPanel';
import IUCNInfoModal from './IUCNInfoModal';

type EmbeddedPlantFilters = Pick<
  PlantFilterPanelProps,
  | 'filters'
  | 'setFilters'
  | 'availableCategories'
  | 'availableFamilies'
  | 'availableGenuses'
  | 'availableScientificNames'
  | 'availableCommonNamesChi'
  | 'availableCommonNamesEng'
  | 'onReset'
>;

interface SidebarFilterProps {
  isOpen: boolean;
  onClose: () => void;
  onFilterChange: (filters: SelectedFilters) => void;
  onSearchSubmit: (value: string) => void;
  onSearchQueryChange?: (value: string) => void;
  onSearchPageSubmit?: (value: string) => void;
  searchQuery?: string;
  selectedFilters?: SelectedFilters;
  activeTaxaType?: 'fauna' | 'flora' | 'fungi' | 'algae';
  onTaxaChange?: (type: 'fauna' | 'flora' | 'fungi' | 'algae') => void;
  isMapPage?: boolean;
  isMapSidebarCollapsed?: boolean;
  suggestionFilters?: SelectedFilters;
  onSpeciesSelect?: (item: SuggestionItem) => void;
  plantFilters?: EmbeddedPlantFilters;
}

export interface SelectedFilters {
  taxonomy: Record<TaxonomyLevel, string[]>;
  majorGroup: string[];
  scientificNames?: string[];
  commonNamesChi?: string[];
  commonNamesEng?: string[];
  iucn: string[];
  isCap170?: boolean | null;
  isCap586?: boolean | null;
  // 植物進階篩選（供 QuickFilterSearch 同步套用）
  origins?: string[];
  isCap96?: boolean | null;
  isRare?: boolean | null;
  isInChinaRedBook?: boolean | null;
  floweringMonths?: number[];
  fruitingMonths?: number[];
}
type TaxonomyOption = { name: string; display: string; count: number };

export default function SidebarFilter({
  isOpen,
  onClose,
  onFilterChange,
  onSearchSubmit,
  onSearchQueryChange,
  onSearchPageSubmit,
  searchQuery = '',
  selectedFilters,
  activeTaxaType,
  onTaxaChange,
  isMapPage = false,
  isMapSidebarCollapsed = false,
  suggestionFilters,
  onSpeciesSelect,
  plantFilters,
}: SidebarFilterProps) {
  const { language, t } = useLanguage();
  const { getTaxonomyChi } = useTaxonomy();
  useMobileBackHandler(isOpen, onClose);

  const TAXONOMY_LABELS: Record<TaxonomyLevel, string> = {
    phylum_eng: language === 'zh' ? '門 (Phylum)' : 'Phylum',
    class_eng: language === 'zh' ? '綱 (Class)' : 'Class',
    order_eng: language === 'zh' ? '目 (Order)' : 'Order',
    family_eng: language === 'zh' ? '科 (Family)' : 'Family',
    genus_eng: language === 'zh' ? '屬 (Genus)' : 'Genus',
    informal_group_eng: language === 'zh' ? '次分類群 (Sub-group)' : 'Sub-group',
  };

  const IUCN_STATUSES = Object.keys(IUCN_CONFIG);

  const [isIUCNInfoOpen, setIsIUCNInfoOpen] = useState(false);

  const [expandedState, setExpandedState] = useState<Record<string, boolean>>({
    taxonomy: true,
    speciesName: true,
    protection: false,
    iucn: false,
    taxaGroup: true,
    phylum_eng: false,
    class_eng: false,
    order_eng: false,
    family_eng: false,
    genus_eng: false,
    informal_group_eng: false
  });

  const [internalSelected, setInternalSelected] = useState<SelectedFilters>(selectedFilters || {
    taxonomy: {
      phylum_eng: [],
      class_eng: [],
      order_eng: [],
      family_eng: [],
      genus_eng: [],
      informal_group_eng: [],
    },
    majorGroup: [],
    scientificNames: [],
    commonNamesChi: [],
    commonNamesEng: [],
    iucn: [],
    isCap170: null,
    isCap586: null,
  });

  const selected = selectedFilters ?? internalSelected;
  const expanded = useMemo(() => {
    if (!selectedFilters) return expandedState;
    const nextExpanded = { ...expandedState };
    Object.entries(selectedFilters.taxonomy).forEach(([level, values]) => {
      if (values.length > 0) nextExpanded[level] = true;
    });
    if (
      (selectedFilters.scientificNames?.length ?? 0) > 0
      || (selectedFilters.commonNamesChi?.length ?? 0) > 0
      || (selectedFilters.commonNamesEng?.length ?? 0) > 0
    ) {
      nextExpanded.speciesName = true;
    }
    return nextExpanded;
  }, [expandedState, selectedFilters]);

  const [taxonomyOptions, setTaxonomyOptions] = useState<Record<TaxonomyLevel, { name: string; display: string; count: number }[]>>({
    phylum_eng: [], class_eng: [], order_eng: [], family_eng: [], genus_eng: [], informal_group_eng: []
  });
  const [taxonomyOptionsError, setTaxonomyOptionsError] = useState(false);
  const [majorGroupOptions, setMajorGroupOptions] = useState<{ name: string; display: string; count: number }[]>([]);
  const [scientificNameOptions, setScientificNameOptions] = useState<FacetOption[]>([]);
  const [commonNameChiOptions, setCommonNameChiOptions] = useState<FacetOption[]>([]);
  const [commonNameEngOptions, setCommonNameEngOptions] = useState<FacetOption[]>([]);
  const [iucnCounts, setIucnCounts] = useState<Record<string, number>>({});
  const [statsTaxaType, setStatsTaxaType] = useState(activeTaxaType);
  const fetchIdRef = useRef(0);
  const hasEmbeddedPlantFilters = Boolean(plantFilters);

  const activeTaxonomyOptions = useMemo(() => {
    if (hasEmbeddedPlantFilters) {
      return { phylum_eng: [], class_eng: [], order_eng: [], family_eng: [], genus_eng: [], informal_group_eng: [] };
    }
    return statsTaxaType === activeTaxaType ? taxonomyOptions : {
      phylum_eng: [], class_eng: [], order_eng: [], family_eng: [], genus_eng: [], informal_group_eng: []
    };
  }, [hasEmbeddedPlantFilters, statsTaxaType, activeTaxaType, taxonomyOptions]);
  const activeMajorGroupOptions = !hasEmbeddedPlantFilters && statsTaxaType === activeTaxaType ? majorGroupOptions : [];
  const activeScientificNameOptions = !hasEmbeddedPlantFilters && statsTaxaType === activeTaxaType ? scientificNameOptions : [];
  const activeCommonNameChiOptions = !hasEmbeddedPlantFilters && statsTaxaType === activeTaxaType ? commonNameChiOptions : [];
  const activeCommonNameEngOptions = !hasEmbeddedPlantFilters && statsTaxaType === activeTaxaType ? commonNameEngOptions : [];
  const activeIucnCounts = statsTaxaType === activeTaxaType ? iucnCounts : {};

  useEffect(() => {
    if (activeTaxaType === 'flora' && hasEmbeddedPlantFilters) {
      fetchIdRef.current += 1;
      return;
    }

    async function fetchStats() {
      const currentFetchId = ++fetchIdRef.current;
      setTaxonomyOptionsError(false);

      try {
        if (activeTaxaType === 'flora') {
          const rows = await fetchPlantFacetRows();
          if (currentFetchId !== fetchIdRef.current) return;

          const facets = computePlantFacets(
            rows,
            {
              searchQuery,
              categories: selected.taxonomy.informal_group_eng,
              families: selected.taxonomy.family_eng,
              genuses: selected.taxonomy.genus_eng,
              scientificNames: selected.scientificNames ?? [],
              commonNamesChi: selected.commonNamesChi ?? [],
              commonNamesEng: selected.commonNamesEng ?? [],
              origins: [],
              floweringMonths: [],
              fruitingMonths: [],
              isCap96: null,
              isCap586: selected.isCap586 ?? null,
              isRare: null,
              isInChinaRedBook: null,
            },
            searchQuery,
          );

          const formatPlantOptions = (
            items: { name: string; count: number }[],
            rank: string,
          ): TaxonomyOption[] => items.map(({ name, count }) => {
            let display = name;
            if (language === 'zh') {
              const chineseName = getTaxonomyChi(rank, 'flora', name);
              if (chineseName && chineseName !== name && !chineseName.includes('\ufffd')) {
                display = `${chineseName} (${name})`;
              }
            }
            return { name, display, count };
          });

          setStatsTaxaType(activeTaxaType);
          setTaxonomyOptions({
            phylum_eng: [],
            class_eng: [],
            order_eng: [],
            informal_group_eng: formatPlantOptions(facets.categories, 'class'),
            family_eng: formatPlantOptions(facets.families, 'family'),
            genus_eng: formatPlantOptions(facets.genuses, 'genus'),
          });
          setMajorGroupOptions([]);
          setScientificNameOptions(facets.scientificNames);
          setCommonNameChiOptions(facets.commonNamesChi);
          setCommonNameEngOptions(facets.commonNamesEng);
          setIucnCounts({});
          return;
        }

        const isFungi = activeTaxaType === 'fungi';
        const isAlgae = activeTaxaType === 'algae';
        const taxonomyTaxaType: 'fauna' | 'fungi' | 'algae' = isFungi ? 'fungi' : isAlgae ? 'algae' : 'fauna';
        const rows = await fetchFaunaFungiFacetRows(taxonomyTaxaType);
        if (currentFetchId !== fetchIdRef.current) return;

        const facets = computeFaunaFungiFacets(rows, selected, searchQuery, isFungi);

        const formatTaxonomyLevel = (
          items: { name: string; count: number }[],
          level: TaxonomyLevel,
        ): TaxonomyOption[] => {
          const rank = level.replace('_eng', '');
          return items.map(({ name, count }) => {
            let display = name;
            if (language === 'zh') {
              const mappedChi = getTaxonomyChi(rank, taxonomyTaxaType, name);
              if (mappedChi && mappedChi !== name && !mappedChi.includes('\ufffd')) {
                display = `${mappedChi} (${name})`;
              }
            }
            return { name, display, count };
          });
        };

        setStatsTaxaType(activeTaxaType);
        setTaxonomyOptions({
          phylum_eng: formatTaxonomyLevel(facets.taxonomy.phylum_eng, 'phylum_eng'),
          class_eng: formatTaxonomyLevel(facets.taxonomy.class_eng, 'class_eng'),
          order_eng: formatTaxonomyLevel(facets.taxonomy.order_eng, 'order_eng'),
          family_eng: formatTaxonomyLevel(facets.taxonomy.family_eng, 'family_eng'),
          genus_eng: formatTaxonomyLevel(facets.taxonomy.genus_eng, 'genus_eng'),
          informal_group_eng: formatTaxonomyLevel(facets.taxonomy.informal_group_eng, 'informal_group_eng'),
        });
        setMajorGroupOptions(
          facets.majorGroup.map(({ name, count }) => {
            const chiName = language === 'zh' ? getTaxonomyChi('taxa_group', taxonomyTaxaType, name) : name;
            const display = language === 'zh' && chiName !== name && !chiName.includes('\ufffd')
              ? `${chiName} (${name})`
              : name;
            return { name, display, count };
          }),
        );
        setScientificNameOptions(facets.scientificNames);
        setCommonNameChiOptions(facets.commonNamesChi);
        setCommonNameEngOptions(facets.commonNamesEng);
        setIucnCounts(facets.iucn);
      } catch (err) {
        if (currentFetchId !== fetchIdRef.current) return;
        console.error('Error fetching species stats:', err);
        setTaxonomyOptionsError(true);
      }
    }

    fetchStats();
  }, [selected, language, searchQuery, getTaxonomyChi, activeTaxaType, isMapPage, hasEmbeddedPlantFilters]);

  useEffect(() => {
    const isMobile = window.innerWidth <= 1100;
    if (isOpen && isMobile) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  const toggleExpand = (key: string) => {
    setExpandedState(prev => ({ ...prev, [key]: !prev[key] }));
  };

  // 計算推導出的父級名稱 (Inferred parent display label)
  const inferredParents = useMemo(() => {
    const inferred: Record<TaxonomyLevel, string | undefined> = {
      phylum_eng: undefined,
      class_eng: undefined,
      order_eng: undefined,
      family_eng: undefined,
      genus_eng: undefined,
      informal_group_eng: undefined,
    };

    const levels: TaxonomyLevel[] = ['phylum_eng', 'class_eng', 'order_eng', 'family_eng', 'genus_eng'];

    const hasNameSelection = (selected.scientificNames?.length ?? 0) > 0
      || (selected.commonNamesChi?.length ?? 0) > 0
      || (selected.commonNamesEng?.length ?? 0) > 0;

    // 檢查是否有任何分類階次（門、綱、目、科、屬）或物種名稱被選取
    const hasTaxonomySelection = hasNameSelection || levels.some(lvl => selected.taxonomy[lvl]?.length > 0);

    // 物種類群 (informal_group_eng) 自動推導
    if (hasTaxonomySelection && (!selected.taxonomy.informal_group_eng || selected.taxonomy.informal_group_eng.length === 0) && activeTaxonomyOptions.informal_group_eng?.length > 0) {
      const opts = activeTaxonomyOptions.informal_group_eng;
      if (opts.length <= 3) {
        inferred.informal_group_eng = opts.map(o => o.display).join(', ');
      } else {
        inferred.informal_group_eng = `${opts.length} ${language === 'zh' ? '項' : 'items'}`;
      }
    }

    levels.forEach((level, idx) => {
      // 當「更下級的層次（idx + 1 以後）」或「物種名稱」有手動選擇時，向上推導父級標籤
      const hasLowerSelection = hasNameSelection || levels.slice(idx + 1).some(lowerLevel => selected.taxonomy[lowerLevel]?.length > 0);

      if (hasLowerSelection && (!selected.taxonomy[level] || selected.taxonomy[level].length === 0) && activeTaxonomyOptions[level]?.length > 0) {
        const opts = activeTaxonomyOptions[level];
        if (opts.length <= 3) {
          inferred[level] = opts.map(o => o.display).join(', ');
        } else {
          inferred[level] = `${opts.length} ${language === 'zh' ? '項' : 'items'}`;
        }
      }
    });

    return inferred;
  }, [selected.taxonomy, selected.scientificNames, selected.commonNamesChi, selected.commonNamesEng, activeTaxonomyOptions, language]);

  const handleTaxonomyChange = (level: TaxonomyLevel, values: string[]) => {
    const newSelected = {
      ...selected,
      taxonomy: { ...selected.taxonomy, [level]: values },
    };
    setInternalSelected(newSelected);
    onFilterChange(newSelected);
  };

  const handleMajorGroupChange = (values: string[]) => {
    const newSelected = { ...selected, majorGroup: values };
    setInternalSelected(newSelected);
    onFilterChange(newSelected);
  };

  const handleNameFilterChange = (
    key: 'scientificNames' | 'commonNamesChi' | 'commonNamesEng',
    values: string[],
  ) => {
    const newSelected = { ...selected, [key]: values };
    setInternalSelected(newSelected);
    onFilterChange(newSelected);
  };

  const handleIUCNToggle = (value: string) => {
    const isSelected = selected.iucn.includes(value);
    if ((activeIucnCounts[value] || 0) === 0 && !isSelected) return;

    const newSelected = { ...selected };
    if (isSelected) {
      newSelected.iucn = newSelected.iucn.filter(v => v !== value);
    } else {
      newSelected.iucn = [...newSelected.iucn, value];
    }
    setInternalSelected(newSelected);
    onFilterChange(newSelected);
  };

  const handleCapToggle = (key: 'isCap170' | 'isCap586') => {
    const newSelected = {
      ...selected,
      [key]: selected[key] === true ? null : true
    };
    setInternalSelected(newSelected);
    onFilterChange(newSelected);
  };

  const protectionOptions: { id: 'isCap170' | 'isCap586'; label: string }[] =
    isMapPage && activeTaxaType === 'flora'
      ? [{ id: 'isCap586', label: language === 'zh' ? '第 586 章' : 'Cap. 586' }]
      : [
        { id: 'isCap170', label: language === 'zh' ? '第 170 章' : 'Cap. 170' },
        { id: 'isCap586', label: language === 'zh' ? '第 586 章' : 'Cap. 586' },
      ];

  const clearFilters = () => {
    const reset: SelectedFilters = {
      taxonomy: { phylum_eng: [], class_eng: [], order_eng: [], family_eng: [], genus_eng: [], informal_group_eng: [] },
      majorGroup: [],
      scientificNames: [],
      commonNamesChi: [],
      commonNamesEng: [],
      iucn: [],
      isCap170: null,
      isCap586: null,
    };
    setInternalSelected(reset);
    onFilterChange(reset);
    onSearchSubmit('');
    plantFilters?.onReset();
  };

  const activeCount = Object.values(selected.taxonomy).flat().length 
    + (selected.majorGroup?.length || 0)
    + (selected.scientificNames?.length || 0)
    + (selected.commonNamesChi?.length || 0)
    + (selected.commonNamesEng?.length || 0)
    + selected.iucn.length 
    + (selected.isCap170 ? 1 : 0) 
    + (selected.isCap586 ? 1 : 0) 
    + (searchQuery.length > 0 || Boolean(plantFilters?.filters.searchQuery) ? 1 : 0)
    + (plantFilters
      ? plantFilters.filters.categories.length
        + plantFilters.filters.families.length
        + plantFilters.filters.genuses.length
        + (plantFilters.filters.scientificNames?.length || 0)
        + (plantFilters.filters.commonNamesChi?.length || 0)
        + (plantFilters.filters.commonNamesEng?.length || 0)
        + plantFilters.filters.origins.length
        + plantFilters.filters.floweringMonths.length
        + plantFilters.filters.fruitingMonths.length
        + Number(plantFilters.filters.isCap96 === true)
        + Number(plantFilters.filters.isCap586 === true)
        + Number(plantFilters.filters.isRare === true)
        + Number(plantFilters.filters.isInChinaRedBook === true)
      : 0);

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="sidebar-filter-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: 'easeInOut' }}
            className={isMapPage
              ? 'fixed top-0 bottom-12 left-0 right-0 bg-slate-900/35 backdrop-blur-sm z-[100] min-[1101px]:hidden'
              : 'fixed top-0 left-0 right-0 h-[100dvh] bg-slate-900/40 backdrop-blur-md z-[100] min-[1101px]:hidden'}
            onClick={onClose}
          />
        )}
      </AnimatePresence>

      <aside
        id={isMapPage ? 'map-page-species-sidebar' : undefined}
        className={isMapPage ? `
          fixed top-0 bottom-12 left-0 min-[1101px]:inset-y-0 min-[1101px]:left-14 min-[1101px]:h-dvh w-[340px] max-w-[calc(100vw-24px)] min-[1101px]:max-w-[calc(100vw-56px)]
          border-r border-slate-200 bg-white overflow-y-auto z-[101] min-[1101px]:z-20
          transition-transform duration-300 ease-in-out
          ${isOpen ? 'translate-x-0 shadow-2xl min-[1101px]:shadow-none' : '-translate-x-full pointer-events-none'}
          ${isMapSidebarCollapsed ? 'min-[1101px]:-translate-x-full min-[1101px]:pointer-events-none' : 'min-[1101px]:translate-x-0 min-[1101px]:pointer-events-auto'}
          sidebar-scrollbar
        ` : `
        fixed min-[1101px]:sticky top-0 min-[1101px]:top-8 left-0 h-[100dvh] min-[1101px]:h-[calc(100vh-4rem)]
        w-[320px] min-[1101px]:w-[340px] bg-white border-r border-slate-100 min-[1101px]:border min-[1101px]:rounded-3xl
        shadow-2xl min-[1101px]:shadow-xl overflow-y-auto z-[101] min-[1101px]:z-0
        transition-all duration-500 cubic-bezier(0.4, 0, 0.2, 1)
        ${isOpen ? 'translate-x-0 opacity-100' : '-translate-x-full min-[1101px]:translate-x-0'}
        sidebar-scrollbar sidebar-scrollbar-search
      `}>
        <div className="p-6 pr-3 min-[1101px]:p-8 min-[1101px]:pr-5">
          <div className="mb-3 min-[1101px]:mb-6 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className={language === 'zh'
                ? 'flex items-baseline gap-x-0.5 text-[22px] font-black leading-tight tracking-[0.08em] text-slate-900'
                : 'max-w-[12ch] text-balance text-base font-black uppercase leading-tight tracking-[0.12em] text-slate-900 min-[1101px]:max-w-none min-[1101px]:text-sm'
              }>
                {language === 'zh' ? (
                  <>
                    <span>分類</span>
                    <span className="text-emerald-700">檢索</span>
                  </>
                ) : (
                  <>
                    <span>TAXONOMIC</span>{' '}
                    <span className="text-emerald-700">EXPLORER</span>
                  </>
                )}
              </h2>
              <span className="mt-1 block h-0.5 w-20 rounded-full bg-gradient-to-r from-emerald-600 via-emerald-400/60 to-transparent" aria-hidden="true" />
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {activeCount > 0 && !isMapPage && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="min-h-11 rounded-xl bg-emerald-50 px-3 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
                >
                  {t('filter.reset')}
                </button>
              )}
              <button
                onClick={onClose}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 min-[1101px]:hidden"
                aria-label={language === 'zh' ? '關閉篩選側欄' : 'Close filter sidebar'}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <QuickFilterSearch
            initialValue={searchQuery}
            placeholder={language === 'zh' ? '搜尋中英文名或學名...' : 'Search Chinese, English or scientific names...'}
            onSubmit={onSearchSubmit}
            onValueChange={onSearchQueryChange}
            onSearchPageSubmit={onSearchPageSubmit}
            showSearchButton={!isMapPage}
            taxaType={activeTaxaType || 'fauna'}
            selectionMode={isMapPage ? 'map' : 'default'}
            suggestionFilters={
              suggestionFilters ?? (
                plantFilters
                  ? {
                      taxonomy: {
                        phylum_eng: [],
                        class_eng: [],
                        order_eng: [],
                        family_eng: plantFilters.filters.families || [],
                        genus_eng: plantFilters.filters.genuses || [],
                        informal_group_eng: plantFilters.filters.categories || [],
                      },
                      majorGroup: [],
                      scientificNames: plantFilters.filters.scientificNames || [],
                      commonNamesChi: plantFilters.filters.commonNamesChi || [],
                      commonNamesEng: plantFilters.filters.commonNamesEng || [],
                      iucn: [],
                      isCap170: null,
                      isCap586: plantFilters.filters.isCap586 ?? null,
                      origins: plantFilters.filters.origins || [],
                      isCap96: plantFilters.filters.isCap96 ?? null,
                      isRare: plantFilters.filters.isRare ?? null,
                      isInChinaRedBook: plantFilters.filters.isInChinaRedBook ?? null,
                      floweringMonths: plantFilters.filters.floweringMonths || [],
                      fruitingMonths: plantFilters.filters.fruitingMonths || [],
                    }
                  : selected
              )
            }
            onSpeciesSelect={onSpeciesSelect}
            className="mb-4"
          />
          {isMapPage && taxonomyOptionsError && (
            <p role="alert" className="mb-4 rounded-xl bg-rose-50 px-3 py-2 text-xs leading-relaxed text-rose-800">
              {language === 'zh'
                ? '分類篩選選項載入失敗，請稍後重試。'
                : 'Could not load taxonomy filter options. Please try again later.'}
            </p>
          )}

          <div className="space-y-2.5">
            <div>
              <button
                type="button"
                onClick={() => toggleExpand('taxaGroup')}
                className="group -mx-1.5 flex w-[calc(100%+0.75rem)] cursor-pointer items-center justify-between rounded-lg px-1.5 py-1 text-[13px] font-extrabold uppercase tracking-[0.1em] text-slate-700 transition-colors hover:bg-emerald-50/70 hover:text-emerald-800"
                aria-expanded={expanded.taxaGroup}
              >
                <span className="flex items-center gap-2">
                  <span className="h-3 w-1 shrink-0 rounded-full bg-emerald-500/80 transition-colors group-hover:bg-emerald-600" aria-hidden="true" />
                  {language === 'zh' ? '生物分類群' : 'Biota Group'}
                </span>
                <ChevronDown className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-300 ease-in-out group-hover:text-emerald-700 ${expanded.taxaGroup ? '' : '-rotate-90'}`} />
              </button>

              <div
                aria-hidden={!expanded.taxaGroup}
                inert={!expanded.taxaGroup}
                className={`grid transition-all duration-300 ease-in-out ${expanded.taxaGroup ? 'mt-1.5 grid-rows-[1fr] opacity-100' : 'mt-0 grid-rows-[0fr] opacity-0'}`}
              >
                <div className={`min-h-0 min-w-0 ${expanded.taxaGroup ? 'overflow-visible' : 'overflow-hidden'}`}>
                  <div className="space-y-2 pt-0.5">
                    {activeTaxaType && onTaxaChange && (
                      <TaxaGroupSwitcher
                        activeType={activeTaxaType}
                        onChange={onTaxaChange}
                        variant="filter"
                      />
                    )}
                    {!hasEmbeddedPlantFilters && (!isMapPage && activeTaxaType !== 'fungi' || isMapPage && (activeTaxaType === 'fauna' || activeTaxaType === 'algae')) && (
                      <MultiSelectDropdown
                        label={language === 'zh' ? '主分類群 (Major group)' : 'Major group'}
                        options={activeMajorGroupOptions}
                        selectedValues={selected.majorGroup || []}
                        onChange={handleMajorGroupChange}
                        placeholder={language === 'zh' ? '主分類群 (Major group)' : 'Major group'}
                        dropdownWidth="280px"
                        italicizeEnglish={false}
                        hasBottomNav={isMapPage}
                        isParentOpen={!isMapPage || isOpen}
                      />
                    )}
                    {plantFilters ? (
                      <PlantCategoryFilter
                        filters={plantFilters.filters}
                        setFilters={plantFilters.setFilters}
                        availableCategories={plantFilters.availableCategories}
                        showHeading={false}
                      />
                    ) : (
                      <MultiSelectDropdown
                        label={TAXONOMY_LABELS.informal_group_eng}
                        options={activeTaxonomyOptions.informal_group_eng}
                        selectedValues={selected.taxonomy.informal_group_eng}
                        onChange={(values) => handleTaxonomyChange('informal_group_eng', values)}
                        placeholder={TAXONOMY_LABELS.informal_group_eng}
                        dropdownWidth="280px"
                        inferredValue={inferredParents.informal_group_eng}
                        italicizeEnglish={false}
                        hasBottomNav={isMapPage}
                        isParentOpen={!isMapPage || isOpen}
                        getDisplayLabel={(val) => {
                          if (language !== 'zh') return val;
                          const chi = getTaxonomyChi('informal_group', activeTaxaType ?? 'fauna', val);
                          return chi && chi !== val && !chi.includes('\ufffd') ? `${chi} (${val})` : val;
                        }}
                      />
                    )}
                  </div>
                </div>
              </div>
            </div>

            {!hasEmbeddedPlantFilters && <div className="border-t border-slate-100 pt-2.5">
              <button
                type="button"
                onClick={() => toggleExpand('taxonomy')}
                className="group -mx-1.5 flex w-[calc(100%+0.75rem)] cursor-pointer items-center justify-between rounded-lg px-1.5 py-1 text-[13px] font-extrabold uppercase tracking-[0.1em] text-slate-700 transition-colors hover:bg-emerald-50/70 hover:text-emerald-800"
                aria-expanded={expanded.taxonomy}
              >
                <span className="flex items-center gap-2">
                  <span className="h-3 w-1 shrink-0 rounded-full bg-emerald-500/80 transition-colors group-hover:bg-emerald-600" aria-hidden="true" />
                  {t('filter.taxonomy')}
                </span>
                <ChevronDown className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-300 ease-in-out group-hover:text-emerald-700 ${expanded.taxonomy ? '' : '-rotate-90'}`} />
              </button>

              <div
                aria-hidden={!expanded.taxonomy}
                inert={!expanded.taxonomy}
                className={`grid transition-all duration-300 ease-in-out ${expanded.taxonomy ? 'mt-1.5 grid-rows-[1fr] opacity-100' : 'mt-0 grid-rows-[0fr] opacity-0'}`}
              >
                <div className="min-h-0 min-w-0 overflow-hidden">
                  <div className="space-y-2 pt-0.5">
                    {(Object.keys(TAXONOMY_LABELS) as TaxonomyLevel[])
                      .filter(level => level !== 'informal_group_eng')
                      .filter(level => !isMapPage || activeTaxaType !== 'flora' || level === 'family_eng' || level === 'genus_eng')
                      .map((level) => {
                        const rank = level.replace('_eng', '');
                        return (
                          <MultiSelectDropdown
                            key={level}
                            label={TAXONOMY_LABELS[level]}
                            options={activeTaxonomyOptions[level]}
                            selectedValues={selected.taxonomy[level]}
                            onChange={(values) => handleTaxonomyChange(level, values)}
                            placeholder={TAXONOMY_LABELS[level]}
                            dropdownWidth="280px"
                            inferredValue={inferredParents[level]}
                            hasBottomNav={isMapPage}
                        isParentOpen={!isMapPage || isOpen}
                            getDisplayLabel={(val) => {
                              if (language !== 'zh') return val;
                              const chi = getTaxonomyChi(rank, activeTaxaType === 'fungi' ? 'fungi' : activeTaxaType === 'algae' ? 'algae' : 'fauna', val);
                              return chi && chi !== val && !chi.includes('\ufffd') ? `${chi} (${val})` : val;
                            }}
                          />
                        );
                      })}
                  </div>
                </div>
              </div>
            </div>}

            {!hasEmbeddedPlantFilters && <div className="border-t border-slate-100 pt-2.5">
              <button
                type="button"
                onClick={() => toggleExpand('speciesName')}
                className="group -mx-1.5 flex w-[calc(100%+0.75rem)] cursor-pointer items-center justify-between rounded-lg px-1.5 py-1 text-[13px] font-extrabold uppercase tracking-[0.1em] text-slate-700 transition-colors hover:bg-emerald-50/70 hover:text-emerald-800"
                aria-expanded={expanded.speciesName}
              >
                <span className="flex items-center gap-2">
                  <span className="h-3 w-1 shrink-0 rounded-full bg-emerald-500/80 transition-colors group-hover:bg-emerald-600" aria-hidden="true" />
                  {language === 'zh' ? '物種名稱' : 'Species Name'}
                </span>
                <ChevronDown className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-300 ease-in-out group-hover:text-emerald-700 ${expanded.speciesName ? '' : '-rotate-90'}`} />
              </button>

              <div
                aria-hidden={!expanded.speciesName}
                inert={!expanded.speciesName}
                className={`grid transition-all duration-300 ease-in-out ${expanded.speciesName ? 'mt-1.5 grid-rows-[1fr] opacity-100' : 'mt-0 grid-rows-[0fr] opacity-0'}`}
              >
                <div className="min-h-0 min-w-0 overflow-hidden">
                  <div className="space-y-2 pt-0.5">
                    <MultiSelectDropdown
                      label={language === 'zh' ? '學名 (Scientific name)' : 'Scientific name'}
                      options={activeScientificNameOptions}
                      selectedValues={selected.scientificNames ?? []}
                      onChange={(values) => handleNameFilterChange('scientificNames', values)}
                      placeholder={language === 'zh' ? '學名 (Scientific name)' : 'Scientific name'}
                      dropdownWidth="280px"
                      hasBottomNav={isMapPage}
                        isParentOpen={!isMapPage || isOpen}
                    />
                    <MultiSelectDropdown
                      label={language === 'zh' ? '中文名 (Chinese name)' : 'Chinese name'}
                      options={activeCommonNameChiOptions}
                      selectedValues={selected.commonNamesChi ?? []}
                      onChange={(values) => handleNameFilterChange('commonNamesChi', values)}
                      placeholder={language === 'zh' ? '中文名 (Chinese name)' : 'Chinese name'}
                      dropdownWidth="280px"
                      italicizeEnglish={false}
                      hasBottomNav={isMapPage}
                        isParentOpen={!isMapPage || isOpen}
                    />
                    <MultiSelectDropdown
                      label={language === 'zh' ? '英文名 (Common name)' : 'Common name'}
                      options={activeCommonNameEngOptions}
                      selectedValues={selected.commonNamesEng ?? []}
                      onChange={(values) => handleNameFilterChange('commonNamesEng', values)}
                      placeholder={language === 'zh' ? '英文名 (Common name)' : 'Common name'}
                      dropdownWidth="280px"
                      italicizeEnglish={false}
                      hasBottomNav={isMapPage}
                        isParentOpen={!isMapPage || isOpen}
                    />
                  </div>
                </div>
              </div>
            </div>}

            {plantFilters && (
              <PlantFilterPanel
                {...plantFilters}
                hideTitle
                hideSearch
                hideCategory
              />
            )}

            {!hasEmbeddedPlantFilters && (
              <div className="space-y-2.5">
                {/* 法律保護 (Cap. 170 & Cap. 586) - Fauna / Algae 顯示，Fungi 依需求隱藏 */}
                {(!isMapPage && activeTaxaType !== 'fungi' || isMapPage && (activeTaxaType === 'fauna' || activeTaxaType === 'flora' || activeTaxaType === 'algae')) && (
                  <div className="border-t border-slate-100 pt-2.5">
                    <button
                      type="button"
                      onClick={() => toggleExpand('protection')}
                      className="group -mx-1.5 flex w-[calc(100%+0.75rem)] cursor-pointer items-center justify-between rounded-lg px-1.5 py-1 text-[13px] font-extrabold uppercase tracking-[0.1em] text-slate-700 transition-colors hover:bg-emerald-50/70 hover:text-emerald-800"
                      aria-expanded={expanded.protection}
                    >
                      <span className="flex items-center gap-2">
                        <span className="h-3 w-1 shrink-0 rounded-full bg-emerald-500/80 transition-colors group-hover:bg-emerald-600" aria-hidden="true" />
                        {language === 'zh' ? '法律保護' : 'Protection'}
                      </span>
                      <ChevronDown className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-300 ease-in-out group-hover:text-emerald-700 ${expanded.protection ? '' : '-rotate-90'}`} />
                    </button>

                    <div
                      aria-hidden={!expanded.protection}
                      inert={!expanded.protection}
                      className={`grid transition-all duration-300 ease-in-out ${expanded.protection ? 'mt-1.5 grid-rows-[1fr] opacity-100' : 'mt-0 grid-rows-[0fr] opacity-0'}`}
                    >
                      <div className="min-h-0 min-w-0 overflow-hidden">
                        <div className="flex flex-wrap gap-2 py-1">
                          {protectionOptions.map(({ id, label }) => {
                            const isSelected = selected[id] === true;
                            return (
                              <button
                                key={id}
                                type="button"
                                aria-pressed={isSelected}
                                onClick={() => handleCapToggle(id)}
                                className={`flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-[11px] font-black uppercase tracking-wider shadow-sm transition-all ${
                                  isSelected
                                    ? 'border-emerald-600 bg-emerald-600 text-white ring-2 ring-emerald-500/20'
                                    : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-200 hover:bg-slate-50'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {(!isMapPage || activeTaxaType !== 'flora') && (
                  <div className="border-t border-slate-100 pt-2.5">
                    <div className="group -mx-1.5 flex w-[calc(100%+0.75rem)] items-center justify-between rounded-lg px-1.5 py-0.5 text-[13px] font-extrabold uppercase tracking-[0.1em] transition-colors hover:bg-emerald-50/70">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleExpand('iucn')}
                          className="flex cursor-pointer items-center gap-2 py-0.5 text-slate-700 transition-colors hover:text-emerald-800"
                          aria-expanded={expanded.iucn}
                        >
                          <span className="h-3 w-1 shrink-0 rounded-full bg-emerald-500/80 transition-colors group-hover:bg-emerald-600" aria-hidden="true" />
                          {language === 'zh' ? 'IUCN 狀態' : 'IUCN STATUS'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsIUCNInfoOpen(true)}
                          className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-emerald-100/70 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1"
                          aria-label={language === 'zh' ? '查看 IUCN 類別說明' : 'View IUCN category explanations'}
                          aria-haspopup="dialog"
                        >
                          <Info className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleExpand('iucn')}
                        className="inline-flex h-6 w-8 cursor-pointer items-center justify-end text-slate-500 transition-colors hover:text-emerald-700 group-hover:text-emerald-700"
                        aria-expanded={expanded.iucn}
                        aria-label={language === 'zh'
                          ? `${expanded.iucn ? '收起' : '展開'} IUCN 狀態`
                          : `${expanded.iucn ? 'Collapse' : 'Expand'} IUCN status`}
                      >
                        <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-300 ease-in-out ${expanded.iucn ? '' : '-rotate-90'}`} />
                      </button>
                    </div>

                    <div
                      aria-hidden={!expanded.iucn}
                      inert={!expanded.iucn}
                      className={`grid transition-all duration-300 ease-in-out ${expanded.iucn ? 'mt-1.5 grid-rows-[1fr] opacity-100' : 'mt-0 grid-rows-[0fr] opacity-0'}`}
                    >
                      <div className="min-h-0 min-w-0 overflow-hidden">
                        <div className="flex flex-wrap gap-2 py-1">
                          {IUCN_STATUSES.map((status) => {
                            const count = activeIucnCounts[status] || 0;
                            const isSelected = selected.iucn.includes(status);
                            const config = getIUCNConfig(status);

                            const isEmpty = count === 0 && !isSelected;

                            return (
                              <button
                                key={status}
                                disabled={isEmpty}
                                onClick={() => handleIUCNToggle(status)}
                                className={`
                                flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-[11px] font-black uppercase tracking-wider shadow-sm transition-all
                                ${isSelected
                                    ? `${config.styles} shadow-md scale-105 ring-2 ring-emerald-500/20`
                                    : isEmpty
                                      ? 'bg-slate-50 border-slate-100 text-slate-300 opacity-40 grayscale cursor-not-allowed'
                                      : 'bg-white border-slate-200 text-slate-600 hover:border-emerald-200 hover:bg-slate-50 cursor-pointer'}
                              `}
                              >
                                {status}
                                <span className={`text-[10px] font-bold ${isSelected ? 'text-white/70' : 'text-slate-400'}`}>
                                  ({count})
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          {isMapPage && onSearchPageSubmit && (
            <div className="mt-6 flex gap-2">
              <button
                type="button"
                onClick={() => onSearchPageSubmit(searchQuery)}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white shadow-sm transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 motion-reduce:transition-none"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                {language === 'zh' ? '搜尋' : 'Search'}
              </button>
              {activeCount > 0 && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="min-h-11 shrink-0 rounded-xl bg-emerald-50 px-3 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
                >
                  {t('filter.reset')}
                </button>
              )}
            </div>
          )}
        </div>
      </aside>
      <IUCNInfoModal
        isOpen={isIUCNInfoOpen}
        onClose={() => setIsIUCNInfoOpen(false)}
      />
    </>
  );
}
