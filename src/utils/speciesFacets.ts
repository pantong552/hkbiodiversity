import type { TaxonomyLevel } from '@/types/species';
import type { PlantFilterState } from '@/types/plants';

export type FacetTaxaType = 'fauna' | 'flora' | 'fungi' | 'algae';

export interface FacetOption {
  name: string;
  display: string;
  count: number;
  searchAliases?: string[];
}

export interface FaunaFungiFacetRow {
  taxa_id?: string | null;
  phylum_eng: string | null;
  class_eng: string | null;
  order_eng: string | null;
  family_eng: string | null;
  genus_eng: string | null;
  informal_group_eng: string | null;
  taxa_group?: string | null;
  iucn: string | null;
  native_status?: string | null;
  cap170?: string | null;
  cap586?: string | null;
  scientific_name: string | null;
  common_name_chi: string | null;
  common_name_eng: string | null;
  alias_scientific_name?: string | null;
  alias_common_name_chi?: string | null;
  alias_common_name_eng?: string | null;
}

export interface PlantFacetRow {
  taxa_id?: string | null;
  category_eng: string | null;
  family_eng: string | null;
  genus_eng: string | null;
  origin: string | null;
  is_cap96: string | boolean | null;
  is_cap586: string | boolean | null;
  hk_rare_precious_note: string | null;
  china_red_data_book_note: string | null;
  flowering_months: number[] | null;
  fruiting_months: number[] | null;
  scientific_name: string | null;
  common_name_chi: string | null;
  common_name_eng: string | null;
  alias_scientific_name?: string | null;
  alias_common_name_chi?: string | null;
  alias_common_name_eng?: string | null;
}

export interface FaunaFungiFacetFilterInput {
  taxonomy: Record<TaxonomyLevel, string[]>;
  majorGroup?: string[];
  scientificNames?: string[];
  commonNamesChi?: string[];
  commonNamesEng?: string[];
  iucn: string[];
  isCap170?: boolean | null;
  isCap586?: boolean | null;
}

export interface FaunaFungiFacetResult {
  taxonomy: Record<TaxonomyLevel, { name: string; count: number }[]>;
  majorGroup: { name: string; count: number }[];
  iucn: Record<string, number>;
  scientificNames: FacetOption[];
  commonNamesChi: FacetOption[];
  commonNamesEng: FacetOption[];
}

export interface PlantFacetResult {
  categories: { name: string; count: number }[];
  families: { name: string; count: number }[];
  genuses: { name: string; count: number }[];
  scientificNames: FacetOption[];
  commonNamesChi: FacetOption[];
  commonNamesEng: FacetOption[];
}

const TAXONOMY_LEVELS: TaxonomyLevel[] = [
  'phylum_eng',
  'class_eng',
  'order_eng',
  'family_eng',
  'genus_eng',
  'informal_group_eng',
];

// 將以逗號、頓號、分號、斜線或換行分隔的別名字串拆分為陣列
export function splitAliasNames(raw: string | null | undefined): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const seen = new Set<string>();
  const aliases: string[] = [];
  for (const part of raw.split(/[,，、;；/\\\r\n]+/)) {
    const cleaned = part.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      aliases.push(cleaned);
    }
  }
  return aliases;
}

function normalizeValue(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

function matchesSearchQuery(
  row: {
    scientific_name: string | null;
    common_name_chi: string | null;
    common_name_eng: string | null;
    alias_scientific_name?: string | null;
    alias_common_name_chi?: string | null;
    alias_common_name_eng?: string | null;
  },
  normalizedSearch: string,
): boolean {
  if (!normalizedSearch) return true;
  return (
    normalizeValue(row.scientific_name).toLowerCase().includes(normalizedSearch)
    || normalizeValue(row.common_name_chi).toLowerCase().includes(normalizedSearch)
    || normalizeValue(row.common_name_eng).toLowerCase().includes(normalizedSearch)
    || normalizeValue(row.alias_scientific_name).toLowerCase().includes(normalizedSearch)
    || normalizeValue(row.alias_common_name_chi).toLowerCase().includes(normalizedSearch)
    || normalizeValue(row.alias_common_name_eng).toLowerCase().includes(normalizedSearch)
  );
}

function buildNameOptions(
  rows: Array<{
    value: string;
    aliasesRaw?: string | null;
  }>,
  selectedValues: string[],
  locale: 'zh' | 'en',
): FacetOption[] {
  const counts = new Map<string, { count: number; aliases: Set<string> }>();

  for (const row of rows) {
    const name = normalizeValue(row.value);
    if (!name) continue;
    let entry = counts.get(name);
    if (!entry) {
      entry = { count: 0, aliases: new Set<string>() };
      counts.set(name, entry);
    }
    entry.count += 1;
    for (const alias of splitAliasNames(row.aliasesRaw)) {
      if (alias.toLowerCase() !== name.toLowerCase()) {
        entry.aliases.add(alias);
      }
    }
  }

  for (const sel of selectedValues) {
    if (!counts.has(sel)) {
      counts.set(sel, { count: 0, aliases: new Set<string>() });
    }
  }

  const sortLocale = locale === 'zh' ? 'zh-Hant' : 'en';
  return Array.from(counts.entries())
    .map(([name, { count, aliases }]) => ({
      name,
      display: name,
      count,
      searchAliases: aliases.size > 0 ? Array.from(aliases) : undefined,
    }))
    .sort((a, b) => (
      b.count - a.count
      || a.name.localeCompare(b.name, sortLocale, { sensitivity: 'base' })
    ));
}

function buildCountList(
  counts: Map<string, number>,
  selectedValues: string[],
): { name: string; count: number }[] {
  for (const sel of selectedValues) {
    if (!counts.has(sel)) {
      counts.set(sel, 0);
    }
  }
  return Array.from(counts.entries())
    .filter(([name]) => name && name !== 'Unknown')
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

// 計算動物或真菌的跨維度篩選選項與數量（每個維度自動排除自身條件）
export function computeFaunaFungiFacets(
  rows: FaunaFungiFacetRow[],
  selected: FaunaFungiFacetFilterInput,
  searchQuery: string,
  isFungi: boolean,
): FaunaFungiFacetResult {
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const majorGroupSet = new Set(selected.majorGroup ?? []);
  const iucnSet = new Set(selected.iucn ?? []);
  const sciSet = new Set(selected.scientificNames ?? []);
  const chiSet = new Set(selected.commonNamesChi ?? []);
  const engSet = new Set(selected.commonNamesEng ?? []);
  const taxonomySets: Record<TaxonomyLevel, Set<string>> = {
    phylum_eng: new Set(selected.taxonomy.phylum_eng ?? []),
    class_eng: new Set(selected.taxonomy.class_eng ?? []),
    order_eng: new Set(selected.taxonomy.order_eng ?? []),
    family_eng: new Set(selected.taxonomy.family_eng ?? []),
    genus_eng: new Set(selected.taxonomy.genus_eng ?? []),
    informal_group_eng: new Set(selected.taxonomy.informal_group_eng ?? []),
  };

  type DimensionKey =
    | TaxonomyLevel
    | 'majorGroup'
    | 'iucn'
    | 'scientificNames'
    | 'commonNamesChi'
    | 'commonNamesEng';

  const matchesAllExcept = (row: FaunaFungiFacetRow, exclude: DimensionKey): boolean => {
    if (!matchesSearchQuery(row, normalizedSearch)) return false;

    if (!isFungi) {
      if (selected.isCap170 === true && row.cap170 !== 'Y') return false;
      if (selected.isCap586 === true && row.cap586 !== 'Y') return false;
      if (exclude !== 'majorGroup' && majorGroupSet.size > 0 && !majorGroupSet.has(normalizeValue(row.taxa_group))) {
        return false;
      }
    }

    if (exclude !== 'iucn' && iucnSet.size > 0 && !iucnSet.has(normalizeValue(row.iucn))) {
      return false;
    }

    for (const level of TAXONOMY_LEVELS) {
      if (exclude === level) continue;
      const set = taxonomySets[level];
      if (set.size > 0 && !set.has(normalizeValue(row[level]))) {
        return false;
      }
    }

    if (exclude !== 'scientificNames' && sciSet.size > 0 && !sciSet.has(normalizeValue(row.scientific_name))) {
      return false;
    }
    if (exclude !== 'commonNamesChi' && chiSet.size > 0 && !chiSet.has(normalizeValue(row.common_name_chi))) {
      return false;
    }
    if (exclude !== 'commonNamesEng' && engSet.size > 0 && !engSet.has(normalizeValue(row.common_name_eng))) {
      return false;
    }

    return true;
  };

  const taxonomyCounts: Record<TaxonomyLevel, Map<string, number>> = {
    phylum_eng: new Map(),
    class_eng: new Map(),
    order_eng: new Map(),
    family_eng: new Map(),
    genus_eng: new Map(),
    informal_group_eng: new Map(),
  };
  const majorGroupCounts = new Map<string, number>();
  const iucnCounts: Record<string, number> = {};
  const sciRows: { value: string; aliasesRaw?: string | null }[] = [];
  const chiRows: { value: string; aliasesRaw?: string | null }[] = [];
  const engRows: { value: string; aliasesRaw?: string | null }[] = [];

  for (const row of rows) {
    for (const level of TAXONOMY_LEVELS) {
      if (matchesAllExcept(row, level)) {
        const val = normalizeValue(row[level]);
        if (val) taxonomyCounts[level].set(val, (taxonomyCounts[level].get(val) || 0) + 1);
      }
    }
    if (!isFungi && matchesAllExcept(row, 'majorGroup')) {
      const val = normalizeValue(row.taxa_group);
      if (val) majorGroupCounts.set(val, (majorGroupCounts.get(val) || 0) + 1);
    }
    if (matchesAllExcept(row, 'iucn')) {
      const val = normalizeValue(row.iucn);
      if (val) iucnCounts[val] = (iucnCounts[val] || 0) + 1;
    }
    if (matchesAllExcept(row, 'scientificNames')) {
      const val = normalizeValue(row.scientific_name);
      if (val) sciRows.push({ value: val, aliasesRaw: row.alias_scientific_name });
    }
    if (matchesAllExcept(row, 'commonNamesChi')) {
      const val = normalizeValue(row.common_name_chi);
      if (val) chiRows.push({ value: val, aliasesRaw: row.alias_common_name_chi });
    }
    if (matchesAllExcept(row, 'commonNamesEng')) {
      const val = normalizeValue(row.common_name_eng);
      if (val) engRows.push({ value: val, aliasesRaw: row.alias_common_name_eng });
    }
  }

  return {
    taxonomy: {
      phylum_eng: buildCountList(taxonomyCounts.phylum_eng, selected.taxonomy.phylum_eng ?? []),
      class_eng: buildCountList(taxonomyCounts.class_eng, selected.taxonomy.class_eng ?? []),
      order_eng: buildCountList(taxonomyCounts.order_eng, selected.taxonomy.order_eng ?? []),
      family_eng: buildCountList(taxonomyCounts.family_eng, selected.taxonomy.family_eng ?? []),
      genus_eng: buildCountList(taxonomyCounts.genus_eng, selected.taxonomy.genus_eng ?? []),
      informal_group_eng: buildCountList(taxonomyCounts.informal_group_eng, selected.taxonomy.informal_group_eng ?? []),
    },
    majorGroup: isFungi ? [] : buildCountList(majorGroupCounts, selected.majorGroup ?? []),
    iucn: iucnCounts,
    scientificNames: buildNameOptions(sciRows, selected.scientificNames ?? [], 'en'),
    commonNamesChi: buildNameOptions(chiRows, selected.commonNamesChi ?? [], 'zh'),
    commonNamesEng: buildNameOptions(engRows, selected.commonNamesEng ?? [], 'en'),
  };
}

// 計算植物的跨維度篩選選項與數量（每個維度自動排除自身條件）
export function computePlantFacets(
  rows: PlantFacetRow[],
  filters: PlantFilterState,
  searchQuery: string,
): PlantFacetResult {
  const normalizedSearch = (searchQuery || filters.searchQuery || '').trim().toLowerCase();
  const categorySet = new Set(filters.categories ?? []);
  const familySet = new Set(filters.families ?? []);
  const genusSet = new Set(filters.genuses ?? []);
  const sciSet = new Set(filters.scientificNames ?? []);
  const chiSet = new Set(filters.commonNamesChi ?? []);
  const engSet = new Set(filters.commonNamesEng ?? []);
  const originSet = new Set(
    (filters.origins ?? []).flatMap((o) => (
      o === 'Native' ? ['Native', '原生'] : o === 'Exotic' ? ['Exotic', '外來'] : [o]
    )),
  );
  const floweringSet = new Set((filters.floweringMonths ?? []).map(Number));
  const fruitingSet = new Set((filters.fruitingMonths ?? []).map(Number));

  type PlantDimensionKey =
    | 'categories'
    | 'families'
    | 'genuses'
    | 'scientificNames'
    | 'commonNamesChi'
    | 'commonNamesEng';

  const matchesAllExcept = (row: PlantFacetRow, exclude: PlantDimensionKey): boolean => {
    if (!matchesSearchQuery(row, normalizedSearch)) return false;

    if (exclude !== 'categories' && categorySet.size > 0 && !categorySet.has(normalizeValue(row.category_eng))) {
      return false;
    }
    if (exclude !== 'families' && familySet.size > 0 && !familySet.has(normalizeValue(row.family_eng))) {
      return false;
    }
    if (exclude !== 'genuses' && genusSet.size > 0 && !genusSet.has(normalizeValue(row.genus_eng))) {
      return false;
    }
    if (exclude !== 'scientificNames' && sciSet.size > 0 && !sciSet.has(normalizeValue(row.scientific_name))) {
      return false;
    }
    if (exclude !== 'commonNamesChi' && chiSet.size > 0 && !chiSet.has(normalizeValue(row.common_name_chi))) {
      return false;
    }
    if (exclude !== 'commonNamesEng' && engSet.size > 0 && !engSet.has(normalizeValue(row.common_name_eng))) {
      return false;
    }
    if (originSet.size > 0 && !originSet.has(normalizeValue(row.origin))) {
      return false;
    }
    if (filters.isCap96 === true && row.is_cap96 !== 'Y' && row.is_cap96 !== true) return false;
    if (filters.isCap586 === true && row.is_cap586 !== 'Y' && row.is_cap586 !== true) return false;
    if (filters.isRare === true && (row.hk_rare_precious_note === 'No' || !row.hk_rare_precious_note)) return false;
    if (filters.isInChinaRedBook === true && (row.china_red_data_book_note === '沒有列入' || !row.china_red_data_book_note)) return false;
    if (floweringSet.size > 0 && !(row.flowering_months ?? []).some((m) => floweringSet.has(Number(m)))) return false;
    if (fruitingSet.size > 0 && !(row.fruiting_months ?? []).some((m) => fruitingSet.has(Number(m)))) return false;

    return true;
  };

  const categoryCounts = new Map<string, number>();
  const familyCounts = new Map<string, number>();
  const genusCounts = new Map<string, number>();
  const sciRows: { value: string; aliasesRaw?: string | null }[] = [];
  const chiRows: { value: string; aliasesRaw?: string | null }[] = [];
  const engRows: { value: string; aliasesRaw?: string | null }[] = [];

  for (const row of rows) {
    if (matchesAllExcept(row, 'categories')) {
      const val = normalizeValue(row.category_eng);
      if (val) categoryCounts.set(val, (categoryCounts.get(val) || 0) + 1);
    }
    if (matchesAllExcept(row, 'families')) {
      const val = normalizeValue(row.family_eng);
      if (val) familyCounts.set(val, (familyCounts.get(val) || 0) + 1);
    }
    if (matchesAllExcept(row, 'genuses')) {
      const val = normalizeValue(row.genus_eng);
      if (val) genusCounts.set(val, (genusCounts.get(val) || 0) + 1);
    }
    if (matchesAllExcept(row, 'scientificNames')) {
      const val = normalizeValue(row.scientific_name);
      if (val) sciRows.push({ value: val, aliasesRaw: row.alias_scientific_name });
    }
    if (matchesAllExcept(row, 'commonNamesChi')) {
      const val = normalizeValue(row.common_name_chi);
      if (val) chiRows.push({ value: val, aliasesRaw: row.alias_common_name_chi });
    }
    if (matchesAllExcept(row, 'commonNamesEng')) {
      const val = normalizeValue(row.common_name_eng);
      if (val) engRows.push({ value: val, aliasesRaw: row.alias_common_name_eng });
    }
  }

  return {
    categories: buildCountList(categoryCounts, filters.categories ?? []),
    families: buildCountList(familyCounts, filters.families ?? []),
    genuses: buildCountList(genusCounts, filters.genuses ?? []),
    scientificNames: buildNameOptions(sciRows, filters.scientificNames ?? [], 'en'),
    commonNamesChi: buildNameOptions(chiRows, filters.commonNamesChi ?? [], 'zh'),
    commonNamesEng: buildNameOptions(engRows, filters.commonNamesEng ?? [], 'en'),
  };
}

// 依據側邊欄篩選條件過濾動物、真菌或藻類索引列（供分類樹模式與跨維度統計共用）
export function filterFaunaFungiRows(
  rows: FaunaFungiFacetRow[],
  selected: FaunaFungiFacetFilterInput,
  searchQuery: string,
  isFungi: boolean,
): FaunaFungiFacetRow[] {
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const majorGroupSet = new Set(selected.majorGroup ?? []);
  const iucnSet = new Set(selected.iucn ?? []);
  const sciSet = new Set(selected.scientificNames ?? []);
  const chiSet = new Set(selected.commonNamesChi ?? []);
  const engSet = new Set(selected.commonNamesEng ?? []);
  const taxonomySets: Record<TaxonomyLevel, Set<string>> = {
    phylum_eng: new Set(selected.taxonomy.phylum_eng ?? []),
    class_eng: new Set(selected.taxonomy.class_eng ?? []),
    order_eng: new Set(selected.taxonomy.order_eng ?? []),
    family_eng: new Set(selected.taxonomy.family_eng ?? []),
    genus_eng: new Set(selected.taxonomy.genus_eng ?? []),
    informal_group_eng: new Set(selected.taxonomy.informal_group_eng ?? []),
  };

  return rows.filter((row) => {
    if (!matchesSearchQuery(row, normalizedSearch)) return false;

    if (!isFungi) {
      if (selected.isCap170 === true && row.cap170 !== 'Y') return false;
      if (selected.isCap586 === true && row.cap586 !== 'Y') return false;
      if (majorGroupSet.size > 0 && !majorGroupSet.has(normalizeValue(row.taxa_group))) {
        return false;
      }
    }

    if (iucnSet.size > 0 && !iucnSet.has(normalizeValue(row.iucn))) {
      return false;
    }

    for (const level of TAXONOMY_LEVELS) {
      const set = taxonomySets[level];
      if (set.size > 0 && !set.has(normalizeValue(row[level]))) {
        return false;
      }
    }

    if (sciSet.size > 0 && !sciSet.has(normalizeValue(row.scientific_name))) {
      return false;
    }
    if (chiSet.size > 0 && !chiSet.has(normalizeValue(row.common_name_chi))) {
      return false;
    }
    if (engSet.size > 0 && !engSet.has(normalizeValue(row.common_name_eng))) {
      return false;
    }

    return true;
  });
}

// 依據側邊欄篩選條件過濾植物索引列（供分類樹模式使用）
export function filterPlantRows(
  rows: PlantFacetRow[],
  filters: PlantFilterState,
  searchQuery: string,
): PlantFacetRow[] {
  const normalizedSearch = (searchQuery || filters.searchQuery || '').trim().toLowerCase();
  const categorySet = new Set(filters.categories ?? []);
  const familySet = new Set(filters.families ?? []);
  const genusSet = new Set(filters.genuses ?? []);
  const sciSet = new Set(filters.scientificNames ?? []);
  const chiSet = new Set(filters.commonNamesChi ?? []);
  const engSet = new Set(filters.commonNamesEng ?? []);
  const originSet = new Set(
    (filters.origins ?? []).flatMap((o) => (
      o === 'Native' ? ['Native', '原生'] : o === 'Exotic' ? ['Exotic', '外來'] : [o]
    )),
  );
  const floweringSet = new Set((filters.floweringMonths ?? []).map(Number));
  const fruitingSet = new Set((filters.fruitingMonths ?? []).map(Number));

  return rows.filter((row) => {
    if (!matchesSearchQuery(row, normalizedSearch)) return false;

    if (categorySet.size > 0 && !categorySet.has(normalizeValue(row.category_eng))) {
      return false;
    }
    if (familySet.size > 0 && !familySet.has(normalizeValue(row.family_eng))) {
      return false;
    }
    if (genusSet.size > 0 && !genusSet.has(normalizeValue(row.genus_eng))) {
      return false;
    }
    if (sciSet.size > 0 && !sciSet.has(normalizeValue(row.scientific_name))) {
      return false;
    }
    if (chiSet.size > 0 && !chiSet.has(normalizeValue(row.common_name_chi))) {
      return false;
    }
    if (engSet.size > 0 && !engSet.has(normalizeValue(row.common_name_eng))) {
      return false;
    }
    if (originSet.size > 0 && !originSet.has(normalizeValue(row.origin))) {
      return false;
    }
    if (filters.isCap96 === true && row.is_cap96 !== 'Y' && row.is_cap96 !== true) return false;
    if (filters.isCap586 === true && row.is_cap586 !== 'Y' && row.is_cap586 !== true) return false;
    if (filters.isRare === true && (row.hk_rare_precious_note === 'No' || !row.hk_rare_precious_note)) return false;
    if (filters.isInChinaRedBook === true && (row.china_red_data_book_note === '沒有列入' || !row.china_red_data_book_note)) return false;
    if (floweringSet.size > 0 && !(row.flowering_months ?? []).some((m) => floweringSet.has(Number(m)))) return false;
    if (fruitingSet.size > 0 && !(row.fruiting_months ?? []).some((m) => fruitingSet.has(Number(m)))) return false;

    return true;
  });
}
