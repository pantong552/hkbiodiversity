import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export interface TaxaThumbnailPhoto {
  photoId: number;
  inatId: number;
  url: string;
  speciesNameChi: string;
  speciesNameEng: string;
  scientificName: string;
  attribution: string;
  licenseCode: string | null;
  nativePageUrl: string;
}

interface DbSpeciesCandidate {
  inat_id: number;
  common_name_chi: string | null;
  common_name_eng: string | null;
  scientific_name: string | null;
}

interface InatApiPhoto {
  id: number;
  url?: string;
  square_url?: string;
  medium_url?: string;
  native_page_url?: string | null;
  license_code?: string | null;
  attribution?: string | null;
  attribution_name?: string | null;
}

interface InatTaxonResult {
  id: number;
  name?: string;
  preferred_common_name?: string;
  default_photo?: InatApiPhoto | null;
  taxon_photos?: { photo: InatApiPhoto }[];
}

interface RequestedTaxaItem {
  key: string; // e.g. "fauna:Bird", "flora:Flora", "fungi:Fungi", "algae:Algae"
  taxaType: 'fauna' | 'flora' | 'fungi' | 'algae';
  group: string;
}

const SPECIES_POOL_TTL_MS = 5 * 60 * 1000; // 資料庫物種池快取 5 分鐘
const HK_PLACE_ID = '7613';
const CANDIDATES_PER_GROUP = 4; // 每個類群隨機抽 4 個候選物種，確保高命中率

interface SpeciesPoolCacheEntry {
  candidates: DbSpeciesCandidate[];
  expiresAt: number;
}

const speciesPoolCache = new Map<string, SpeciesPoolCacheEntry>();
const inFlightDbQueries = new Map<string, Promise<DbSpeciesCandidate[]>>();

/**
 * 將 iNaturalist 圖片網址轉為 medium 尺寸並改寫為同源 rewrite 路徑
 */
function toRewrittenMediumUrl(rawUrl: string): string {
  const sizedUrl = rawUrl
    .replace('/square.', '/medium.')
    .replace('/small.', '/medium.')
    .replace('/large.', '/medium.')
    .replace('/original.', '/medium.')
    .replace('size=square', 'size=medium');

  if (sizedUrl.includes('inaturalist-open-data.s3.amazonaws.com/')) {
    return sizedUrl.replace('https://inaturalist-open-data.s3.amazonaws.com/', '/inat-s3/');
  }
  if (sizedUrl.includes('static.inaturalist.org/')) {
    return sizedUrl.replace('https://static.inaturalist.org/', '/inat-static/');
  }
  if (sizedUrl.includes('uploads.inaturalist.org/')) {
    return sizedUrl.replace('https://uploads.inaturalist.org/', '/inat-uploads/');
  }
  return sizedUrl;
}

/**
 * 格式化攝影師署名，與 SpeciesCard / useInaturalistPhoto 一致
 */
function formatAttribution(photo: InatApiPhoto): string {
  let author = 'Unknown';
  if (photo.attribution_name) {
    author = photo.attribution_name;
  } else if (photo.attribution) {
    author = photo.attribution
      .replace(/\(c\)/gi, '')
      .replace(/©/g, '')
      .replace(/some rights reserved/gi, '')
      .replace(/uploaded by.*/gi, '')
      .replace(/licensed under.*/gi, '')
      .replace(/,\s*,/g, ',')
      .split('(')[0]
      .split(',')[0]
      .trim();
  }
  const licenseDisplay = photo.license_code?.toUpperCase() || '';
  return licenseDisplay ? `${author} (${licenseDisplay})` : author;
}

/**
 * 從陣列中隨機抽取最多 count 個不重複項目 (Fisher-Yates 部分洗牌)
 */
function pickRandomItems<T>(items: T[], count: number): T[] {
  if (items.length <= count) {
    return [...items].sort(() => Math.random() - 0.5);
  }
  const copy = [...items];
  const picked: T[] = [];
  for (let i = 0; i < count; i++) {
    const randIdx = i + Math.floor(Math.random() * (copy.length - i));
    const temp = copy[i];
    copy[i] = copy[randIdx];
    copy[randIdx] = temp;
    picked.push(copy[i]);
  }
  return picked;
}

/**
 * 從 Supabase 動態讀取某個 Taxa Group 具有 inat_id 的物種池（含快取；不快取空陣列，且支援繞過快取）
 */
async function getSpeciesPool(
  item: RequestedTaxaItem,
  bypassCache = false
): Promise<DbSpeciesCandidate[]> {
  const cached = speciesPoolCache.get(item.key);
  if (!bypassCache && cached && cached.expiresAt > Date.now() && cached.candidates.length > 0) {
    return cached.candidates;
  }

  if (!bypassCache) {
    const existing = inFlightDbQueries.get(item.key);
    if (existing) return existing;
  }

  const queryPromise = (async (): Promise<DbSpeciesCandidate[]> => {
    try {
      let rows: DbSpeciesCandidate[] = [];

      if (item.taxaType === 'flora') {
        const { data } = await supabase
          .from('plant_species')
          .select('inat_id, common_name_chi, common_name_eng, scientific_name')
          .not('inat_id', 'is', null)
          .limit(500);
        rows = (data || []) as DbSpeciesCandidate[];
      } else if (item.taxaType === 'fungi') {
        const { data } = await supabase
          .from('fungi_species')
          .select('inat_id, common_name_chi, common_name_eng, scientific_name')
          .not('inat_id', 'is', null)
          .limit(200);
        rows = (data || []) as DbSpeciesCandidate[];
      } else if (item.taxaType === 'algae') {
        const { data } = await supabase
          .from('algae_species')
          .select('inat_id, common_name_chi, common_name_eng, scientific_name')
          .not('inat_id', 'is', null)
          .limit(200);
        rows = (data || []) as DbSpeciesCandidate[];
      } else {
        const { data } = await supabase
          .from('species')
          .select('inat_id, common_name_chi, common_name_eng, scientific_name')
          .eq('taxa_group', item.group)
          .not('inat_id', 'is', null)
          .limit(500);
        rows = (data || []) as DbSpeciesCandidate[];
      }

      const validRows = rows.filter(
        (r) => typeof r.inat_id === 'number' && Number.isFinite(r.inat_id) && r.inat_id > 0
      );

      // 僅在查到有效候選物種時寫入快取，避免空結果被鎖定快取
      if (validRows.length > 0) {
        speciesPoolCache.set(item.key, {
          candidates: validRows,
          expiresAt: Date.now() + SPECIES_POOL_TTL_MS,
        });
      } else {
        speciesPoolCache.delete(item.key);
      }

      return validRows;
    } catch (error) {
      console.warn(`[taxa-thumbnails] DB query failed for ${item.key}:`, error);
      return cached?.candidates || [];
    } finally {
      if (!bypassCache) {
        inFlightDbQueries.delete(item.key);
      }
    }
  })();

  if (!bypassCache) {
    inFlightDbQueries.set(item.key, queryPromise);
  }
  return queryPromise;
}

/**
 * 批次向 iNaturalist /v1/taxa/{ids} 查詢多筆物種資訊（每批最多 30 個 ID，大幅降低請求數）
 */
async function fetchInatTaxaBatch(inatIds: number[]): Promise<Map<number, InatTaxonResult>> {
  const uniqueIds = Array.from(new Set(inatIds));
  const resultMap = new Map<number, InatTaxonResult>();
  if (uniqueIds.length === 0) return resultMap;

  const chunkSize = 30;
  const chunks: number[][] = [];
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    chunks.push(uniqueIds.slice(i, i + chunkSize));
  }

  await Promise.all(
    chunks.map(async (chunk) => {
      try {
        const url = `https://api.inaturalist.org/v1/taxa/${chunk.join(',')}`;
        const res = await fetch(url, {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'HKBC-Biodiversity/1.0 (https://hkbiodiversity.org)',
          },
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { results?: InatTaxonResult[] };
        for (const taxon of data.results || []) {
          if (taxon?.id) {
            resultMap.set(taxon.id, taxon);
          }
        }
      } catch (error) {
        console.warn('[taxa-thumbnails] Batch taxa fetch failed:', error);
      }
    })
  );

  return resultMap;
}

/**
 * 從單筆 iNat Taxon 物件中挑出開放授權的相片（隨機在 taxon_photos 中挑選增加變化）
 */
function pickValidPhotoFromTaxon(
  taxon: InatTaxonResult,
  excludedPhotoIds: Set<number>
): InatApiPhoto | null {
  const allPhotos = [
    taxon.default_photo,
    ...(taxon.taxon_photos || []).map((tp) => tp.photo),
  ].filter(
    (p): p is InatApiPhoto =>
      Boolean(p) &&
      Boolean(p?.medium_url || p?.square_url || p?.url) &&
      p?.license_code !== null &&
      p?.license_code !== undefined
  );

  if (allPhotos.length === 0) return null;

  // 優先避開剛顯示過的照片
  const freshPhotos = allPhotos.filter((p) => !excludedPhotoIds.has(p.id));
  const pool = freshPhotos.length > 0 ? freshPhotos : allPhotos;

  // 優先取前 3 張代表性最好的照片之一，兼顧畫質與多樣性
  const topPool = pool.slice(0, Math.min(3, pool.length));
  return topPool[Math.floor(Math.random() * topPool.length)];
}

/**
 * 若該類群候選物種都沒有預設開放授權照片，從香港研究級觀測補抓一張
 */
async function fetchFallbackObservationPhoto(
  candidate: DbSpeciesCandidate,
  excludedPhotoIds: Set<number>
): Promise<TaxaThumbnailPhoto | null> {
  try {
    const params = new URLSearchParams({
      taxon_id: String(candidate.inat_id),
      place_id: HK_PLACE_ID,
      quality_grade: 'research',
      photos: 'true',
      photo_licensed: 'true',
      order_by: 'votes',
      per_page: '5',
    });
    const res = await fetch(`https://api.inaturalist.org/v1/observations?${params.toString()}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'HKBC-Biodiversity/1.0 (https://hkbiodiversity.org)',
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      results?: { id: number; uri?: string; photos?: InatApiPhoto[] }[];
    };

    for (const obs of data.results || []) {
      const photo = obs.photos?.find(
        (p) => Boolean(p.url) && p.license_code !== null && !excludedPhotoIds.has(p.id)
      );
      if (photo && photo.url) {
        return {
          photoId: photo.id,
          inatId: candidate.inat_id,
          url: toRewrittenMediumUrl(photo.url),
          speciesNameChi: candidate.common_name_chi || candidate.scientific_name || '',
          speciesNameEng: candidate.common_name_eng || candidate.scientific_name || '',
          scientificName: candidate.scientific_name || '',
          attribution: formatAttribution(photo),
          licenseCode: photo.license_code || null,
          nativePageUrl: photo.native_page_url || obs.uri || `https://www.inaturalist.org/photos/${photo.id}`,
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const itemsParam = searchParams.get('items');
  const excludeParam = searchParams.get('exclude');
  const bypassCache = searchParams.get('refresh') === '1' || searchParams.get('refresh') === 'true';

  if (!itemsParam) {
    return NextResponse.json({ thumbnails: {} }, { headers: { 'Cache-Control': 'no-store' } });
  }

  const requestedItems: RequestedTaxaItem[] = itemsParam
    .split(',')
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((raw) => {
      const sepIdx = raw.indexOf(':');
      if (sepIdx === -1) {
        return { key: `fauna:${raw}`, taxaType: 'fauna' as const, group: raw };
      }
      const rawType = raw.slice(0, sepIdx).toLowerCase();
      const group = raw.slice(sepIdx + 1).trim();
      const taxaType: 'fauna' | 'flora' | 'fungi' | 'algae' =
        rawType === 'flora'
          ? 'flora'
          : rawType === 'fungi'
            ? 'fungi'
            : rawType === 'algae'
              ? 'algae'
              : 'fauna';
      return { key: `${taxaType}:${group}`, taxaType, group };
    })
    .filter((item) => Boolean(item.group));

  const excludedPhotoIds = new Set(
    (excludeParam || '')
      .split(',')
      .map((id) => Number(id.trim()))
      .filter((id) => Number.isFinite(id) && id > 0)
  );

  // 1. 並行取得每個類群的資料庫物種池（有快取；refresh=1 時繞過快取直接重查）
  const pools = await Promise.all(
    requestedItems.map(async (item) => ({
      item,
      pool: await getSpeciesPool(item, bypassCache),
    }))
  );

  // 2. 為每個類群隨機抽取候選物種，集中做一次批次 iNaturalist Taxa 查詢
  const pickedByGroup = new Map<string, DbSpeciesCandidate[]>();
  const allCandidateInatIds: number[] = [];

  for (const { item, pool } of pools) {
    const picked = pickRandomItems(pool, CANDIDATES_PER_GROUP);
    pickedByGroup.set(item.key, picked);
    for (const candidate of picked) {
      allCandidateInatIds.push(candidate.inat_id);
    }
  }

  const inatTaxaMap = await fetchInatTaxaBatch(allCandidateInatIds);

  // 3. 為每個類群挑出第一張有效的開放授權相片
  const thumbnails: Record<string, TaxaThumbnailPhoto | null> = {};
  const needFallback: { item: RequestedTaxaItem; candidate: DbSpeciesCandidate }[] = [];

  for (const { item } of pools) {
    const candidates = pickedByGroup.get(item.key) || [];
    let matched: TaxaThumbnailPhoto | null = null;

    for (const candidate of candidates) {
      const taxon = inatTaxaMap.get(candidate.inat_id);
      if (!taxon) continue;

      const photo = pickValidPhotoFromTaxon(taxon, excludedPhotoIds);
      if (!photo) continue;

      const rawUrl = photo.medium_url || photo.square_url || photo.url;
      if (!rawUrl) continue;

      matched = {
        photoId: photo.id,
        inatId: candidate.inat_id,
        url: toRewrittenMediumUrl(rawUrl),
        speciesNameChi: candidate.common_name_chi || taxon.preferred_common_name || candidate.scientific_name || item.group,
        speciesNameEng: candidate.common_name_eng || candidate.scientific_name || taxon.name || item.group,
        scientificName: candidate.scientific_name || taxon.name || '',
        attribution: formatAttribution(photo),
        licenseCode: photo.license_code || null,
        nativePageUrl: photo.native_page_url || `https://www.inaturalist.org/photos/${photo.id}`,
      };
      break;
    }

    if (matched) {
      thumbnails[item.key] = matched;
    } else if (candidates.length > 0) {
      thumbnails[item.key] = null;
      needFallback.push({ item, candidate: candidates[0] });
    } else {
      thumbnails[item.key] = null;
    }
  }

  // 4. 若有少數類群未命中 default_photo，用 Observations API 補抓（並行）
  if (needFallback.length > 0) {
    await Promise.all(
      needFallback.map(async ({ item, candidate }) => {
        const fallbackPhoto = await fetchFallbackObservationPhoto(candidate, excludedPhotoIds);
        if (fallbackPhoto) {
          thumbnails[item.key] = fallbackPhoto;
        }
      })
    );
  }

  return NextResponse.json(
    { thumbnails },
    {
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    }
  );
}
