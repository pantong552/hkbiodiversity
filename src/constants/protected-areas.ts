export const PROTECTED_AREA_LAYERS = [
  {
    id: 'ramsar-site',
    arcgisLayerId: 2,
    name: { zh: '拉姆薩爾濕地', en: 'Ramsar Site' },
    color: '#55c942',
  },
  {
    id: 'sssis',
    arcgisLayerId: 3,
    name: { zh: '具特殊科學價值地點', en: 'SSSIs' },
    color: '#d946ef',
  },
  {
    id: 'conservation-areas',
    arcgisLayerId: 4,
    name: { zh: '自然保育區', en: 'Conservation Areas' },
    color: '#f5b942',
  },
  {
    id: 'priority-sites',
    arcgisLayerId: 5,
    name: { zh: '須優先加強保育地點', en: 'Priority Sites for Enhanced Conservation' },
    color: '#ff555d',
  },
  {
    id: 'coastal-protection-areas',
    arcgisLayerId: 6,
    name: { zh: '沿岸保護區', en: 'Coastal Protection Areas' },
    color: '#38c8e8',
  },
  {
    id: 'country-parks',
    arcgisLayerId: 7,
    name: { zh: '郊野公園', en: 'Country Parks' },
    color: '#557d35',
  },
  {
    id: 'special-areas',
    arcgisLayerId: 7,
    name: { zh: '特別地區', en: 'Special Areas' },
    color: '#34501f',
  },
  {
    id: 'marine-parks-reserve',
    arcgisLayerId: 8,
    name: { zh: '海岸公園及海岸保護區', en: 'Marine Parks & Marine Reserve' },
    color: '#287f9e',
  },
] as const;

export type ProtectedAreaLayerId = (typeof PROTECTED_AREA_LAYERS)[number]['id'];

const PROTECTED_AREA_NAME_FIELDS: Record<
  ProtectedAreaLayerId,
  { en: readonly string[]; zh: readonly string[] }
> = {
  'ramsar-site': { en: ['PAMSAR6', 'RAMSAR'], zh: ['PAMSAR6', 'RAMSAR'] },
  sssis: { en: ['SSSI_NAME'], zh: ['SSSI_NAME'] },
  'conservation-areas': { en: ['LAYER', 'PLAN_NO'], zh: ['DESC_CHT', 'PLAN_NO'] },
  'priority-sites': { en: ['NAME', 'CNAME'], zh: ['CNAME', 'NAME'] },
  'coastal-protection-areas': { en: ['desc_eng', 'plan_no'], zh: ['desc_cht', 'plan_no'] },
  'country-parks': { en: ['CP_En', 'CP_Ch'], zh: ['CP_Ch', 'CP_En'] },
  'special-areas': { en: ['CP_En', 'CP_Ch'], zh: ['CP_Ch', 'CP_En'] },
  'marine-parks-reserve': { en: ['NAME', 'CNAME'], zh: ['CNAME', 'NAME'] },
};

function formatEnglishProtectedAreaName(name: string) {
  return name
    .toLowerCase()
    .replace(/(^|[^a-z'])[a-z]/g, (letter) => letter.toUpperCase());
}

export function getProtectedAreaName(
  layerId: ProtectedAreaLayerId,
  properties: Record<string, unknown> | null,
  language: 'zh' | 'en',
) {
  const layer = PROTECTED_AREA_LAYERS.find(({ id }) => id === layerId);
  const fields = PROTECTED_AREA_NAME_FIELDS[layerId][language];
  const name = fields
    .map((field) => properties?.[field])
    .find((value): value is string => typeof value === 'string' && value.trim().length > 0)
    ?.trim();
  const displayName = name && language === 'en'
    ? formatEnglishProtectedAreaName(name)
    : name;

  if (
    displayName
    && (layerId === 'conservation-areas' || layerId === 'coastal-protection-areas')
  ) {
    const planNumber = properties?.[layerId === 'conservation-areas' ? 'PLAN_NO' : 'plan_no'];
    if (typeof planNumber === 'string' && planNumber.trim()) {
      return `${displayName} (${planNumber.trim()})`;
    }
  }

  if (displayName) return displayName;
  if (layerId === 'ramsar-site') {
    return language === 'zh' ? '米埔內后海灣拉姆薩爾濕地' : 'Mai Po Inner Deep Bay Ramsar Site';
  }
  return layer?.name[language] ?? '';
}
