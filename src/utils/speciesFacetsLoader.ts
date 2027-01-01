import { supabase } from '@/lib/supabase';
import type { FaunaFungiFacetRow, PlantFacetRow } from './speciesFacets';

const faunaFungiCache = new Map<'fauna' | 'fungi' | 'algae', FaunaFungiFacetRow[]>();
const faunaFungiInflight = new Map<'fauna' | 'fungi' | 'algae', Promise<FaunaFungiFacetRow[]>>();
let plantCache: PlantFacetRow[] | null = null;
let plantInflight: Promise<PlantFacetRow[]> | null = null;

// 同步讀取既有快取（供分類樹切換時直接渲染，避免多餘的 loading 閃爍與重繪）
export function getCachedFaunaFungiFacetRows(
  taxaType: 'fauna' | 'fungi' | 'algae',
): FaunaFungiFacetRow[] | null {
  return faunaFungiCache.get(taxaType) ?? null;
}

export function getCachedPlantFacetRows(): PlantFacetRow[] | null {
  return plantCache;
}

// 分頁抓取並快取動物、真菌或藻類的輕量篩選索引列
export async function fetchFaunaFungiFacetRows(
  taxaType: 'fauna' | 'fungi' | 'algae',
): Promise<FaunaFungiFacetRow[]> {
  const cached = faunaFungiCache.get(taxaType);
  if (cached) return cached;

  const inflight = faunaFungiInflight.get(taxaType);
  if (inflight) return inflight;

  const table = taxaType === 'fungi'
    ? 'fungi_species'
    : taxaType === 'algae'
      ? 'algae_species'
      : 'species';
  const columns = taxaType === 'fungi'
    ? 'taxa_id,phylum_eng,class_eng,order_eng,family_eng,genus_eng,informal_group_eng,iucn,native_status,scientific_name,common_name_chi,common_name_eng,alias_scientific_name,alias_common_name_chi,alias_common_name_eng'
    : 'taxa_id,phylum_eng,class_eng,order_eng,family_eng,genus_eng,informal_group_eng,taxa_group,iucn,native_status,cap170,cap586,scientific_name,common_name_chi,common_name_eng,alias_scientific_name,alias_common_name_chi,alias_common_name_eng';

  const promise = (async () => {
    const pageSize = 1000;
    let offset = 0;
    const allRows: FaunaFungiFacetRow[] = [];

    while (true) {
      const { data, error } = await supabase
        .from(table)
        .select(columns)
        .order('id')
        .range(offset, offset + pageSize - 1);

      if (error) {
        throw error;
      }

      const batch = (data ?? []) as unknown as FaunaFungiFacetRow[];
      allRows.push(...batch);
      if (batch.length < pageSize) break;
      offset += pageSize;
    }

    faunaFungiCache.set(taxaType, allRows);
    return allRows;
  })();

  faunaFungiInflight.set(taxaType, promise);
  try {
    return await promise;
  } finally {
    faunaFungiInflight.delete(taxaType);
  }
}

// 分頁抓取並快取植物的輕量篩選索引列
export async function fetchPlantFacetRows(): Promise<PlantFacetRow[]> {
  if (plantCache) return plantCache;
  if (plantInflight) return plantInflight;

  const columns = 'taxa_id,category_eng,family_eng,genus_eng,origin,is_cap96,is_cap586,hk_rare_precious_note,china_red_data_book_note,flowering_months,fruiting_months,scientific_name,common_name_chi,common_name_eng,alias_scientific_name,alias_common_name_chi,alias_common_name_eng';

  plantInflight = (async () => {
    const pageSize = 1000;
    let offset = 0;
    const allRows: PlantFacetRow[] = [];

    while (true) {
      const { data, error } = await supabase
        .from('plant_species')
        .select(columns)
        .order('id')
        .range(offset, offset + pageSize - 1);

      if (error) {
        throw error;
      }

      const batch = (data ?? []) as unknown as PlantFacetRow[];
      allRows.push(...batch);
      if (batch.length < pageSize) break;
      offset += pageSize;
    }

    plantCache = allRows;
    return allRows;
  })();

  try {
    return await plantInflight;
  } finally {
    plantInflight = null;
  }
}
