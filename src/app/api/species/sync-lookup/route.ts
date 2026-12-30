import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import {
  acquireIucnToken,
  getIucnApiTokens,
  recordIucnRateLimitHit,
  recordIucnRequestSuccess,
  waitForIucnRequestSlot,
} from '@/utils/iucnTokens';

const INAT_BASE_URL = 'https://api.inaturalist.org/v2';
const COL_BASE_URL = 'https://api.checklistbank.org';
// 與 /api/species/taxonomy 一致，透過 3LXR 別名自動偵測最新 COL Extended Release
const COL_LATEST_RELEASE_ALIAS = '3LXR';
const COL_DATASET_CACHE_TTL_MS = 60 * 60 * 1000; // 1 小時快取
const EBIRD_TAXONOMY_URL = 'https://api.ebird.org/v2/ref/taxonomy/ebird';
const EBIRD_TAXONOMY_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 小時快取

interface ColDatasetInfo {
  key: string;
  alias: string;
  version: string;
  issued: string;
}

interface EbirdTaxonEntry {
  speciesCode: string;
  sciName: string;
  comName: string;
  category: string;
}

interface EbirdTaxonomyIndex {
  speciesBySciName: Map<string, EbirdTaxonEntry>;
  issfBySciName: Map<string, EbirdTaxonEntry>;
}

let cachedColDataset: { info: ColDatasetInfo; expiresAt: number } | null = null;
let cachedEbirdTaxonomy: { index: EbirdTaxonomyIndex; expiresAt: number } | null = null;
let inFlightEbirdTaxonomy: Promise<EbirdTaxonomyIndex> | null = null;

const IUCN_MAP: Record<string, string> = {
  EX: 'Extinct',
  EW: 'Extinct in the Wild',
  CR: 'Critically Endangered',
  EN: 'Endangered',
  VU: 'Vulnerable',
  NT: 'Near Threatened',
  LC: 'Least Concern',
  DD: 'Data Deficient',
  NE: 'Not Evaluated',
  RE: 'Regionally Extinct',
  NA: 'Not Applicable',
  'LR/lc': 'Least Concern (Old)',
  'LR/nt': 'Near Threatened (Old)',
  'LR/cd': 'Conservation Dependent',
};

// 與 SpeciesDetailEditor 中下拉選單對應的標準 IUCN 代碼
const VALID_IUCN_CODES = new Set(['LC', 'NT', 'VU', 'EN', 'CR', 'EW', 'EX', 'DD', 'NE']);

type SpeciesTable = 'species' | 'plant_species' | 'fungi_species' | 'algae_species';

interface RankEntry {
  eng?: string | null;
  chi?: string | null;
}

interface ColTaxonomyResult {
  scientific_name_col: string;
  usage_id: string;
  synonyms: string;
  author: string;
  phylum: string;
  class_name: string;
  order: string;
  family: string;
  genus: string;
  remark: string;
}

/**
 * 清理學名字串，移除資料庫後綴與命名者/年份（對齊 scripts/sync_inat_col_iucn.py 的 clean_scientific_name）
 */
function cleanScientificName(name: string): string {
  if (!name) return '';
  let cleaned = String(name).replace(/\u00a0/g, ' ');
  cleaned = cleaned.replace(/_\d+$/, '');
  cleaned = cleaned.replace(/\s*\([^)]*\)/g, '');
  cleaned = cleaned.replace(/\s*,?\s*\d{4}$/, '');
  const parts = cleaned.trim().split(/\s+/).filter(Boolean);
  if (parts.length > 2) {
    if (['ssp.', 'subsp.', 'var.'].includes(parts[2].toLowerCase())) {
      return parts.slice(0, 4).join(' ');
    }
    return parts.slice(0, 2).join(' ');
  }
  return cleaned.trim();
}

/**
 * 計算兩個字串的相似度比例（對齊 Python difflib.SequenceMatcher.ratio 的核心匹配邏輯）
 */
function sequenceSimilarity(a: string, b: string): number {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  if (a === b) return 1;

  // 使用最長公共子序列 / 區塊匹配近似 SequenceMatcher ratio
  const matches = countMatchingBlocks(a, b, 0, a.length, 0, b.length);
  return (2 * matches) / (a.length + b.length);
}

function countMatchingBlocks(
  a: string,
  b: string,
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): number {
  let bestI = aStart;
  let bestJ = bStart;
  let bestSize = 0;

  const prev = new Int32Array(bEnd - bStart + 1);
  for (let i = aStart; i < aEnd; i++) {
    const curr = new Int32Array(bEnd - bStart + 1);
    for (let j = bStart; j < bEnd; j++) {
      if (a[i] === b[j]) {
        const size = prev[j - bStart] + 1;
        curr[j - bStart + 1] = size;
        if (size > bestSize) {
          bestSize = size;
          bestI = i - size + 1;
          bestJ = j - size + 1;
        }
      }
    }
    prev.set(curr);
  }

  if (bestSize === 0) return 0;

  let total = bestSize;
  if (aStart < bestI && bStart < bestJ) {
    total += countMatchingBlocks(a, b, aStart, bestI, bStart, bestJ);
  }
  if (bestI + bestSize < aEnd && bestJ + bestSize < bEnd) {
    total += countMatchingBlocks(a, b, bestI + bestSize, aEnd, bestJ + bestSize, bEnd);
  }
  return total;
}

async function fetchJsonWithRetry(
  url: string,
  options: RequestInit = {},
  maxRetries = 3
): Promise<{ status: number; data: unknown }> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch(url, {
        ...options,
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timeoutId);

      if (res.status === 404) {
        return { status: 404, data: null };
      }

      if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, Math.pow(2, attempt) * 1000));
        continue;
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }

      const data = await res.json();
      return { status: res.status, data };
    } catch (err) {
      clearTimeout(timeoutId);
      lastError = err;
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, Math.pow(2, attempt) * 1000));
        continue;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function fetchInatTaxonId(scientificName: string): Promise<{ taxonId: number | null; inatName: string | null }> {
  const queryName = cleanScientificName(scientificName);
  if (!queryName) return { taxonId: null, inatName: null };

  const params = new URLSearchParams({
    q: queryName,
    per_page: '10',
    fields: '(id:!t,name:!t,matched_term:!t)',
  });

  const { data } = await fetchJsonWithRetry(`${INAT_BASE_URL}/taxa/autocomplete?${params.toString()}`);
  const results = (data as { results?: Array<{ id?: number; name?: string; matched_term?: string }> })?.results ?? [];
  const normalizedQuery = queryName.toLowerCase();

  for (const item of results) {
    const targetName = item.name || '';
    const matchedName = item.matched_term || '';
    if (
      targetName.toLowerCase() === normalizedQuery ||
      matchedName.toLowerCase() === normalizedQuery
    ) {
      return { taxonId: item.id ?? null, inatName: targetName || null };
    }
  }

  const closeMatches: Array<{ similarity: number; item: { id?: number; name?: string; matched_term?: string } }> = [];
  for (const item of results) {
    const matchedName = item.matched_term || '';
    if (!matchedName) continue;
    const similarity = sequenceSimilarity(normalizedQuery, matchedName.toLowerCase());
    if (similarity >= 0.95) {
      closeMatches.push({ similarity, item });
    }
  }

  if (closeMatches.length > 0) {
    const bestSimilarity = Math.max(...closeMatches.map((m) => m.similarity));
    const bestMatches = closeMatches.filter((m) => m.similarity === bestSimilarity).map((m) => m.item);
    if (bestMatches.length === 1) {
      return { taxonId: bestMatches[0].id ?? null, inatName: bestMatches[0].name ?? null };
    }
  }

  return { taxonId: null, inatName: null };
}

interface InatNode {
  name?: string;
  rank?: string;
  preferred_common_name?: string;
  ancestors?: InatNode[];
}

async function fetchInatTaxonomy(taxonId: number): Promise<{
  inatName: string | null;
  rankMap: Record<string, RankEntry> | null;
  commonNameChi: string | null;
  commonNameEng: string | null;
}> {
  const fields =
    '(name:!t,rank:!t,preferred_common_name:!t,ancestors:(name:!t,rank:!t,preferred_common_name:!t))';

  let mainNode: InatNode | null = null;
  let commonNameChi: string | null = null;
  let commonNameEng: string | null = null;

  for (const locale of ['zh-HK', 'zh-TW', 'en'] as const) {
    const params = new URLSearchParams({ fields, locale });
    const { data } = await fetchJsonWithRetry(`${INAT_BASE_URL}/taxa/${taxonId}?${params.toString()}`);
    const results = (data as { results?: InatNode[] })?.results ?? [];
    if (results.length > 0 && results[0].ancestors && results[0].ancestors.length > 0) {
      mainNode = results[0];
      if (locale === 'zh-HK' || locale === 'zh-TW') {
        commonNameChi = results[0].preferred_common_name || null;
      } else {
        commonNameEng = results[0].preferred_common_name || null;
      }
      break;
    }
  }

  if (!mainNode) {
    return { inatName: null, rankMap: null, commonNameChi: null, commonNameEng: null };
  }

  const nodes = [...(mainNode.ancestors ?? []), mainNode];
  const rankMap: Record<string, RankEntry> = {};
  for (const node of nodes) {
    if (node.rank) {
      rankMap[node.rank] = {
        eng: node.name ?? null,
        chi: node.preferred_common_name ?? null,
      };
    }
  }

  // 補齊中文階層與中文名（zh-HK -> zh-TW）
  for (const locale of ['zh-HK', 'zh-TW'] as const) {
    const allHaveChi = Object.values(rankMap).every((v) => Boolean(v.chi));
    if (allHaveChi && commonNameChi) break;

    const params = new URLSearchParams({
      fields: '(ancestors:(rank:!t,preferred_common_name:!t),preferred_common_name:!t)',
      locale,
    });
    const { data } = await fetchJsonWithRetry(`${INAT_BASE_URL}/taxa/${taxonId}?${params.toString()}`);
    const results = (data as { results?: InatNode[] })?.results ?? [];
    if (!results.length) continue;

    if (!commonNameChi && results[0].preferred_common_name) {
      commonNameChi = results[0].preferred_common_name;
    }

    const localizedNodes = [...(results[0].ancestors ?? []), results[0]];
    for (const node of localizedNodes) {
      if (node.rank && rankMap[node.rank] && !rankMap[node.rank].chi && node.preferred_common_name) {
        rankMap[node.rank].chi = node.preferred_common_name;
      }
    }
  }

  // 補齊英文名（en）
  if (!commonNameEng) {
    const params = new URLSearchParams({
      fields: '(preferred_common_name:!t)',
      locale: 'en',
    });
    const { data } = await fetchJsonWithRetry(`${INAT_BASE_URL}/taxa/${taxonId}?${params.toString()}`);
    const results = (data as { results?: InatNode[] })?.results ?? [];
    if (results.length > 0 && results[0].preferred_common_name) {
      commonNameEng = results[0].preferred_common_name;
    }
  }

  return {
    inatName: mainNode.name ?? null,
    rankMap,
    commonNameChi,
    commonNameEng,
  };
}

/**
 * 透過 ChecklistBank 的 3LXR 別名自動偵測最新 COL 資料集版本與 key（附 1 小時快取）
 */
async function resolveLatestColDataset(): Promise<ColDatasetInfo> {
  if (cachedColDataset && Date.now() < cachedColDataset.expiresAt) {
    return cachedColDataset.info;
  }

  try {
    const { status, data } = await fetchJsonWithRetry(
      `${COL_BASE_URL}/dataset/${COL_LATEST_RELEASE_ALIAS}`,
      {},
      2
    );
    if (status === 200 && data && typeof data === 'object') {
      const meta = data as { key?: number | string; alias?: string; version?: string; issued?: string };
      const info: ColDatasetInfo = {
        key: meta.key !== undefined && meta.key !== null ? String(meta.key) : COL_LATEST_RELEASE_ALIAS,
        alias: meta.alias || COL_LATEST_RELEASE_ALIAS,
        version: meta.version || '',
        issued: meta.issued || '',
      };
      cachedColDataset = {
        info,
        expiresAt: Date.now() + COL_DATASET_CACHE_TTL_MS,
      };
      return info;
    }
  } catch (err) {
    console.warn('[SpeciesSyncLookup API] 無法取得最新 COL 資料集版本資訊，將直接使用 3LXR 別名:', err);
  }

  return {
    key: COL_LATEST_RELEASE_ALIAS,
    alias: COL_LATEST_RELEASE_ALIAS,
    version: '',
    issued: '',
  };
}

async function fetchColSynonyms(usageId: string, datasetKey: string): Promise<string> {
  const { data } = await fetchJsonWithRetry(
    `${COL_BASE_URL}/dataset/${encodeURIComponent(datasetKey)}/taxon/${encodeURIComponent(usageId)}/synonyms`
  );
  const synData = (data ?? {}) as Record<string, unknown>;
  const names: string[] = [];

  for (const category of ['heterotypic', 'homotypic', 'misapplied']) {
    const items = Array.isArray(synData[category]) ? (synData[category] as unknown[]) : [];
    for (const item of items) {
      const group = Array.isArray(item) ? item : [item];
      for (const synonym of group) {
        const synObj = synonym as { name?: { scientificName?: string } };
        const sciName = synObj?.name?.scientificName;
        if (sciName) {
          names.push(sciName);
        }
      }
    }
  }

  return Array.from(new Set(names)).join(', ');
}

async function fetchColTaxonomy(scientificName: string, datasetKey: string): Promise<ColTaxonomyResult> {
  const result: ColTaxonomyResult = {
    scientific_name_col: '',
    usage_id: '',
    synonyms: '',
    author: '',
    phylum: '',
    class_name: '',
    order: '',
    family: '',
    genus: '',
    remark: '',
  };

  const params = new URLSearchParams({
    q: scientificName,
    type: 'exact',
  });

  const encodedDatasetKey = encodeURIComponent(datasetKey);
  const { data } = await fetchJsonWithRetry(
    `${COL_BASE_URL}/dataset/${encodedDatasetKey}/nameusage/search?${params.toString()}`
  );
  const rawResults = (data as {
    result?: Array<{
      id?: string;
      usage?: {
        status?: string;
        name?: { rank?: string };
        accepted?: { id?: string; label?: string };
      };
    }>;
  })?.result ?? [];

  const speciesResults = rawResults.filter((item) => {
    const rank = (item.usage?.name?.rank || '').toLowerCase();
    return rank === 'species' || rank === 'subspecies';
  });

  let finalId: string | null = null;
  for (const item of speciesResults) {
    const status = item.usage?.status;
    if (status === 'accepted' && item.id) {
      finalId = item.id;
      break;
    }
    if ((status === 'synonym' || status === 'ambiguous synonym') && item.usage?.accepted?.id) {
      finalId = item.usage.accepted.id;
      result.remark = `Synonym of ${item.usage.accepted.label || ''} (usage id: ${finalId})`;
      break;
    }
  }

  if (!finalId) {
    result.remark = 'Not Found';
    return result;
  }

  const [taxonRes, classRes, synonyms] = await Promise.all([
    fetchJsonWithRetry(`${COL_BASE_URL}/dataset/${encodedDatasetKey}/taxon/${encodeURIComponent(finalId)}`),
    fetchJsonWithRetry(`${COL_BASE_URL}/dataset/${encodedDatasetKey}/taxon/${encodeURIComponent(finalId)}/classification`),
    fetchColSynonyms(finalId, datasetKey),
  ]);

  const taxonInfo = (taxonRes.data ?? {}) as {
    name?: { scientificName?: string; authorship?: string };
  };
  result.scientific_name_col = taxonInfo.name?.scientificName || '';
  result.usage_id = finalId;
  result.author = taxonInfo.name?.authorship || '';

  const classification = Array.isArray(classRes.data)
    ? (classRes.data as Array<{ rank?: string; name?: string }>)
    : [];
  for (const item of classification) {
    const rank = (item.rank || '').toLowerCase();
    const name = item.name || '';
    if (rank === 'phylum') result.phylum = name;
    else if (rank === 'class') result.class_name = name;
    else if (rank === 'order') result.order = name;
    else if (rank === 'family') result.family = name;
    else if (rank === 'genus') result.genus = name;
  }

  result.synonyms = synonyms;
  return result;
}

async function fetchIucnStatus(scientificName: string): Promise<{
  code: string;
  label: string;
  year: number | null;
  remark: string;
}> {
  const tokens = getIucnApiTokens();
  if (tokens.length === 0) {
    return { code: '', label: '', year: null, remark: 'Skipped: IUCN_API_TOKEN not configured' };
  }

  const cleanedName = cleanScientificName(scientificName);
  const parts = cleanedName.split(/\s+/).filter(Boolean);
  if (parts.length < 2) {
    return { code: '', label: '', year: null, remark: '' };
  }

  const params = new URLSearchParams({
    genus_name: parts[0],
    species_name: parts[1],
  });
  if (parts.length >= 4 && ['ssp.', 'subsp.', 'var.'].includes(parts[2].toLowerCase())) {
    params.set('infra_name', parts[3]);
  } else if (parts.length >= 3 && !['ssp.', 'subsp.', 'var.'].includes(parts[2].toLowerCase())) {
    params.set('infra_name', parts[2]);
  }

  const url = `https://api.iucnredlist.org/api/v4/taxa/scientific_name?${params.toString()}`;
  let status = 0;
  let data: unknown = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    const acquired = acquireIucnToken();
    const activeToken = acquired.token || tokens[attempt % tokens.length];
    await waitForIucnRequestSlot();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${activeToken}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timeoutId);
      status = res.status;

      if (res.status === 404) {
        recordIucnRequestSuccess();
        data = null;
        break;
      }

      if (res.status === 429) {
        const retryHeader = res.headers.get('retry-after');
        const parsedRetry = retryHeader ? parseInt(retryHeader, 10) : NaN;
        const waitSeconds = Number.isFinite(parsedRetry) && parsedRetry > 0 ? parsedRetry : 15;
        recordIucnRateLimitHit(waitSeconds);
        throw new Error(`HTTP 429 Rate Limited (Retry-After: ${waitSeconds}s)`);
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }

      recordIucnRequestSuccess();
      data = await res.json();
      break;
    } catch (err) {
      clearTimeout(timeoutId);
      if (attempt >= 1) {
        throw err;
      }
    }
  }

  if (status === 404 || !data) {
    return { code: '', label: '', year: null, remark: '' };
  }

  const assessments = (data as {
    assessments?: Array<{ latest?: boolean; red_list_category_code?: string; year_published?: string | number }>;
  })?.assessments ?? [];
  const latest = assessments.find((a) => a.latest);
  if (!latest?.red_list_category_code) {
    return { code: '', label: '', year: null, remark: '' };
  }

  const rawCode = latest.red_list_category_code;
  const label = IUCN_MAP[rawCode] || rawCode;
  // 標準化舊版代碼以便對應表單下拉選單
  const normalizedCode = VALID_IUCN_CODES.has(rawCode)
    ? rawCode
    : rawCode === 'LR/lc'
      ? 'LC'
      : rawCode === 'LR/nt'
        ? 'NT'
        : '';

  const parsedYear =
    latest.year_published !== undefined && latest.year_published !== null && latest.year_published !== ''
      ? parseInt(String(latest.year_published).trim(), 10)
      : NaN;
  const year = Number.isInteger(parsedYear) && parsedYear >= 1900 && parsedYear <= 2100 ? parsedYear : null;

  return { code: normalizedCode, label, year, remark: '' };
}

/**
 * 載入並快取 eBird Taxonomy v2（species + issf），建立學名 -> speciesCode 索引
 */
async function loadEbirdTaxonomyIndex(token: string): Promise<EbirdTaxonomyIndex> {
  if (cachedEbirdTaxonomy && Date.now() < cachedEbirdTaxonomy.expiresAt) {
    return cachedEbirdTaxonomy.index;
  }

  if (inFlightEbirdTaxonomy) {
    return inFlightEbirdTaxonomy;
  }

  inFlightEbirdTaxonomy = (async () => {
    const params = new URLSearchParams({
      fmt: 'json',
      cat: 'species,issf',
    });
    const { data } = await fetchJsonWithRetry(
      `${EBIRD_TAXONOMY_URL}?${params.toString()}`,
      {
        headers: {
          'X-eBirdApiToken': token,
          Accept: 'application/json',
        },
      },
      2
    );

    const speciesBySciName = new Map<string, EbirdTaxonEntry>();
    const issfBySciName = new Map<string, EbirdTaxonEntry>();

    if (Array.isArray(data)) {
      for (const item of data as Array<{
        speciesCode?: string;
        sciName?: string;
        comName?: string;
        category?: string;
      }>) {
        if (!item?.speciesCode || !item?.sciName) continue;
        const entry: EbirdTaxonEntry = {
          speciesCode: item.speciesCode.trim(),
          sciName: item.sciName.trim(),
          comName: (item.comName || '').trim(),
          category: (item.category || '').trim(),
        };
        const key = entry.sciName.toLowerCase();
        if (entry.category === 'species') {
          if (!speciesBySciName.has(key)) speciesBySciName.set(key, entry);
        } else if (entry.category === 'issf') {
          if (!issfBySciName.has(key)) issfBySciName.set(key, entry);
        }
      }
    }

    const index: EbirdTaxonomyIndex = { speciesBySciName, issfBySciName };
    cachedEbirdTaxonomy = {
      index,
      expiresAt: Date.now() + EBIRD_TAXONOMY_CACHE_TTL_MS,
    };
    return index;
  })().finally(() => {
    inFlightEbirdTaxonomy = null;
  });

  return inFlightEbirdTaxonomy;
}

/**
 * 依據候選學名查詢 eBird speciesCode（僅在 class_eng 為 Aves 時呼叫）
 */
async function fetchEbirdSpeciesCode(candidateNames: string[]): Promise<{
  speciesCode: string;
  comName: string;
  matchedSciName: string;
  remark: string;
}> {
  const token = process.env.EBIRD_API_TOKEN;
  if (!token) {
    return {
      speciesCode: '',
      comName: '',
      matchedSciName: '',
      remark: 'Skipped: EBIRD_API_TOKEN not configured',
    };
  }

  const index = await loadEbirdTaxonomyIndex(token);

  // 依序展開候選學名：完整學名、清理後學名、以及若為三名法則補上二名法 fallback
  const normalizedCandidates: string[] = [];
  const seen = new Set<string>();
  const addCandidate = (raw: string) => {
    const trimmed = raw.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      normalizedCandidates.push(trimmed);
    }
  };

  for (const name of candidateNames) {
    if (!name) continue;
    addCandidate(name);
    const cleaned = cleanScientificName(name);
    addCandidate(cleaned);
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length > 2) {
      addCandidate(`${parts[0]} ${parts[1]}`);
    }
  }

  for (const candidate of normalizedCandidates) {
    const key = candidate.toLowerCase();
    const isTrinomial = candidate.split(/\s+/).length >= 3;
    const hit = isTrinomial
      ? (index.issfBySciName.get(key) || index.speciesBySciName.get(key))
      : (index.speciesBySciName.get(key) || index.issfBySciName.get(key));

    if (hit) {
      return {
        speciesCode: hit.speciesCode,
        comName: hit.comName,
        matchedSciName: hit.sciName,
        remark: '',
      };
    }
  }

  return {
    speciesCode: '',
    comName: '',
    matchedSciName: '',
    remark: 'Not Found in eBird Taxonomy',
  };
}

/**
 * 從完整學名拆出種小名與亞種小名（對齊資料庫 species_eng / sub_species_eng 格式）
 */
function extractEpithets(scientificName: string, rankMap: Record<string, RankEntry> | null): {
  speciesEpithet: string;
  subSpeciesEpithet: string;
} {
  const speciesFull = rankMap?.species?.eng || '';
  const subSpeciesFull = rankMap?.subspecies?.eng || '';

  let speciesEpithet = '';
  let subSpeciesEpithet = '';

  if (speciesFull) {
    const parts = speciesFull.trim().split(/\s+/);
    speciesEpithet = parts.length >= 2 ? parts[1] : parts[0];
  } else {
    const cleanedParts = cleanScientificName(scientificName).split(/\s+/);
    if (cleanedParts.length >= 2) {
      speciesEpithet = cleanedParts[1];
    }
  }

  if (subSpeciesFull) {
    const parts = subSpeciesFull.trim().split(/\s+/);
    subSpeciesEpithet = parts[parts.length - 1] || '';
  } else {
    const cleanedParts = cleanScientificName(scientificName).split(/\s+/);
    if (cleanedParts.length >= 4 && ['ssp.', 'subsp.', 'var.'].includes(cleanedParts[2].toLowerCase())) {
      subSpeciesEpithet = cleanedParts[3];
    } else if (cleanedParts.length >= 3 && !['ssp.', 'subsp.', 'var.'].includes(cleanedParts[2].toLowerCase())) {
      subSpeciesEpithet = cleanedParts[2];
    }
  }

  return { speciesEpithet, subSpeciesEpithet };
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();

    // 驗證登入與管理員權限
    let userId: string | undefined;
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      userId = user.id;
    } else {
      const { data: { session } } = await supabase.auth.getSession();
      userId = session?.user?.id;
    }

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .maybeSingle();

    if (profile?.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const rawName = typeof body.scientificName === 'string' ? body.scientificName : '';
    const table: SpeciesTable =
      body.table === 'plant_species' || body.table === 'fungi_species' || body.table === 'algae_species'
        ? body.table
        : 'species';

    const originalName = rawName.replace(/\u00a0/g, ' ').trim();
    if (!originalName) {
      return NextResponse.json({ error: 'Scientific name is required' }, { status: 400 });
    }

    let taxonId: number | null = null;
    let inatName: string | null = null;
    let inatRankMap: Record<string, RankEntry> | null = null;
    let commonNameChi: string | null = null;
    let commonNameEng: string | null = null;
    let colTaxonomy: ColTaxonomyResult | null = null;
    let remark = '';
    let iucnCode = '';
    let iucnLabel = '';
    let iucnYear: number | null = null;
    let iucnRemark = '';
    let ebirdSpeciesCode = '';
    let ebirdComName = '';
    let ebirdRemark = '';
    let usedColFallback = false;

    // 預先解析最新 COL 資料集版本（3LXR）
    const colDataset = await resolveLatestColDataset();

    // 1. 先查 iNaturalist
    try {
      const idRes = await fetchInatTaxonId(originalName);
      taxonId = idRes.taxonId;
      inatName = idRes.inatName;
      if (taxonId) {
        const taxRes = await fetchInatTaxonomy(taxonId);
        inatName = taxRes.inatName;
        inatRankMap = taxRes.rankMap;
        commonNameChi = taxRes.commonNameChi;
        commonNameEng = taxRes.commonNameEng;
      }
    } catch (err) {
      remark = `iNaturalist request failed: ${err instanceof Error ? err.message : String(err)}`;
    }

    // 2. 若 iNaturalist 找不到，以 COL 作為 fallback，再用 COL 接受學名回查 iNaturalist
    if (!taxonId || !inatName) {
      try {
        colTaxonomy = await fetchColTaxonomy(originalName, colDataset.key);
        usedColFallback = true;
      } catch (err) {
        return NextResponse.json({
          found: false,
          error: `COL fallback request failed: ${err instanceof Error ? err.message : String(err)}`,
        }, { status: 502 });
      }

      const colName = colTaxonomy.scientific_name_col;
      if (colName) {
        try {
          const idRes = await fetchInatTaxonId(colName);
          taxonId = idRes.taxonId;
          inatName = idRes.inatName;
          if (taxonId) {
            const taxRes = await fetchInatTaxonomy(taxonId);
            inatName = taxRes.inatName;
            inatRankMap = taxRes.rankMap;
            commonNameChi = taxRes.commonNameChi;
            commonNameEng = taxRes.commonNameEng;
          }
        } catch (err) {
          remark = `iNaturalist request failed after COL fallback: ${err instanceof Error ? err.message : String(err)}`;
        }
      }
    }

    // 若 iNat 仍找不到，但 COL 有找到基本資料，仍回傳 COL 資料讓使用者決定是否採用
    const resolvedScientificName = inatName || colTaxonomy?.scientific_name_col || '';
    if (!resolvedScientificName) {
      return NextResponse.json({
        found: false,
        remark: colTaxonomy?.remark
          ? `iNaturalist taxon not found after COL fallback; ${colTaxonomy.remark}`
          : remark || 'Species not found in iNaturalist or Catalogue of Life',
      });
    }

    // 3. 若尚未查過 COL，使用 iNat 學名查詢 COL
    if (!colTaxonomy && inatName) {
      try {
        colTaxonomy = await fetchColTaxonomy(inatName, colDataset.key);
      } catch (err) {
        remark = `COL request failed: ${err instanceof Error ? err.message : String(err)}`;
      }
    }

    // 4. 查詢 IUCN 狀態
    try {
      const iucnRes = await fetchIucnStatus(resolvedScientificName);
      iucnCode = iucnRes.code;
      iucnLabel = iucnRes.label;
      iucnYear = iucnRes.year;
      iucnRemark = iucnRes.remark;
    } catch (err) {
      iucnRemark = `Request failed: ${err instanceof Error ? err.message : String(err)}`;
    }

    // 5. 組合各欄位值
    const { speciesEpithet, subSpeciesEpithet } = extractEpithets(resolvedScientificName, inatRankMap);
    const phylumEng = inatRankMap?.phylum?.eng || colTaxonomy?.phylum || '';
    const classEng = inatRankMap?.class?.eng || colTaxonomy?.class_name || '';
    const orderEng = inatRankMap?.order?.eng || colTaxonomy?.order || '';
    const familyEng = inatRankMap?.family?.eng || colTaxonomy?.family || '';
    const genusEng = inatRankMap?.genus?.eng || colTaxonomy?.genus || '';

    // 5.5 若為動物資料表且綱為 Aves（鳥類），自動查詢 eBird speciesCode
    const isAves = table === 'species' && classEng.trim().toLowerCase() === 'aves';
    if (isAves) {
      try {
        const synonymsList = (colTaxonomy?.synonyms || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const ebirdCandidates = [
          resolvedScientificName,
          originalName,
          colTaxonomy?.scientific_name_col || '',
          ...synonymsList,
        ];
        const ebirdRes = await fetchEbirdSpeciesCode(ebirdCandidates);
        ebirdSpeciesCode = ebirdRes.speciesCode;
        ebirdComName = ebirdRes.comName;
        ebirdRemark = ebirdRes.remark;
      } catch (err) {
        ebirdRemark = `Request failed: ${err instanceof Error ? err.message : String(err)}`;
      }
    }

    // 學名修訂備註（對齊 scripts/sync_inat_col_iucn.py）
    let revisionNoteEng = '';
    let revisionNoteChi = '';
    const nameWasRevised =
      cleanScientificName(originalName).toLowerCase() !== cleanScientificName(resolvedScientificName).toLowerCase();
    if (nameWasRevised) {
      const nameSource = usedColFallback ? 'COL' : 'iNaturalist';
      revisionNoteEng = `Taxonomic Update: The scientific name has been revised from ${originalName} to ${resolvedScientificName} following ${nameSource}.`;
      revisionNoteChi = `分類更新：根據 ${nameSource} 分類標準，學名已從 ${originalName} 修訂為 ${resolvedScientificName}。`;
    }

    // 依目標資料表組裝要填入表單的欄位
    const fields: Record<string, string | number | null> = {
      scientific_name: resolvedScientificName,
    };

    if (taxonId) fields.inat_id = taxonId;
    if (colTaxonomy?.usage_id) fields.col_usage_id = colTaxonomy.usage_id;
    if (colTaxonomy?.author) fields.author = colTaxonomy.author;
    if (colTaxonomy?.synonyms) fields.alias_scientific_name = colTaxonomy.synonyms;
    if (commonNameChi) fields.common_name_chi = commonNameChi;
    if (commonNameEng) fields.common_name_eng = commonNameEng;

    if (table === 'plant_species') {
      if (familyEng) fields.family_eng = familyEng;
      if (genusEng) fields.genus_eng = genusEng;
      if (revisionNoteEng) fields.remark_eng = revisionNoteEng;
      if (revisionNoteChi) fields.remark_chi = revisionNoteChi;
    } else {
      if (phylumEng) fields.phylum_eng = phylumEng;
      if (classEng) fields.class_eng = classEng;
      if (orderEng) fields.order_eng = orderEng;
      if (familyEng) fields.family_eng = familyEng;
      if (genusEng) fields.genus_eng = genusEng;
      if (speciesEpithet) fields.species_eng = speciesEpithet;
      if (subSpeciesEpithet) fields.sub_species_eng = subSpeciesEpithet;
      if (iucnCode) fields.iucn = iucnCode;
      if (iucnYear) fields.iucn_year = iucnYear;
      if (isAves) {
        fields.taxa_group = 'Bird';
        if (ebirdSpeciesCode) fields.ebird_species_code = ebirdSpeciesCode;
      }
      if (revisionNoteEng) fields.remarks_eng = revisionNoteEng;
      if (revisionNoteChi) fields.remarks_chi = revisionNoteChi;
    }

    // 6. 檢查目標資料表是否已存在重複物種（以學名或 inat_id 比對）
    let existingSpecies: { taxa_id: string; scientific_name: string; common_name_chi?: string | null } | null = null;
    const orFilters = [`scientific_name.ilike.${resolvedScientificName}`];
    if (taxonId) {
      orFilters.push(`inat_id.eq.${taxonId}`);
    }
    const { data: dupRows } = await supabase
      .from(table)
      .select('taxa_id, scientific_name, common_name_chi')
      .or(orFilters.join(','))
      .limit(1);

    if (dupRows && dupRows.length > 0) {
      existingSpecies = dupRows[0] as { taxa_id: string; scientific_name: string; common_name_chi?: string | null };
    }

    return NextResponse.json({
      found: true,
      fields,
      meta: {
        originalName,
        resolvedName: resolvedScientificName,
        nameWasRevised,
        inatFound: Boolean(taxonId),
        colFound: Boolean(colTaxonomy?.usage_id),
        colRemark: colTaxonomy?.remark || remark || '',
        colDatasetKey: colDataset.key,
        colDatasetAlias: colDataset.alias,
        colDatasetVersion: colDataset.version,
        iucnCode,
        iucnLabel,
        iucnYear,
        iucnRemark,
        isAves,
        ebirdFound: Boolean(ebirdSpeciesCode),
        ebirdSpeciesCode,
        ebirdComName,
        ebirdRemark,
        existingSpecies,
        taxonomyChiHints: {
          phylum: inatRankMap?.phylum?.chi || null,
          class: inatRankMap?.class?.chi || null,
          order: inatRankMap?.order?.chi || null,
          family: inatRankMap?.family?.chi || null,
          genus: inatRankMap?.genus?.chi || null,
        },
      },
    });
  } catch (err) {
    console.error('[SpeciesSyncLookup API] Error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
