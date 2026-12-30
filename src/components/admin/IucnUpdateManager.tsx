'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createClient } from '@/utils/supabase/client';
import { useLanguage } from '@/context/LanguageContext';
import { useTaxonomy } from '@/context/TaxonomyContext';
import { getIUCNConfig } from '@/constants/statusStyles';
import AlertModal from '@/components/ui/AlertModal';
import CustomDropdown from '@/components/ui/CustomDropdown';
import MultiSelectDropdown from '@/components/ui/MultiSelectDropdown';
import {
  Search,
  Loader2,
  Check,
  X,
  ArrowLeft,
  ArrowRight,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Database,
  Layers,
  ListChecks,
  StopCircle,
  ChevronUp,
  ChevronDown,
  ArrowUpDown,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

type SpeciesTable = 'species' | 'fungi_species' | 'algae_species';

interface SpeciesItem {
  table: SpeciesTable;
  taxa_id: string;
  taxa_group: string;
  scientific_name: string;
  common_name_chi: string;
  common_name_eng: string;
  iucn: string;
  iucn_year: number | null;
}

interface ComparisonRow {
  key: string; // `${table}:${taxa_id}`
  table: SpeciesTable;
  taxa_id: string;
  taxa_group: string;
  scientific_name: string;
  common_name_chi: string;
  common_name_eng: string;
  old_iucn: string;
  old_iucn_year: number | null;
  new_iucn: string;
  new_iucn_label: string;
  assessment_year: number | null;
  status: 'changed' | 'unchanged' | 'not_found' | 'error';
  error?: string;
}

type SelectionMode = 'groups' | 'species';
type ResultFilter = 'changed' | 'all' | 'unchanged' | 'not_found' | 'error';
type ResultSortKey = 'taxa_id' | 'species' | 'before' | 'after' | 'status';
type SpeciesPoolSortKey = 'taxa_id' | 'taxa_group' | 'scientific_name' | 'common_name' | 'iucn';
type ResultSortOrder = 'asc' | 'desc';
type DetailStatusKey = 'new' | 'revised' | 'year_updated' | 'unchanged' | 'not_found' | 'error';

const FETCH_BATCH_SIZE = 15;
const UPDATE_CONCURRENCY = 10;

const IUCN_SORT_RANK: Record<string, number> = {
  EX: 1,
  EW: 2,
  CR: 3,
  EN: 4,
  VU: 5,
  NT: 6,
  LC: 7,
  DD: 8,
  NE: 9,
  RE: 10,
  NA: 11,
};

const DETAIL_STATUS_SORT_RANK: Record<DetailStatusKey, number> = {
  new: 1,
  revised: 2,
  year_updated: 3,
  unchanged: 4,
  not_found: 5,
  error: 6,
};

function getRowDetailStatus(row: ComparisonRow): DetailStatusKey {
  if (row.status === 'changed') {
    if (!row.old_iucn.trim()) return 'new';
    if (row.old_iucn.trim().toUpperCase() === row.new_iucn.trim().toUpperCase()) return 'year_updated';
    return 'revised';
  }
  return row.status;
}

function isRowClearableNotFound(row: ComparisonRow): boolean {
  return row.status === 'not_found' && (Boolean(row.old_iucn.trim()) || row.old_iucn_year !== null);
}

function isRowSelectableForUpdate(row: ComparisonRow): boolean {
  return row.status === 'changed' || isRowClearableNotFound(row);
}

function IucnBadge({ code, language }: { code: string; language: 'zh' | 'en' }) {
  const trimmed = (code || '').trim();
  if (!trimmed) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-400 border border-slate-200">
        {language === 'zh' ? '未設定' : 'Empty'}
      </span>
    );
  }
  const config = getIUCNConfig(trimmed);
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black border shadow-2xs ${config.styles}`}
    >
      {language === 'zh' ? config.label.zh : config.label.en}
    </span>
  );
}

export default function IucnUpdateManager() {
  const { language } = useLanguage();
  const { getTaxonomyChi } = useTaxonomy();
  const supabase = useMemo(() => createClient(), []);

  // 物種主資料
  const [allSpecies, setAllSpecies] = useState<SpeciesItem[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  // 步驟 1：選擇範圍
  const [selectionMode, setSelectionMode] = useState<SelectionMode>('groups');
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [onlyEmptyIucn, setOnlyEmptyIucn] = useState(false);

  // 指定物種模式狀態
  const [speciesSearch, setSpeciesSearch] = useState('');
  const [speciesGroupFilter, setSpeciesGroupFilter] = useState<string>('ALL');
  const [selectedSpeciesKeys, setSelectedSpeciesKeys] = useState<Set<string>>(new Set());

  // 指定物種表格欄位排序與篩選
  const [speciesSortBy, setSpeciesSortBy] = useState<SpeciesPoolSortKey | null>(null);
  const [speciesSortOrder, setSpeciesSortOrder] = useState<ResultSortOrder>('asc');
  const [spColTaxaIdFilter, setSpColTaxaIdFilter] = useState('');
  const [spColGroupFilter, setSpColGroupFilter] = useState<string[]>([]);
  const [spColSciNameFilter, setSpColSciNameFilter] = useState('');
  const [spColCommonNameFilter, setSpColCommonNameFilter] = useState('');
  const [spColIucnFilter, setSpColIucnFilter] = useState<string[]>([]);

  // 步驟 2：批次查詢進度
  const [isFetching, setIsFetching] = useState(false);
  const [fetchProgress, setFetchProgress] = useState({ completed: 0, total: 0 });
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const cancelFetchRef = useRef(false);

  // 步驟 3：對比結果與確認更新
  const [results, setResults] = useState<ComparisonRow[]>([]);
  const [hasCompletedFetch, setHasCompletedFetch] = useState(false);
  const [selectedUpdateKeys, setSelectedUpdateKeys] = useState<Set<string>>(new Set());
  const [resultFilter, setResultFilter] = useState<ResultFilter>('changed');
  const [resultSearch, setResultSearch] = useState('');

  // 對比表格欄位排序與篩選
  const [sortBy, setSortBy] = useState<ResultSortKey | null>(null);
  const [sortOrder, setSortOrder] = useState<ResultSortOrder>('asc');
  const [colGroupFilter, setColGroupFilter] = useState<string[]>([]);
  const [colSpeciesFilter, setColSpeciesFilter] = useState('');
  const [colBeforeFilter, setColBeforeFilter] = useState<string[]>([]);
  const [colAfterFilter, setColAfterFilter] = useState<string[]>([]);
  const [colStatusFilter, setColStatusFilter] = useState<string[]>([]);

  // Supabase 批次寫入狀態
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isUpdatingDb, setIsUpdatingDb] = useState(false);
  const [updateProgress, setUpdateProgress] = useState({ completed: 0, total: 0 });
  const [updateSummary, setUpdateSummary] = useState<{
    succeeded: number;
    failed: number;
    errors: string[];
  } | null>(null);

  // 載入 species、fungi_species 與 algae_species
  const fetchAllSpecies = useCallback(async () => {
    setLoadingData(true);
    try {
      const loadTable = async (table: SpeciesTable): Promise<SpeciesItem[]> => {
        const list: SpeciesItem[] = [];
        let offset = 0;
        const limit = 1000;
        while (true) {
          const { data, error } = await supabase
            .from(table)
            .select('taxa_id, taxa_group, scientific_name, common_name_chi, common_name_eng, iucn, iucn_year')
            .range(offset, offset + limit - 1);

          if (error) throw error;
          if (!data || data.length === 0) break;

          data.forEach((row: {
            taxa_id?: string | number | null;
            taxa_group?: string | null;
            scientific_name?: string | null;
            common_name_chi?: string | null;
            common_name_eng?: string | null;
            iucn?: string | null;
            iucn_year?: number | null;
          }) => {
            list.push({
              table,
              taxa_id: String(row.taxa_id ?? ''),
              taxa_group: row.taxa_group || (table === 'fungi_species' ? 'FUNGI' : table === 'algae_species' ? 'ALGAE' : 'Other'),
              scientific_name: row.scientific_name || '',
              common_name_chi: row.common_name_chi || '',
              common_name_eng: row.common_name_eng || '',
              iucn: row.iucn || '',
              iucn_year: typeof row.iucn_year === 'number' ? row.iucn_year : null,
            });
          });

          if (data.length < limit) break;
          offset += limit;
        }
        return list;
      };

      const [faunaList, fungiList, algaeList] = await Promise.all([
        loadTable('species'),
        loadTable('fungi_species'),
        loadTable('algae_species').catch(() => [] as SpeciesItem[]),
      ]);

      setAllSpecies([...faunaList, ...fungiList, ...algaeList]);
    } catch (err) {
      console.error('Error loading species for IUCN update:', err);
    } finally {
      setLoadingData(false);
    }
  }, [supabase]);

  useEffect(() => {
    void fetchAllSpecies();
  }, [fetchAllSpecies]);

  // 統計各分類群資訊
  const groupStats = useMemo(() => {
    const map = new Map<string, { group: string; table: SpeciesTable; total: number; emptyCount: number }>();
    allSpecies.forEach((sp) => {
      const existing = map.get(sp.taxa_group);
      const isEmpty = !sp.iucn.trim();
      if (existing) {
        existing.total += 1;
        if (isEmpty) existing.emptyCount += 1;
      } else {
        map.set(sp.taxa_group, {
          group: sp.taxa_group,
          table: sp.table,
          total: 1,
          emptyCount: isEmpty ? 1 : 0,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.group.localeCompare(b.group));
  }, [allSpecies]);

  const getGroupDisplayName = useCallback(
    (group: string, table: SpeciesTable) => {
      if (language !== 'zh') return group;
      const taxaType = table === 'fungi_species' ? 'fungi' : table === 'algae_species' ? 'algae' : 'fauna';
      const chi = getTaxonomyChi('taxa_group', taxaType, group);
      if (chi && chi !== group) return `${chi} (${group})`;
      if (group.toUpperCase() === 'FUNGI') return '真菌 (FUNGI)';
      if (group.toUpperCase() === 'ALGAE') return '藻類 (ALGAE)';
      return group;
    },
    [language, getTaxonomyChi]
  );

  const speciesGroupDropdownOptions = useMemo(
    () => [
      { value: 'ALL', label: language === 'zh' ? '全部分類群' : 'All Taxa Groups' },
      ...groupStats.map((g) => ({
        value: g.group,
        label: `${getGroupDisplayName(g.group, g.table)} (${g.total})`,
      })),
    ],
    [groupStats, language, getGroupDisplayName]
  );

  // 指定物種表格欄位篩選選項
  const speciesColumnFilterOptions = useMemo(() => {
    const groupCounts = new Map<string, { table: SpeciesTable; count: number }>();
    const iucnCounts = new Map<string, number>();

    allSpecies.forEach((sp) => {
      if (onlyEmptyIucn && sp.iucn.trim() !== '') return;
      const existingGrp = groupCounts.get(sp.taxa_group);
      if (existingGrp) {
        existingGrp.count += 1;
      } else {
        groupCounts.set(sp.taxa_group, { table: sp.table, count: 1 });
      }

      const iucnKey = sp.iucn.trim() ? sp.iucn.trim().toUpperCase() : '__EMPTY__';
      iucnCounts.set(iucnKey, (iucnCounts.get(iucnKey) || 0) + 1);
    });

    const groups = Array.from(groupCounts.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, info]) => ({
        name,
        display: getGroupDisplayName(name, info.table),
        count: info.count,
      }));

    const iucn = Array.from(iucnCounts.entries())
      .sort((a, b) => {
        const ra = IUCN_SORT_RANK[a[0]] ?? 99;
        const rb = IUCN_SORT_RANK[b[0]] ?? 99;
        if (ra !== rb) return ra - rb;
        return a[0].localeCompare(b[0]);
      })
      .map(([name, count]) => {
        if (name === '__EMPTY__') {
          return {
            name,
            display: language === 'zh' ? '未設定' : 'Empty',
            count,
          };
        }
        const cfg = getIUCNConfig(name);
        return {
          name,
          display: language === 'zh' ? `${name} · ${cfg.label.zh}` : `${name} · ${cfg.label.en}`,
          count,
        };
      });

    return { groups, iucn };
  }, [allSpecies, onlyEmptyIucn, language, getGroupDisplayName]);

  const hasActiveSpeciesColumnFilters =
    spColTaxaIdFilter.trim() !== '' ||
    spColGroupFilter.length > 0 ||
    spColSciNameFilter.trim() !== '' ||
    spColCommonNameFilter.trim() !== '' ||
    spColIucnFilter.length > 0;

  const clearSpeciesColumnFilters = () => {
    setSpColTaxaIdFilter('');
    setSpColGroupFilter([]);
    setSpColSciNameFilter('');
    setSpColCommonNameFilter('');
    setSpColIucnFilter([]);
  };

  const handleSortSpeciesPool = (key: SpeciesPoolSortKey) => {
    if (speciesSortBy === key) {
      if (speciesSortOrder === 'asc') {
        setSpeciesSortOrder('desc');
      } else {
        setSpeciesSortBy(null);
        setSpeciesSortOrder('asc');
      }
    } else {
      setSpeciesSortBy(key);
      setSpeciesSortOrder('asc');
    }
  };

  // 指定物種模式的篩選與排序結果（最多顯示前 200 筆避免 DOM 過重）
  const filteredSpeciesPool = useMemo(() => {
    const q = speciesSearch.trim().toLowerCase();
    const taxaIdQ = spColTaxaIdFilter.trim().toLowerCase();
    const sciQ = spColSciNameFilter.trim().toLowerCase();
    const commonQ = spColCommonNameFilter.trim().toLowerCase();

    const filtered = allSpecies.filter((sp) => {
      if (speciesGroupFilter !== 'ALL' && sp.taxa_group !== speciesGroupFilter) return false;
      if (onlyEmptyIucn && sp.iucn.trim() !== '') return false;
      if (taxaIdQ && !sp.taxa_id.toLowerCase().includes(taxaIdQ)) return false;
      if (spColGroupFilter.length > 0 && !spColGroupFilter.includes(sp.taxa_group)) return false;
      if (sciQ && !sp.scientific_name.toLowerCase().includes(sciQ)) return false;
      if (commonQ) {
        const matchesCommon =
          sp.common_name_chi.toLowerCase().includes(commonQ) ||
          sp.common_name_eng.toLowerCase().includes(commonQ);
        if (!matchesCommon) return false;
      }
      if (spColIucnFilter.length > 0) {
        const iucnKey = sp.iucn.trim() ? sp.iucn.trim().toUpperCase() : '__EMPTY__';
        if (!spColIucnFilter.includes(iucnKey)) return false;
      }
      if (!q) return true;
      return (
        sp.scientific_name.toLowerCase().includes(q) ||
        sp.common_name_chi.toLowerCase().includes(q) ||
        sp.common_name_eng.toLowerCase().includes(q) ||
        sp.taxa_id.toLowerCase().includes(q)
      );
    });

    if (!speciesSortBy) return filtered;

    const dir = speciesSortOrder === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (speciesSortBy) {
        case 'taxa_id':
          cmp = a.taxa_id.localeCompare(b.taxa_id, undefined, { numeric: true, sensitivity: 'base' });
          break;
        case 'taxa_group':
          cmp = a.taxa_group.localeCompare(b.taxa_group, undefined, { sensitivity: 'base' });
          break;
        case 'scientific_name':
          cmp = a.scientific_name.localeCompare(b.scientific_name, undefined, { sensitivity: 'base' });
          break;
        case 'common_name': {
          const aName = (language === 'zh' ? a.common_name_chi || a.common_name_eng : a.common_name_eng || a.common_name_chi) || '';
          const bName = (language === 'zh' ? b.common_name_chi || b.common_name_eng : b.common_name_eng || b.common_name_chi) || '';
          cmp = aName.localeCompare(bName, language === 'zh' ? 'zh-Hant' : 'en', { sensitivity: 'base' });
          break;
        }
        case 'iucn': {
          const ra = IUCN_SORT_RANK[a.iucn.trim().toUpperCase()] ?? 99;
          const rb = IUCN_SORT_RANK[b.iucn.trim().toUpperCase()] ?? 99;
          cmp = ra - rb;
          if (cmp === 0) cmp = (a.iucn_year ?? 0) - (b.iucn_year ?? 0);
          break;
        }
      }
      return cmp * dir;
    });
  }, [
    allSpecies,
    speciesSearch,
    speciesGroupFilter,
    onlyEmptyIucn,
    spColTaxaIdFilter,
    spColGroupFilter,
    spColSciNameFilter,
    spColCommonNameFilter,
    spColIucnFilter,
    speciesSortBy,
    speciesSortOrder,
    language,
  ]);

  const visibleSpeciesSlice = useMemo(() => filteredSpeciesPool.slice(0, 200), [filteredSpeciesPool]);
  const allVisibleSpeciesSelected =
    visibleSpeciesSlice.length > 0 &&
    visibleSpeciesSlice.every((sp) => selectedSpeciesKeys.has(`${sp.table}:${sp.taxa_id}`));

  const toggleSelectAllVisibleSpecies = () => {
    setSelectedSpeciesKeys((prev) => {
      const next = new Set(prev);
      if (allVisibleSpeciesSelected) {
        visibleSpeciesSlice.forEach((sp) => next.delete(`${sp.table}:${sp.taxa_id}`));
      } else {
        visibleSpeciesSlice.forEach((sp) => next.add(`${sp.table}:${sp.taxa_id}`));
      }
      return next;
    });
  };

  // 實際待查詢目標清單
  const targetSpeciesList = useMemo(() => {
    if (selectionMode === 'groups') {
      if (selectedGroups.length === 0) return [];
      const groupSet = new Set(selectedGroups);
      return allSpecies.filter((sp) => {
        if (!groupSet.has(sp.taxa_group)) return false;
        if (onlyEmptyIucn && sp.iucn.trim() !== '') return false;
        return Boolean(sp.scientific_name.trim());
      });
    }
    return allSpecies.filter(
      (sp) => selectedSpeciesKeys.has(`${sp.table}:${sp.taxa_id}`) && Boolean(sp.scientific_name.trim())
    );
  }, [selectionMode, selectedGroups, allSpecies, onlyEmptyIucn, selectedSpeciesKeys]);

  // 統計查詢結果
  const summaryStats = useMemo(() => {
    let changed = 0;
    let newlyFilled = 0;
    let unchanged = 0;
    let notFound = 0;
    let errors = 0;

    results.forEach((row) => {
      if (row.status === 'changed') {
        changed += 1;
        if (!row.old_iucn.trim()) newlyFilled += 1;
      } else if (row.status === 'unchanged') {
        unchanged += 1;
      } else if (row.status === 'not_found') {
        notFound += 1;
      } else {
        errors += 1;
      }
    });

    return {
      total: results.length,
      changed,
      newlyFilled,
      statusRevised: changed - newlyFilled,
      unchanged,
      notFound,
      errors,
    };
  }, [results]);

  // 依目前分頁計算各欄位的篩選選項
  const tabScopedResults = useMemo(() => {
    if (resultFilter === 'all') return results;
    return results.filter((row) => row.status === resultFilter);
  }, [results, resultFilter]);

  const columnFilterOptions = useMemo(() => {
    const groupCounts = new Map<string, number>();
    const beforeCounts = new Map<string, number>();
    const afterCounts = new Map<string, number>();
    const statusCounts = new Map<DetailStatusKey, number>();

    tabScopedResults.forEach((row) => {
      const grp = row.taxa_group || 'Other';
      groupCounts.set(grp, (groupCounts.get(grp) || 0) + 1);

      const beforeKey = row.old_iucn.trim() ? row.old_iucn.trim().toUpperCase() : '__EMPTY__';
      beforeCounts.set(beforeKey, (beforeCounts.get(beforeKey) || 0) + 1);

      const afterKey = row.new_iucn.trim() ? row.new_iucn.trim().toUpperCase() : '__NONE__';
      afterCounts.set(afterKey, (afterCounts.get(afterKey) || 0) + 1);

      const detailStatus = getRowDetailStatus(row);
      statusCounts.set(detailStatus, (statusCounts.get(detailStatus) || 0) + 1);
    });

    const formatIucnOptionLabel = (code: string) => {
      if (code === '__EMPTY__') return language === 'zh' ? '未設定' : 'Empty';
      if (code === '__NONE__') return language === 'zh' ? '無評估紀錄' : 'No assessment';
      const cfg = getIUCNConfig(code);
      return language === 'zh' ? `${code} · ${cfg.label.zh}` : `${code} · ${cfg.label.en}`;
    };

    const statusLabelMap: Record<DetailStatusKey, { zh: string; en: string }> = {
      new: { zh: '新增評級', en: 'New' },
      revised: { zh: '評級變更', en: 'Changed' },
      year_updated: { zh: '年份更新', en: 'Year Updated' },
      unchanged: { zh: '無變化', en: 'Unchanged' },
      not_found: { zh: '查無資料', en: 'Not Found' },
      error: { zh: '錯誤', en: 'Error' },
    };

    const groups = Array.from(groupCounts.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, display: name, count }));

    const sortIucnEntries = (entries: [string, number][]) =>
      entries.sort((a, b) => {
        const ra = IUCN_SORT_RANK[a[0]] ?? 99;
        const rb = IUCN_SORT_RANK[b[0]] ?? 99;
        if (ra !== rb) return ra - rb;
        return a[0].localeCompare(b[0]);
      });

    const before = sortIucnEntries(Array.from(beforeCounts.entries())).map(([name, count]) => ({
      name,
      display: formatIucnOptionLabel(name),
      count,
    }));

    const after = sortIucnEntries(Array.from(afterCounts.entries())).map(([name, count]) => ({
      name,
      display: formatIucnOptionLabel(name),
      count,
    }));

    const statuses = (Array.from(statusCounts.entries()) as [DetailStatusKey, number][])
      .sort((a, b) => DETAIL_STATUS_SORT_RANK[a[0]] - DETAIL_STATUS_SORT_RANK[b[0]])
      .map(([name, count]) => ({
        name,
        display: language === 'zh' ? statusLabelMap[name].zh : statusLabelMap[name].en,
        count,
      }));

    return { groups, before, after, statuses };
  }, [tabScopedResults, language]);

  const hasActiveColumnFilters =
    colGroupFilter.length > 0 ||
    colSpeciesFilter.trim() !== '' ||
    colBeforeFilter.length > 0 ||
    colAfterFilter.length > 0 ||
    colStatusFilter.length > 0;

  const clearColumnFilters = () => {
    setColGroupFilter([]);
    setColSpeciesFilter('');
    setColBeforeFilter([]);
    setColAfterFilter([]);
    setColStatusFilter([]);
  };

  const handleSortColumn = (key: ResultSortKey) => {
    if (sortBy === key) {
      if (sortOrder === 'asc') {
        setSortOrder('desc');
      } else {
        setSortBy(null);
        setSortOrder('asc');
      }
    } else {
      setSortBy(key);
      setSortOrder('asc');
    }
  };

  // 篩選並排序後的對比表格資料
  const visibleResults = useMemo(() => {
    const q = resultSearch.trim().toLowerCase();
    const speciesQ = colSpeciesFilter.trim().toLowerCase();

    const filtered = tabScopedResults.filter((row) => {
      if (colGroupFilter.length > 0 && !colGroupFilter.includes(row.taxa_group || 'Other')) {
        return false;
      }
      if (speciesQ) {
        const matchesSpecies =
          row.scientific_name.toLowerCase().includes(speciesQ) ||
          row.common_name_chi.toLowerCase().includes(speciesQ) ||
          row.common_name_eng.toLowerCase().includes(speciesQ);
        if (!matchesSpecies) return false;
      }
      if (colBeforeFilter.length > 0) {
        const beforeKey = row.old_iucn.trim() ? row.old_iucn.trim().toUpperCase() : '__EMPTY__';
        if (!colBeforeFilter.includes(beforeKey)) return false;
      }
      if (colAfterFilter.length > 0) {
        const afterKey = row.new_iucn.trim() ? row.new_iucn.trim().toUpperCase() : '__NONE__';
        if (!colAfterFilter.includes(afterKey)) return false;
      }
      if (colStatusFilter.length > 0) {
        if (!colStatusFilter.includes(getRowDetailStatus(row))) return false;
      }
      if (!q) return true;
      return (
        row.scientific_name.toLowerCase().includes(q) ||
        row.common_name_chi.toLowerCase().includes(q) ||
        row.common_name_eng.toLowerCase().includes(q) ||
        row.taxa_id.toLowerCase().includes(q) ||
        row.taxa_group.toLowerCase().includes(q) ||
        row.old_iucn.toLowerCase().includes(q) ||
        row.new_iucn.toLowerCase().includes(q) ||
        (row.old_iucn_year !== null && String(row.old_iucn_year).includes(q)) ||
        (row.assessment_year !== null && String(row.assessment_year).includes(q))
      );
    });

    if (!sortBy) return filtered;

    const dir = sortOrder === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortBy) {
        case 'taxa_id':
          cmp = a.taxa_id.localeCompare(b.taxa_id, undefined, { numeric: true, sensitivity: 'base' });
          if (cmp === 0) cmp = a.taxa_group.localeCompare(b.taxa_group);
          break;
        case 'species':
          cmp = a.scientific_name.localeCompare(b.scientific_name, undefined, { sensitivity: 'base' });
          break;
        case 'before': {
          const ra = IUCN_SORT_RANK[a.old_iucn.trim().toUpperCase()] ?? 99;
          const rb = IUCN_SORT_RANK[b.old_iucn.trim().toUpperCase()] ?? 99;
          cmp = ra - rb;
          if (cmp === 0) cmp = (a.old_iucn_year ?? 0) - (b.old_iucn_year ?? 0);
          break;
        }
        case 'after': {
          const ra = IUCN_SORT_RANK[a.new_iucn.trim().toUpperCase()] ?? 99;
          const rb = IUCN_SORT_RANK[b.new_iucn.trim().toUpperCase()] ?? 99;
          cmp = ra - rb;
          if (cmp === 0) cmp = (a.assessment_year ?? 0) - (b.assessment_year ?? 0);
          break;
        }
        case 'status': {
          cmp = DETAIL_STATUS_SORT_RANK[getRowDetailStatus(a)] - DETAIL_STATUS_SORT_RANK[getRowDetailStatus(b)];
          break;
        }
      }
      return cmp * dir;
    });
  }, [
    tabScopedResults,
    resultSearch,
    colGroupFilter,
    colSpeciesFilter,
    colBeforeFilter,
    colAfterFilter,
    colStatusFilter,
    sortBy,
    sortOrder,
  ]);

  // 開始分批查詢 IUCN API（支援 Retry-After 自動冷卻倒數與無縫續查）
  const handleStartFetch = async () => {
    if (targetSpeciesList.length === 0 || isFetching) return;

    cancelFetchRef.current = false;
    setIsFetching(true);
    setHasCompletedFetch(false);
    setCooldownSeconds(0);
    setFetchError(null);
    setUpdateSummary(null);
    setResults([]);
    setSelectedUpdateKeys(new Set());
    setSortBy(null);
    setSortOrder('asc');
    clearColumnFilters();
    setFetchProgress({ completed: 0, total: targetSpeciesList.length });

    const speciesMap = new Map<string, SpeciesItem>();
    targetSpeciesList.forEach((sp) => {
      speciesMap.set(`${sp.table}:${sp.taxa_id}`, sp);
    });

    const accumulated: ComparisonRow[] = [];
    const autoSelectedChanged = new Set<string>();
    const queue: SpeciesItem[] = [...targetSpeciesList];

    try {
      while (queue.length > 0) {
        if (cancelFetchRef.current) break;

        const batch = queue.splice(0, FETCH_BATCH_SIZE);
        const response = await fetch('/api/species/iucn-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: batch.map((sp) => ({
              table: sp.table,
              taxa_id: sp.taxa_id,
              scientific_name: sp.scientific_name,
              current_iucn: sp.iucn,
              current_iucn_year: sp.iucn_year,
            })),
          }),
        });

        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload.error || `HTTP ${response.status}`);
        }

        const batchResults = Array.isArray(payload.results) ? payload.results : [];
        batchResults.forEach(
          (res: {
            table: SpeciesTable;
            taxa_id: string;
            scientific_name: string;
            old_iucn: string;
            old_iucn_year: number | null;
            new_iucn: string;
            new_iucn_label: string;
            assessment_year: number | null;
            status: 'changed' | 'unchanged' | 'not_found' | 'error';
            error?: string;
          }) => {
            const key = `${res.table}:${res.taxa_id}`;
            const origin = speciesMap.get(key);
            accumulated.push({
              key,
              table: res.table,
              taxa_id: res.taxa_id,
              taxa_group: origin?.taxa_group || '',
              scientific_name: res.scientific_name,
              common_name_chi: origin?.common_name_chi || '',
              common_name_eng: origin?.common_name_eng || '',
              old_iucn: res.old_iucn,
              old_iucn_year: res.old_iucn_year ?? origin?.iucn_year ?? null,
              new_iucn: res.new_iucn,
              new_iucn_label: res.new_iucn_label,
              assessment_year: res.assessment_year,
              status: res.status,
              error: res.error,
            });
            if (res.status === 'changed') {
              autoSelectedChanged.add(key);
            }
          }
        );

        setResults([...accumulated]);
        setSelectedUpdateKeys(new Set(autoSelectedChanged));
        setFetchProgress({
          completed: accumulated.length,
          total: targetSpeciesList.length,
        });

        // 若觸發 IUCN 429 限流，將未完成項目放回佇列前端並依 Retry-After 倒數冷卻後自動續查
        const deferredKeys: string[] = Array.isArray(payload.deferredKeys) ? payload.deferredKeys : [];
        if (deferredKeys.length > 0) {
          const deferredSet = new Set(deferredKeys);
          const deferredItems = batch.filter((sp) => deferredSet.has(`${sp.table}:${sp.taxa_id}`));
          if (deferredItems.length > 0) {
            queue.unshift(...deferredItems);
          }
        }

        if (payload.rateLimited && queue.length > 0 && !cancelFetchRef.current) {
          const waitSec = Math.max(1, Number(payload.retryAfterSeconds || 15) + 1);
          for (let sec = waitSec; sec > 0; sec--) {
            if (cancelFetchRef.current) break;
            setCooldownSeconds(sec);
            await new Promise((resolve) => setTimeout(resolve, 1000));
          }
          setCooldownSeconds(0);
        }
      }

      setHasCompletedFetch(true);
      // 若沒有任何變更，自動切到「全部」分頁方便檢視
      setResultFilter(autoSelectedChanged.size > 0 ? 'changed' : 'all');
    } catch (err) {
      setFetchError(
        err instanceof Error
          ? err.message
          : language === 'zh'
            ? '查詢過程發生錯誤，請稍後再試。'
            : 'An error occurred while fetching IUCN status.'
      );
      if (accumulated.length > 0) {
        setHasCompletedFetch(true);
      }
    } finally {
      setCooldownSeconds(0);
      setIsFetching(false);
    }
  };

  // 一次過寫入已勾選的變更至 Supabase（支援新評級／年份更新，及無評估紀錄之清除）
  const handleConfirmUpdateSupabase = async () => {
    setShowConfirmModal(false);
    const itemsToUpdate = results.filter(
      (row) =>
        selectedUpdateKeys.has(row.key) &&
        ((row.status === 'changed' && Boolean(row.new_iucn)) || isRowClearableNotFound(row))
    );
    if (itemsToUpdate.length === 0) return;

    setIsUpdatingDb(true);
    setUpdateSummary(null);
    setUpdateProgress({ completed: 0, total: itemsToUpdate.length });

    let succeeded = 0;
    let failed = 0;
    const errors: string[] = [];
    const updatedMap = new Map<string, { iucn: string; iucn_year: number | null; cleared: boolean }>();

    let cursor = 0;
    const workers = Array.from(
      { length: Math.min(UPDATE_CONCURRENCY, itemsToUpdate.length) },
      async () => {
        while (cursor < itemsToUpdate.length) {
          const item = itemsToUpdate[cursor++];
          const shouldClear = isRowClearableNotFound(item);
          try {
            const updatePayload: { iucn: string | null; iucn_year?: number | null } = shouldClear
              ? { iucn: null, iucn_year: null }
              : {
                  iucn: item.new_iucn,
                  ...(item.assessment_year !== null ? { iucn_year: item.assessment_year } : {}),
                };

            const { error } = await supabase
              .from(item.table)
              .update(updatePayload)
              .eq('taxa_id', item.taxa_id);

            if (error) {
              failed += 1;
              errors.push(`${item.taxa_id} (${item.scientific_name}): ${error.message}`);
            } else {
              succeeded += 1;
              updatedMap.set(item.key, {
                iucn: shouldClear ? '' : item.new_iucn,
                iucn_year: shouldClear
                  ? null
                  : item.assessment_year !== null
                    ? item.assessment_year
                    : item.old_iucn_year,
                cleared: shouldClear,
              });
            }
          } catch (err) {
            failed += 1;
            errors.push(
              `${item.taxa_id} (${item.scientific_name}): ${err instanceof Error ? err.message : String(err)}`
            );
          }
          setUpdateProgress((prev) => ({ ...prev, completed: prev.completed + 1 }));
        }
      }
    );

    await Promise.all(workers);

    // 同步更新本地物種資料與對比表格狀態
    if (updatedMap.size > 0) {
      setAllSpecies((prev) =>
        prev.map((sp) => {
          const next = updatedMap.get(`${sp.table}:${sp.taxa_id}`);
          return next !== undefined ? { ...sp, iucn: next.iucn, iucn_year: next.iucn_year } : sp;
        })
      );
      setResults((prev) =>
        prev.map((row) => {
          const next = updatedMap.get(row.key);
          if (next === undefined) return row;
          return {
            ...row,
            old_iucn: next.iucn,
            old_iucn_year: next.iucn_year,
            status: next.cleared ? 'not_found' : 'unchanged',
          };
        })
      );
      setSelectedUpdateKeys((prev) => {
        const next = new Set(prev);
        updatedMap.forEach((_, key) => next.delete(key));
        return next;
      });
    }

    setUpdateSummary({ succeeded, failed, errors });
    setIsUpdatingDb(false);
  };

  const toggleGroup = (group: string) => {
    setSelectedGroups((prev) =>
      prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group]
    );
  };

  const toggleSpeciesKey = (key: string) => {
    setSelectedSpeciesKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleUpdateKey = (key: string) => {
    setSelectedUpdateKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const visibleSelectableRows = useMemo(
    () => visibleResults.filter(isRowSelectableForUpdate),
    [visibleResults]
  );
  const allVisibleSelectableSelected =
    visibleSelectableRows.length > 0 &&
    visibleSelectableRows.every((r) => selectedUpdateKeys.has(r.key));

  const selectedClearCount = useMemo(
    () =>
      results.filter((r) => selectedUpdateKeys.has(r.key) && isRowClearableNotFound(r)).length,
    [results, selectedUpdateKeys]
  );

  const toggleSelectAllVisible = () => {
    setSelectedUpdateKeys((prev) => {
      const next = new Set(prev);
      if (allVisibleSelectableSelected) {
        visibleSelectableRows.forEach((r) => next.delete(r.key));
      } else {
        visibleSelectableRows.forEach((r) => next.add(r.key));
      }
      return next;
    });
  };

  const handleResetToSelection = () => {
    setResults([]);
    setHasCompletedFetch(false);
    setSelectedUpdateKeys(new Set());
    setFetchError(null);
    setUpdateSummary(null);
    setResultSearch('');
    setSortBy(null);
    setSortOrder('asc');
    clearColumnFilters();
  };

  if (loadingData) {
    return (
      <div className="h-full flex flex-col items-center justify-center py-20">
        <Loader2 className="w-8 h-8 text-emerald-500 animate-spin mb-3" />
        <p className="text-slate-400 text-xs font-bold">
          {language === 'zh' ? '正在載入物種與分類群清單...' : 'Loading species and taxa groups...'}
        </p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col gap-3 min-h-0">
      {/* 主內容區 */}
      <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
        <AnimatePresence mode="wait">
          {/* 階段 1：選擇分類群或指定物種 */}
          {!isFetching && !hasCompletedFetch && (
            <motion.div
              key="selection-phase"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="flex-1 min-h-0 flex flex-col gap-3"
            >
              {/* 模式切換 + 篩選選項 + 開始按鈕 */}
              <div className="flex flex-wrap items-center justify-between gap-3 flex-shrink-0">
                <div className="inline-flex p-1 rounded-2xl bg-white/70 border border-slate-200/80 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setSelectionMode('groups')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      selectionMode === 'groups'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>{language === 'zh' ? '依分類群多選 (Taxa Groups)' : 'By Taxa Groups'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectionMode('species')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      selectionMode === 'species'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    <ListChecks className="w-3.5 h-3.5" />
                    <span>
                      {language === 'zh' ? '指定物種多選 (Species)' : 'By Specific Species'}
                      {selectedSpeciesKeys.size > 0 && ` (${selectedSpeciesKeys.size})`}
                    </span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/70 border border-slate-200/80 text-xs font-bold text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={onlyEmptyIucn}
                      onChange={(e) => setOnlyEmptyIucn(e.target.checked)}
                      className="accent-emerald-600 w-3.5 h-3.5 rounded cursor-pointer"
                    />
                    <span>
                      {language === 'zh' ? '僅查詢目前 IUCN 為空白' : 'Only empty IUCN status'}
                    </span>
                  </label>

                  <button
                    type="button"
                    disabled={targetSpeciesList.length === 0}
                    onClick={() => void handleStartFetch()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-md shadow-emerald-200 transition-all hover:scale-[1.02] active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>
                      {language === 'zh'
                        ? `開始查詢 IUCN (${targetSpeciesList.length} 種)`
                        : `Fetch IUCN Status (${targetSpeciesList.length})`}
                    </span>
                  </button>
                </div>
              </div>

              {/* 模式 A：多選分類群 */}
              {selectionMode === 'groups' ? (
                <div className="flex-1 min-h-0 flex flex-col rounded-3xl bg-white/60 backdrop-blur-xl border border-white p-4 overflow-hidden">
                  <div className="flex items-center justify-between mb-3 flex-shrink-0">
                    <span className="text-xs font-black text-slate-600">
                      {language === 'zh'
                        ? `已選擇 ${selectedGroups.length} / ${groupStats.length} 個分類群（共 ${targetSpeciesList.length} 種待查詢）`
                        : `Selected ${selectedGroups.length} / ${groupStats.length} groups (${targetSpeciesList.length} species)`}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedGroups(groupStats.map((g) => g.group))}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold transition-colors cursor-pointer"
                      >
                        {language === 'zh' ? '全選' : 'Select All'}
                      </button>
                      {selectedGroups.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedGroups([])}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold transition-colors cursor-pointer"
                        >
                          {language === 'zh' ? '清除全部' : 'Clear All'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto custom-scrollbar grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 content-start pr-1">
                    {groupStats.map((item) => {
                      const isSelected = selectedGroups.includes(item.group);
                      const effectiveCount = onlyEmptyIucn ? item.emptyCount : item.total;
                      return (
                        <button
                          key={item.group}
                          type="button"
                          onClick={() => toggleGroup(item.group)}
                          className={`text-left p-3.5 rounded-2xl border transition-all flex items-start justify-between gap-2 cursor-pointer ${
                            isSelected
                              ? 'bg-emerald-50/90 border-emerald-400 shadow-sm ring-1 ring-emerald-500/20'
                              : 'bg-white/80 border-slate-200/80 hover:border-emerald-200 hover:bg-white'
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="text-xs font-black text-slate-800 truncate">
                              {getGroupDisplayName(item.group, item.table)}
                            </div>
                            <div className="flex items-center gap-2 text-[10px] font-semibold text-slate-500">
                              <span className="inline-flex items-center gap-1">
                                <Database className="w-3 h-3 text-emerald-500" />
                                {language === 'zh'
                                  ? `${effectiveCount} 種`
                                  : `${effectiveCount} spp.`}
                              </span>
                              <span className="text-slate-300">·</span>
                              <span className="text-amber-600">
                                {language === 'zh'
                                  ? `未設 ${item.emptyCount}`
                                  : `${item.emptyCount} empty`}
                              </span>
                            </div>
                          </div>
                          <div
                            className={`w-5 h-5 rounded-lg flex items-center justify-center shrink-0 border transition-colors ${
                              isSelected
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-white border-slate-300 text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* 模式 B：多選指定物種 */
                <div className="flex-1 min-h-0 flex flex-col rounded-3xl bg-white/60 backdrop-blur-xl border border-white p-4 gap-3 overflow-hidden">
                  <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
                    <div className="relative flex-1 min-w-[220px]">
                      <div className="flex items-center bg-white border border-slate-200 focus-within:border-emerald-400 rounded-xl px-3 py-2">
                        <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
                        <input
                          type="text"
                          value={speciesSearch}
                          onChange={(e) => setSpeciesSearch(e.target.value)}
                          placeholder={
                            language === 'zh'
                              ? '搜尋學名、中英文名或 Taxa ID...'
                              : 'Search scientific name, common name, or Taxa ID...'
                          }
                          className="w-full bg-transparent border-none outline-none text-xs font-semibold text-slate-700 placeholder:text-slate-400"
                        />
                        {speciesSearch && (
                          <button
                            type="button"
                            onClick={() => setSpeciesSearch('')}
                            className="text-slate-400 hover:text-slate-600 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <CustomDropdown
                      value={speciesGroupFilter}
                      onChange={setSpeciesGroupFilter}
                      options={speciesGroupDropdownOptions}
                      size="sm"
                      placeholder={language === 'zh' ? '全部分類群' : 'All Taxa Groups'}
                      className="min-w-[190px]"
                      ariaLabel={language === 'zh' ? '分類群篩選' : 'Filter by taxa group'}
                    />

                    {hasActiveSpeciesColumnFilters && (
                      <button
                        type="button"
                        onClick={clearSpeciesColumnFilters}
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-700 text-[11px] font-bold transition-colors cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        <span>{language === 'zh' ? '清除篩選' : 'Clear Filters'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const next = new Set(selectedSpeciesKeys);
                        visibleSpeciesSlice.forEach((sp) => {
                          next.add(`${sp.table}:${sp.taxa_id}`);
                        });
                        setSelectedSpeciesKeys(next);
                      }}
                      className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold transition-colors cursor-pointer"
                    >
                      {language === 'zh' ? '全選目前顯示' : 'Select Visible'}
                    </button>

                    {selectedSpeciesKeys.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedSpeciesKeys(new Set())}
                        className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-bold transition-colors cursor-pointer"
                      >
                        {language === 'zh'
                          ? `清除已選 (${selectedSpeciesKeys.size})`
                          : `Clear (${selectedSpeciesKeys.size})`}
                      </button>
                    )}
                  </div>

                  {/* 物種選擇清單 */}
                  <div className="flex-1 min-h-0 overflow-auto rounded-2xl border border-slate-200/70 bg-white custom-scrollbar">
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 z-10">
                        {/* Column Header Labels & Sorting */}
                        <tr className="bg-slate-50 border-b border-slate-100">
                          <th className="w-10 px-3 py-2.5 text-center">
                            {visibleSpeciesSlice.length > 0 && (
                              <button
                                type="button"
                                onClick={toggleSelectAllVisibleSpecies}
                                title={language === 'zh' ? '全選 / 取消全選目前顯示物種' : 'Toggle select all visible species'}
                                className={`w-4 h-4 rounded flex items-center justify-center border mx-auto cursor-pointer ${
                                  allVisibleSpeciesSelected
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'bg-white border-slate-300 text-transparent'
                                }`}
                              >
                                <Check className="w-3 h-3" />
                              </button>
                            )}
                          </th>
                          {(
                            [
                              { key: 'taxa_id', label: 'Taxa ID' },
                              { key: 'taxa_group', label: language === 'zh' ? '分類群' : 'Group' },
                              { key: 'scientific_name', label: language === 'zh' ? '學名' : 'Scientific Name' },
                              { key: 'common_name', label: language === 'zh' ? '俗名' : 'Common Name' },
                              { key: 'iucn', label: language === 'zh' ? '目前 IUCN' : 'Current IUCN' },
                            ] as const
                          ).map((col) => (
                            <th
                              key={col.key}
                              className="px-3 py-2.5 text-[10px] font-black text-slate-400 uppercase whitespace-nowrap"
                            >
                              <button
                                type="button"
                                onClick={() => handleSortSpeciesPool(col.key)}
                                className="inline-flex items-center gap-1.5 hover:text-emerald-600 transition-colors cursor-pointer uppercase"
                              >
                                <span>{col.label}</span>
                                {speciesSortBy === col.key ? (
                                  speciesSortOrder === 'asc' ? (
                                    <ChevronUp className="w-3 h-3 text-emerald-500" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3 text-emerald-500" />
                                  )
                                ) : (
                                  <ArrowUpDown className="w-3 h-3 opacity-30" />
                                )}
                              </button>
                            </th>
                          ))}
                        </tr>

                        {/* Column Header Filters Row */}
                        <tr className="bg-white/95 backdrop-blur-md border-b border-slate-100">
                          <th className="px-2 py-1.5" />
                          <th className="px-2 py-1.5 font-normal">
                            <div className="flex items-center bg-slate-50/80 border border-slate-200/80 focus-within:border-emerald-400 focus-within:bg-white rounded-lg px-2 py-1 transition-colors">
                              <Search className="w-3 h-3 text-slate-400 mr-1.5 shrink-0" />
                              <input
                                type="text"
                                value={spColTaxaIdFilter}
                                onChange={(e) => setSpColTaxaIdFilter(e.target.value)}
                                placeholder="Taxa ID..."
                                className="w-full min-w-[75px] bg-transparent border-none outline-none text-[11px] font-semibold text-slate-700 placeholder:text-slate-400"
                              />
                              {spColTaxaIdFilter && (
                                <button
                                  type="button"
                                  onClick={() => setSpColTaxaIdFilter('')}
                                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </th>
                          <th className="px-2 py-1.5 font-normal">
                            <MultiSelectDropdown
                              label={language === 'zh' ? '分類群' : 'Group'}
                              options={speciesColumnFilterOptions.groups}
                              selectedValues={spColGroupFilter}
                              onChange={setSpColGroupFilter}
                              placeholder={language === 'zh' ? '全部' : 'All'}
                              minWidth="120px"
                              italicizeEnglish={false}
                            />
                          </th>
                          <th className="px-2 py-1.5 font-normal">
                            <div className="flex items-center bg-slate-50/80 border border-slate-200/80 focus-within:border-emerald-400 focus-within:bg-white rounded-lg px-2 py-1 transition-colors">
                              <Search className="w-3 h-3 text-slate-400 mr-1.5 shrink-0" />
                              <input
                                type="text"
                                value={spColSciNameFilter}
                                onChange={(e) => setSpColSciNameFilter(e.target.value)}
                                placeholder={language === 'zh' ? '篩選學名...' : 'Filter sci. name...'}
                                className="w-full min-w-[110px] bg-transparent border-none outline-none text-[11px] font-semibold text-slate-700 placeholder:text-slate-400"
                              />
                              {spColSciNameFilter && (
                                <button
                                  type="button"
                                  onClick={() => setSpColSciNameFilter('')}
                                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </th>
                          <th className="px-2 py-1.5 font-normal">
                            <div className="flex items-center bg-slate-50/80 border border-slate-200/80 focus-within:border-emerald-400 focus-within:bg-white rounded-lg px-2 py-1 transition-colors">
                              <Search className="w-3 h-3 text-slate-400 mr-1.5 shrink-0" />
                              <input
                                type="text"
                                value={spColCommonNameFilter}
                                onChange={(e) => setSpColCommonNameFilter(e.target.value)}
                                placeholder={language === 'zh' ? '篩選俗名...' : 'Filter common name...'}
                                className="w-full min-w-[100px] bg-transparent border-none outline-none text-[11px] font-semibold text-slate-700 placeholder:text-slate-400"
                              />
                              {spColCommonNameFilter && (
                                <button
                                  type="button"
                                  onClick={() => setSpColCommonNameFilter('')}
                                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </th>
                          <th className="px-2 py-1.5 font-normal">
                            <MultiSelectDropdown
                              label={language === 'zh' ? '目前 IUCN' : 'Current IUCN'}
                              options={speciesColumnFilterOptions.iucn}
                              selectedValues={spColIucnFilter}
                              onChange={setSpColIucnFilter}
                              placeholder={language === 'zh' ? '全部' : 'All'}
                              align="right"
                              minWidth="115px"
                              italicizeEnglish={false}
                            />
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleSpeciesSlice.map((sp) => {
                          const key = `${sp.table}:${sp.taxa_id}`;
                          const isSelected = selectedSpeciesKeys.has(key);
                          return (
                            <tr
                              key={key}
                              onClick={() => toggleSpeciesKey(key)}
                              className={`border-b border-slate-50 transition-colors cursor-pointer ${
                                isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="px-3 py-2 text-center">
                                <div
                                  className={`w-4 h-4 rounded flex items-center justify-center border mx-auto ${
                                    isSelected
                                      ? 'bg-emerald-600 border-emerald-600 text-white'
                                      : 'bg-white border-slate-300 text-transparent'
                                  }`}
                                >
                                  <Check className="w-3 h-3" />
                                </div>
                              </td>
                              <td className="px-3 py-2 text-[11px] font-mono font-bold text-slate-500">
                                {sp.taxa_id}
                              </td>
                              <td className="px-3 py-2 text-[11px] font-bold text-slate-600">
                                {sp.taxa_group}
                              </td>
                              <td className="px-3 py-2 text-xs font-black italic text-emerald-700">
                                {sp.scientific_name}
                              </td>
                              <td className="px-3 py-2 text-xs font-semibold text-slate-700">
                                {[sp.common_name_chi, sp.common_name_eng].filter(Boolean).join(' / ') || '—'}
                              </td>
                              <td className="px-3 py-2">
                                <div className="flex items-center gap-1.5">
                                  <IucnBadge code={sp.iucn} language={language} />
                                  {sp.iucn_year && (
                                    <span className="text-[10px] font-mono text-slate-400">
                                      ({sp.iucn_year})
                                    </span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        {filteredSpeciesPool.length === 0 && (
                          <tr>
                            <td
                              colSpan={6}
                              className="py-10 text-center text-xs font-bold text-slate-400"
                            >
                              {language === 'zh' ? '找不到符合條件的物種' : 'No matching species found'}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                    {filteredSpeciesPool.length > 200 && (
                      <div className="px-4 py-2 text-[11px] font-semibold text-slate-400 bg-slate-50 border-t border-slate-100 text-center">
                        {language === 'zh'
                          ? `僅顯示前 200 筆（共 ${filteredSpeciesPool.length} 筆），請輸入關鍵字進一步篩選`
                          : `Showing first 200 of ${filteredSpeciesPool.length} species. Refine your search to see others.`}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* 階段 2 & 3：查詢進度 + Summary + 前後對比表 */}
          {(isFetching || hasCompletedFetch) && (
            <motion.div
              key="results-phase"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden"
            >
              {/* 進度列（查詢中或寫入中） */}
              {(isFetching || isUpdatingDb) && (
                <div className="px-4 py-3 rounded-2xl bg-white border border-emerald-200 shadow-sm flex flex-col gap-2 flex-shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-black text-emerald-800">
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                      <span>
                        {isFetching
                          ? cooldownSeconds > 0
                            ? language === 'zh'
                              ? `IUCN API 限流冷卻中，將於 ${cooldownSeconds} 秒後自動繼續... (${fetchProgress.completed} / ${fetchProgress.total})`
                              : `IUCN API rate limit cooldown, resuming in ${cooldownSeconds}s... (${fetchProgress.completed} / ${fetchProgress.total})`
                            : language === 'zh'
                              ? `正在查詢 IUCN Red List... (${fetchProgress.completed} / ${fetchProgress.total})`
                              : `Fetching IUCN Red List... (${fetchProgress.completed} / ${fetchProgress.total})`
                          : language === 'zh'
                            ? `正在寫入 Supabase... (${updateProgress.completed} / ${updateProgress.total})`
                            : `Updating Supabase... (${updateProgress.completed} / ${updateProgress.total})`}
                      </span>
                    </div>
                    {isFetching && (
                      <button
                        type="button"
                        onClick={() => {
                          cancelFetchRef.current = true;
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-bold transition-colors cursor-pointer"
                      >
                        <StopCircle className="w-3.5 h-3.5" />
                        <span>{language === 'zh' ? '停止查詢' : 'Stop'}</span>
                      </button>
                    )}
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-300 rounded-full"
                      style={{
                        width: `${
                          isFetching
                            ? fetchProgress.total > 0
                              ? Math.round((fetchProgress.completed / fetchProgress.total) * 100)
                              : 0
                            : updateProgress.total > 0
                              ? Math.round((updateProgress.completed / updateProgress.total) * 100)
                              : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {/* 錯誤訊息 */}
              {fetchError && (
                <div className="px-4 py-2.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2 flex-shrink-0">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{fetchError}</span>
                </div>
              )}

              {/* 更新結果通知 */}
              {updateSummary && (
                <div
                  className={`px-4 py-3 rounded-2xl border text-xs font-bold flex flex-col gap-1 flex-shrink-0 ${
                    updateSummary.failed === 0
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      {language === 'zh'
                        ? `資料庫更新完成：成功 ${updateSummary.succeeded} 筆${updateSummary.failed > 0 ? `，失敗 ${updateSummary.failed} 筆` : ''}。`
                        : `Supabase update complete: ${updateSummary.succeeded} updated${updateSummary.failed > 0 ? `, ${updateSummary.failed} failed` : ''}.`}
                    </span>
                  </div>
                  {updateSummary.errors.length > 0 && (
                    <div className="pl-6 text-[11px] font-mono text-rose-700 max-h-20 overflow-y-auto">
                      {updateSummary.errors.map((e, idx) => (
                        <div key={idx}>{e}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Summary 摘要卡片 */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 flex-shrink-0">
                <div className="px-3.5 py-2.5 rounded-2xl bg-white/80 border border-slate-200/80">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    {language === 'zh' ? '總查詢數' : 'Total Checked'}
                  </div>
                  <div className="text-lg font-black text-slate-800 mt-0.5">{summaryStats.total}</div>
                </div>
                <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-50/90 border border-emerald-200">
                  <div className="text-[10px] font-black uppercase tracking-wider text-emerald-600">
                    {language === 'zh' ? '有變更 (待更新)' : 'Changed'}
                  </div>
                  <div className="flex items-baseline gap-1.5 mt-0.5">
                    <span className="text-lg font-black text-emerald-700">{summaryStats.changed}</span>
                    {summaryStats.changed > 0 && (
                      <span className="text-[10px] font-bold text-emerald-600/80">
                        ({language === 'zh' ? `補齊 ${summaryStats.newlyFilled} / 修訂 ${summaryStats.statusRevised}` : `${summaryStats.newlyFilled} new / ${summaryStats.statusRevised} revised`})
                      </span>
                    )}
                  </div>
                </div>
                <div className="px-3.5 py-2.5 rounded-2xl bg-white/80 border border-slate-200/80">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    {language === 'zh' ? '無變化' : 'Unchanged'}
                  </div>
                  <div className="text-lg font-black text-slate-600 mt-0.5">{summaryStats.unchanged}</div>
                </div>
                <div className="px-3.5 py-2.5 rounded-2xl bg-amber-50/60 border border-amber-200/70">
                  <div className="text-[10px] font-black uppercase tracking-wider text-amber-600">
                    {language === 'zh' ? 'IUCN 查無資料' : 'Not Found'}
                  </div>
                  <div className="text-lg font-black text-amber-700 mt-0.5">{summaryStats.notFound}</div>
                </div>
                <div className="px-3.5 py-2.5 rounded-2xl bg-rose-50/60 border border-rose-200/70">
                  <div className="text-[10px] font-black uppercase tracking-wider text-rose-500">
                    {language === 'zh' ? '查詢錯誤' : 'Errors'}
                  </div>
                  <div className="text-lg font-black text-rose-600 mt-0.5">{summaryStats.errors}</div>
                </div>
              </div>

              {/* 對比表格工具列 + 確認更新按鈕 */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 flex-shrink-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isFetching || isUpdatingDb}
                    onClick={handleResetToSelection}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 text-[11px] font-black transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer mr-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{language === 'zh' ? '返回' : 'Back'}</span>
                  </button>
                  {(
                    [
                      { id: 'changed', labelZh: `有變更 (${summaryStats.changed})`, labelEn: `Changed (${summaryStats.changed})` },
                      { id: 'all', labelZh: `全部 (${summaryStats.total})`, labelEn: `All (${summaryStats.total})` },
                      { id: 'unchanged', labelZh: `無變化 (${summaryStats.unchanged})`, labelEn: `Unchanged (${summaryStats.unchanged})` },
                      { id: 'not_found', labelZh: `查無資料 (${summaryStats.notFound})`, labelEn: `Not Found (${summaryStats.notFound})` },
                      { id: 'error', labelZh: `錯誤 (${summaryStats.errors})`, labelEn: `Errors (${summaryStats.errors})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setResultFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer ${
                        resultFilter === tab.id
                          ? 'bg-slate-800 text-white shadow-sm'
                          : 'bg-white/70 text-slate-500 hover:bg-white border border-slate-200/70'
                      }`}
                    >
                      {language === 'zh' ? tab.labelZh : tab.labelEn}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2.5">
                  {hasActiveColumnFilters && (
                    <button
                      type="button"
                      onClick={clearColumnFilters}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-700 text-[11px] font-bold transition-colors cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      <span>{language === 'zh' ? '清除篩選' : 'Clear Filters'}</span>
                    </button>
                  )}

                  <div className="flex items-center bg-white border border-slate-200 rounded-xl px-2.5 py-1.5">
                    <Search className="w-3.5 h-3.5 text-slate-400 mr-1.5" />
                    <input
                      type="text"
                      value={resultSearch}
                      onChange={(e) => setResultSearch(e.target.value)}
                      placeholder={language === 'zh' ? '過濾結果...' : 'Filter results...'}
                      className="w-36 sm:w-44 bg-transparent border-none outline-none text-xs font-semibold text-slate-700 placeholder:text-slate-400"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={isFetching || isUpdatingDb || selectedUpdateKeys.size === 0}
                    onClick={() => setShowConfirmModal(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-md shadow-emerald-200 transition-all hover:scale-[1.02] active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {language === 'zh'
                        ? `確認並更新至 Supabase (${selectedUpdateKeys.size} 筆)`
                        : `Confirm & Update Supabase (${selectedUpdateKeys.size})`}
                    </span>
                  </button>
                </div>
              </div>

              {/* 前後對比 Table */}
              <div className="flex-1 min-h-0 overflow-auto rounded-2xl border border-white bg-white/80 backdrop-blur-xl shadow-sm custom-scrollbar">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 z-10">
                    {/* Column Header Labels & Sorting */}
                    <tr className="bg-slate-50 border-b border-slate-100">
                      <th className="w-10 px-3 py-2.5 text-center">
                        {visibleSelectableRows.length > 0 && (
                          <button
                            type="button"
                            onClick={toggleSelectAllVisible}
                            title={language === 'zh' ? '全選 / 取消全選目前顯示的可更新項目' : 'Toggle select all visible updatable rows'}
                            className={`w-4 h-4 rounded flex items-center justify-center border mx-auto cursor-pointer ${
                              allVisibleSelectableSelected
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-white border-slate-300 text-transparent'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                          </button>
                        )}
                      </th>
                      {(
                        [
                          { key: 'taxa_id', label: 'Taxa ID / Group' },
                          { key: 'species', label: language === 'zh' ? '物種學名 / 俗名' : 'Species' },
                          { key: 'before', label: language === 'zh' ? '更新前 (Before)' : 'Before' },
                        ] as const
                      ).map((col) => (
                        <th
                          key={col.key}
                          className="px-3 py-2.5 text-[10px] font-black text-slate-400 uppercase whitespace-nowrap"
                        >
                          <button
                            type="button"
                            onClick={() => handleSortColumn(col.key)}
                            className="inline-flex items-center gap-1.5 hover:text-emerald-600 transition-colors cursor-pointer uppercase"
                          >
                            <span>{col.label}</span>
                            {sortBy === col.key ? (
                              sortOrder === 'asc' ? (
                                <ChevronUp className="w-3 h-3 text-emerald-500" />
                              ) : (
                                <ChevronDown className="w-3 h-3 text-emerald-500" />
                              )
                            ) : (
                              <ArrowUpDown className="w-3 h-3 opacity-30" />
                            )}
                          </button>
                        </th>
                      ))}
                      <th className="w-8 px-1 py-2.5" />
                      {(
                        [
                          { key: 'after', label: language === 'zh' ? '更新後 (After)' : 'After' },
                          { key: 'status', label: language === 'zh' ? '狀態' : 'Status' },
                        ] as const
                      ).map((col) => (
                        <th
                          key={col.key}
                          className="px-3 py-2.5 text-[10px] font-black text-slate-400 uppercase whitespace-nowrap"
                        >
                          <button
                            type="button"
                            onClick={() => handleSortColumn(col.key)}
                            className="inline-flex items-center gap-1.5 hover:text-emerald-600 transition-colors cursor-pointer uppercase"
                          >
                            <span>{col.label}</span>
                            {sortBy === col.key ? (
                              sortOrder === 'asc' ? (
                                <ChevronUp className="w-3 h-3 text-emerald-500" />
                              ) : (
                                <ChevronDown className="w-3 h-3 text-emerald-500" />
                              )
                            ) : (
                              <ArrowUpDown className="w-3 h-3 opacity-30" />
                            )}
                          </button>
                        </th>
                      ))}
                    </tr>

                    {/* Column Header Filters Row */}
                    <tr className="bg-white/95 backdrop-blur-md border-b border-slate-100">
                      <th className="px-2 py-1.5" />
                      <th className="px-2 py-1.5 font-normal">
                        <MultiSelectDropdown
                          label={language === 'zh' ? '分類群' : 'Group'}
                          options={columnFilterOptions.groups}
                          selectedValues={colGroupFilter}
                          onChange={setColGroupFilter}
                          placeholder={language === 'zh' ? '全部群組' : 'All Groups'}
                          minWidth="120px"
                          italicizeEnglish={false}
                        />
                      </th>
                      <th className="px-2 py-1.5 font-normal">
                        <div className="flex items-center bg-slate-50/80 border border-slate-200/80 focus-within:border-emerald-400 focus-within:bg-white rounded-lg px-2 py-1 transition-colors">
                          <Search className="w-3 h-3 text-slate-400 mr-1.5 shrink-0" />
                          <input
                            type="text"
                            value={colSpeciesFilter}
                            onChange={(e) => setColSpeciesFilter(e.target.value)}
                            placeholder={language === 'zh' ? '篩選學名/俗名...' : 'Filter species...'}
                            className="w-full min-w-[110px] bg-transparent border-none outline-none text-[11px] font-semibold text-slate-700 placeholder:text-slate-400"
                          />
                          {colSpeciesFilter && (
                            <button
                              type="button"
                              onClick={() => setColSpeciesFilter('')}
                              className="text-slate-400 hover:text-slate-600 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </th>
                      <th className="px-2 py-1.5 font-normal">
                        <MultiSelectDropdown
                          label={language === 'zh' ? '更新前' : 'Before'}
                          options={columnFilterOptions.before}
                          selectedValues={colBeforeFilter}
                          onChange={setColBeforeFilter}
                          placeholder={language === 'zh' ? '全部' : 'All'}
                          minWidth="110px"
                          italicizeEnglish={false}
                        />
                      </th>
                      <th className="px-1 py-1.5" />
                      <th className="px-2 py-1.5 font-normal">
                        <MultiSelectDropdown
                          label={language === 'zh' ? '更新後' : 'After'}
                          options={columnFilterOptions.after}
                          selectedValues={colAfterFilter}
                          onChange={setColAfterFilter}
                          placeholder={language === 'zh' ? '全部' : 'All'}
                          minWidth="110px"
                          italicizeEnglish={false}
                        />
                      </th>
                      <th className="px-2 py-1.5 font-normal">
                        <MultiSelectDropdown
                          label={language === 'zh' ? '狀態' : 'Status'}
                          options={columnFilterOptions.statuses}
                          selectedValues={colStatusFilter}
                          onChange={setColStatusFilter}
                          placeholder={language === 'zh' ? '全部' : 'All'}
                          align="right"
                          minWidth="110px"
                          italicizeEnglish={false}
                        />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleResults.map((row) => {
                      const isChanged = row.status === 'changed';
                      const isClearable = isRowClearableNotFound(row);
                      const isSelectable = isChanged || isClearable;
                      const isChecked = isSelectable && selectedUpdateKeys.has(row.key);
                      return (
                        <tr
                          key={row.key}
                          onClick={() => isSelectable && toggleUpdateKey(row.key)}
                          className={`border-b border-slate-100/80 transition-colors ${
                            isSelectable
                              ? isChecked
                                ? isClearable
                                  ? 'bg-amber-50/50 hover:bg-amber-50/80 cursor-pointer'
                                  : 'bg-emerald-50/40 hover:bg-emerald-50/70 cursor-pointer'
                                : 'hover:bg-slate-50 cursor-pointer'
                              : 'hover:bg-slate-50/60'
                          }`}
                        >
                          <td className="px-3 py-2.5 text-center">
                            {isSelectable ? (
                              <div
                                className={`w-4 h-4 rounded flex items-center justify-center border mx-auto ${
                                  isChecked
                                    ? isClearable
                                      ? 'bg-amber-600 border-amber-600 text-white'
                                      : 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'bg-white border-slate-300 text-transparent'
                                }`}
                              >
                                <Check className="w-3 h-3" />
                              </div>
                            ) : (
                              <span className="text-slate-200">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="text-[11px] font-mono font-bold text-slate-600">
                              {row.taxa_id}
                            </div>
                            <div className="text-[10px] font-semibold text-slate-400">
                              {row.taxa_group}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="text-xs font-black italic text-emerald-700">
                              {row.scientific_name}
                            </div>
                            <div className="text-[11px] font-semibold text-slate-500">
                              {[row.common_name_chi, row.common_name_eng].filter(Boolean).join(' / ') || '—'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <IucnBadge code={row.old_iucn} language={language} />
                              {row.old_iucn_year && (
                                <span className="text-[10px] font-mono font-semibold text-slate-400">
                                  ({row.old_iucn_year})
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-1 py-2.5 text-center">
                            <ArrowRight
                              className={`w-3.5 h-3.5 mx-auto ${
                                isChanged
                                  ? 'text-emerald-600'
                                  : isClearable && isChecked
                                    ? 'text-amber-500'
                                    : 'text-slate-300'
                              }`}
                            />
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {row.new_iucn ? (
                              <div className="inline-flex items-center gap-1.5">
                                <IucnBadge code={row.new_iucn} language={language} />
                                {row.assessment_year && (
                                  <span className="text-[10px] font-mono font-semibold text-slate-400">
                                    ({row.assessment_year})
                                  </span>
                                )}
                              </div>
                            ) : isClearable && isChecked ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-200">
                                {language === 'zh' ? '將清除為空值' : 'Will clear to empty'}
                              </span>
                            ) : (
                              <span className="text-[11px] font-semibold text-slate-400">
                                {row.status === 'error'
                                  ? row.error || 'Error'
                                  : isClearable
                                    ? language === 'zh'
                                      ? '無評估紀錄（可勾選清除）'
                                      : 'No assessment (select to clear)'
                                    : language === 'zh'
                                      ? '無評估紀錄'
                                      : 'No assessment'}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            {row.status === 'changed' ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200">
                                {!row.old_iucn.trim()
                                  ? language === 'zh'
                                    ? '新增評級'
                                    : 'New'
                                  : row.old_iucn.trim().toUpperCase() === row.new_iucn.trim().toUpperCase()
                                    ? language === 'zh'
                                      ? '年份更新'
                                      : 'Year Updated'
                                    : language === 'zh'
                                      ? '評級變更'
                                      : 'Changed'}
                              </span>
                            ) : row.status === 'unchanged' ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-500">
                                {language === 'zh' ? '無變化' : 'Unchanged'}
                              </span>
                            ) : row.status === 'not_found' ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                {language === 'zh' ? '查無資料' : 'Not Found'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                {language === 'zh' ? '錯誤' : 'Error'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {visibleResults.length === 0 && (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-12 text-center text-xs font-bold text-slate-400"
                        >
                          {language === 'zh' ? '此分類下無資料' : 'No records in this view'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 確認寫入 Supabase Modal */}
      <AlertModal
        isOpen={showConfirmModal}
        onClose={() => setShowConfirmModal(false)}
        onConfirm={() => void handleConfirmUpdateSupabase()}
        title={language === 'zh' ? '確認批次更新 IUCN 狀態' : 'Confirm Batch IUCN Update'}
        description={
          language === 'zh'
            ? `確定要將已勾選的 ${selectedUpdateKeys.size} 筆物種的 IUCN 狀態與評估年份一次更新至 Supabase 資料庫嗎？${selectedClearCount > 0 ? `（其中 ${selectedClearCount} 筆查無評估紀錄將清除為空白）` : ''}`
            : `Are you sure you want to update the IUCN status and assessment year of ${selectedUpdateKeys.size} selected species in Supabase?${selectedClearCount > 0 ? ` (${selectedClearCount} with no assessment will be cleared to empty)` : ''}`
        }
        confirmLabel={language === 'zh' ? '確認更新' : 'Confirm Update'}
        cancelLabel={language === 'zh' ? '取消' : 'Cancel'}
        type="warning"
      />
    </div>
  );
}
