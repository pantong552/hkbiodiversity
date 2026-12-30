import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import {
  acquireIucnToken,
  getIucnApiTokens,
  recordIucnRateLimitHit,
  recordIucnRequestSuccess,
  waitForIucnRequestSlot,
} from '@/utils/iucnTokens';

const IUCN_API_URL = 'https://api.iucnredlist.org/api/v4/taxa/scientific_name';
const MAX_BATCH_SIZE = 50;
const CONCURRENCY = 3;
const INLINE_RETRY_MAX_SECONDS = 5;
const IUCN_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 小時快取

interface CachedIucnValue {
  code: string;
  label: string;
  year: number | null;
  notFound: boolean;
  expiresAt: number;
}

const iucnResultCache = new Map<string, CachedIucnValue>();

class RateLimitError extends Error {
  retryAfterSeconds: number;
  constructor(retryAfterSeconds: number) {
    super(`IUCN API rate limited (Retry-After: ${retryAfterSeconds}s)`);
    this.name = 'RateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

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

const LONG_TO_SHORT: Record<string, string> = {
  extinct: 'EX',
  'extinct in the wild': 'EW',
  'critically endangered': 'CR',
  endangered: 'EN',
  vulnerable: 'VU',
  'near threatened': 'NT',
  'least concern': 'LC',
  'data deficient': 'DD',
  'not evaluated': 'NE',
  'regionally extinct': 'RE',
  'not applicable': 'NA',
};

const VALID_IUCN_CODES = new Set(['EX', 'EW', 'CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'NE', 'RE', 'NA']);

interface BatchRequestItem {
  table: 'species' | 'fungi_species' | 'algae_species';
  taxa_id: string;
  scientific_name: string;
  current_iucn?: string | null;
  current_iucn_year?: number | string | null;
}

export interface IucnBatchResultItem {
  table: 'species' | 'fungi_species' | 'algae_species';
  taxa_id: string;
  scientific_name: string;
  old_iucn: string;
  old_iucn_year: number | null;
  new_iucn: string;
  new_iucn_label: string;
  assessment_year: number | null;
  status: 'changed' | 'unchanged' | 'not_found' | 'error';
  error?: string;
}

function parseIucnYear(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const parsed = typeof raw === 'number' ? raw : parseInt(String(raw).trim(), 10);
  if (!Number.isInteger(parsed) || parsed < 1900 || parsed > 2100) return null;
  return parsed;
}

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

function normalizeIucnCode(raw: string | null | undefined): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const upper = trimmed.toUpperCase();
  if (VALID_IUCN_CODES.has(upper)) return upper;
  const lower = trimmed.toLowerCase();
  if (lower === 'lr/lc') return 'LC';
  if (lower === 'lr/nt' || lower === 'lr/cd') return 'NT';
  return LONG_TO_SHORT[lower] || trimmed;
}

async function fetchIucnSingle(
  scientificName: string,
  sharedRateLimitState: { retryAfterSeconds: number }
): Promise<{
  code: string;
  label: string;
  year: number | null;
  notFound: boolean;
}> {
  const cleanedName = cleanScientificName(scientificName);
  const parts = cleanedName.split(/\s+/).filter(Boolean);
  if (parts.length < 2) {
    return { code: '', label: '', year: null, notFound: true };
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

  const cacheKey = params.toString().toLowerCase();
  const cached = iucnResultCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return {
      code: cached.code,
      label: cached.label,
      year: cached.year,
      notFound: cached.notFound,
    };
  }

  // 若同批已觸發限流，直接跳出交給前端倒數續查（避免在 IP 限流期間繼續重試）
  if (sharedRateLimitState.retryAfterSeconds > 0) {
    throw new RateLimitError(sharedRateLimitState.retryAfterSeconds);
  }

  let lastError: unknown = null;
  for (let attempt = 0; attempt <= 2; attempt++) {
    // 再次檢查同批其他 worker 是否剛觸發 429
    if (sharedRateLimitState.retryAfterSeconds > 0) {
      throw new RateLimitError(sharedRateLimitState.retryAfterSeconds);
    }

    const { token } = acquireIucnToken();
    if (!token) {
      throw new Error('IUCN_API_TOKEN is not configured on the server');
    }

    // 依全局限速器排程平穩發送請求，避免爆發打爆 Cloudflare 每分鐘限額
    await waitForIucnRequestSlot();

    if (sharedRateLimitState.retryAfterSeconds > 0) {
      throw new RateLimitError(sharedRateLimitState.retryAfterSeconds);
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(`${IUCN_API_URL}?${params.toString()}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timeoutId);

      if (res.status === 404) {
        recordIucnRequestSuccess();
        const result = { code: '', label: '', year: null, notFound: true };
        iucnResultCache.set(cacheKey, { ...result, expiresAt: Date.now() + IUCN_CACHE_TTL_MS });
        return result;
      }

      if (res.status === 429) {
        const retryHeader = res.headers.get('retry-after');
        const parsedRetry = retryHeader ? parseInt(retryHeader, 10) : NaN;
        const waitSeconds = Number.isFinite(parsedRetry) && parsedRetry > 0 ? parsedRetry : 15;

        // IUCN API v4（Cloudflare）為 IP 層級限流，收到 429 時立即記錄並停止本批重試
        recordIucnRateLimitHit(waitSeconds);

        if (waitSeconds <= INLINE_RETRY_MAX_SECONDS && attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000));
          continue;
        }

        sharedRateLimitState.retryAfterSeconds = Math.max(
          sharedRateLimitState.retryAfterSeconds,
          waitSeconds
        );
        throw new RateLimitError(waitSeconds);
      }

      if (res.status >= 500 && attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, Math.pow(2, attempt) * 1000));
        continue;
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }

      recordIucnRequestSuccess();

      const data = (await res.json()) as {
        assessments?: Array<{
          latest?: boolean;
          red_list_category_code?: string;
          year_published?: string | number;
        }>;
      };

      const assessments = data.assessments ?? [];
      const latest = assessments.find((a) => a.latest);
      if (!latest?.red_list_category_code) {
        const result = { code: '', label: '', year: null, notFound: true };
        iucnResultCache.set(cacheKey, { ...result, expiresAt: Date.now() + IUCN_CACHE_TTL_MS });
        return result;
      }

      const rawCode = latest.red_list_category_code;
      const code = normalizeIucnCode(rawCode);
      const label = IUCN_MAP[rawCode] || IUCN_MAP[code] || rawCode;
      const year = parseIucnYear(latest.year_published);
      const result = { code, label, year, notFound: false };
      iucnResultCache.set(cacheKey, { ...result, expiresAt: Date.now() + IUCN_CACHE_TTL_MS });
      return result;
    } catch (err) {
      clearTimeout(timeoutId);
      if (err instanceof RateLimitError) {
        throw err;
      }
      lastError = err;
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, Math.pow(2, attempt) * 1000));
        continue;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  });

  await Promise.all(workers);
  return results;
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

    const tokens = getIucnApiTokens();
    if (tokens.length === 0) {
      return NextResponse.json(
        { error: 'IUCN_API_TOKEN is not configured on the server' },
        { status: 503 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawItems = Array.isArray(body.items) ? (body.items as BatchRequestItem[]) : [];

    if (rawItems.length === 0) {
      return NextResponse.json({ error: 'No species items provided' }, { status: 400 });
    }
    if (rawItems.length > MAX_BATCH_SIZE) {
      return NextResponse.json(
        { error: `Maximum ${MAX_BATCH_SIZE} items per batch request` },
        { status: 400 }
      );
    }

    const sharedRateLimitState = { retryAfterSeconds: 0 };
    const rateLimitedTaxaIds: string[] = [];

    const rawResults = await runWithConcurrency<BatchRequestItem, IucnBatchResultItem | null>(
      rawItems,
      CONCURRENCY,
      async (item) => {
        const table: 'species' | 'fungi_species' | 'algae_species' =
          item.table === 'fungi_species'
            ? 'fungi_species'
            : item.table === 'algae_species'
              ? 'algae_species'
              : 'species';
        const taxaId = String(item.taxa_id ?? '');
        const scientificName = String(item.scientific_name ?? '').trim();
        const oldRaw = String(item.current_iucn ?? '').trim();
        const oldNormalized = normalizeIucnCode(oldRaw);
        const oldYear = parseIucnYear(item.current_iucn_year);

        if (!scientificName) {
          return {
            table,
            taxa_id: taxaId,
            scientific_name: scientificName,
            old_iucn: oldRaw,
            old_iucn_year: oldYear,
            new_iucn: '',
            new_iucn_label: '',
            assessment_year: null,
            status: 'error',
            error: 'Empty scientific name',
          };
        }

        try {
          const fetched = await fetchIucnSingle(scientificName, sharedRateLimitState);
          if (fetched.notFound || !fetched.code) {
            return {
              table,
              taxa_id: taxaId,
              scientific_name: scientificName,
              old_iucn: oldRaw,
              old_iucn_year: oldYear,
              new_iucn: '',
              new_iucn_label: '',
              assessment_year: null,
              status: 'not_found',
            };
          }

          const iucnChanged = oldNormalized !== fetched.code || oldRaw !== fetched.code;
          const yearChanged = fetched.year !== null && oldYear !== fetched.year;
          const hasChanged = iucnChanged || yearChanged;
          return {
            table,
            taxa_id: taxaId,
            scientific_name: scientificName,
            old_iucn: oldRaw,
            old_iucn_year: oldYear,
            new_iucn: fetched.code,
            new_iucn_label: fetched.label,
            assessment_year: fetched.year,
            status: hasChanged ? 'changed' : 'unchanged',
          };
        } catch (err) {
          if (err instanceof RateLimitError) {
            rateLimitedTaxaIds.push(`${table}:${taxaId}`);
            return null;
          }
          return {
            table,
            taxa_id: taxaId,
            scientific_name: scientificName,
            old_iucn: oldRaw,
            old_iucn_year: oldYear,
            new_iucn: '',
            new_iucn_label: '',
            assessment_year: null,
            status: 'error',
            error: err instanceof Error ? err.message : String(err),
          };
        }
      }
    );

    const results = rawResults.filter((r): r is IucnBatchResultItem => r !== null);

    return NextResponse.json({
      results,
      rateLimited: sharedRateLimitState.retryAfterSeconds > 0,
      retryAfterSeconds: sharedRateLimitState.retryAfterSeconds,
      deferredKeys: rateLimitedTaxaIds,
    });
  } catch (err) {
    console.error('[IucnBatch API] Error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
