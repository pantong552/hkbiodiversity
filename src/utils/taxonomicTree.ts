import type { FacetTaxaType, FaunaFungiFacetRow, PlantFacetRow } from './speciesFacets';

export type TaxonomicRank =
  | 'kingdom'
  | 'group'
  | 'phylum'
  | 'class'
  | 'order'
  | 'family'
  | 'genus'
  | 'species';

export interface TaxonomicTreeNode {
  id: string;
  rank: TaxonomicRank;
  nameEng: string;
  nameChi: string;
  /** 對應 SidebarFilter / handleTaxonomyClick 使用的篩選欄位鍵名 */
  filterLevel?: string;
  /** 該節點底下所含物種總數 */
  speciesCount: number;
  /** 直接子節點列表 */
  children: TaxonomicTreeNode[];
  depth: number;
  parentId: string | null;
  // 物種葉節點專屬屬性
  taxaId?: string;
  commonNameEng?: string;
  commonNameChi?: string;
  iucn?: string;
  nativeStatus?: string;
  rarityNote?: string;
}

export interface RankBelowStat {
  rank: TaxonomicRank;
  labelZh: string;
  labelEn: string;
  count: number;
  /** 佔整棵樹該層級總數的比例 (0 ~ 1) */
  ratio: number;
}

export interface BuiltTaxonomicTree {
  root: TaxonomicTreeNode;
  nodeMap: Map<string, TaxonomicTreeNode>;
  /** 整棵樹各層級的節點總數（用於計算右側統計卡片的進度條比例） */
  totalRankCounts: Partial<Record<TaxonomicRank, number>>;
  totalSpecies: number;
}

export const RANK_META: Record<TaxonomicRank, { zh: string; en: string; shortEn: string }> = {
  kingdom: { zh: '界', en: 'Kingdom', shortEn: 'KINGDOM' },
  group: { zh: '類群', en: 'Group', shortEn: 'GROUP' },
  phylum: { zh: '門', en: 'Phylum', shortEn: 'PHYLUM' },
  class: { zh: '綱', en: 'Class', shortEn: 'CLASS' },
  order: { zh: '目', en: 'Order', shortEn: 'ORDER' },
  family: { zh: '科', en: 'Family', shortEn: 'FAMILY' },
  genus: { zh: '屬', en: 'Genus', shortEn: 'GENUS' },
  species: { zh: '種', en: 'Species', shortEn: 'SPECIES' },
};

const RANK_ORDER: TaxonomicRank[] = [
  'kingdom',
  'group',
  'phylum',
  'class',
  'order',
  'family',
  'genus',
  'species',
];

const ROOT_CONFIG: Record<FacetTaxaType, { nameEng: string; nameChi: string; rank: TaxonomicRank }> = {
  fauna: { nameEng: 'Animalia', nameChi: '動物界', rank: 'kingdom' },
  flora: { nameEng: 'Plantae', nameChi: '植物界', rank: 'kingdom' },
  fungi: { nameEng: 'Fungi', nameChi: '真菌界', rank: 'kingdom' },
  algae: { nameEng: 'Algae', nameChi: '藻類', rank: 'group' },
};

export type TaxonomyChiResolver = (rank: string, taxaType: string, nameEng: string) => string;

interface InternalNode {
  id: string;
  rank: TaxonomicRank;
  nameEng: string;
  nameChi: string;
  filterLevel?: string;
  speciesCount: number;
  childrenMap: Map<string, InternalNode>;
  depth: number;
  parentId: string | null;
  taxaId?: string;
  commonNameEng?: string;
  commonNameChi?: string;
  iucn?: string;
  nativeStatus?: string;
  rarityNote?: string;
}

function cleanText(value: string | null | undefined): string {
  if (!value || typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === 'unknown') return '';
  return trimmed;
}

function resolveChiName(
  resolver: TaxonomyChiResolver,
  rankKey: string,
  taxaType: FacetTaxaType,
  nameEng: string,
): string {
  const chi = resolver(rankKey, taxaType, nameEng);
  if (!chi || chi === nameEng || chi.includes('\ufffd')) return '';
  return chi;
}

function getOrCreateChild(
  parent: InternalNode,
  rank: TaxonomicRank,
  nameEng: string,
  nameChi: string,
  filterLevel?: string,
): InternalNode {
  const key = `${rank}:${nameEng.toLowerCase()}`;
  let existing = parent.childrenMap.get(key);
  if (!existing) {
    existing = {
      id: `${parent.id}/${rank}:${nameEng}`,
      rank,
      nameEng,
      nameChi,
      filterLevel,
      speciesCount: 0,
      childrenMap: new Map(),
      depth: parent.depth + 1,
      parentId: parent.id,
    };
    parent.childrenMap.set(key, existing);
  }
  return existing;
}

function finalizeTree(
  internal: InternalNode,
  nodeMap: Map<string, TaxonomicTreeNode>,
  totalRankCounts: Partial<Record<TaxonomicRank, number>>,
): TaxonomicTreeNode {
  const children: TaxonomicTreeNode[] = [];
  for (const child of internal.childrenMap.values()) {
    children.push(finalizeTree(child, nodeMap, totalRankCounts));
  }

  // 物種葉節點依學名字母排序；分類節點依物種數由多至少排序（同數則依學名字母排序）
  children.sort((a, b) => {
    if (a.rank === 'species' && b.rank === 'species') {
      return a.nameEng.localeCompare(b.nameEng, 'en', { sensitivity: 'base' });
    }
    return b.speciesCount - a.speciesCount || a.nameEng.localeCompare(b.nameEng, 'en', { sensitivity: 'base' });
  });

  const node: TaxonomicTreeNode = {
    id: internal.id,
    rank: internal.rank,
    nameEng: internal.nameEng,
    nameChi: internal.nameChi,
    filterLevel: internal.filterLevel,
    speciesCount: internal.speciesCount,
    children,
    depth: internal.depth,
    parentId: internal.parentId,
    taxaId: internal.taxaId,
    commonNameEng: internal.commonNameEng,
    commonNameChi: internal.commonNameChi,
    iucn: internal.iucn,
    nativeStatus: internal.nativeStatus,
    rarityNote: internal.rarityNote,
  };

  nodeMap.set(node.id, node);
  if (node.depth > 0) {
    totalRankCounts[node.rank] = (totalRankCounts[node.rank] ?? 0) + 1;
  }

  return node;
}

/**
 * 將篩選後的動物、真菌、藻類或植物索引列建構為互動式分類樹
 */
export function buildTaxonomicTree(
  taxaType: FacetTaxaType,
  rows: (FaunaFungiFacetRow | PlantFacetRow)[],
  getTaxonomyChi: TaxonomyChiResolver,
): BuiltTaxonomicTree {
  const rootCfg = ROOT_CONFIG[taxaType];
  const rootInternal: InternalNode = {
    id: `root:${taxaType}`,
    rank: rootCfg.rank,
    nameEng: rootCfg.nameEng,
    nameChi: rootCfg.nameChi,
    speciesCount: 0,
    childrenMap: new Map(),
    depth: 0,
    parentId: null,
  };

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const sciName = cleanText(row.scientific_name);
    if (!sciName) continue;

    rootInternal.speciesCount += 1;
    let current = rootInternal;

    if (taxaType === 'flora') {
      const plantRow = row as PlantFacetRow;
      const steps: Array<{
        rank: TaxonomicRank;
        taxonomyKey: string;
        filterLevel: string;
        value: string;
      }> = [
        { rank: 'group', taxonomyKey: 'category', filterLevel: 'categories', value: cleanText(plantRow.category_eng) },
        { rank: 'family', taxonomyKey: 'family', filterLevel: 'families', value: cleanText(plantRow.family_eng) },
        { rank: 'genus', taxonomyKey: 'genus', filterLevel: 'genuses', value: cleanText(plantRow.genus_eng) },
      ];

      for (const step of steps) {
        if (!step.value) continue;
        const chi = resolveChiName(getTaxonomyChi, step.taxonomyKey, 'flora', step.value);
        current = getOrCreateChild(current, step.rank, step.value, chi, step.filterLevel);
        current.speciesCount += 1;
      }

      const leafKey = `species:${plantRow.taxa_id || sciName.toLowerCase()}:${i}`;
      const leafId = `${current.id}/species:${plantRow.taxa_id || `${sciName}_${i}`}`;
      const rarityNote = cleanText(plantRow.hk_rare_precious_note);
      current.childrenMap.set(leafKey, {
        id: leafId,
        rank: 'species',
        nameEng: sciName,
        nameChi: cleanText(plantRow.common_name_chi),
        speciesCount: 1,
        childrenMap: new Map(),
        depth: current.depth + 1,
        parentId: current.id,
        taxaId: cleanText(plantRow.taxa_id) || undefined,
        commonNameEng: cleanText(plantRow.common_name_eng) || undefined,
        commonNameChi: cleanText(plantRow.common_name_chi) || undefined,
        nativeStatus: cleanText(plantRow.origin) || undefined,
        rarityNote: rarityNote && rarityNote !== 'No' ? rarityNote : undefined,
      });
    } else {
      const faunaRow = row as FaunaFungiFacetRow;
      const steps: Array<{
        rank: TaxonomicRank;
        taxonomyKey: string;
        filterLevel: string;
        value: string;
      }> = [
        { rank: 'phylum', taxonomyKey: 'phylum', filterLevel: 'phylum_eng', value: cleanText(faunaRow.phylum_eng) },
        { rank: 'class', taxonomyKey: 'class', filterLevel: 'class_eng', value: cleanText(faunaRow.class_eng) },
        { rank: 'order', taxonomyKey: 'order', filterLevel: 'order_eng', value: cleanText(faunaRow.order_eng) },
        { rank: 'family', taxonomyKey: 'family', filterLevel: 'family_eng', value: cleanText(faunaRow.family_eng) },
        { rank: 'genus', taxonomyKey: 'genus', filterLevel: 'genus_eng', value: cleanText(faunaRow.genus_eng) },
      ];

      for (const step of steps) {
        if (!step.value) continue;
        const chi = resolveChiName(getTaxonomyChi, step.taxonomyKey, taxaType, step.value);
        current = getOrCreateChild(current, step.rank, step.value, chi, step.filterLevel);
        current.speciesCount += 1;
      }

      const leafKey = `species:${faunaRow.taxa_id || sciName.toLowerCase()}:${i}`;
      const leafId = `${current.id}/species:${faunaRow.taxa_id || `${sciName}_${i}`}`;
      current.childrenMap.set(leafKey, {
        id: leafId,
        rank: 'species',
        nameEng: sciName,
        nameChi: cleanText(faunaRow.common_name_chi),
        speciesCount: 1,
        childrenMap: new Map(),
        depth: current.depth + 1,
        parentId: current.id,
        taxaId: cleanText(faunaRow.taxa_id) || undefined,
        commonNameEng: cleanText(faunaRow.common_name_eng) || undefined,
        commonNameChi: cleanText(faunaRow.common_name_chi) || undefined,
        iucn: cleanText(faunaRow.iucn) || undefined,
        nativeStatus: cleanText(faunaRow.native_status) || undefined,
      });
    }
  }

  const nodeMap = new Map<string, TaxonomicTreeNode>();
  const totalRankCounts: Partial<Record<TaxonomicRank, number>> = {};
  const root = finalizeTree(rootInternal, nodeMap, totalRankCounts);

  return {
    root,
    nodeMap,
    totalRankCounts,
    totalSpecies: root.speciesCount,
  };
}

/**
 * 取得從根節點到目標節點的完整麵包屑路徑
 */
export function getNodeAncestors(
  nodeId: string,
  nodeMap: Map<string, TaxonomicTreeNode>,
): TaxonomicTreeNode[] {
  const path: TaxonomicTreeNode[] = [];
  let current = nodeMap.get(nodeId);
  while (current) {
    path.unshift(current);
    current = current.parentId ? nodeMap.get(current.parentId) : undefined;
  }
  return path;
}

/**
 * 計算整個生物區系（未經篩選）各分類層級的節點總數，作為右側下屬層級進度條的分母
 */
export function computeDatasetRankTotals(
  taxaType: FacetTaxaType,
  rows: (FaunaFungiFacetRow | PlantFacetRow)[],
): Partial<Record<TaxonomicRank, number>> {
  const rankKeys: Record<Exclude<TaxonomicRank, 'kingdom' | 'species'>, Set<string>> = {
    group: new Set(),
    phylum: new Set(),
    class: new Set(),
    order: new Set(),
    family: new Set(),
    genus: new Set(),
  };
  let totalSpecies = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const sciName = cleanText(row.scientific_name);
    if (!sciName) continue;
    totalSpecies += 1;

    let pathPrefix = `root:${taxaType}`;
    if (taxaType === 'flora') {
      const plantRow = row as PlantFacetRow;
      const steps: Array<[Exclude<TaxonomicRank, 'kingdom' | 'species'>, string]> = [
        ['group', cleanText(plantRow.category_eng)],
        ['family', cleanText(plantRow.family_eng)],
        ['genus', cleanText(plantRow.genus_eng)],
      ];
      for (const [rank, val] of steps) {
        if (!val) continue;
        pathPrefix = `${pathPrefix}/${rank}:${val.toLowerCase()}`;
        rankKeys[rank].add(pathPrefix);
      }
    } else {
      const faunaRow = row as FaunaFungiFacetRow;
      const steps: Array<[Exclude<TaxonomicRank, 'kingdom' | 'species'>, string]> = [
        ['phylum', cleanText(faunaRow.phylum_eng)],
        ['class', cleanText(faunaRow.class_eng)],
        ['order', cleanText(faunaRow.order_eng)],
        ['family', cleanText(faunaRow.family_eng)],
        ['genus', cleanText(faunaRow.genus_eng)],
      ];
      for (const [rank, val] of steps) {
        if (!val) continue;
        pathPrefix = `${pathPrefix}/${rank}:${val.toLowerCase()}`;
        rankKeys[rank].add(pathPrefix);
      }
    }
  }

  const totals: Partial<Record<TaxonomicRank, number>> = {};
  (Object.keys(rankKeys) as Array<Exclude<TaxonomicRank, 'kingdom' | 'species'>>).forEach((rank) => {
    if (rankKeys[rank].size > 0) {
      totals[rank] = rankKeys[rank].size;
    }
  });
  if (totalSpecies > 0) {
    totals.species = totalSpecies;
  }

  return totals;
}

/**
 * 計算指定節點底下所有下屬分類層級的統計資料（對應右側下屬分類卡片）
 */
export function computeRanksBelow(
  node: TaxonomicTreeNode,
  totalRankCounts: Partial<Record<TaxonomicRank, number>>,
): RankBelowStat[] {
  const counts: Partial<Record<TaxonomicRank, number>> = {};

  const walk = (curr: TaxonomicTreeNode) => {
    for (const child of curr.children) {
      counts[child.rank] = (counts[child.rank] ?? 0) + 1;
      if (child.children.length > 0) {
        walk(child);
      }
    }
  };
  walk(node);

  const stats: RankBelowStat[] = [];
  for (const rank of RANK_ORDER) {
    const count = counts[rank];
    if (!count || count <= 0) continue;
    const totalForRank = totalRankCounts[rank] ?? count;
    const ratio = totalForRank > 0 ? Math.min(1, count / totalForRank) : 0;
    const meta = RANK_META[rank];
    stats.push({
      rank,
      labelZh: meta.zh,
      labelEn: meta.shortEn,
      count,
      ratio,
    });
  }

  return stats;
}

/**
 * 依據樹內快速搜尋字串過濾樹節點，回傳過濾後的子樹與需要自動展開的節點 ID 集合
 */
export function filterTreeByQuery(
  root: TaxonomicTreeNode,
  rawQuery: string,
): { filteredRoot: TaxonomicTreeNode; autoExpandedIds: Set<string>; matchedIds: Set<string> } {
  const query = rawQuery.trim().toLowerCase();
  const autoExpandedIds = new Set<string>();
  const matchedIds = new Set<string>();

  if (!query) {
    return { filteredRoot: root, autoExpandedIds, matchedIds };
  }

  const matchesNode = (node: TaxonomicTreeNode): boolean => {
    return (
      node.nameEng.toLowerCase().includes(query)
      || node.nameChi.toLowerCase().includes(query)
      || (node.commonNameEng?.toLowerCase().includes(query) ?? false)
    );
  };

  const dfs = (node: TaxonomicTreeNode): TaxonomicTreeNode | null => {
    const selfMatched = node.depth > 0 && matchesNode(node);
    if (selfMatched) {
      matchedIds.add(node.id);
      return node;
    }

    const keptChildren: TaxonomicTreeNode[] = [];
    for (const child of node.children) {
      const filteredChild = dfs(child);
      if (filteredChild) {
        keptChildren.push(filteredChild);
      }
    }

    if (keptChildren.length > 0 || node.depth === 0) {
      if (keptChildren.length > 0) {
        autoExpandedIds.add(node.id);
      }
      return {
        ...node,
        children: keptChildren,
      };
    }

    return null;
  };

  const filteredRoot = dfs(root) ?? { ...root, children: [] };
  return { filteredRoot, autoExpandedIds, matchedIds };
}

/**
 * 計算預設應展開的節點（例如單一分支自動展開，或總物種數較少時展開至科/屬）
 */
export function computeInitialExpandedIds(root: TaxonomicTreeNode): Set<string> {
  const expanded = new Set<string>([root.id]);

  // 若篩選後物種數 <= 30，自動展開所有非葉節點，讓使用者一眼看到樹狀結果
  if (root.speciesCount > 0 && root.speciesCount <= 30) {
    const expandAll = (node: TaxonomicTreeNode) => {
      if (node.children.length > 0) {
        expanded.add(node.id);
        for (const child of node.children) {
          expandAll(child);
        }
      }
    };
    expandAll(root);
    return expanded;
  }

  // 否則沿著單一子節點鏈自動向下展開（例如篩選了某個目或某個科時直接展開其下層）
  let cursor = root;
  while (cursor.children.length === 1 && cursor.children[0].rank !== 'species') {
    const onlyChild = cursor.children[0];
    expanded.add(onlyChild.id);
    cursor = onlyChild;
  }

  return expanded;
}
