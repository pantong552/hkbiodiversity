'use client';

import React from 'react';
import { BookOpen, Leaf, Sprout } from 'lucide-react';
import type { PlantSpecies } from '@/types/plants';

export type PlantStructuredFields = Partial<
  Pick<
    PlantSpecies,
    | 'life_form'
    | 'habit'
    | 'branch'
    | 'leaf'
    | 'flower'
    | 'fruit'
    | 'seed'
    | 'root'
    | 'stem'
    | 'sporangium'
    | 'morphology'
    | 'diagnostic_features'
    | 'microspore'
    | 'male_cone'
    | 'megaspore'
    | 'female_cone'
    | 'origin_area'
    | 'altitude'
    | 'phenology'
    | 'endemic'
    | 'cultivation'
    | 'flora_hk'
    | 'flora_frps'
    | 'flora_foc_en'
    | 'flora_foc_zh'
    | 'flora_hpc'
    | 'flora_isc'
  >
>;

interface FieldConfig {
  key: keyof PlantStructuredFields;
  zh: string;
  en: string;
  fullWidth?: boolean;
}

const MORPHOLOGY_FIELDS: FieldConfig[] = [
  { key: 'life_form', zh: '生活型', en: 'Life Form' },
  { key: 'diagnostic_features', zh: '識別要點', en: 'Diagnostic Features', fullWidth: true },
  { key: 'morphology', zh: '綜合形態特徵', en: 'Morphology', fullWidth: true },
  { key: 'habit', zh: '株', en: 'Habit' },
  { key: 'root', zh: '根', en: 'Root' },
  { key: 'stem', zh: '莖', en: 'Stem' },
  { key: 'branch', zh: '枝', en: 'Branch' },
  { key: 'leaf', zh: '葉', en: 'Leaf' },
  { key: 'flower', zh: '花', en: 'Flower' },
  { key: 'fruit', zh: '果', en: 'Fruit' },
  { key: 'seed', zh: '種子', en: 'Seed' },
  { key: 'sporangium', zh: '孢子囊', en: 'Sporangium' },
  { key: 'microspore', zh: '小孢子', en: 'Microspore' },
  { key: 'male_cone', zh: '雄球花', en: 'Male Cone' },
  { key: 'megaspore', zh: '大孢子', en: 'Megaspore' },
  { key: 'female_cone', zh: '雌球花', en: 'Female Cone' },
];

const ECOLOGY_FIELDS: FieldConfig[] = [
  { key: 'origin_area', zh: '產地', en: 'Origin & Distribution Area', fullWidth: true },
  { key: 'altitude', zh: '海拔', en: 'Altitude' },
  { key: 'phenology', zh: '物候', en: 'Phenology' },
  { key: 'endemic', zh: '特有', en: 'Endemic' },
  { key: 'cultivation', zh: '栽培', en: 'Cultivation' },
];

const FLORA_FIELDS: { key: keyof PlantStructuredFields; zh: string; en: string; shortLabel: string }[] = [
  { key: 'flora_hk', zh: '香港植物誌', en: 'Flora of Hong Kong', shortLabel: '香港植物誌' },
  { key: 'flora_frps', zh: '中國植物志 (FRPS)', en: 'Flora Reipublicae Popularis Sinicae (FRPS)', shortLabel: 'FRPS' },
  { key: 'flora_foc_zh', zh: 'Flora of China 中文版 (FOCN)', en: 'Flora of China (Chinese)', shortLabel: 'FOC 中文版' },
  { key: 'flora_foc_en', zh: 'Flora of China 英文版 (FOC)', en: 'Flora of China (English)', shortLabel: 'FOC' },
  { key: 'flora_hpc', zh: '中國高等植物 (HPC)', en: 'Higher Plants of China (HPC)', shortLabel: 'HPC' },
  { key: 'flora_isc', zh: '中國高等植物圖鑑 (ISC)', en: 'Iconographia Cormophytorum Sinicorum (ISC)', shortLabel: 'ISC' },
];

const ALL_PLANT_STRUCTURED_KEYS: (keyof PlantStructuredFields)[] = [
  ...MORPHOLOGY_FIELDS.map((f) => f.key),
  ...ECOLOGY_FIELDS.map((f) => f.key),
  ...FLORA_FIELDS.map((f) => f.key),
];

/** 判斷植物資料是否包含任何形態特徵、生態習性或植物志欄位內容 */
export function hasPlantStructuredDetails(plant: PlantStructuredFields | null | undefined): boolean {
  if (!plant) return false;
  return ALL_PLANT_STRUCTURED_KEYS.some((key) => {
    const val = plant[key];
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

  const morphologyItems = MORPHOLOGY_FIELDS.filter((field) => {
    const val = plant[field.key];
    return typeof val === 'string' && val.trim().length > 0;
  });

  const ecologyItems = ECOLOGY_FIELDS.filter((field) => {
    const val = plant[field.key];
    return typeof val === 'string' && val.trim().length > 0;
  });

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
            {morphologyItems.map((field) => {
              const value = (plant[field.key] as string).trim();
              return (
                <article
                  key={field.key}
                  className={`rounded-2xl border border-slate-100 bg-slate-50 p-4 sm:p-5 ${
                    field.fullWidth ? 'sm:col-span-2' : ''
                  }`}
                >
                  <h4 className="mb-1.5 text-xs font-black tracking-wide text-slate-800 sm:text-sm">
                    {isZh ? field.zh : field.en}
                  </h4>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">
                    {value}
                  </p>
                </article>
              );
            })}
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
            {ecologyItems.map((field) => {
              const value = (plant[field.key] as string).trim();
              return (
                <article
                  key={field.key}
                  className={`rounded-2xl border border-slate-100 bg-slate-50 p-4 sm:p-5 ${
                    field.fullWidth ? 'sm:col-span-2' : ''
                  }`}
                >
                  <h4 className="mb-1.5 text-xs font-black tracking-wide text-slate-800 sm:text-sm">
                    {isZh ? field.zh : field.en}
                  </h4>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">
                    {value}
                  </p>
                </article>
              );
            })}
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
