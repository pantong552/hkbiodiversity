'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronRight,
  Search,
  X,
  ChevronsUpDown,
  Minimize2,
  Filter,
  ExternalLink,
  Loader2,
  FilterX,
  Network,
} from 'lucide-react';
import type { TaxaType } from '@/components/search/TaxaGroupSwitcher';
import type { SelectedFilters } from '@/components/SidebarFilter';
import type { PlantFilterState, PlantSpecies } from '@/types/plants';
import type { Species } from '@/types/species';
import TreeSpeciesInfoCard from '@/components/species/TreeSpeciesInfoCard';
import { supabase } from '@/lib/supabase';
import { useLanguage } from '@/context/LanguageContext';
import { useTaxonomy } from '@/context/TaxonomyContext';
import { useSpeciesPanel } from '@/context/SpeciesPanelContext';
import {
  fetchFaunaFungiFacetRows,
  fetchPlantFacetRows,
  getCachedFaunaFungiFacetRows,
  getCachedPlantFacetRows,
} from '@/utils/speciesFacetsLoader';
import {
  filterFaunaFungiRows,
  filterPlantRows,
  type FaunaFungiFacetRow,
  type PlantFacetRow,
} from '@/utils/speciesFacets';
import {
  buildTaxonomicTree,
  computeDatasetRankTotals,
  computeInitialExpandedIds,
  computeRanksBelow,
  filterTreeByQuery,
  getNodeAncestors,
  RANK_META,
  type TaxonomicTreeNode,
} from '@/utils/taxonomicTree';
import { getIUCNConfig } from '@/constants/statusStyles';

interface TaxonomicTreeViewProps {
  taxaType: TaxaType;
  selectedFilters: SelectedFilters;
  plantFilters: PlantFilterState;
  searchQuery: string;
  onTaxonomyClick?: (level: string, value: string) => void;
  onCountChange?: (count: number) => void;
}

// 物種詳細資料前端快取（避免重複點選同物種時重新查詢）
const speciesDetailCache = new Map<string, Species | PlantSpecies>();

function getSpeciesTableName(taxaType: TaxaType): string {
  if (taxaType === 'flora') return 'plant_species';
  if (taxaType === 'fungi') return 'fungi_species';
  if (taxaType === 'algae') return 'algae_species';
  return 'species';
}

export default function TaxonomicTreeView({
  taxaType,
  selectedFilters,
  plantFilters,
  searchQuery,
  onTaxonomyClick,
  onCountChange,
}: TaxonomicTreeViewProps) {
  const { language } = useLanguage();
  const { getTaxonomyChi } = useTaxonomy();
  const { addSpecies } = useSpeciesPanel();

  const initialCachedRows = taxaType === 'flora'
    ? getCachedPlantFacetRows()
    : getCachedFaunaFungiFacetRows(taxaType);

  const [rawRows, setRawRows] = useState<(FaunaFungiFacetRow | PlantFacetRow)[]>(() => initialCachedRows ?? []);
  const [loadedTaxaType, setLoadedTaxaType] = useState<TaxaType | null>(() => (initialCachedRows ? taxaType : null));
  const [isLoading, setIsLoading] = useState(() => !initialCachedRows);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [treeSearch, setTreeSearch] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [speciesDetail, setSpeciesDetail] = useState<Species | PlantSpecies | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);

  // 載入對應生物區系的輕量快取索引列（與 SidebarFilter 共用快取，優先同步命中避免閃爍）
  useEffect(() => {
    const cached = taxaType === 'flora'
      ? getCachedPlantFacetRows()
      : getCachedFaunaFungiFacetRows(taxaType);

    setTreeSearch('');
    setLoadError(null);

    if (cached) {
      setRawRows(cached);
      setLoadedTaxaType(taxaType);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);

    const load = async () => {
      try {
        const rows = taxaType === 'flora'
          ? await fetchPlantFacetRows()
          : await fetchFaunaFungiFacetRows(taxaType);

        if (cancelled) return;
        setRawRows(rows);
        setLoadedTaxaType(taxaType);
      } catch (err) {
        if (cancelled) return;
        console.error('Failed to load taxonomic tree rows:', err);
        setLoadError(language === 'zh' ? '載入分類樹資料失敗，請稍後再試' : 'Failed to load taxonomic tree data');
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [taxaType, language]);

  // 套用側邊欄篩選條件
  const filteredRows = useMemo(() => {
    if (loadedTaxaType !== taxaType) return [];
    if (taxaType === 'flora') {
      return filterPlantRows(rawRows as PlantFacetRow[], plantFilters, searchQuery);
    }
    return filterFaunaFungiRows(
      rawRows as FaunaFungiFacetRow[],
      selectedFilters,
      searchQuery,
      taxaType === 'fungi',
    );
  }, [loadedTaxaType, taxaType, rawRows, plantFilters, selectedFilters, searchQuery]);

  // 同步回報篩選後總數給主工具列
  useEffect(() => {
    if (loadedTaxaType === taxaType && onCountChange) {
      onCountChange(filteredRows.length);
    }
  }, [loadedTaxaType, taxaType, filteredRows.length, onCountChange]);

  // 建構分類樹
  const builtTree = useMemo(() => {
    return buildTaxonomicTree(taxaType, filteredRows, getTaxonomyChi);
  }, [taxaType, filteredRows, getTaxonomyChi]);

  // 樹變更時重設預設展開狀態與選中節點
  useEffect(() => {
    const initialExpanded = computeInitialExpandedIds(builtTree.root);
    setExpandedIds(initialExpanded);

    // 若原本選中的節點仍在樹中就維持，否則選中第一個頂層分類（或根節點）
    setSelectedNodeId((prev) => {
      if (prev && builtTree.nodeMap.has(prev)) return prev;
      if (builtTree.root.children.length > 0) {
        return builtTree.root.children[0].id;
      }
      return builtTree.root.id;
    });
  }, [builtTree]);

  // 樹內快速過濾
  const { filteredRoot, autoExpandedIds, matchedIds } = useMemo(() => {
    return filterTreeByQuery(builtTree.root, treeSearch);
  }, [builtTree.root, treeSearch]);

  // 實際生效的展開集合（搜尋時自動展開匹配路徑）
  const effectiveExpandedIds = useMemo(() => {
    if (!treeSearch.trim()) return expandedIds;
    const merged = new Set(expandedIds);
    autoExpandedIds.forEach((id) => merged.add(id));
    return merged;
  }, [expandedIds, autoExpandedIds, treeSearch]);

  const toggleExpand = useCallback((nodeId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  }, []);

  const handleSelectNode = useCallback((node: TaxonomicTreeNode) => {
    setSelectedNodeId(node.id);
    // 點擊有子節點的分類時，若尚未展開則順便展開以便瀏覽
    if (node.children.length > 0) {
      setExpandedIds((prev) => {
        if (prev.has(node.id)) return prev;
        const next = new Set(prev);
        next.add(node.id);
        return next;
      });
    }
  }, []);

  const handleExpandAll = useCallback(() => {
    const next = new Set<string>([builtTree.root.id]);
    // 當物種數過多時，一鍵展開至屬層級（不含上千筆物種葉節點），避免畫面一次渲染過長
    const includeGeneraChildren = builtTree.totalSpecies <= 400;
    const walk = (node: TaxonomicTreeNode) => {
      if (node.children.length === 0) return;
      if (!includeGeneraChildren && node.rank === 'genus') return;
      next.add(node.id);
      for (const child of node.children) {
        walk(child);
      }
    };
    walk(builtTree.root);
    setExpandedIds(next);
  }, [builtTree]);

  const handleCollapseAll = useCallback(() => {
    setExpandedIds(new Set([builtTree.root.id]));
  }, [builtTree.root.id]);

  // 右側檢視器目前選中的節點與其麵包屑、下屬層級統計
  const selectedNode = useMemo(() => {
    if (selectedNodeId && builtTree.nodeMap.has(selectedNodeId)) {
      return builtTree.nodeMap.get(selectedNodeId)!;
    }
    return builtTree.root;
  }, [selectedNodeId, builtTree]);

  const ancestors = useMemo(() => {
    return getNodeAncestors(selectedNode.id, builtTree.nodeMap);
  }, [selectedNode.id, builtTree.nodeMap]);

  // 計算當前生物區系（未經篩選）的各層級總數，作為右側下屬層級進度條的分母
  const datasetRankTotals = useMemo(() => {
    if (loadedTaxaType !== taxaType) return {};
    return computeDatasetRankTotals(taxaType, rawRows);
  }, [loadedTaxaType, taxaType, rawRows]);

  const ranksBelow = useMemo(() => {
    return computeRanksBelow(selectedNode, datasetRankTotals);
  }, [selectedNode, datasetRankTotals]);

  // 選中物種葉節點時載入該物種資料（供右側 SpeciesCard + Introduction 顯示）
  useEffect(() => {
    if (selectedNode.rank !== 'species' || !selectedNode.taxaId) {
      setSpeciesDetail(null);
      setIsDetailLoading(false);
      return;
    }

    const cacheKey = `${taxaType}:${selectedNode.taxaId}`;
    const cached = speciesDetailCache.get(cacheKey);
    if (cached) {
      setSpeciesDetail(cached);
      setIsDetailLoading(false);
      return;
    }

    let cancelled = false;
    setIsDetailLoading(true);
    setSpeciesDetail(null);

    const fetchDetail = async () => {
      try {
        const table = getSpeciesTableName(taxaType);
        const { data, error } = await supabase
          .from(table)
          .select('*')
          .eq('taxa_id', selectedNode.taxaId)
          .maybeSingle();

        if (cancelled) return;
        if (!error && data) {
          const typed = data as Species | PlantSpecies;
          speciesDetailCache.set(cacheKey, typed);
          setSpeciesDetail(typed);
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to fetch species detail for tree preview:', err);
        }
      } finally {
        if (!cancelled) {
          setIsDetailLoading(false);
        }
      }
    };

    fetchDetail();
    return () => {
      cancelled = true;
    };
  }, [selectedNode.rank, selectedNode.taxaId, taxaType]);

  const handleJumpToAncestor = useCallback((ancestor: TaxonomicTreeNode) => {
    setSelectedNodeId(ancestor.id);
    // 確保從根到該祖先的路徑都處於展開狀態
    const path = getNodeAncestors(ancestor.id, builtTree.nodeMap);
    setExpandedIds((prev) => {
      const next = new Set(prev);
      path.forEach((n) => next.add(n.id));
      return next;
    });
  }, [builtTree.nodeMap]);

  // 遞迴渲染樹節點
  const renderTreeNodes = (nodes: TaxonomicTreeNode[], depth = 0): React.ReactNode => {
    return nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const isExpanded = effectiveExpandedIds.has(node.id);
      const isSelected = selectedNode.id === node.id;
      const isMatched = matchedIds.has(node.id);
      const isItalic = node.rank === 'genus' || node.rank === 'species';
      const rankLabel = RANK_META[node.rank].en;
      const iucnBadge = node.rank === 'species' && node.iucn && node.iucn !== 'NE'
        ? getIUCNConfig(node.iucn)
        : null;

      return (
        <div key={node.id} className="select-none">
          <div
            role="treeitem"
            aria-expanded={hasChildren ? isExpanded : undefined}
            aria-selected={isSelected}
            onClick={() => handleSelectNode(node)}
            onDoubleClick={() => {
              if (node.rank === 'species' && node.taxaId) {
                addSpecies(node.taxaId);
              } else if (hasChildren) {
                toggleExpand(node.id);
              }
            }}
            className={`
              group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border cursor-pointer transition-colors duration-150
              ${isSelected
                ? 'bg-emerald-50/95 text-emerald-950 border-emerald-200/80'
                : isMatched
                  ? 'bg-amber-50/70 hover:bg-amber-50 text-slate-800 border-transparent'
                  : 'hover:bg-slate-50 text-slate-700 border-transparent'}
            `}
          >
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              {/* 展開/收合箭頭 */}
              {hasChildren ? (
                <button
                  type="button"
                  onClick={(e) => toggleExpand(node.id, e)}
                  aria-label={isExpanded ? 'Collapse' : 'Expand'}
                  className="w-5 h-5 flex items-center justify-center rounded-md text-slate-400 hover:text-emerald-700 hover:bg-emerald-100/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30 shrink-0 transition-colors cursor-pointer"
                >
                  <ChevronRight
                    className={`w-3.5 h-3.5 transition-transform duration-200 ease-out ${isExpanded ? 'rotate-90 text-emerald-700' : ''}`}
                  />
                </button>
              ) : (
                <span className="w-5 h-5 flex items-center justify-center shrink-0">
                  <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-emerald-600' : 'bg-slate-300 group-hover:bg-emerald-400'}`} />
                </span>
              )}

              {/* 名稱與層級標籤 */}
              <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5 min-w-0">
                <span
                  className={`text-[13.5px] leading-snug truncate max-w-full ${
                    isItalic ? 'italic' : ''
                  } ${
                    isSelected
                      ? 'font-bold text-emerald-950'
                      : node.rank === 'species'
                        ? 'font-medium text-slate-800'
                        : 'font-semibold text-slate-800'
                  }`}
                >
                  {node.nameEng}
                </span>

                {node.nameChi && (
                  <span className={`text-[13px] leading-snug ${isSelected ? 'font-semibold text-emerald-900' : 'text-slate-600'}`}>
                    {node.nameChi}
                  </span>
                )}

                {language === 'en' && node.rank === 'species' && node.commonNameEng && (
                  <span className="text-[12px] text-slate-500">
                    {node.commonNameEng}
                  </span>
                )}

                <span className="text-[10.5px] font-medium text-slate-400 shrink-0">
                  {rankLabel}
                </span>
              </div>
            </div>

            {/* 右側數量或物種狀態徽章 */}
            <div className="flex items-center gap-1.5 shrink-0 pl-2">
              {node.rank === 'species' ? (
                <>
                  {iucnBadge && (
                    <span className={`px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider border ${iucnBadge.styles}`}>
                      {iucnBadge.label.en}
                    </span>
                  )}
                  {node.rarityNote && (
                    <span className="px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-rose-50 text-rose-600 border border-rose-100">
                      {language === 'zh' ? '珍稀' : 'Rare'}
                    </span>
                  )}
                  {node.taxaId && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        addSpecies(node.taxaId!);
                      }}
                      title={language === 'zh' ? '開啟物種詳細檔案' : 'Open species profile'}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-md text-emerald-600 hover:bg-emerald-100/70 transition-all"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}
                </>
              ) : (
                <span className={`text-xs font-semibold tabular-nums ${isSelected ? 'text-emerald-800' : 'text-slate-400'}`}>
                  {node.speciesCount.toLocaleString()}
                </span>
              )}
            </div>
          </div>

          {/* 子節點與縮排導線（平滑展開／收合過渡動畫） */}
          <AnimatePresence initial={false}>
            {hasChildren && isExpanded && (
              <motion.div
                role="group"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <div className="ml-[15px] pl-2.5 pt-0.5 pb-0.5 border-l border-slate-200/75 space-y-0.5">
                  {renderTreeNodes(node.children, depth + 1)}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      );
    });
  };

  if (isLoading || loadedTaxaType !== taxaType) {
    return (
      <div className="bg-white rounded-[1.25rem] border border-slate-100 shadow-xl shadow-slate-200/40 flex flex-col items-center justify-center py-36">
        <Loader2 className="w-10 h-10 text-emerald-500 animate-spin mb-4" />
        <p className="text-slate-400 font-black uppercase tracking-widest text-[10px]">
          {language === 'zh' ? '建構分類樹中...' : 'Building Taxonomic Tree...'}
        </p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="bg-white rounded-[1.25rem] border border-slate-100 shadow-xl p-16 text-center">
        <p className="text-rose-500 font-bold text-sm">{loadError}</p>
      </div>
    );
  }

  if (builtTree.totalSpecies === 0) {
    return (
      <div className="bg-white rounded-[1.25rem] border border-slate-100 shadow-xl flex flex-col items-center justify-center py-28 text-center px-6">
        <FilterX className="w-14 h-14 text-slate-200 mb-5" />
        <h3 className="text-lg font-black text-slate-800">
          {language === 'zh' ? '找不到符合條件的分類節點' : 'No Matching Taxa Found'}
        </h3>
        <p className="text-slate-400 text-sm mt-1.5">
          {language === 'zh' ? '請嘗試調整左側篩選條件或搜尋關鍵字' : 'Try adjusting the sidebar filter options or search query'}
        </p>
      </div>
    );
  }

  const selectedRankMeta = RANK_META[selectedNode.rank];
  const isSelectedItalic = selectedNode.rank === 'genus' || selectedNode.rank === 'species';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.45fr)_minmax(320px,1fr)] gap-5 items-start">
      {/* 左欄：互動式分類樹 */}
      <section className="bg-white rounded-[1.25rem] border border-slate-100 shadow-lg shadow-slate-200/40 overflow-hidden [backface-visibility:hidden]">
        {/* 樹頂部微工具列 */}
        <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={treeSearch}
              onChange={(e) => setTreeSearch(e.target.value)}
              placeholder={language === 'zh' ? '在分類樹中快速搜尋科、屬、種...' : 'Quick filter nodes in tree...'}
              className="w-full pl-8 pr-8 py-1.5 text-xs font-medium bg-white border border-slate-200/80 rounded-xl text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 transition-all"
            />
            {treeSearch && (
              <button
                type="button"
                onClick={() => setTreeSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleExpandAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold text-slate-600 bg-white border border-slate-200/80 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200/90 active:scale-[0.97] active:bg-emerald-100/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30 transition-all duration-150 shadow-2xs cursor-pointer"
              title={language === 'zh' ? '展開分支' : 'Expand branches'}
            >
              <ChevronsUpDown className="w-3.5 h-3.5" />
              <span>{language === 'zh' ? '展開' : 'Expand'}</span>
            </button>
            <button
              type="button"
              onClick={handleCollapseAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold text-slate-600 bg-white border border-slate-200/80 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200/90 active:scale-[0.97] active:bg-emerald-100/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30 transition-all duration-150 shadow-2xs cursor-pointer"
              title={language === 'zh' ? '全部收合' : 'Collapse all'}
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>{language === 'zh' ? '收合' : 'Collapse'}</span>
            </button>
          </div>
        </div>

        {/* 樹狀節點內容區 */}
        <div
          role="tree"
          aria-label="Taxonomic Tree"
          className="px-3 py-3 max-h-[calc(100vh-270px)] min-h-[420px] overflow-y-auto custom-scrollbar space-y-0.5"
        >
          {filteredRoot.children.length > 0 ? (
            renderTreeNodes(filteredRoot.children, 0)
          ) : (
            <div className="py-20 text-center">
              <p className="text-sm font-bold text-slate-400">
                {language === 'zh' ? `找不到符合「${treeSearch}」的節點` : `No nodes matching "${treeSearch}"`}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* 右欄：選中節點檢視器與下屬層級統計 */}
      <aside className="bg-white rounded-[1.25rem] border border-slate-100 shadow-lg shadow-slate-200/40 p-5 xl:sticky xl:top-28 [backface-visibility:hidden]">
        {/* 麵包屑路徑（僅屬/種學名斜體，中文名與俗名保持正常字體） */}
        <nav aria-label="Taxonomic Breadcrumb" className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-400 mb-4">
          {ancestors.map((anc, idx) => {
            const isLast = idx === ancestors.length - 1;
            const isAncItalic = anc.rank === 'genus' || anc.rank === 'species';
            const content = (
              <>
                <span className={isAncItalic ? 'italic' : ''}>{anc.nameEng}</span>
                {anc.nameChi && language === 'zh' && (
                  <span className="not-italic ml-1">{anc.nameChi}</span>
                )}
              </>
            );
            return (
              <React.Fragment key={anc.id}>
                {idx > 0 && <span className="text-slate-300 select-none">/</span>}
                {isLast ? (
                  <span className="font-bold text-slate-800">
                    {content}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleJumpToAncestor(anc)}
                    className="hover:text-emerald-700 transition-colors text-left cursor-pointer"
                  >
                    {content}
                  </button>
                )}
              </React.Fragment>
            );
          })}
        </nav>

        {/* 當前選中分類標題區 */}
        <div className={selectedNode.rank === 'species' ? 'mb-3.5' : 'pb-4 border-b border-slate-100'}>
          <div className="min-w-0">
            <div className="text-[11px] font-bold tracking-[0.12em] uppercase text-slate-400 mb-1">
              {language === 'zh'
                ? `${selectedRankMeta.zh} · ${selectedRankMeta.shortEn}`
                : selectedRankMeta.shortEn}
            </div>

            <h2 className="text-xl sm:text-2xl leading-tight text-slate-900 tracking-tight flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className={`font-serif font-semibold ${isSelectedItalic ? 'italic' : ''}`}>
                {selectedNode.nameEng}
              </span>
              {selectedNode.nameChi && (
                <span className="text-base sm:text-lg font-bold text-slate-700 not-italic">
                  {selectedNode.nameChi}
                </span>
              )}
            </h2>

            {selectedNode.rank === 'species' && selectedNode.commonNameEng && (
              <p className="text-xs text-slate-500 mt-1 font-medium not-italic">
                {selectedNode.commonNameEng}
              </p>
            )}

            {selectedNode.rank !== 'species' && (
              <p className="text-xs font-semibold text-slate-500 mt-1.5">
                {`${selectedNode.speciesCount.toLocaleString()} ${language === 'zh' ? '個物種' : 'species'}`}
              </p>
            )}
          </div>

          {/* 分類層級快捷互動按鈕 */}
          {selectedNode.rank !== 'species' && (
            <div className="flex flex-wrap items-center gap-2 mt-3.5">
              {selectedNode.filterLevel && onTaxonomyClick && (
                <button
                  type="button"
                  onClick={() => onTaxonomyClick(selectedNode.filterLevel!, selectedNode.nameEng)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200/70 text-xs font-bold transition-all cursor-pointer"
                >
                  <Filter className="w-3.5 h-3.5" />
                  <span>{language === 'zh' ? '套用至側邊欄篩選' : 'Filter in Sidebar'}</span>
                </button>
              )}
              {selectedNode.depth > 0 && (
                <button
                  type="button"
                  onClick={() => handleJumpToAncestor(builtTree.root)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200/70 text-xs font-bold transition-all cursor-pointer"
                >
                  <Network className="w-3.5 h-3.5" />
                  <span>{language === 'zh' ? '檢視整體統計' : 'Root Overview'}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* 物種專屬資訊卡片（不重複標題/分類）或 分類節點下屬層級統計網格 */}
        {selectedNode.rank === 'species' ? (
          <div>
            {isDetailLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-6 h-6 text-emerald-500 animate-spin" />
              </div>
            ) : speciesDetail ? (
              <TreeSpeciesInfoCard
                species={speciesDetail}
                taxaType={taxaType}
                onOpenProfile={selectedNode.taxaId ? () => addSpecies(selectedNode.taxaId!) : undefined}
                onTaxonomyClick={onTaxonomyClick}
              />
            ) : null}
          </div>
        ) : (
          <div className="pt-4">
            <div className="text-[11px] font-bold tracking-[0.12em] uppercase text-slate-400 mb-2.5">
              {language === 'zh' ? '下屬分類層級' : 'RANKS BELOW'}
            </div>

            {ranksBelow.length > 0 ? (
              <div className="grid grid-cols-2 gap-2">
                {ranksBelow.map((stat) => {
                  const isSpeciesCard = stat.rank === 'species';
                  const barWidth = Math.max(8, Math.round(stat.ratio * 100));

                  return (
                    <div
                      key={stat.rank}
                      className={`rounded-xl border px-3 py-2.5 transition-colors ${
                        isSpeciesCard
                          ? 'bg-emerald-50/75 border-emerald-200/80'
                          : 'bg-slate-50/70 border-slate-100'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className={`text-lg font-bold tabular-nums leading-none ${isSpeciesCard ? 'text-emerald-950' : 'text-slate-800'}`}>
                          {stat.count.toLocaleString()}
                        </span>
                        <span className={`text-[11px] font-semibold truncate ${isSpeciesCard ? 'text-emerald-900' : 'text-slate-600'}`}>
                          {language === 'zh' ? `${stat.labelZh} ` : ''}
                          <span className="text-[9.5px] font-bold tracking-wider uppercase text-slate-400">
                            {stat.labelEn}
                          </span>
                        </span>
                      </div>

                      {/* 進度條 */}
                      <div className="h-1 w-full bg-slate-200/70 rounded-full overflow-hidden mt-2">
                        <div
                          className="h-full bg-emerald-700/80 rounded-full transition-all duration-300"
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                {language === 'zh' ? '此節點沒有下屬層級' : 'No ranks below this node'}
              </p>
            )}

            {/* 當選中節點直接包含物種（例如屬 Genus）時，提供快速物種入口 */}
            {selectedNode.rank === 'genus' && selectedNode.children.length > 0 && (
              <div className="mt-4 pt-3.5 border-t border-slate-100">
                <div className="text-[11px] font-bold tracking-[0.12em] uppercase text-slate-400 mb-2">
                  {language === 'zh' ? '屬下物種' : 'SPECIES IN GENUS'}
                </div>
                <div className="space-y-0.5 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                  {selectedNode.children.slice(0, 20).map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => setSelectedNodeId(sp.id)}
                      onDoubleClick={() => sp.taxaId && addSpecies(sp.taxaId)}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left hover:bg-emerald-50/70 transition-colors group cursor-pointer"
                    >
                      <div className="min-w-0 truncate">
                        <span className="text-xs italic font-semibold text-slate-800 group-hover:text-emerald-800">
                          {sp.nameEng}
                        </span>
                        {sp.nameChi && (
                          <span className="text-xs text-slate-500 ml-1.5 not-italic">
                            {sp.nameChi}
                          </span>
                        )}
                      </div>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-emerald-600 shrink-0" />
                    </button>
                  ))}
                  {selectedNode.children.length > 20 && (
                    <p className="text-[11px] text-slate-400 text-center pt-1">
                      {language === 'zh'
                        ? `左側樹中還有其餘 ${selectedNode.children.length - 20} 個物種`
                        : `+${selectedNode.children.length - 20} more species in tree`}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
