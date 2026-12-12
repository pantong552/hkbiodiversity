import { useState, useMemo, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Info, Search, X } from 'lucide-react';
import { TaxonomyLevel } from '../types/species';
import { useLanguage } from '../context/LanguageContext';
import { useTaxonomy } from '../context/TaxonomyContext';
import { supabase } from '@/lib/supabase';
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
  'filters' | 'setFilters' | 'availableCategories' | 'availableFamilies' | 'availableGenuses' | 'onReset'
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
  activeTaxaType?: 'fauna' | 'flora' | 'fungi';
  onTaxaChange?: (type: 'fauna' | 'flora' | 'fungi') => void;
  isMapPage?: boolean;
  isMapSidebarCollapsed?: boolean;
  suggestionFilters?: SelectedFilters;
  onSpeciesSelect?: (item: SuggestionItem) => void;
  plantFilters?: EmbeddedPlantFilters;
}

export interface SelectedFilters {
  taxonomy: Record<TaxonomyLevel, string[]>;
  majorGroup: string[];
  iucn: string[];
  isCap170?: boolean | null;
  isCap586?: boolean | null;
}
type TaxonomyOption = { name: string; display: string; count: number };
type StatsRow = { name?: string; en?: string; chi?: string; count?: number | string };
type PlantFacetLevel = 'informal_group_eng' | 'family_eng' | 'genus_eng';
type PlantTaxonomyRow = {
  category_eng: string | null;
  family_eng: string | null;
  genus_eng: string | null;
};

function isPlantTaxonomyRow(value: unknown): value is PlantTaxonomyRow {
  if (
    typeof value !== 'object'
    || value === null
    || !('category_eng' in value)
    || !('family_eng' in value)
    || !('genus_eng' in value)
  ) return false;
  return (value.category_eng === null || typeof value.category_eng === 'string')
    && (value.family_eng === null || typeof value.family_eng === 'string')
    && (value.genus_eng === null || typeof value.genus_eng === 'string');
}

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
  const { language, setLanguage, t } = useLanguage();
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
    return nextExpanded;
  }, [expandedState, selectedFilters]);

  const [taxonomyOptions, setTaxonomyOptions] = useState<Record<TaxonomyLevel, { name: string; display: string; count: number }[]>>({
    phylum_eng: [], class_eng: [], order_eng: [], family_eng: [], genus_eng: [], informal_group_eng: []
  });
  const [taxonomyOptionsError, setTaxonomyOptionsError] = useState(false);
  const [majorGroupOptions, setMajorGroupOptions] = useState<{ name: string; display: string; count: number }[]>([]);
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
  const activeIucnCounts = statsTaxaType === activeTaxaType ? iucnCounts : {};

  useEffect(() => {
    if (activeTaxaType === 'flora' && hasEmbeddedPlantFilters) {
      fetchIdRef.current += 1;
      return;
    }

    async function fetchStats() {
      const currentFetchId = ++fetchIdRef.current;
      setTaxonomyOptionsError(false);
      const levels: TaxonomyLevel[] = ['phylum_eng', 'class_eng', 'order_eng', 'family_eng', 'genus_eng', 'informal_group_eng'];

      try {
        if (activeTaxaType === 'flora' && isMapPage) {
          const plantLevels: PlantFacetLevel[] = ['informal_group_eng', 'family_eng', 'genus_eng'];
          const plantOptions: Record<TaxonomyLevel, TaxonomyOption[]> = {
            phylum_eng: [],
            class_eng: [],
            order_eng: [],
            family_eng: [],
            genus_eng: [],
            informal_group_eng: [],
          };
          let hasError = false;

          await Promise.all(plantLevels.map(async (level) => {
            const counts = new Map<string, number>();
            const pageSize = 1000;
            let offset = 0;

            while (true) {
              let query = supabase
                .from('plant_species')
                .select('category_eng,family_eng,genus_eng')
                .order('id');
              if (level !== 'informal_group_eng' && selected.taxonomy.informal_group_eng.length) {
                query = query.in('category_eng', selected.taxonomy.informal_group_eng);
              }
              if (level !== 'family_eng' && selected.taxonomy.family_eng.length) {
                query = query.in('family_eng', selected.taxonomy.family_eng);
              }
              if (level !== 'genus_eng' && selected.taxonomy.genus_eng.length) {
                query = query.in('genus_eng', selected.taxonomy.genus_eng);
              }
              if (selected.isCap586 === true) query = query.eq('is_cap586', 'Y');

              const { data, error } = await query.range(offset, offset + pageSize - 1);
              if (error) {
                console.error(`Error fetching plant taxonomy options for ${level}:`, error);
                hasError = true;
                return;
              }

              const rows: unknown[] = data ?? [];
              for (const value of rows) {
                if (!isPlantTaxonomyRow(value)) continue;
                const rawName = level === 'informal_group_eng'
                  ? value.category_eng
                  : value[level];
                if (typeof rawName !== 'string' || !rawName.trim()) continue;
                const name = rawName.trim();
                counts.set(name, (counts.get(name) || 0) + 1);
              }

              if (rows.length < pageSize) break;
              offset += pageSize;
            }

            (selected.taxonomy[level] || []).forEach((name) => {
              if (!counts.has(name)) counts.set(name, 0);
            });
            plantOptions[level] = Array.from(counts, ([name, count]) => {
              let display = name;
              if (language === 'zh') {
                const rank = level === 'informal_group_eng' ? 'class' : level.replace('_eng', '');
                const chineseName = getTaxonomyChi(rank, 'flora', name);
                if (chineseName && chineseName !== name && !chineseName.includes('\ufffd')) {
                  display = `${chineseName} (${name})`;
                }
              }
              return { name, display, count };
            }).sort((a, b) => b.count - a.count);
          }));

          if (currentFetchId !== fetchIdRef.current) return;
          setStatsTaxaType(activeTaxaType);
          setTaxonomyOptions(plantOptions);
          setMajorGroupOptions([]);
          setIucnCounts({});
          setTaxonomyOptionsError(hasError);
          return;
        }

        if (activeTaxaType === 'flora') {
          const plantLevels: TaxonomyLevel[] = ['informal_group_eng', 'family_eng', 'genus_eng'];
          const plantResults = await Promise.all(plantLevels.map(async (level) => {
            const { data, error } = await supabase.rpc('get_plant_stats', {
              p_categories: level === 'informal_group_eng' ? [] : selected.taxonomy.informal_group_eng,
              p_families: level === 'family_eng' ? [] : selected.taxonomy.family_eng,
              p_genuses: level === 'genus_eng' ? [] : selected.taxonomy.genus_eng,
              p_is_cap586: selected.isCap586 === true,
              p_search: searchQuery,
            });
            if (error) {
              console.error(`RPC Error fetching plant stats for ${level}:`, error);
              return { level, data: null };
            }
            return { level, data };
          }));

          if (currentFetchId !== fetchIdRef.current) return;
          setStatsTaxaType(activeTaxaType);
          const plantOptions: Record<TaxonomyLevel, TaxonomyOption[]> = {
            phylum_eng: [],
            class_eng: [],
            order_eng: [],
            family_eng: [],
            genus_eng: [],
            informal_group_eng: [],
          };
          plantResults.forEach(({ level, data }) => {
            if (!data || typeof data !== 'object') return;
            const rows = data as Record<string, unknown>;
            const source = level === 'informal_group_eng'
              ? rows.categories
              : level === 'family_eng'
                ? rows.families
                : rows.genuses;
            if (!Array.isArray(source)) return;
            plantOptions[level] = source.flatMap((row: unknown) => {
              if (!row || typeof row !== 'object') return [];
              const item = row as StatsRow;
              const name = typeof item.name === 'string'
                ? item.name
                : typeof item.en === 'string'
                  ? item.en
                  : '';
              if (!name) return [];
              return [{
                name,
                display: name,
                count: Number(item.count) || 0,
              }];
            });
          });
          setTaxonomyOptions(plantOptions);
          setMajorGroupOptions([]);
          setIucnCounts({});
          return;
        }

        const isFungi = activeTaxaType === 'fungi';
        const rpcName = isFungi ? 'get_fungi_species_stats' : 'get_species_filter_stats';

        // 為每個層級獨立獲取統計，排除該層級自身的選取值
        const levelPromises = levels.map(async (level) => {
          const rpcParams: Record<string, string[] | string | boolean | null> = {
            p_phylum_eng: level === 'phylum_eng' ? [] : selected.taxonomy.phylum_eng,
            p_class_eng: level === 'class_eng' ? [] : selected.taxonomy.class_eng,
            p_order_eng: level === 'order_eng' ? [] : selected.taxonomy.order_eng,
            p_family_eng: level === 'family_eng' ? [] : selected.taxonomy.family_eng,
            p_genus_eng: level === 'genus_eng' ? [] : selected.taxonomy.genus_eng,
            p_informal_group_eng: level === 'informal_group_eng' ? [] : selected.taxonomy.informal_group_eng,
            p_iucn: selected.iucn,
            p_search: searchQuery,
          };

          if (!isFungi) {
            rpcParams.p_taxa_group = selected.majorGroup || [];
            rpcParams.p_is_cap170 = selected.isCap170 || null;
            rpcParams.p_is_cap586 = selected.isCap586 || null;
          }

          let res = await supabase.rpc(rpcName, rpcParams);
          // Fallback: 如果是真菌且 RPC 發生錯誤或無結果，直接從 fungi_species 表統計
          if (isFungi && (res.error || !res.data || !res.data[level])) {
            try {
              const { data: dbData } = await supabase
                .from('fungi_species')
                .select(level);
              if (dbData) {
                const countMap = new Map<string, number>();
                dbData.forEach((row: Record<string, unknown>) => {
                  const val = typeof row[level] === 'string' ? row[level].trim() : '';
                  if (val) countMap.set(val, (countMap.get(val) || 0) + 1);
                });
                const fakeLevelData = Array.from(countMap.entries()).map(([name, count]) => ({ name, count }));
                res = {
                  data: { ...(res.data || {}), [level]: fakeLevelData },
                  error: null
                };
              }
            } catch (fbErr) {
              console.warn('Fallback failed for', level, fbErr);
            }
          }
          return { level, data: res.data, error: res.error };
        });

        // Keep the other filters in the facet count, but don't filter out other IUCN choices.
        const iucnParams: Record<string, string[] | string | boolean | null> = {
          p_phylum_eng: selected.taxonomy.phylum_eng,
          p_class_eng: selected.taxonomy.class_eng,
          p_order_eng: selected.taxonomy.order_eng,
          p_family_eng: selected.taxonomy.family_eng,
          p_genus_eng: selected.taxonomy.genus_eng,
          p_informal_group_eng: selected.taxonomy.informal_group_eng,
          p_iucn: [],
          p_search: searchQuery,
        };

        if (!isFungi) {
          iucnParams.p_taxa_group = selected.majorGroup || [];
          iucnParams.p_is_cap170 = selected.isCap170 || null;
          iucnParams.p_is_cap586 = selected.isCap586 || null;
        }

        const majorGroupPromise = isFungi
          ? Promise.resolve(null)
          : supabase.rpc(rpcName, {
            ...iucnParams,
            p_taxa_group: [],
          });

        const iucnPromise = supabase.rpc(rpcName, iucnParams);

        const [levelResults, iucnResult, majorGroupResult] = await Promise.all([
          Promise.all(levelPromises),
          iucnPromise,
          majorGroupPromise
        ]);

        // 檢查請求是否過時 (Prevent race condition)
        if (currentFetchId !== fetchIdRef.current) return;
        setStatsTaxaType(activeTaxaType);

        const newOptions: Record<TaxonomyLevel, TaxonomyOption[]> = {
          phylum_eng: [],
          class_eng: [],
          order_eng: [],
          family_eng: [],
          genus_eng: [],
          informal_group_eng: [],
        };

        levelResults.forEach(({ level, data, error }) => {
          if (!error && data) {
            const rawData = data[level] || [];
            const uniqueItems = new Map<string, { name: string; display: string; count: number }>();

            rawData.forEach((item: StatsRow) => {
              const name = item.name || 'Unknown';
              const count = Number.parseInt(String(item.count ?? 0), 10) || 0;
              
              // 優先從 TaxonomyContext 獲取中文名稱
              let chiName = item.chi || name;
              if (language === 'zh') {
                const rank = level.replace('_eng', '');
                const mappedChi = getTaxonomyChi(rank, activeTaxaType === 'fungi' ? 'fungi' : 'fauna', name);
                if (mappedChi && mappedChi !== name) {
                  chiName = mappedChi;
                }
              }

              // 專業現代化雙語顯示：當有中文時，以「中文 (英文/學名)」雙語呈現
              const hasValidChi = language === 'zh' && chiName && chiName !== name && !chiName.includes('\ufffd');
              const bilingualDisplay = hasValidChi ? `${chiName} (${name})` : name;

              const existing = uniqueItems.get(name);
              if (existing) {
                existing.count += count;
                // 如果目前的顯示名稱有亂碼，或者新名稱權重較高，則更新
                const isCurrentGlitchy = existing.display.includes('\ufffd');
                const isNewGlitchy = chiName.includes('\ufffd');
                if ((isCurrentGlitchy && !isNewGlitchy) || (count > (existing.count - count) && !isNewGlitchy)) {
                  existing.display = bilingualDisplay;
                }
              } else {
                uniqueItems.set(name, {
                  name: name,
                  display: bilingualDisplay,
                  count: count
                });
              }
            });

            // 確保「已選擇」的項目永遠保留在下拉列表中（即使被下級過濾條件關聯排除，數量計為 0）
            const currentSelectedForLevel = selected.taxonomy[level] || [];
            currentSelectedForLevel.forEach(selName => {
              if (!uniqueItems.has(selName)) {
                let chiName = selName;
                if (language === 'zh') {
                  const rank = level.replace('_eng', '');
                  const mappedChi = getTaxonomyChi(rank, activeTaxaType === 'fungi' ? 'fungi' : 'fauna', selName);
                  if (mappedChi && mappedChi !== selName) chiName = mappedChi;
                }
                const hasValidChi = language === 'zh' && chiName && chiName !== selName && !chiName.includes('\ufffd');
                const bilingualDisplay = hasValidChi ? `${chiName} (${selName})` : selName;

                uniqueItems.set(selName, {
                  name: selName,
                  display: bilingualDisplay,
                  count: 0
                });
              }
            });

            newOptions[level] = Array.from(uniqueItems.values())
              .filter(opt => opt.name !== 'Unknown' && opt.display.trim() !== '')
              .sort((a, b) => b.count - a.count);
          } else if (error) {
            console.error(`RPC Error fetching stats for ${level}:`, error);
          }
        });

        setTaxonomyOptions(newOptions);

        if (majorGroupResult && !majorGroupResult.error && majorGroupResult.data) {
          const majorGroupData = majorGroupResult.data as {
            taxa_group?: { name?: string | null; count?: number | string | null }[];
          };
          const uniqueGroups = new Map<string, { name: string; display: string; count: number }>();
          (majorGroupData.taxa_group || []).forEach(item => {
            const name = item.name || '';
            if (!name) return;
            const chiName = language === 'zh'
              ? getTaxonomyChi('taxa_group', 'fauna', name)
              : name;
            const display = language === 'zh' && chiName !== name && !chiName.includes('\ufffd')
              ? `${chiName} (${name})`
              : name;
            uniqueGroups.set(name, { name, display, count: Number(item.count) || 0 });
          });
          (selected.majorGroup || []).forEach(name => {
            if (!uniqueGroups.has(name)) {
              const chiName = language === 'zh' ? getTaxonomyChi('taxa_group', 'fauna', name) : name;
              const display = language === 'zh' && chiName !== name && !chiName.includes('\ufffd')
                ? `${chiName} (${name})`
                : name;
              uniqueGroups.set(name, { name, display, count: 0 });
            }
          });
          setMajorGroupOptions(Array.from(uniqueGroups.values()).sort((a, b) => b.count - a.count));
        } else if (majorGroupResult?.error) {
          console.error('RPC Error fetching major group stats:', majorGroupResult.error);
        } else if (isFungi) {
          setMajorGroupOptions([]);
        }

        if (!iucnResult.error && iucnResult.data) {
          setIucnCounts(iucnResult.data.iucn || {});
        }
      } catch (err) {
        console.error('Error fetching species stats:', err);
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

    // 檢查是否有任何分類階次（門、綱、目、科、屬）被選取
    const hasTaxonomySelection = levels.some(lvl => selected.taxonomy[lvl]?.length > 0);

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
      // 只有當「更下級的層次（idx + 1 以後）」有手動選擇時，才向上推導父級標籤
      const hasLowerSelection = levels.slice(idx + 1).some(lowerLevel => selected.taxonomy[lowerLevel]?.length > 0);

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
  }, [selected.taxonomy, activeTaxonomyOptions, language]);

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
    const reset = {
      taxonomy: { phylum_eng: [], class_eng: [], order_eng: [], family_eng: [], genus_eng: [], informal_group_eng: [] },
      majorGroup: [],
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
    + selected.iucn.length 
    + (selected.isCap170 ? 1 : 0) 
    + (selected.isCap586 ? 1 : 0) 
    + (searchQuery.length > 0 || Boolean(plantFilters?.filters.searchQuery) ? 1 : 0)
    + (plantFilters
      ? plantFilters.filters.categories.length
        + plantFilters.filters.families.length
        + plantFilters.filters.genuses.length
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
          <div className="mb-6 flex items-center justify-between gap-3">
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
              {isMapPage && (
                <div className="flex items-center rounded-full border border-slate-200 bg-slate-50 p-0.5">
                  <button
                    type="button"
                    aria-label="中文"
                    aria-pressed={language === 'zh'}
                    onClick={() => setLanguage('zh')}
                    className={`rounded-full px-2 py-1 text-xs font-bold transition ${
                      language === 'zh' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    中
                  </button>
                  <button
                    type="button"
                    aria-label="English"
                    aria-pressed={language === 'en'}
                    onClick={() => setLanguage('en')}
                    className={`rounded-full px-2 py-1 text-xs font-bold transition ${
                      language === 'en' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    英
                  </button>
                </div>
              )}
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
            suggestionFilters={suggestionFilters}
            onSpeciesSelect={onSpeciesSelect}
            className="mb-6"
          />
          {isMapPage && taxonomyOptionsError && (
            <p role="alert" className="mb-4 rounded-xl bg-rose-50 px-3 py-2 text-xs leading-relaxed text-rose-800">
              {language === 'zh'
                ? '分類篩選選項載入失敗，請稍後重試。'
                : 'Could not load taxonomy filter options. Please try again later.'}
            </p>
          )}

          <div className="space-y-6">
            <div>
              <button
                type="button"
                onClick={() => toggleExpand('taxaGroup')}
                className="w-full flex items-center justify-between text-sm font-black uppercase tracking-widest text-slate-700 hover:text-emerald-700 transition-colors"
                aria-expanded={expanded.taxaGroup}
              >
                {language === 'zh' ? '生物分類群' : 'Biota Group'}
                <ChevronDown className={`w-4 h-4 transition-transform duration-300 ease-in-out ${expanded.taxaGroup ? '' : '-rotate-90'}`} />
              </button>

              <div
                aria-hidden={!expanded.taxaGroup}
                inert={!expanded.taxaGroup}
                className={`grid transition-all duration-300 ease-in-out ${expanded.taxaGroup ? 'mt-4 grid-rows-[1fr] opacity-100' : 'mt-0 grid-rows-[0fr] opacity-0'}`}
              >
                <div className={`min-h-0 ${expanded.taxaGroup ? 'overflow-visible' : 'overflow-hidden'}`}>
                  <div className="space-y-3 pt-2">
                    {activeTaxaType && onTaxaChange && (
                      <TaxaGroupSwitcher
                        activeType={activeTaxaType}
                        onChange={onTaxaChange}
                        variant="filter"
                      />
                    )}
                    {!hasEmbeddedPlantFilters && (!isMapPage && activeTaxaType !== 'fungi' || isMapPage && activeTaxaType === 'fauna') && (
                      <MultiSelectDropdown
                        label={language === 'zh' ? '主分類群 (Major group)' : 'Major group'}
                        options={activeMajorGroupOptions}
                        selectedValues={selected.majorGroup || []}
                        onChange={handleMajorGroupChange}
                        placeholder={language === 'zh' ? '主分類群 (Major group)' : 'Major group'}
                        dropdownWidth="280px"
                        italicizeEnglish={false}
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

            {!hasEmbeddedPlantFilters && <div>
              <button
                type="button"
                onClick={() => toggleExpand('taxonomy')}
                className="w-full flex items-center justify-between text-sm font-black uppercase tracking-widest text-slate-700 hover:text-emerald-700 transition-colors"
                aria-expanded={expanded.taxonomy}
              >
                {t('filter.taxonomy')}
                <ChevronDown className={`w-4 h-4 transition-transform duration-300 ease-in-out ${expanded.taxonomy ? '' : '-rotate-90'}`} />
              </button>

              <div
                aria-hidden={!expanded.taxonomy}
                inert={!expanded.taxonomy}
                className={`grid transition-all duration-300 ease-in-out ${expanded.taxonomy ? 'mt-4 grid-rows-[1fr] opacity-100' : 'mt-0 grid-rows-[0fr] opacity-0'}`}
              >
                <div className="min-h-0 overflow-hidden">
                  <div className="space-y-3 pt-2">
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
                            getDisplayLabel={(val) => {
                              if (language !== 'zh') return val;
                              const chi = getTaxonomyChi(rank, activeTaxaType === 'fungi' ? 'fungi' : 'fauna', val);
                              return chi && chi !== val && !chi.includes('\ufffd') ? `${chi} (${val})` : val;
                            }}
                          />
                        );
                      })}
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
              <div className="space-y-4">
                {/* 法律保護 (Cap. 170 & Cap. 586) - 僅在 Fauna 顯示，Fungi 依需求隱藏 */}
                {(!isMapPage && activeTaxaType !== 'fungi' || isMapPage && (activeTaxaType === 'fauna' || activeTaxaType === 'flora')) && (
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleExpand('protection')}
                      className="w-full flex items-center justify-between text-sm font-black uppercase tracking-widest text-slate-700 hover:text-emerald-700 transition-colors"
                      aria-expanded={expanded.protection}
                    >
                      {language === 'zh' ? '法律保護' : 'Protection'}
                      <ChevronDown className={`w-4 h-4 transition-transform duration-300 ease-in-out ${expanded.protection ? '' : '-rotate-90'}`} />
                    </button>

                    <div
                      aria-hidden={!expanded.protection}
                      inert={!expanded.protection}
                      className={`grid transition-all duration-300 ease-in-out ${expanded.protection ? 'mt-4 grid-rows-[1fr] opacity-100' : 'mt-0 grid-rows-[0fr] opacity-0'}`}
                    >
                      <div className="min-h-0 overflow-hidden">
                        <div className="flex flex-wrap gap-2 pt-2 pb-2">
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
                  <div>
                    <div className="flex items-center justify-between text-sm font-black uppercase tracking-widest">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => toggleExpand('iucn')}
                          className="text-slate-700 transition-colors hover:text-emerald-700"
                          aria-expanded={expanded.iucn}
                        >
                          {language === 'zh' ? 'IUCN 狀態' : 'IUCN STATUS'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsIUCNInfoOpen(true)}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-emerald-50 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
                          aria-label={language === 'zh' ? '查看 IUCN 類別說明' : 'View IUCN category explanations'}
                          aria-haspopup="dialog"
                        >
                          <Info className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleExpand('iucn')}
                        className="inline-flex h-8 w-11 items-center justify-end text-slate-400 transition-colors hover:text-emerald-700"
                        aria-expanded={expanded.iucn}
                        aria-label={language === 'zh'
                          ? `${expanded.iucn ? '收起' : '展開'} IUCN 狀態`
                          : `${expanded.iucn ? 'Collapse' : 'Expand'} IUCN status`}
                      >
                        <ChevronDown className={`h-4 w-4 transition-transform duration-300 ease-in-out ${expanded.iucn ? '' : '-rotate-90'}`} />
                      </button>
                    </div>

                    <div
                      aria-hidden={!expanded.iucn}
                      inert={!expanded.iucn}
                      className={`grid transition-all duration-300 ease-in-out ${expanded.iucn ? 'mt-4 grid-rows-[1fr] opacity-100' : 'mt-0 grid-rows-[0fr] opacity-0'}`}
                    >
                      <div className="min-h-0 overflow-hidden">
                        <div className="flex flex-wrap gap-2 pt-2 pb-2">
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
