import { NextRequest, NextResponse } from 'next/server';

const BASE_URL = 'https://api.checklistbank.org';
const INAT_API_BASE = 'https://api.inaturalist.org/v1';
const COL_DATASET_KEY = '3LXR';
const WCVP_DATASET_KEY = '2000';

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonObject)
    : null;
}

function asObjectArray(value: unknown): JsonObject[] {
  return Array.isArray(value)
    ? value.map(asObject).filter((item): item is JsonObject => item !== null)
    : [];
}

function getUsageScientificName(usage: JsonObject | null): string {
  if (!usage) return '';
  const nameField = usage.name;
  if (typeof nameField === 'string') return nameField;
  const nameObj = asObject(nameField);
  if (typeof nameObj?.scientificName === 'string') return nameObj.scientificName;
  if (typeof usage.label === 'string') return usage.label;
  return '';
}

function getUsageAuthorship(usage: JsonObject | null): string {
  if (!usage) return '';
  if (typeof usage.authorship === 'string') return usage.authorship;
  const nameObj = asObject(usage.name);
  if (typeof nameObj?.authorship === 'string') return nameObj.authorship;
  return '';
}

/** 從多筆搜尋結果中優先挑選 accepted，其次 provisionally accepted，最後才是 synonym */
function pickBestSearchResult(results: JsonObject[]): JsonObject | null {
  if (results.length === 0) return null;

  const statusPriority = (item: JsonObject): number => {
    const usage = asObject(item.usage);
    const status = typeof usage?.status === 'string' ? usage.status.toLowerCase() : '';
    if (status === 'accepted') return 0;
    if (status === 'provisionally accepted') return 1;
    if (status === 'synonym' && asObject(usage?.accepted)?.id) return 2;
    if (status === 'synonym') return 3;
    return 4;
  };

  return [...results].sort((a, b) => statusPriority(a) - statusPriority(b))[0] ?? null;
}

async function searchDatasetUsage(
  datasetKey: string,
  name: string,
  allowFuzzyFallback: boolean
): Promise<JsonObject | null> {
  // 1. 優先精確比對學名，避免不同屬種被模糊匹配誤中
  const exactUrl = `${BASE_URL}/dataset/${encodeURIComponent(datasetKey)}/nameusage/search?q=${encodeURIComponent(name)}&content=SCIENTIFIC_NAME&type=EXACT&limit=10`;
  const exactRes = await fetch(exactUrl);
  if (exactRes.ok) {
    const exactData = asObject(await exactRes.json());
    const exactResults = asObjectArray(exactData?.result);
    const bestExact = pickBestSearchResult(exactResults);
    if (bestExact) return bestExact;
  }

  if (!allowFuzzyFallback) return null;

  // 2. COL 相容模式：精確比對查無資料時退回原本查詢方式
  const fallbackUrl = `${BASE_URL}/dataset/${encodeURIComponent(datasetKey)}/nameusage/search?q=${encodeURIComponent(name)}&limit=10`;
  const fallbackRes = await fetch(fallbackUrl);
  if (!fallbackRes.ok) return null;
  const fallbackData = asObject(await fallbackRes.json());
  const fallbackResults = asObjectArray(fallbackData?.result);
  return pickBestSearchResult(fallbackResults);
}

async function fetchTaxonomyFromDataset(
  datasetKey: string,
  name: string,
  options: { allowFuzzyFallback: boolean; includeVariety: boolean }
) {
  const result = await searchDatasetUsage(datasetKey, name, options.allowFuzzyFallback);
  if (!result) return null;

  const matchedUsage = asObject(result.usage);
  const matchedStatus = typeof matchedUsage?.status === 'string' ? matchedUsage.status.toLowerCase() : '';
  const acceptedUsage = asObject(matchedUsage?.accepted);

  // 若查詢命中 synonym 且有對應的 accepted usage，改查接受名以取得完整階層、異名與下級分類
  const targetUsage = acceptedUsage && typeof acceptedUsage.id === 'string' ? acceptedUsage : matchedUsage;
  const usageId =
    (typeof targetUsage?.id === 'string' && targetUsage.id) ||
    (typeof result.id === 'string' ? result.id : '');

  if (!usageId) return null;

  const encodedDatasetKey = encodeURIComponent(datasetKey);
  const encodedUsageId = encodeURIComponent(usageId);

  // 平行取得分類階層、同物異名、下級分類與資料集版本資訊
  const [classRes, synRes, childRes, datasetRes] = await Promise.all([
    fetch(`${BASE_URL}/dataset/${encodedDatasetKey}/taxon/${encodedUsageId}/classification`),
    fetch(`${BASE_URL}/dataset/${encodedDatasetKey}/taxon/${encodedUsageId}/synonyms`),
    fetch(`${BASE_URL}/dataset/${encodedDatasetKey}/tree/${encodedUsageId}/children`),
    fetch(`${BASE_URL}/dataset/${encodedDatasetKey}`),
  ]);

  const classification = classRes.ok ? await classRes.json() : [];
  const synonymsData = synRes.ok ? await synRes.json() : null;
  const childrenData = childRes.ok ? await childRes.json() : null;
  const datasetData = datasetRes.ok ? asObject(await datasetRes.json()) : null;

  const synonyms: string[] = [];
  const categories = ['heterotypic', 'homotypic', 'misapplied'];
  categories.forEach((cat) => {
    const items = asObjectArray(asObject(synonymsData)?.[cat]);
    items.forEach((item) => {
      if (typeof item.label === 'string') {
        synonyms.push(item.label);
      } else {
        const usage = asObject(item.usage);
        const nameObj = asObject(usage?.name) ?? asObject(item.name);
        if (nameObj && typeof nameObj.scientificName === 'string') {
          const authorship = typeof nameObj.authorship === 'string' ? nameObj.authorship : '';
          synonyms.push(`${nameObj.scientificName} ${authorship}`.trim());
        }
      }
    });
  });

  if (synonyms.length === 0) {
    const altSynUrl = `${BASE_URL}/dataset/${encodedDatasetKey}/nameusage/search?TAXON_ID=${encodedUsageId}&STATUS=synonym`;
    const altSynRes = await fetch(altSynUrl);
    if (altSynRes.ok) {
      const altSynData: unknown = await altSynRes.json();
      const altItems = asObjectArray(asObject(altSynData)?.result);
      altItems.forEach((item) => {
        const usageLabel = asObject(item.usage)?.label;
        if (typeof usageLabel === 'string') {
          synonyms.push(usageLabel);
        } else if (typeof item.label === 'string') {
          synonyms.push(item.label);
        }
      });
    }
  }

  // 處理亞種（植物同時納入 variety 變種）
  const allowedChildRanks = options.includeVariety
    ? new Set(['subspecies', 'variety'])
    : new Set(['subspecies']);
  const subspecies: string[] = [];
  const children = Array.isArray(childrenData)
    ? asObjectArray(childrenData)
    : asObjectArray(asObject(childrenData)?.result);

  children.forEach((child) => {
    const rank = typeof child.rank === 'string' ? child.rank.toLowerCase() : '';
    if (allowedChildRanks.has(rank)) {
      let subLabel = typeof child.label === 'string' ? child.label : '';
      if (!subLabel || !subLabel.includes(' ')) {
        const childName = asObject(child.name);
        const sName =
          typeof childName?.scientificName === 'string'
            ? childName.scientificName
            : typeof child.name === 'string'
              ? child.name
              : '';
        const auth =
          typeof child.authorship === 'string'
            ? child.authorship
            : typeof childName?.authorship === 'string'
              ? childName.authorship
              : '';
        subLabel = `${sName} ${auth}`.trim();
      }
      if (subLabel) subspecies.push(subLabel);
    }
  });

  const scientificName = getUsageScientificName(targetUsage);
  const authorship = getUsageAuthorship(targetUsage);
  const targetLabel = typeof targetUsage?.label === 'string' ? targetUsage.label : '';
  const currentFullName = `${scientificName} ${authorship}`.trim();

  const cleanSynonyms = Array.from(new Set(synonyms)).filter(
    (s) => s && s !== targetLabel && s !== currentFullName
  );

  const acceptedName =
    matchedStatus === 'synonym' && acceptedUsage
      ? `${getUsageScientificName(acceptedUsage)} ${getUsageAuthorship(acceptedUsage)}`.trim()
      : undefined;

  return {
    source: 'checklistbank' as const,
    usageId,
    classification: Array.isArray(classification) ? classification : [],
    synonyms: cleanSynonyms,
    subspecies: Array.from(new Set(subspecies)),
    scientificName,
    authorship,
    matchedStatus: matchedStatus || undefined,
    acceptedName,
    datasetKey,
    datasetTitle:
      typeof datasetData?.title === 'string' && datasetData.title
        ? datasetData.title
        : datasetKey === WCVP_DATASET_KEY
          ? 'World Checklist of Vascular Plants'
          : 'Catalogue of Life',
    datasetAlias: typeof datasetData?.alias === 'string' ? datasetData.alias : '',
    datasetVersion: typeof datasetData?.version === 'string' ? datasetData.version : '',
    datasetIssued: typeof datasetData?.issued === 'string' ? datasetData.issued : '',
    externalUrl: `https://www.checklistbank.org/dataset/${encodedDatasetKey}/taxon/${encodedUsageId}`,
  };
}

function formatInatChildName(rawName: string, rank: string): string {
  const trimmed = rawName.trim();
  if (!trimmed) return '';
  if (rank === 'variety' && !/\bvar\.\s/i.test(trimmed)) {
    const parts = trimmed.split(/\s+/);
    if (parts.length === 3) {
      return `${parts[0]} ${parts[1]} var. ${parts[2]}`;
    }
  }
  return trimmed;
}

async function fetchTaxonomyFromInat(options: {
  inatId?: string;
  name?: string;
  locale: string;
}) {
  let resolvedId = options.inatId && /^\d+$/.test(options.inatId) ? options.inatId : '';

  // 若未提供有效 inatId，改用學名查詢對應的 iNaturalist taxon ID
  if (!resolvedId && options.name) {
    const searchRes = await fetch(
      `${INAT_API_BASE}/taxa?q=${encodeURIComponent(options.name)}&is_active=true&per_page=5&locale=${encodeURIComponent(options.locale)}`,
      { next: { revalidate: 86400 } }
    );
    if (searchRes.ok) {
      const searchData = asObject(await searchRes.json());
      const items = asObjectArray(searchData?.results);
      const exactMatch = items.find(
        (item) => typeof item.name === 'string' && item.name.toLowerCase() === options.name!.toLowerCase()
      );
      const picked = exactMatch ?? items[0];
      if (picked && (typeof picked.id === 'number' || typeof picked.id === 'string')) {
        resolvedId = String(picked.id);
      }
    }
  }

  if (!resolvedId) return null;

  const [detailRes, namesRes] = await Promise.all([
    fetch(`${INAT_API_BASE}/taxa/${encodeURIComponent(resolvedId)}?locale=${encodeURIComponent(options.locale)}`, {
      next: { revalidate: 86400 },
    }),
    fetch(
      `${INAT_API_BASE}/taxa?taxon_id=${encodeURIComponent(resolvedId)}&all_names=true&locale=${encodeURIComponent(options.locale)}`,
      { next: { revalidate: 86400 } }
    ),
  ]);

  if (!detailRes.ok) return null;
  const detailData = asObject(await detailRes.json());
  const taxon = asObjectArray(detailData?.results)[0];
  if (!taxon) return null;

  const scientificName = typeof taxon.name === 'string' ? taxon.name : '';

  // 1. 分類階層（過濾 stateofmatter 如 Life）
  const ancestors = asObjectArray(taxon.ancestors);
  const classification = ancestors
    .filter((anc) => typeof anc.rank === 'string' && anc.rank.toLowerCase() !== 'stateofmatter')
    .map((anc) => ({
      rank: typeof anc.rank === 'string' ? anc.rank : '',
      name: typeof anc.name === 'string' ? anc.name : '',
      id: anc.id != null ? String(anc.id) : '',
      commonName:
        typeof anc.preferred_common_name === 'string' && anc.preferred_common_name.trim()
          ? anc.preferred_common_name.trim()
          : undefined,
    }))
    .filter((item) => Boolean(item.rank && item.name));

  // 2. 下級分類（亞種與變種）
  const allowedRanks = new Set(['subspecies', 'variety', 'form']);
  const children = asObjectArray(taxon.children);
  const subspecies = Array.from(
    new Set(
      children
        .filter((child) => {
          const rank = typeof child.rank === 'string' ? child.rank.toLowerCase() : '';
          return child.is_active !== false && allowedRanks.has(rank);
        })
        .map((child) => {
          const rank = typeof child.rank === 'string' ? child.rank.toLowerCase() : '';
          const childName = typeof child.name === 'string' ? child.name : '';
          return formatInatChildName(childName, rank);
        })
        .filter(Boolean)
    )
  );

  // 3. 同物異名（從 all_names 過濾 scientific-names 且 is_valid === false）
  const synonymsList: string[] = [];
  if (namesRes.ok) {
    const namesData = asObject(await namesRes.json());
    const nameTaxon = asObjectArray(namesData?.results)[0];
    const names = asObjectArray(nameTaxon?.names);
    names.forEach((entry) => {
      const lexicon = typeof entry.lexicon === 'string' ? entry.lexicon.toLowerCase() : '';
      const entryName = typeof entry.name === 'string' ? entry.name.trim() : '';
      if (
        lexicon === 'scientific-names' &&
        entry.is_valid === false &&
        entryName &&
        entryName.toLowerCase() !== scientificName.toLowerCase()
      ) {
        synonymsList.push(entryName);
      }
    });
  }

  return {
    source: 'inat' as const,
    usageId: resolvedId,
    classification,
    synonyms: Array.from(new Set(synonymsList)),
    subspecies,
    scientificName,
    authorship: '',
    datasetKey: 'inat',
    datasetTitle: 'iNaturalist',
    datasetAlias: 'iNat',
    datasetVersion: '',
    datasetIssued: '',
    externalUrl: `https://www.inaturalist.org/taxa/${encodeURIComponent(resolvedId)}`,
  };
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const source = searchParams.get('source')?.trim().toLowerCase() || 'checklistbank';
  const name = searchParams.get('name')?.trim() || '';
  const inatId = searchParams.get('inatId')?.trim() || '';
  const localeParam = searchParams.get('locale')?.trim() || 'zh-TW';
  const taxaType = searchParams.get('taxaType')?.trim().toLowerCase() || '';
  const requestedDataset = searchParams.get('dataset')?.trim() || '';

  if (source === 'inat') {
    if (!inatId && !name) {
      return NextResponse.json({ error: 'inatId or scientific name is required' }, { status: 400 });
    }
    try {
      const inatPayload = await fetchTaxonomyFromInat({
        inatId,
        name,
        locale: localeParam === 'zh' ? 'zh-TW' : localeParam,
      });
      if (!inatPayload) {
        return NextResponse.json({ error: 'Species not found on iNaturalist' }, { status: 404 });
      }
      return NextResponse.json(inatPayload);
    } catch (error: unknown) {
      console.error('Error fetching taxonomy from iNaturalist:', error);
      return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
  }

  if (!name) {
    return NextResponse.json({ error: 'Scientific name is required' }, { status: 400 });
  }

  try {
    const isFlora = taxaType === 'flora';

    // 植物優先查詢 WCVP (Dataset 2000)，查無結果（例如苔蘚）自動 fallback 至 COL (3LXR)
    const datasetPlan: { key: string; allowFuzzyFallback: boolean }[] = requestedDataset
      ? [{ key: requestedDataset, allowFuzzyFallback: requestedDataset !== WCVP_DATASET_KEY }]
      : isFlora
        ? [
            { key: WCVP_DATASET_KEY, allowFuzzyFallback: false },
            { key: COL_DATASET_KEY, allowFuzzyFallback: true },
          ]
        : [{ key: COL_DATASET_KEY, allowFuzzyFallback: true }];

    for (const step of datasetPlan) {
      const payload = await fetchTaxonomyFromDataset(step.key, name, {
        allowFuzzyFallback: step.allowFuzzyFallback,
        includeVariety: isFlora || step.key === WCVP_DATASET_KEY,
      });
      if (payload) {
        return NextResponse.json(payload);
      }
    }

    return NextResponse.json({ error: 'Species not found' }, { status: 404 });
  } catch (error: unknown) {
    console.error('Error fetching taxonomy from ChecklistBank:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
