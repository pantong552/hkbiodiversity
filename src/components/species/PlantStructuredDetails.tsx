'use client';

import React from 'react';
import { BookOpen, Leaf, Sprout } from 'lucide-react';
import type { PlantSpecies } from '@/types/plants';

export type PlantStructuredFields = Partial<
  Pick<
    PlantSpecies,
    | 'life_form_chi'
    | 'life_form_eng'
    | 'habit_chi'
    | 'habit_eng'
    | 'branch_chi'
    | 'branch_eng'
    | 'leaf_chi'
    | 'leaf_eng'
    | 'flower_chi'
    | 'flower_eng'
    | 'fruit_chi'
    | 'fruit_eng'
    | 'seed_chi'
    | 'seed_eng'
    | 'root_chi'
    | 'root_eng'
    | 'stem_chi'
    | 'stem_eng'
    | 'sporangium_chi'
    | 'sporangium_eng'
    | 'morphology_chi'
    | 'morphology_eng'
    | 'diagnostic_features_chi'
    | 'diagnostic_features_eng'
    | 'microspore_chi'
    | 'microspore_eng'
    | 'male_cone_chi'
    | 'male_cone_eng'
    | 'megaspore_chi'
    | 'megaspore_eng'
    | 'female_cone_chi'
    | 'female_cone_eng'
    | 'origin_area_chi'
    | 'origin_area_eng'
    | 'altitude_chi'
    | 'altitude_eng'
    | 'phenology_chi'
    | 'phenology_eng'
    | 'endemic_chi'
    | 'endemic_eng'
    | 'cultivation_chi'
    | 'cultivation_eng'
    | 'flora_hk'
    | 'flora_frps'
    | 'flora_foc_en'
    | 'flora_foc_zh'
    | 'flora_hpc'
    | 'flora_isc'
  >
>;

interface BilingualFieldConfig {
  id: string;
  chiKey: keyof PlantStructuredFields;
  engKey: keyof PlantStructuredFields;
  zh: string;
  en: string;
  fullWidth?: boolean;
}

const MORPHOLOGY_FIELDS: BilingualFieldConfig[] = [
  { id: 'life_form', chiKey: 'life_form_chi', engKey: 'life_form_eng', zh: '生活型', en: 'Life Form' },
  { id: 'diagnostic_features', chiKey: 'diagnostic_features_chi', engKey: 'diagnostic_features_eng', zh: '識別要點', en: 'Diagnostic Features', fullWidth: true },
  { id: 'morphology', chiKey: 'morphology_chi', engKey: 'morphology_eng', zh: '綜合形態特徵', en: 'Morphology', fullWidth: true },
  { id: 'habit', chiKey: 'habit_chi', engKey: 'habit_eng', zh: '株', en: 'Habit' },
  { id: 'root', chiKey: 'root_chi', engKey: 'root_eng', zh: '根', en: 'Root' },
  { id: 'stem', chiKey: 'stem_chi', engKey: 'stem_eng', zh: '莖', en: 'Stem' },
  { id: 'branch', chiKey: 'branch_chi', engKey: 'branch_eng', zh: '枝', en: 'Branch' },
  { id: 'leaf', chiKey: 'leaf_chi', engKey: 'leaf_eng', zh: '葉', en: 'Leaf' },
  { id: 'flower', chiKey: 'flower_chi', engKey: 'flower_eng', zh: '花', en: 'Flower' },
  { id: 'fruit', chiKey: 'fruit_chi', engKey: 'fruit_eng', zh: '果', en: 'Fruit' },
  { id: 'seed', chiKey: 'seed_chi', engKey: 'seed_eng', zh: '種子', en: 'Seed' },
  { id: 'sporangium', chiKey: 'sporangium_chi', engKey: 'sporangium_eng', zh: '孢子囊', en: 'Sporangium' },
  { id: 'microspore', chiKey: 'microspore_chi', engKey: 'microspore_eng', zh: '小孢子', en: 'Microspore' },
  { id: 'male_cone', chiKey: 'male_cone_chi', engKey: 'male_cone_eng', zh: '雄球花', en: 'Male Cone' },
  { id: 'megaspore', chiKey: 'megaspore_chi', engKey: 'megaspore_eng', zh: '大孢子', en: 'Megaspore' },
  { id: 'female_cone', chiKey: 'female_cone_chi', engKey: 'female_cone_eng', zh: '雌球花', en: 'Female Cone' },
];

const ECOLOGY_FIELDS: BilingualFieldConfig[] = [
  { id: 'origin_area', chiKey: 'origin_area_chi', engKey: 'origin_area_eng', zh: '產地', en: 'Origin & Distribution Area', fullWidth: true },
  { id: 'altitude', chiKey: 'altitude_chi', engKey: 'altitude_eng', zh: '海拔', en: 'Altitude' },
  { id: 'phenology', chiKey: 'phenology_chi', engKey: 'phenology_eng', zh: '物候', en: 'Phenology' },
  { id: 'endemic', chiKey: 'endemic_chi', engKey: 'endemic_eng', zh: '特有', en: 'Endemic' },
  { id: 'cultivation', chiKey: 'cultivation_chi', engKey: 'cultivation_eng', zh: '栽培', en: 'Cultivation' },
];

const FLORA_FIELDS: { key: keyof PlantStructuredFields; zh: string; en: string; shortLabel: string }[] = [
  { key: 'flora_hk', zh: '香港植物誌', en: 'Flora of Hong Kong', shortLabel: '香港植物誌' },
  { key: 'flora_frps', zh: '中國植物志 (FRPS)', en: 'Flora Reipublicae Popularis Sinicae (FRPS)', shortLabel: 'FRPS' },
  { key: 'flora_foc_zh', zh: 'Flora of China 中文版 (FOCN)', en: 'Flora of China (Chinese)', shortLabel: 'FOC 中文版' },
  { key: 'flora_foc_en', zh: 'Flora of China 英文版 (FOC)', en: 'Flora of China (English)', shortLabel: 'FOC' },
  { key: 'flora_hpc', zh: '中國高等植物 (HPC)', en: 'Higher Plants of China (HPC)', shortLabel: 'HPC' },
  { key: 'flora_isc', zh: '中國高等植物圖鑑 (ISC)', en: 'Iconographia Cormophytorum Sinicorum (ISC)', shortLabel: 'ISC' },
];

function getLocalizedFieldValue(
  plant: PlantStructuredFields,
  field: BilingualFieldConfig,
  isZh: boolean
): string {
  const raw = isZh ? plant[field.chiKey] : plant[field.engKey];
  return typeof raw === 'string' ? raw.trim() : '';
}

/** 判斷植物資料在目前語系下是否包含形態特徵、生態習性或植物志欄位內容 */
export function hasPlantStructuredDetails(
  plant: PlantStructuredFields | null | undefined,
  language = 'zh'
): boolean {
  if (!plant) return false;
  const isZh = language === 'zh';

  const hasMorphology = MORPHOLOGY_FIELDS.some((f) => getLocalizedFieldValue(plant, f, isZh).length > 0);
  if (hasMorphology) return true;

  const hasEcology = ECOLOGY_FIELDS.some((f) => getLocalizedFieldValue(plant, f, isZh).length > 0);
  if (hasEcology) return true;

  return FLORA_FIELDS.some((f) => {
    const val = plant[f.key];
    return typeof val === 'string' && val.trim().length > 0;
  });
}

const ALLOWED_HTML_TAGS = new Set([
  'a', 'b', 'blockquote', 'br', 'caption', 'div', 'em',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i',
  'li', 'ol', 'p', 'small', 'span', 'strong', 'sub', 'sup',
  'table', 'tbody', 'td', 'th', 'thead', 'tr', 'u', 'ul',
]);

const DROP_HTML_TAGS = new Set([
  'iframe', 'object', 'embed', 'script', 'style', 'svg', 'math', 'template', 'form', 'input',
]);

const HAS_HTML_TAG_REGEX = /<[a-z][\s\S]*>/i;

/** 淨化植物志 HTML，保留安全的排版、分段與強調標籤 */
function sanitizeRichHtml(rawHtml: string): string {
  if (typeof DOMParser === 'undefined') {
    return rawHtml.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
  }

  const doc = new DOMParser().parseFromString(rawHtml, 'text/html');

  const sanitizeElement = (element: Element) => {
    const tag = element.tagName.toLowerCase();
    if (!ALLOWED_HTML_TAGS.has(tag)) {
      if (DROP_HTML_TAGS.has(tag)) {
        element.remove();
      } else {
        Array.from(element.children).forEach(sanitizeElement);
        element.replaceWith(...Array.from(element.childNodes));
      }
      return;
    }

    Array.from(element.attributes).forEach(({ name, value }) => {
      const attr = name.toLowerCase();
      if (attr === 'style') {
        if (/url\s*\(|expression\s*\(|javascript\s*:/i.test(value)) {
          element.removeAttribute(name);
        }
        return;
      }
      if (attr === 'title' || attr === 'colspan' || attr === 'rowspan') return;
      if (attr === 'href' && tag === 'a' && /^(https?:\/\/|\/(?!\/)|#)/i.test(value)) {
        element.setAttribute('target', '_blank');
        element.setAttribute('rel', 'noopener noreferrer');
        return;
      }
      element.removeAttribute(name);
    });

    Array.from(element.children).forEach(sanitizeElement);
  };

  Array.from(doc.body.children).forEach(sanitizeElement);
  return doc.body.innerHTML;
}

function FloraHtmlContent({ content }: { content: string }) {
  const trimmed = content.trim();
  const isHtml = HAS_HTML_TAG_REGEX.test(trimmed);

  const sanitizedHtml = React.useMemo(() => {
    if (!isHtml) return '';
    return sanitizeRichHtml(trimmed);
  }, [isHtml, trimmed]);

  if (!isHtml) {
    return (
      <div className="whitespace-pre-line text-sm leading-relaxed text-slate-600">
        {trimmed}
      </div>
    );
  }

  return (
    <div
      className="max-w-none text-sm leading-relaxed text-slate-600 [&_p]:mb-3 [&_p:last-child]:mb-0 [&_div]:mb-2 [&_div:last-child]:mb-0 [&_ul]:mb-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:mb-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:mb-1 [&_strong]:font-bold [&_strong]:text-slate-800 [&_b]:font-bold [&_b]:text-slate-800 [&_em]:italic [&_i]:italic [&_a]:text-emerald-600 [&_a]:underline [&_a:hover]:text-emerald-700 [&_blockquote]:border-l-2 [&_blockquote]:border-emerald-300 [&_blockquote]:pl-3 [&_blockquote]:italic [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-100 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_td]:border [&_td]:border-slate-200 [&_td]:px-2.5 [&_td]:py-1.5"
      dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
    />
  );
}

interface PlantStructuredDetailsProps {
  plant: PlantStructuredFields;
  speciesKey: string;
  language: string;
}

export default function PlantStructuredDetails({
  plant,
  speciesKey,
  language,
}: PlantStructuredDetailsProps) {
  const isZh = language === 'zh';

  const morphologyItems = MORPHOLOGY_FIELDS.map((field) => ({
    ...field,
    value: getLocalizedFieldValue(plant, field, isZh),
  })).filter((item) => item.value.length > 0);

  const ecologyItems = ECOLOGY_FIELDS.map((field) => ({
    ...field,
    value: getLocalizedFieldValue(plant, field, isZh),
  })).filter((item) => item.value.length > 0);

  const floraItems = FLORA_FIELDS.filter((field) => {
    const val = plant[field.key];
    return typeof val === 'string' && val.trim().length > 0;
  });

  const defaultFloraKey = floraItems[0]?.key ?? null;
  const [floraSelection, setFloraSelection] = React.useState<{
    speciesKey: string;
    tabKey: keyof PlantStructuredFields | null;
  }>({ speciesKey, tabKey: defaultFloraKey });

  const activeFloraKey =
    floraSelection.speciesKey === speciesKey &&
    floraSelection.tabKey &&
    floraItems.some((item) => item.key === floraSelection.tabKey)
      ? floraSelection.tabKey
      : defaultFloraKey;

  const activeFloraItem = floraItems.find((item) => item.key === activeFloraKey) ?? floraItems[0];

  if (morphologyItems.length === 0 && ecologyItems.length === 0 && floraItems.length === 0) {
    return null;
  }

  return (
    <div className="space-y-6">
      {/* 1. 形態特徵 */}
      {morphologyItems.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 border-b border-emerald-100 pb-2">
            <Leaf className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-black tracking-wide text-emerald-800">
              {isZh ? '形態特徵' : 'Morphological Characteristics'}
            </h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
            {morphologyItems.map((field) => (
              <article
                key={field.id}
                className={`rounded-2xl border border-slate-100 bg-slate-50 p-4 sm:p-5 ${
                  field.fullWidth ? 'sm:col-span-2' : ''
                }`}
              >
                <h4 className="mb-1.5 text-xs font-black tracking-wide text-slate-800 sm:text-sm">
                  {isZh ? field.zh : field.en}
                </h4>
                <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">
                  {field.value}
                </p>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* 2. 生態習性 */}
      {ecologyItems.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 border-b border-emerald-100 pb-2">
            <Sprout className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-black tracking-wide text-emerald-800">
              {isZh ? '生態習性' : 'Ecology & Habitat'}
            </h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
            {ecologyItems.map((field) => (
              <article
                key={field.id}
                className={`rounded-2xl border border-slate-100 bg-slate-50 p-4 sm:p-5 ${
                  field.fullWidth ? 'sm:col-span-2' : ''
                }`}
              >
                <h4 className="mb-1.5 text-xs font-black tracking-wide text-slate-800 sm:text-sm">
                  {isZh ? field.zh : field.en}
                </h4>
                <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">
                  {field.value}
                </p>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* 3. 植物志文獻（支援 HTML 分行分段） */}
      {floraItems.length > 0 && activeFloraItem && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 pb-2">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-emerald-600" />
              <h3 className="text-sm font-black tracking-wide text-emerald-800">
                {isZh ? '植物志資料' : 'Flora Literature'}
              </h3>
            </div>
            {floraItems.length > 1 && (
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="tablist"
                aria-label={isZh ? '植物志來源' : 'Flora sources'}
              >
                {floraItems.map((item) => {
                  const isActive = item.key === activeFloraItem.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setFloraSelection({ speciesKey, tabKey: item.key })}
                      className={`rounded-full px-3 py-1 text-xs font-bold transition-colors ${
                        isActive
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
                      }`}
                    >
                      {isZh ? item.shortLabel : item.en}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <article className="rounded-2xl border border-slate-100 bg-slate-50 p-4 sm:p-6">
            <h4 className="mb-3 text-sm font-black text-slate-800">
              {isZh ? activeFloraItem.zh : activeFloraItem.en}
            </h4>
            <FloraHtmlContent content={plant[activeFloraItem.key] as string} />
          </article>
        </div>
      )}
    </div>
  );
}
