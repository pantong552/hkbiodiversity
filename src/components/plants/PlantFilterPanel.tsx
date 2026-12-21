'use client';

import React, { useState, useMemo } from 'react';
import { Calendar, Shield, Star, BookOpen, ChevronDown, ChevronRight, CheckCircle2 } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { PlantFilterState } from '@/types/plants';
import MultiSelectDropdown from '@/components/ui/MultiSelectDropdown';
import QuickFilterSearch from '@/components/ui/QuickFilterSearch';
import TaxaGroupSwitcher, { TaxaType } from '../search/TaxaGroupSwitcher';

import { useTaxonomy } from '@/context/TaxonomyContext';

export interface PlantFilterOption {
  name: string;
  display: string;
  count?: number;
  searchAliases?: string[];
}

type StatusFilterKey = 'isCap96' | 'isCap586' | 'isRare' | 'isInChinaRedBook';

export interface PlantFilterPanelProps {
  filters: PlantFilterState;
  setFilters: React.Dispatch<React.SetStateAction<PlantFilterState>>;
  availableCategories: PlantFilterOption[];
  availableFamilies: PlantFilterOption[];
  availableGenuses: PlantFilterOption[];
  availableScientificNames?: PlantFilterOption[];
  availableCommonNamesChi?: PlantFilterOption[];
  availableCommonNamesEng?: PlantFilterOption[];
  onReset: () => void;
  onSearchSubmit?: (val: string) => void;
  hideTitle?: boolean;
  hideSearch?: boolean;
  hideCategory?: boolean;
  activeTaxaType?: TaxaType;
  onTaxaChange?: (type: TaxaType) => void;
}

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

interface PlantCategoryFilterProps {
  filters: PlantFilterState;
  setFilters: React.Dispatch<React.SetStateAction<PlantFilterState>>;
  availableCategories: PlantFilterOption[];
  showHeading?: boolean;
}

export function PlantCategoryFilter({
  filters,
  setFilters,
  availableCategories,
  showHeading = true,
}: PlantCategoryFilterProps) {
  const { language } = useLanguage();
  const { getTaxonomyChi } = useTaxonomy();
  const [isExpanded, setIsExpanded] = useState(true);

  const inferredCategory = useMemo(() => {
    const hasLower = filters.families.length > 0
      || filters.genuses.length > 0
      || (filters.scientificNames?.length ?? 0) > 0
      || (filters.commonNamesChi?.length ?? 0) > 0
      || (filters.commonNamesEng?.length ?? 0) > 0;
    if (filters.categories.length > 0 || !hasLower || availableCategories.length === 0) return undefined;
    if (availableCategories.length <= 3) return availableCategories.map(category => category.display).join(', ');
    return `${availableCategories.length} ${language === 'zh' ? '項' : 'items'}`;
  }, [filters.categories, filters.families, filters.genuses, filters.scientificNames, filters.commonNamesChi, filters.commonNamesEng, availableCategories, language]);

  const categoryFilter = (
    <MultiSelectDropdown
      label={language === 'zh' ? '植物類別' : 'Category'}
      options={availableCategories}
      selectedValues={filters.categories}
      onChange={values => setFilters(prev => ({ ...prev, categories: values }))}
      placeholder={language === 'zh' ? '植物類別' : 'Category'}
      inferredValue={inferredCategory}
      getDisplayLabel={value => language === 'zh' ? getTaxonomyChi('category', 'flora', value) : value}
    />
  );

  if (!showHeading) return categoryFilter;

  return (
    <div className="space-y-4">
      <button
        onClick={() => setIsExpanded(value => !value)}
        className="w-full flex items-center justify-between text-sm font-black uppercase tracking-widest text-slate-400 hover:text-emerald-700 transition-colors"
      >
        {language === 'zh' ? '植物類別' : 'Category'}
        {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
      </button>
      {isExpanded && categoryFilter}
    </div>
  );
}

export default function PlantFilterPanel({
  filters,
  setFilters,
  availableCategories,
  availableFamilies,
  availableGenuses,
  availableScientificNames = [],
  availableCommonNamesChi = [],
  availableCommonNamesEng = [],
  onReset,
  onSearchSubmit,
  hideTitle = false,
  hideSearch = false,
  hideCategory = false,
  activeTaxaType,
  onTaxaChange
}: PlantFilterPanelProps) {
  const { language } = useLanguage();
  const { getTaxonomyChi } = useTaxonomy();

  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    category: true,
    classification: true,
    speciesName: true,
    origin: true,
    protection: true,
    flowering: false,
    fruiting: false,
  });

  const toggleExpand = (key: string) => {
    setExpanded(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const hasNameSelection = (filters.scientificNames?.length ?? 0) > 0
    || (filters.commonNamesChi?.length ?? 0) > 0
    || (filters.commonNamesEng?.length ?? 0) > 0;

  // 科 (Family) 當更下級的「屬 (Genus)」或「物種名稱」有選取時，向上推導標籤
  const inferredFamily = useMemo(() => {
    if (filters.families.length > 0 || (filters.genuses.length === 0 && !hasNameSelection) || availableFamilies.length === 0) return undefined;
    if (availableFamilies.length <= 3) return availableFamilies.map(f => f.display).join(', ');
    return `${availableFamilies.length} ${language === 'zh' ? '項' : 'items'}`;
  }, [filters.families, filters.genuses, hasNameSelection, availableFamilies, language]);

  // 屬 (Genus) 當更下級的「物種名稱」有選取時，向上推導標籤
  const inferredGenus = useMemo(() => {
    if (filters.genuses.length > 0 || !hasNameSelection || availableGenuses.length === 0) return undefined;
    if (availableGenuses.length <= 3) return availableGenuses.map(g => g.display).join(', ');
    return `${availableGenuses.length} ${language === 'zh' ? '項' : 'items'}`;
  }, [filters.genuses, hasNameSelection, availableGenuses, language]);

  const handleSearchSubmit = (val: string) => {
    setFilters(prev => ({ ...prev, searchQuery: val }));
    if (onSearchSubmit) onSearchSubmit(val);
  };

  const toggleMonth = (month: number, type: 'flowering' | 'fruiting') => {
    const key = type === 'flowering' ? 'floweringMonths' : 'fruitingMonths';
    setFilters(prev => {
      const current = prev[key];
      const next = current.includes(month)
        ? current.filter(m => m !== month)
        : [...current, month];
      return { ...prev, [key]: next };
    });
  };

  const t = {
    category: language === 'zh' ? '植物類別' : 'Category',
    classification: language === 'zh' ? '分類階次' : 'Taxonomy',
    family: language === 'zh' ? '科 (Family)' : 'Family',
    genus: language === 'zh' ? '屬 (Genus)' : 'Genus',
    origin: language === 'zh' ? '產地來源' : 'Origin',
    protection: language === 'zh' ? '保育與保護狀態' : 'Protection Status',
    rarity: language === 'zh' ? '稀有度' : 'Rarity',
    flowering: language === 'zh' ? '開花期' : 'Flowering Period',
    fruiting: language === 'zh' ? '結果期' : 'Fruiting Period',
    cap96: language === 'zh' ? '第96章' : 'Cap. 96',
    cap586: language === 'zh' ? '第586章' : 'Cap. 586',
    isRare: language === 'zh' ? '稀有植物' : 'Rare',
    redBook: language === 'zh' ? '紅皮書' : 'Red Book',
    reset: language === 'zh' ? '重置' : 'Reset',
    advanced: language === 'zh' ? '植物進階過濾' : 'Plant Filter',
  };

  const activeCount = filters.categories.length + 
                    filters.families.length + 
                    filters.genuses.length + 
                    (filters.scientificNames?.length ?? 0) +
                    (filters.commonNamesChi?.length ?? 0) +
                    (filters.commonNamesEng?.length ?? 0) +
                    filters.origins.length + 
                    filters.floweringMonths.length + 
                    filters.fruitingMonths.length + 
                    (filters.isCap96 ? 1 : 0) + 
                    (filters.isCap586 ? 1 : 0) + 
                    (filters.isRare ? 1 : 0) + 
                    (filters.isInChinaRedBook ? 1 : 0) +
                    (filters.searchQuery.length > 0 ? 1 : 0);

  return (
    <div className="w-full space-y-2.5 animate-in fade-in slide-in-from-left-4 duration-500">
      
      {/* Title */}
      {!hideTitle && (
        <div className="flex items-center justify-between gap-3">
            <div className="flex-1 min-w-0">
                {activeTaxaType && onTaxaChange && (
                    <TaxaGroupSwitcher activeType={activeTaxaType} onChange={onTaxaChange} variant="header" />
                )}
            </div>
            {activeCount > 0 && (
              <button
                onClick={onReset}
                className="text-xs font-bold text-emerald-600 hover:text-emerald-700 bg-emerald-50 hover:bg-emerald-100/80 px-3 py-2.5 rounded-xl transition-all cursor-pointer shrink-0"
              >
                {t.reset}
              </button>
            )}
        </div>
      )}

      {/* Quick Search */}
      {!hideSearch && (
        <QuickFilterSearch
          initialValue={filters.searchQuery}
          onSubmit={handleSearchSubmit}
          taxaType="flora"
        />
      )}

      {/* Category */}
      {!hideCategory && (
        <PlantCategoryFilter
          filters={filters}
          setFilters={setFilters}
          availableCategories={availableCategories}
        />
      )}

      {/* Family & Genus (Custom Dropdown) */}
      <div className="border-t border-slate-100 pt-2.5 space-y-2">
        <button
          type="button"
          onClick={() => toggleExpand('classification')}
          className="group -mx-1.5 flex w-[calc(100%+0.75rem)] cursor-pointer items-center justify-between rounded-lg px-1.5 py-1 text-[13px] font-extrabold uppercase tracking-[0.1em] text-slate-700 transition-colors hover:bg-emerald-50/70 hover:text-emerald-800"
          aria-expanded={expanded.classification}
        >
          <span className="flex items-center gap-2">
            <span className="h-3 w-1 shrink-0 rounded-full bg-emerald-500/80 transition-colors group-hover:bg-emerald-600" aria-hidden="true" />
            {language === 'zh' ? '物種分類層級' : 'Classification'}
          </span>
          <ChevronDown className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-300 ease-in-out group-hover:text-emerald-700 ${expanded.classification ? '' : '-rotate-90'}`} />
        </button>
        {expanded.classification && (
          <div className="space-y-2 pt-0.5">
              <MultiSelectDropdown 
                  label={t.family}
                  options={availableFamilies}
                  selectedValues={filters.families}
                  onChange={(values) => setFilters(prev => ({ ...prev, families: values }))}
                  placeholder={t.family}
                  inferredValue={inferredFamily}
                  getDisplayLabel={(val) => language === 'zh' ? getTaxonomyChi('family', 'flora', val) : val}
              />
              <MultiSelectDropdown 
                  label={t.genus}
                  options={availableGenuses}
                  selectedValues={filters.genuses}
                  onChange={(values) => setFilters(prev => ({ ...prev, genuses: values }))}
                  placeholder={t.genus}
                  inferredValue={inferredGenus}
                  getDisplayLabel={(val) => language === 'zh' ? getTaxonomyChi('genus', 'flora', val) : val}
              />
          </div>
        )}
      </div>

      {/* 物種名稱 (Species Name) */}
      <div className="border-t border-slate-100 pt-2.5 space-y-2">
        <button
          type="button"
          onClick={() => toggleExpand('speciesName')}
          className="group -mx-1.5 flex w-[calc(100%+0.75rem)] cursor-pointer items-center justify-between rounded-lg px-1.5 py-1 text-[13px] font-extrabold uppercase tracking-[0.1em] text-slate-700 transition-colors hover:bg-emerald-50/70 hover:text-emerald-800"
          aria-expanded={expanded.speciesName}
        >
          <span className="flex items-center gap-2">
            <span className="h-3 w-1 shrink-0 rounded-full bg-emerald-500/80 transition-colors group-hover:bg-emerald-600" aria-hidden="true" />
            {language === 'zh' ? '物種名稱' : 'Species Name'}
          </span>
          <ChevronDown className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-300 ease-in-out group-hover:text-emerald-700 ${expanded.speciesName ? '' : '-rotate-90'}`} />
        </button>
        {expanded.speciesName && (
          <div className="space-y-2 pt-0.5">
            <MultiSelectDropdown
              label={language === 'zh' ? '學名 (Scientific name)' : 'Scientific name'}
              options={availableScientificNames}
              selectedValues={filters.scientificNames ?? []}
              onChange={(values) => setFilters(prev => ({ ...prev, scientificNames: values }))}
              placeholder={language === 'zh' ? '學名 (Scientific name)' : 'Scientific name'}
              dropdownWidth="280px"
            />
            <MultiSelectDropdown
              label={language === 'zh' ? '中文名 (Chinese name)' : 'Chinese name'}
              options={availableCommonNamesChi}
              selectedValues={filters.commonNamesChi ?? []}
              onChange={(values) => setFilters(prev => ({ ...prev, commonNamesChi: values }))}
              placeholder={language === 'zh' ? '中文名 (Chinese name)' : 'Chinese name'}
              dropdownWidth="280px"
              italicizeEnglish={false}
            />
            <MultiSelectDropdown
              label={language === 'zh' ? '英文名 (Common name)' : 'Common name'}
              options={availableCommonNamesEng}
              selectedValues={filters.commonNamesEng ?? []}
              onChange={(values) => setFilters(prev => ({ ...prev, commonNamesEng: values }))}
              placeholder={language === 'zh' ? '英文名 (Common name)' : 'Common name'}
              dropdownWidth="280px"
              italicizeEnglish={false}
            />
          </div>
        )}
      </div>

      {/* Origin Filter */}
      <div className="border-t border-slate-100 pt-2.5 space-y-2">
        <button
          type="button"
          onClick={() => toggleExpand('origin')}
          className="group -mx-1.5 flex w-[calc(100%+0.75rem)] cursor-pointer items-center justify-between rounded-lg px-1.5 py-1 text-[13px] font-extrabold uppercase tracking-[0.1em] text-slate-700 transition-colors hover:bg-emerald-50/70 hover:text-emerald-800"
          aria-expanded={expanded.origin}
        >
          <span className="flex items-center gap-2">
            <span className="h-3 w-1 shrink-0 rounded-full bg-emerald-500/80 transition-colors group-hover:bg-emerald-600" aria-hidden="true" />
            {t.origin}
          </span>
          <ChevronDown className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-300 ease-in-out group-hover:text-emerald-700 ${expanded.origin ? '' : '-rotate-90'}`} />
        </button>
        {expanded.origin && (
          <div className="flex gap-3">
            {[
              { id: 'Native', zh: '原生', color: 'emerald' },
              { id: 'Exotic', zh: '外來', color: 'indigo' }
            ].map(orig => {
              const isSelected = filters.origins.includes(orig.id);
              const bgColorCls = orig.color === 'emerald' ? 'bg-emerald-600 border-emerald-600' : 'bg-indigo-600 border-indigo-600';
              const hoverCls = orig.color === 'emerald' ? 'hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 text-emerald-800' : 'hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 text-indigo-800';
              
              return (
                <button
                  key={orig.id}
                  onClick={() => setFilters(prev => ({
                    ...prev,
                    origins: isSelected ? prev.origins.filter(o => o !== orig.id) : [...prev.origins, orig.id]
                  }))}
                  className={`flex-1 py-3 px-4 rounded-2xl text-xs font-black uppercase tracking-widest transition-all border flex items-center justify-center gap-2 ${
                    isSelected ? `${bgColorCls} text-white shadow-lg` : `bg-white border-slate-100 ${hoverCls}`
                  }`}
                >
                  <div className={`w-2 h-2 rounded-full ${isSelected ? 'bg-white animate-pulse' : (orig.color === 'emerald' ? 'bg-emerald-400' : 'bg-indigo-400')}`} />
                  {language === 'zh' ? orig.zh : orig.id}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Protection & Rarity Status */}
      <div className="border-t border-slate-100 pt-2.5 space-y-2">
        <button
          type="button"
          onClick={() => toggleExpand('protection')}
          className="group -mx-1.5 flex w-[calc(100%+0.75rem)] cursor-pointer items-center justify-between rounded-lg px-1.5 py-1 text-[13px] font-extrabold uppercase tracking-[0.1em] text-slate-700 transition-colors hover:bg-emerald-50/70 hover:text-emerald-800"
          aria-expanded={expanded.protection}
        >
          <span className="flex items-center gap-2">
            <span className="h-3 w-1 shrink-0 rounded-full bg-emerald-500/80 transition-colors group-hover:bg-emerald-600" aria-hidden="true" />
            {t.protection} & {t.rarity}
          </span>
          <ChevronDown className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-300 ease-in-out group-hover:text-emerald-700 ${expanded.protection ? '' : '-rotate-90'}`} />
        </button>
        {expanded.protection && (
          <div className="pt-0.5">
            {/* Desktop Grid with Icons */}
            <div className="hidden min-[1101px]:grid grid-cols-2 gap-2">
              {[
                { id: 'isCap96', label: t.cap96, icon: Shield },
                { id: 'isCap586', label: t.cap586, icon: Shield },
                { id: 'isRare', label: t.isRare, icon: Star },
                { id: 'isInChinaRedBook', label: t.redBook, icon: BookOpen },
              ].map(item => {
                const key = item.id as StatusFilterKey;
                const isSelected = filters[key] === true;
                return (
                  <button
                    key={item.id}
                    onClick={() => setFilters(prev => ({ ...prev, [key]: prev[key] === true ? null : true }))}
                    className={`flex flex-col items-center justify-center gap-1.5 p-3 rounded-2xl text-[11px] font-black transition-all border ${
                      isSelected
                        ? 'bg-emerald-600 border-emerald-600 text-white shadow-md'
                        : 'bg-white border-slate-100 text-slate-400 hover:bg-slate-50'
                    }`}
                  >
                    <item.icon className="w-3.5 h-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            {/* Mobile Compact Pills */}
            <div className="min-[1101px]:hidden flex flex-wrap gap-2">
              {[
                { id: 'isCap96', label: t.cap96 },
                { id: 'isCap586', label: t.cap586 },
                { id: 'isRare', label: t.isRare },
                { id: 'isInChinaRedBook', label: t.redBook },
              ].map(item => {
                const key = item.id as StatusFilterKey;
                const isSelected = filters[key] === true;
                return (
                  <button
                    key={item.id}
                    onClick={() => setFilters(prev => ({ ...prev, [key]: prev[key] === true ? null : true }))}
                    className={`
                      px-3 py-1.5 rounded-xl text-[11px] font-black transition-all border shadow-sm flex items-center gap-1.5 uppercase tracking-wider
                      ${isSelected
                        ? 'bg-emerald-600 border-emerald-600 text-white shadow-md scale-105 ring-2 ring-emerald-500/20'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-emerald-200 hover:bg-slate-50'}
                    `}
                  >
                    {isSelected && <CheckCircle2 className="w-3 h-3" />}
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Months Area */}
      <div className="space-y-2.5">
          {/* Flowering Months */}
          <div className="border-t border-slate-100 pt-2.5 space-y-2">
            <button
              type="button"
              onClick={() => toggleExpand('flowering')}
              className="group -mx-1.5 flex w-[calc(100%+0.75rem)] cursor-pointer items-center justify-between rounded-lg px-1.5 py-1 text-[13px] font-extrabold uppercase tracking-[0.1em] text-slate-700 transition-colors hover:bg-emerald-50/70 hover:text-emerald-800"
              aria-expanded={expanded.flowering}
            >
              <span className="flex items-center gap-2">
                <Calendar className="h-3.5 w-3.5 text-pink-500" />
                {t.flowering}
              </span>
              <ChevronDown className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-300 ease-in-out group-hover:text-emerald-700 ${expanded.flowering ? '' : '-rotate-90'}`} />
            </button>
            {expanded.flowering && (
              <div className="grid grid-cols-4 gap-1.5">
                  {MONTHS.map(m => (
                      <button
                          key={`flow-${m}`}
                          onClick={() => toggleMonth(m, 'flowering')}
                          className={`h-9 flex items-center justify-center rounded-lg text-xs font-black transition-all border ${
                              filters.floweringMonths.includes(m)
                              ? 'bg-pink-500 border-pink-500 text-white shadow-md'
                              : 'bg-white border-slate-100 text-slate-400 hover:bg-pink-50'
                          }`}
                      >
                          {m}
                      </button>
                  ))}
              </div>
            )}
          </div>

          {/* Fruiting Months */}
          <div className="border-t border-slate-100 pt-2.5 space-y-2">
            <button
              type="button"
              onClick={() => toggleExpand('fruiting')}
              className="group -mx-1.5 flex w-[calc(100%+0.75rem)] cursor-pointer items-center justify-between rounded-lg px-1.5 py-1 text-[13px] font-extrabold uppercase tracking-[0.1em] text-slate-700 transition-colors hover:bg-emerald-50/70 hover:text-emerald-800"
              aria-expanded={expanded.fruiting}
            >
              <span className="flex items-center gap-2">
                <Calendar className="h-3.5 w-3.5 text-purple-500" />
                {t.fruiting}
              </span>
              <ChevronDown className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-300 ease-in-out group-hover:text-emerald-700 ${expanded.fruiting ? '' : '-rotate-90'}`} />
            </button>
            {expanded.fruiting && (
              <div className="grid grid-cols-4 gap-1.5">
                  {MONTHS.map(m => (
                      <button
                          key={`fruit-${m}`}
                          onClick={() => toggleMonth(m, 'fruiting')}
                          className={`h-9 flex items-center justify-center rounded-lg text-xs font-black transition-all border ${
                              filters.fruitingMonths.includes(m)
                              ? 'bg-purple-500 border-purple-500 text-white shadow-md'
                              : 'bg-white border-slate-100 text-slate-400 hover:bg-purple-50'
                          }`}
                      >
                          {m}
                      </button>
                  ))}
              </div>
            )}
          </div>
      </div>

    </div>
  );
}
