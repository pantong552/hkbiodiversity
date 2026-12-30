import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export interface SuggestionItem {
  taxa_id: string;
  id?: number | string;
  common_name_chi?: string;
  common_name_eng?: string;
  scientific_name: string;
  taxa_group: 'FAUNA' | 'FLORA' | 'FUNGI' | 'ALGAE';
  major_group?: string | null;
  category?: string;
  family_eng?: string;
  order_eng?: string;
  class_eng?: string;
  inat_id?: number | null;
  photo_url?: string | null;
  hkbih_scientific_name?: string | null;
  ebird_species_code?: string | null;
  iucn?: string | null;
}

type SpeciesSuggestionRow = Pick<SuggestionItem,
  'taxa_id' | 'id' | 'common_name_chi' | 'common_name_eng' | 'scientific_name' |
  'class_eng' | 'family_eng' | 'order_eng' | 'inat_id'
> & {
  category_eng?: string | null;
  major_group?: string | null;
  phylum_eng?: string | null;
  genus_eng?: string | null;
  informal_group_eng?: string | null;
  hkbih_scientific_name?: string | null;
  ebird_species_code?: string | null;
  iucn?: string | null;
  cap170?: string | null;
  cap586?: string | null;
  is_cap586?: string | boolean | null;
};

type TaxonomyLevel =
  | 'phylum_eng'
  | 'class_eng'
  | 'order_eng'
  | 'family_eng'
  | 'genus_eng'
  | 'informal_group_eng';

type MapSuggestionFilters = {
  taxonomy: Partial<Record<TaxonomyLevel, string[]>>;
  majorGroup: string[];
  scientificNames: string[];
  commonNamesChi: string[];
  commonNamesEng: string[];
  iucn: string[];
  isCap170: boolean;
  isCap586: boolean;
  origins: string[];
  isCap96: boolean;
  isRare: boolean;
  isInChinaRedBook: boolean;
  floweringMonths: number[];
  fruitingMonths: number[];
};

const TAXONOMY_LEVELS: TaxonomyLevel[] = [
  'phylum_eng',
  'class_eng',
  'order_eng',
  'family_eng',
  'genus_eng',
  'informal_group_eng',
];

const MAX_MAP_SUGGESTIONS = 1000;
const MAX_AUTOCOMPLETE_SUGGESTIONS = 20;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseMapSuggestionFilters(rawFilters: string | null): MapSuggestionFilters | null {
  if (!rawFilters) {
    return {
      taxonomy: {},
      majorGroup: [],
      scientificNames: [],
      commonNamesChi: [],
      commonNamesEng: [],
      iucn: [],
      isCap170: false,
      isCap586: false,
      origins: [],
      isCap96: false,
      isRare: false,
      isInChinaRedBook: false,
      floweringMonths: [],
      fruitingMonths: [],
    };
  }

  try {
    const value: unknown = JSON.parse(rawFilters);
    if (!isRecord(value) || !isRecord(value.taxonomy)) return null;

    const taxonomy: Partial<Record<TaxonomyLevel, string[]>> = {};
    for (const [level, rawValues] of Object.entries(value.taxonomy)) {
      if (!TAXONOMY_LEVELS.includes(level as TaxonomyLevel)) return null;
      if (!Array.isArray(rawValues) || !rawValues.every(item => typeof item === 'string')) return null;
      taxonomy[level as TaxonomyLevel] = rawValues;
    }

    const parseStringArray = (candidate: unknown): string[] | null => {
      if (candidate === undefined) return [];
      if (!Array.isArray(candidate) || !candidate.every(item => typeof item === 'string')) return null;
      return candidate.filter((item): item is string => typeof item === 'string');
    };
    const parseNumberArray = (candidate: unknown): number[] | null => {
      if (candidate === undefined) return [];
      if (!Array.isArray(candidate) || !candidate.every(item => typeof item === 'number' && Number.isInteger(item))) return null;
      return candidate.filter((item): item is number => typeof item === 'number' && Number.isInteger(item));
    };
    const majorGroup = parseStringArray(value.majorGroup);
    const scientificNames = parseStringArray(value.scientificNames);
    const commonNamesChi = parseStringArray(value.commonNamesChi);
    const commonNamesEng = parseStringArray(value.commonNamesEng);
    const iucn = parseStringArray(value.iucn);
    const origins = parseStringArray(value.origins);
    const floweringMonths = parseNumberArray(value.floweringMonths);
    const fruitingMonths = parseNumberArray(value.fruitingMonths);
    const isCap170 = value.isCap170 === true;
    const isCap586 = value.isCap586 === true;
    const isCap96 = value.isCap96 === true;
    const isRare = value.isRare === true;
    const isInChinaRedBook = value.isInChinaRedBook === true;
    if (
      !majorGroup
      || !scientificNames
      || !commonNamesChi
      || !commonNamesEng
      || !iucn
      || !origins
      || !floweringMonths
      || !fruitingMonths
      || (value.isCap170 !== undefined && value.isCap170 !== null && typeof value.isCap170 !== 'boolean')
      || (value.isCap586 !== undefined && value.isCap586 !== null && typeof value.isCap586 !== 'boolean')
      || (value.isCap96 !== undefined && value.isCap96 !== null && typeof value.isCap96 !== 'boolean')
      || (value.isRare !== undefined && value.isRare !== null && typeof value.isRare !== 'boolean')
      || (value.isInChinaRedBook !== undefined && value.isInChinaRedBook !== null && typeof value.isInChinaRedBook !== 'boolean')
    ) return null;

    return {
      taxonomy,
      majorGroup,
      scientificNames,
      commonNamesChi,
      commonNamesEng,
      iucn,
      isCap170,
      isCap586,
      origins,
      isCap96,
      isRare,
      isInChinaRedBook,
      floweringMonths,
      fruitingMonths,
    };
  } catch {
    return null;
  }
}

function hasUnsupportedMapFilters(type: string, filters: MapSuggestionFilters): boolean {
  if (type === 'fauna' || type === 'algae') return false;
  if (type === 'fungi') {
    return filters.majorGroup.length > 0 || filters.isCap170 || filters.isCap586;
  }
  if (type === 'flora') {
    return Object.entries(filters.taxonomy).some(([level, values]) => (
      values.length > 0 && !['family_eng', 'genus_eng', 'informal_group_eng'].includes(level)
    )) || filters.majorGroup.length > 0 || filters.iucn.length > 0 || filters.isCap170;
  }
  return true;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get('q')?.trim() || '';
  const type = searchParams.get('type') || 'all'; // fauna, flora, fungi, all
  const mapMode = searchParams.get('map') === '1';
  const maxResults = mapMode ? MAX_MAP_SUGGESTIONS : MAX_AUTOCOMPLETE_SUGGESTIONS;
  const limit = Math.min(parseInt(searchParams.get('limit') || '8', 10), maxResults);
  const rawFilters = searchParams.get('filters');
  const activeFilters = (mapMode || rawFilters !== null) ? parseMapSuggestionFilters(rawFilters) : null;

  if (mapMode && (!activeFilters || hasUnsupportedMapFilters(type, activeFilters))) {
    return NextResponse.json({ suggestions: [], error: 'Invalid species filters' }, { status: 400 });
  }
  if (!mapMode && rawFilters !== null && !activeFilters) {
    return NextResponse.json({ suggestions: [], error: 'Invalid species filters' }, { status: 400 });
  }

  if (!q && !mapMode) {
    return NextResponse.json({ suggestions: [] });
  }

  try {
    const searchPattern = q ? `%${q.replace(/[%_]/g, '\\$&')}%` : null;

    let faunaResults: SuggestionItem[] = [];
    let floraResults: SuggestionItem[] = [];
    let fungiResults: SuggestionItem[] = [];
    let algaeResults: SuggestionItem[] = [];

    // 1. 檢索 Fauna (動物)
    if (type === 'fauna' || type === 'all') {
      let faunaQuery = supabase
        .from('species')
        .select(mapMode
          ? 'taxa_id, id, common_name_chi, common_name_eng, scientific_name, phylum_eng, class_eng, order_eng, family_eng, genus_eng, informal_group_eng, major_group:taxa_group, inat_id, hkbih_scientific_name, ebird_species_code, iucn, cap170, cap586'
          : 'taxa_id, id, common_name_chi, common_name_eng, scientific_name, class_eng, family_eng, order_eng, inat_id, hkbih_scientific_name');

      if (searchPattern) {
        faunaQuery = faunaQuery.or(`common_name_chi.ilike.${searchPattern},common_name_eng.ilike.${searchPattern},scientific_name.ilike.${searchPattern},alias_common_name_chi.ilike.${searchPattern},alias_scientific_name.ilike.${searchPattern}`);
      }

      if (activeFilters) {
        for (const [level, values] of Object.entries(activeFilters.taxonomy)) {
          if (values?.length) faunaQuery = faunaQuery.in(level, values);
        }
        if (activeFilters.majorGroup.length) faunaQuery = faunaQuery.in('taxa_group', activeFilters.majorGroup);
        if (activeFilters.scientificNames.length) faunaQuery = faunaQuery.in('scientific_name', activeFilters.scientificNames);
        if (activeFilters.commonNamesChi.length) faunaQuery = faunaQuery.in('common_name_chi', activeFilters.commonNamesChi);
        if (activeFilters.commonNamesEng.length) faunaQuery = faunaQuery.in('common_name_eng', activeFilters.commonNamesEng);
        if (activeFilters.iucn.length) faunaQuery = faunaQuery.in('iucn', activeFilters.iucn);
        if (activeFilters.isCap170) faunaQuery = faunaQuery.eq('cap170', 'Y');
        if (activeFilters.isCap586) faunaQuery = faunaQuery.eq('cap586', 'Y');
      }

      const { data: faunaData, error: faunaErr } = await faunaQuery.limit(limit);

      if (faunaErr && mapMode) throw faunaErr;
      if (!faunaErr && faunaData) {
        faunaResults = faunaData.map((item: SpeciesSuggestionRow) => ({
          ...item,
          taxa_group: 'FAUNA' as const,
          major_group: item.major_group,
          category: item.class_eng || item.order_eng || item.family_eng || 'Fauna',
        }));
      }
    }

    // 2. 檢索 Flora (植物)
    if (type === 'flora' || type === 'all') {
      let floraQuery = supabase
        .from('plant_species')
        .select(mapMode
          ? 'taxa_id, id, common_name_chi, common_name_eng, scientific_name, category_eng, family_eng, genus_eng, inat_id, is_cap586'
          : 'taxa_id, id, common_name_chi, common_name_eng, scientific_name, category_eng, family_eng, genus_eng, inat_id');

      if (searchPattern) {
        floraQuery = floraQuery.or(`common_name_chi.ilike.${searchPattern},common_name_eng.ilike.${searchPattern},scientific_name.ilike.${searchPattern},alias_common_name_chi.ilike.${searchPattern},alias_common_name_eng.ilike.${searchPattern},alias_scientific_name.ilike.${searchPattern}`);
      }

      if (activeFilters) {
        const categoryFilters = activeFilters.taxonomy.informal_group_eng;
        if (categoryFilters?.length) floraQuery = floraQuery.in('category_eng', categoryFilters);
        for (const level of ['family_eng', 'genus_eng'] as const) {
          const values = activeFilters.taxonomy[level];
          if (values?.length) floraQuery = floraQuery.in(level, values);
        }
        if (activeFilters.scientificNames.length) floraQuery = floraQuery.in('scientific_name', activeFilters.scientificNames);
        if (activeFilters.commonNamesChi.length) floraQuery = floraQuery.in('common_name_chi', activeFilters.commonNamesChi);
        if (activeFilters.commonNamesEng.length) floraQuery = floraQuery.in('common_name_eng', activeFilters.commonNamesEng);
        if (activeFilters.origins.length) {
          const expandedOrigins = activeFilters.origins.flatMap((o) => (
            o === 'Native' ? ['Native', '原生'] : o === 'Exotic' ? ['Exotic', '外來'] : [o]
          ));
          floraQuery = floraQuery.in('origin', expandedOrigins);
        }
        if (activeFilters.isCap96) floraQuery = floraQuery.eq('is_cap96', 'Y');
        if (activeFilters.isCap586) floraQuery = floraQuery.eq('is_cap586', 'Y');
        if (activeFilters.floweringMonths.length) floraQuery = floraQuery.overlaps('flowering_months', activeFilters.floweringMonths);
        if (activeFilters.fruitingMonths.length) floraQuery = floraQuery.overlaps('fruiting_months', activeFilters.fruitingMonths);
        if (activeFilters.isRare) floraQuery = floraQuery.neq('hk_rare_precious_note', 'No');
        if (activeFilters.isInChinaRedBook) floraQuery = floraQuery.neq('china_red_data_book_note', '沒有列入');
      }

      const { data: floraData, error: floraErr } = await floraQuery.limit(limit);

      if (floraErr && mapMode) throw floraErr;
      if (!floraErr && floraData) {
        floraResults = floraData.map((item: SpeciesSuggestionRow) => ({
          taxa_id: item.taxa_id || `flora_${item.id}`,
          id: item.id,
          common_name_chi: item.common_name_chi,
          common_name_eng: item.common_name_eng,
          scientific_name: item.scientific_name,
          taxa_group: 'FLORA' as const,
          major_group: null,
          category: item.category_eng || item.family_eng || 'Flora',
          inat_id: item.inat_id,
          iucn: null,
        }));
      }
    }

    // 3. 檢索 Fungi (真菌)
    if (type === 'fungi' || type === 'all') {
      try {
        let fungiQuery = supabase
          .from('fungi_species')
          .select(mapMode
            ? 'taxa_id, id, common_name_chi, common_name_eng, scientific_name, phylum_eng, class_eng, order_eng, family_eng, genus_eng, informal_group_eng, inat_id, iucn'
            : 'taxa_id, id, common_name_chi, common_name_eng, scientific_name, class_eng, family_eng, order_eng, inat_id');

        if (searchPattern) {
          fungiQuery = fungiQuery.or(`common_name_chi.ilike.${searchPattern},common_name_eng.ilike.${searchPattern},scientific_name.ilike.${searchPattern},alias_common_name_chi.ilike.${searchPattern},alias_scientific_name.ilike.${searchPattern}`);
        }

        if (activeFilters) {
          for (const [level, values] of Object.entries(activeFilters.taxonomy)) {
            if (values?.length) fungiQuery = fungiQuery.in(level, values);
          }
          if (activeFilters.scientificNames.length) fungiQuery = fungiQuery.in('scientific_name', activeFilters.scientificNames);
          if (activeFilters.commonNamesChi.length) fungiQuery = fungiQuery.in('common_name_chi', activeFilters.commonNamesChi);
          if (activeFilters.commonNamesEng.length) fungiQuery = fungiQuery.in('common_name_eng', activeFilters.commonNamesEng);
          if (activeFilters.iucn.length) fungiQuery = fungiQuery.in('iucn', activeFilters.iucn);
        }

        const { data: fungiData, error: fungiErr } = await fungiQuery.limit(limit);

        if (fungiErr && mapMode) throw fungiErr;
        if (!fungiErr && fungiData) {
          fungiResults = fungiData.map((item: SpeciesSuggestionRow) => ({
            taxa_id: item.taxa_id || `fungi_${item.id}`,
            id: item.id,
            common_name_chi: item.common_name_chi,
            common_name_eng: item.common_name_eng,
            scientific_name: item.scientific_name,
            taxa_group: 'FUNGI' as const,
            major_group: null,
            category: item.order_eng || item.family_eng || 'Fungi',
            inat_id: item.inat_id,
            iucn: item.iucn,
          }));
        }
      } catch (error) {
        if (mapMode) throw error;
        // Safe ignore if table not created yet
      }
    }

    // 4. 檢索 Algae (藻類)
    if (type === 'algae' || type === 'all') {
      try {
        let algaeQuery = supabase
          .from('algae_species')
          .select(mapMode
            ? 'taxa_id, id, common_name_chi, common_name_eng, scientific_name, phylum_eng, class_eng, order_eng, family_eng, genus_eng, informal_group_eng, major_group:taxa_group, inat_id, hkbih_scientific_name, ebird_species_code, iucn, cap170, cap586'
            : 'taxa_id, id, common_name_chi, common_name_eng, scientific_name, class_eng, family_eng, order_eng, inat_id, hkbih_scientific_name');

        if (searchPattern) {
          algaeQuery = algaeQuery.or(`common_name_chi.ilike.${searchPattern},common_name_eng.ilike.${searchPattern},scientific_name.ilike.${searchPattern},alias_common_name_chi.ilike.${searchPattern},alias_scientific_name.ilike.${searchPattern}`);
        }

        if (activeFilters) {
          for (const [level, values] of Object.entries(activeFilters.taxonomy)) {
            if (values?.length) algaeQuery = algaeQuery.in(level, values);
          }
          if (activeFilters.majorGroup.length) algaeQuery = algaeQuery.in('taxa_group', activeFilters.majorGroup);
          if (activeFilters.scientificNames.length) algaeQuery = algaeQuery.in('scientific_name', activeFilters.scientificNames);
          if (activeFilters.commonNamesChi.length) algaeQuery = algaeQuery.in('common_name_chi', activeFilters.commonNamesChi);
          if (activeFilters.commonNamesEng.length) algaeQuery = algaeQuery.in('common_name_eng', activeFilters.commonNamesEng);
          if (activeFilters.iucn.length) algaeQuery = algaeQuery.in('iucn', activeFilters.iucn);
          if (activeFilters.isCap170) algaeQuery = algaeQuery.eq('cap170', 'Y');
          if (activeFilters.isCap586) algaeQuery = algaeQuery.eq('cap586', 'Y');
        }

        const { data: algaeData, error: algaeErr } = await algaeQuery.limit(limit);

        if (algaeErr && mapMode) throw algaeErr;
        if (!algaeErr && algaeData) {
          algaeResults = algaeData.map((item: SpeciesSuggestionRow) => ({
            ...item,
            taxa_id: item.taxa_id || `algae_${item.id}`,
            taxa_group: 'ALGAE' as const,
            major_group: item.major_group,
            category: item.class_eng || item.order_eng || item.family_eng || 'Algae',
          }));
        }
      } catch (error) {
        if (mapMode) throw error;
        // Safe ignore if table not created yet
      }
    }

    // 5. 依據相關度進行排序
    const combined = [...faunaResults, ...floraResults, ...fungiResults, ...algaeResults];

    if (q) {
      const qLower = q.toLowerCase();
      combined.sort((a, b) => {
        const aExactChi = a.common_name_chi?.toLowerCase().startsWith(qLower) ? 0 : 1;
        const bExactChi = b.common_name_chi?.toLowerCase().startsWith(qLower) ? 0 : 1;
        if (aExactChi !== bExactChi) return aExactChi - bExactChi;

        const aExactSci = a.scientific_name?.toLowerCase().startsWith(qLower) ? 0 : 1;
        const bExactSci = b.scientific_name?.toLowerCase().startsWith(qLower) ? 0 : 1;
        if (aExactSci !== bExactSci) return aExactSci - bExactSci;

        return 0;
      });
    }

    const suggestions = combined.slice(0, limit);

    return NextResponse.json({ suggestions });
  } catch (err: unknown) {
    console.error('[Suggest API Error]:', err);
    return NextResponse.json({ suggestions: [], error: err instanceof Error ? err.message : 'Internal error' }, { status: 500 });
  }
}
