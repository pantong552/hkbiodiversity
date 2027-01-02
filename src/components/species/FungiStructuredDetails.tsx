'use client';

import React from 'react';
import { Microscope, Sprout } from 'lucide-react';
import type { FungiSpecies } from '@/types/species';

export type FungiStructuredFields = Partial<
  Pick<
    FungiSpecies,
    | 'life_mode_chi'
    | 'life_mode_eng'
    | 'usage_chi'
    | 'usage_eng'
    | 'fruiting_season_chi'
    | 'fruiting_season_eng'
    | 'substrate_chi'
    | 'substrate_eng'
    | 'growth_habit_chi'
    | 'growth_habit_eng'
    | 'spore_print_color_chi'
    | 'spore_print_color_eng'
    | 'diagnostic_features_chi'
    | 'diagnostic_features_eng'
    | 'hk_abundance_chi'
    | 'hk_abundance_eng'
    | 'fruiting_body_chi'
    | 'fruiting_body_eng'
    | 'cap_chi'
    | 'cap_eng'
    | 'hymenophore_chi'
    | 'hymenophore_eng'
    | 'stipe_chi'
    | 'stipe_eng'
    | 'flesh_chi'
    | 'flesh_eng'
    | 'spores_chi'
    | 'spores_eng'
  >
>;

interface BilingualFieldConfig {
  id: string;
  chiKey: keyof FungiStructuredFields;
  engKey: keyof FungiStructuredFields;
  zh: string;
  en: string;
}

const MORPHOLOGY_FIELDS: BilingualFieldConfig[] = [
  { id: 'diagnostic_features', chiKey: 'diagnostic_features_chi', engKey: 'diagnostic_features_eng', zh: '鑑定要點', en: 'Diagnostic Features' },
  { id: 'spore_print_color', chiKey: 'spore_print_color_chi', engKey: 'spore_print_color_eng', zh: '孢子印顏色', en: 'Spore Print Color' },
  { id: 'fruiting_body', chiKey: 'fruiting_body_chi', engKey: 'fruiting_body_eng', zh: '子實體', en: 'Fruiting Body' },
  { id: 'cap', chiKey: 'cap_chi', engKey: 'cap_eng', zh: '菌蓋', en: 'Cap' },
  { id: 'hymenophore', chiKey: 'hymenophore_chi', engKey: 'hymenophore_eng', zh: '子實層體（菌褶／菌管／菌孔／菌齒）', en: 'Hymenophore' },
  { id: 'stipe', chiKey: 'stipe_chi', engKey: 'stipe_eng', zh: '菌柄（連菌環、菌托）', en: 'Stipe' },
  { id: 'flesh', chiKey: 'flesh_chi', engKey: 'flesh_eng', zh: '菌肉', en: 'Flesh' },
  { id: 'spores', chiKey: 'spores_chi', engKey: 'spores_eng', zh: '孢子', en: 'Spores' },
];

const ECOLOGY_FIELDS: BilingualFieldConfig[] = [
  { id: 'life_mode', chiKey: 'life_mode_chi', engKey: 'life_mode_eng', zh: '生活型態', en: 'Life Mode' },
  { id: 'fruiting_season', chiKey: 'fruiting_season_chi', engKey: 'fruiting_season_eng', zh: '子實體出現季節', en: 'Fruiting Season' },
  { id: 'substrate', chiKey: 'substrate_chi', engKey: 'substrate_eng', zh: '生長基質', en: 'Substrate' },
  { id: 'growth_habit', chiKey: 'growth_habit_chi', engKey: 'growth_habit_eng', zh: '生長習性', en: 'Growth Habit' },
  { id: 'hk_abundance', chiKey: 'hk_abundance_chi', engKey: 'hk_abundance_eng', zh: '香港常見程度', en: 'HK Abundance' },
  { id: 'usage', chiKey: 'usage_chi', engKey: 'usage_eng', zh: '用途', en: 'Usage' },
];

function getLocalizedFieldValue(
  fungi: FungiStructuredFields,
  field: BilingualFieldConfig,
  isZh: boolean
): string {
  const primary = isZh ? fungi[field.chiKey] : fungi[field.engKey];
  if (typeof primary === 'string' && primary.trim().length > 0) {
    return primary.trim();
  }
  return '';
}

/** 判斷真菌資料在目前語系下是否包含結構化形態、生態或用途欄位內容 */
export function hasFungiStructuredDetails(
  fungi: FungiStructuredFields | null | undefined,
  language = 'zh'
): boolean {
  if (!fungi) return false;
  const isZh = language === 'zh';

  if (MORPHOLOGY_FIELDS.some((f) => getLocalizedFieldValue(fungi, f, isZh).length > 0)) {
    return true;
  }

  return ECOLOGY_FIELDS.some((f) => getLocalizedFieldValue(fungi, f, isZh).length > 0);
}

interface FungiStructuredDetailsProps {
  fungi: FungiStructuredFields;
  language: string;
}

export default function FungiStructuredDetails({
  fungi,
  language,
}: FungiStructuredDetailsProps) {
  const isZh = language === 'zh';

  const morphologyItems = MORPHOLOGY_FIELDS.map((field) => ({
    ...field,
    value: getLocalizedFieldValue(fungi, field, isZh),
  })).filter((item) => item.value.length > 0);

  const ecologyItems = ECOLOGY_FIELDS.map((field) => ({
    ...field,
    value: getLocalizedFieldValue(fungi, field, isZh),
  })).filter((item) => item.value.length > 0);

  if (morphologyItems.length === 0 && ecologyItems.length === 0) {
    return null;
  }

  return (
    <div className="space-y-6">
      {/* 1. 形態與鑑定特徵 */}
      {morphologyItems.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 border-b border-emerald-100 pb-2">
            <Microscope className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-black tracking-wide text-emerald-800">
              {isZh ? '形態與鑑定特徵' : 'Morphology & Identification'}
            </h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
            {morphologyItems.map((field) => (
              <article
                key={field.id}
                className="rounded-2xl border border-slate-100 bg-slate-50 px-3.5 py-3 sm:px-4 sm:py-3.5"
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

      {/* 2. 生態習性與用途 */}
      {ecologyItems.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 border-b border-emerald-100 pb-2">
            <Sprout className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-black tracking-wide text-emerald-800">
              {isZh ? '生態習性與用途' : 'Ecology & Usage'}
            </h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
            {ecologyItems.map((field) => (
              <article
                key={field.id}
                className="rounded-2xl border border-slate-100 bg-slate-50 px-3.5 py-3 sm:px-4 sm:py-3.5"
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
    </div>
  );
}
