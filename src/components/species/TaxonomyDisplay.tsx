import Image from 'next/image';
import { useState } from 'react';
import { Species } from '@/types/species';
import { useLanguage } from '@/context/LanguageContext';
import { Layers, ChevronDown, Loader2, Sparkles, AlertCircle, Info, Tag, BookOpen, ExternalLink } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useSpeciesPanel } from '@/context/SpeciesPanelContext';
import { formatScientificName, parseAliases } from '@/utils/formatters';
import { motion, AnimatePresence } from 'framer-motion';
import { useTaxonomy } from '@/context/TaxonomyContext';

interface TaxonomyDisplayProps {
  species: Species & { category_eng?: string | null };
}

type TaxonomyTreeSource = 'primary' | 'inat';

interface FullTaxonomyData {
  source?: 'checklistbank' | 'inat';
  usageId: string;
  classification: { rank: string; name: string; id: string; authorship?: string; commonName?: string }[];
  synonyms: string[];
  subspecies: string[];
  matchedStatus?: string;
  acceptedName?: string;
  datasetKey?: string;
  datasetTitle?: string;
  datasetAlias?: string;
  datasetVersion?: string;
  datasetIssued?: string;
  externalUrl?: string;
}


export default function TaxonomyDisplay({ species }: TaxonomyDisplayProps) {
  const { language } = useLanguage();
  const { getTaxonomyChi } = useTaxonomy();
  const router = useRouter();
  const { toggleExpand, setPendingTaxonomyFilter } = useSpeciesPanel();

  const [activeTreeSource, setActiveTreeSource] = useState<TaxonomyTreeSource | null>(null);
  const [showAllSynonyms, setShowAllSynonyms] = useState(false);
  const [taxonomyCache, setTaxonomyCache] = useState<Partial<Record<TaxonomyTreeSource, FullTaxonomyData>>>({});
  const [loadingSource, setLoadingSource] = useState<TaxonomyTreeSource | null>(null);
  const [errorBySource, setErrorBySource] = useState<Partial<Record<TaxonomyTreeSource, string | null>>>({});

  const isExpanded = activeTreeSource !== null;
  const fullData = activeTreeSource ? taxonomyCache[activeTreeSource] ?? null : null;
  const isLoading = activeTreeSource !== null && loadingSource === activeTreeSource;
  const error = activeTreeSource ? errorBySource[activeTreeSource] ?? null : null;

  // 判斷是否為植物、真菌或藻類
  const normalizedTaxaGroup = String(species.taxa_group || '').trim().toUpperCase();
  const taxaIdStr = String(species.taxa_id || '');
  const isPlant = normalizedTaxaGroup === 'FLORA' || taxaIdStr.startsWith('flora_');
  const isFungi = normalizedTaxaGroup === 'FUNGI' || taxaIdStr.startsWith('fungi_');
  const isAlgae = normalizedTaxaGroup === 'ALGAE' || taxaIdStr.startsWith('algae_');
  const taxaType = isPlant ? 'flora' : (isFungi ? 'fungi' : isAlgae ? 'algae' : 'fauna');

  const levels = isPlant ? [
    {
      id: 'categories', labelChi: '類別', labelEng: 'Category',
      chi: getTaxonomyChi('category', taxaType, species.category_eng || ''), eng: species.category_eng
    },
    {
      id: 'families', labelChi: '科', labelEng: 'Family',
      chi: getTaxonomyChi('family', taxaType, species.family_eng), eng: species.family_eng
    },
    {
      id: 'genuses', labelChi: '屬', labelEng: 'Genus',
      chi: getTaxonomyChi('genus', taxaType, species.genus_eng), eng: species.genus_eng,
      isScientific: true
    },
    {
      id: 'species', labelChi: '種', labelEng: 'Species',
      chi: species.species_eng, eng: species.species_eng,
      isScientific: true,
      isCurrent: true
    },
  ] : [
    {
      id: 'phylum_eng', labelChi: '門', labelEng: 'Phylum',
      chi: getTaxonomyChi('phylum', taxaType, species.phylum_eng), eng: species.phylum_eng
    },
    {
      id: 'class_eng', labelChi: '綱', labelEng: 'Class',
      chi: getTaxonomyChi('class', taxaType, species.class_eng), eng: species.class_eng
    },
    {
      id: 'order_eng', labelChi: '目', labelEng: 'Order',
      chi: getTaxonomyChi('order', taxaType, species.order_eng), eng: species.order_eng
    },
    {
      id: 'family_eng', labelChi: '科', labelEng: 'Family',
      chi: getTaxonomyChi('family', taxaType, species.family_eng), eng: species.family_eng
    },
    {
      id: 'genus_eng', labelChi: '屬', labelEng: 'Genus',
      chi: getTaxonomyChi('genus', taxaType, species.genus_eng), eng: species.genus_eng,
      isScientific: true
    },
    {
      id: 'species', labelChi: '種', labelEng: 'Species',
      chi: species.species_eng, eng: species.species_eng,
      isScientific: true,
      isCurrent: true
    },
  ];

  const handleTaxonomyClick = (levelId: string, value: string, chiValue?: string) => {
    const searchValue = isPlant ? (chiValue || value) : value;
    if (!searchValue || levelId === 'species') return;

    setPendingTaxonomyFilter({ level: levelId, value: searchValue, taxaType });
    toggleExpand(false);

    if (window.location.pathname !== '/database') {
      router.push('/database');
    }
  };



  const toggleTaxonomySource = async (source: TaxonomyTreeSource) => {
    if (activeTreeSource === source) {
      setActiveTreeSource(null);
      return;
    }

    setActiveTreeSource(source);
    if (!taxonomyCache[source]) {
      setLoadingSource(source);
      setErrorBySource((prev) => ({ ...prev, [source]: null }));
      try {
        const url =
          source === 'inat'
            ? `/api/species/taxonomy?source=inat&inatId=${encodeURIComponent(String(species.inat_id || ''))}&name=${encodeURIComponent(species.scientific_name || '')}&locale=zh-TW`
            : `/api/species/taxonomy?name=${encodeURIComponent(species.scientific_name)}&taxaType=${encodeURIComponent(taxaType)}`;

        const response = await fetch(url);
        if (!response.ok) throw new Error('Failed to fetch taxonomy data');
        const data: FullTaxonomyData = await response.json();
        setTaxonomyCache((prev) => ({ ...prev, [source]: data }));
      } catch (err: unknown) {
        setErrorBySource((prev) => ({
          ...prev,
          [source]: err instanceof Error ? err.message : 'Failed to load taxonomy data',
        }));
      } finally {
        setLoadingSource((prev) => (prev === source ? null : prev));
      }
    }
  };

  const chiAliases = parseAliases(species.alias_common_name_chi);
  const engAliases = parseAliases(species.alias_common_name_eng);
  const sciAliases = parseAliases(species.alias_scientific_name);
  const visibleLevels = levels.filter((level) => Boolean(level.chi || level.eng));
  const hasAnyMobileAliases = (language === 'zh' && chiAliases.length > 0) || engAliases.length > 0 || sciAliases.length > 0;

  return (

    <div className="flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 sm:gap-4 mb-3.5 sm:mb-8">
        <h2 className="text-lg sm:text-2xl font-black text-slate-800 flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="w-7 h-7 sm:w-10 sm:h-10 rounded-lg sm:rounded-2xl bg-emerald-50 flex items-center justify-center shrink-0">
            <BookOpen className="w-3.5 h-3.5 sm:w-5 sm:h-5 text-emerald-600" />
          </div>
          <span className="truncate">{language === 'zh' ? '基本資料' : 'Basic Information'}</span>
        </h2>
      </div>

      {/* Mobile Compact Redesigned Layout (< lg) */}
      <div className="flex flex-col gap-3 lg:hidden">
        {/* 1. 名稱與別名整合緊湊卡片 */}
        <div className="bg-slate-50/80 rounded-2xl p-3.5 border border-slate-100/80">
          {/* 學名 */}
          <div className="pb-2">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block leading-tight">
              {language === 'zh' ? '學名' : 'Scientific Name'}
            </span>
            <p className="text-[13px] font-bold text-slate-800 leading-snug mt-0.5">
              {species.scientific_name ? (
                <>
                  {formatScientificName(species.scientific_name, true)}
                  {species.author && (
                    <span className="text-[11px] font-normal text-slate-500 ml-1.5">
                      {species.author}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-slate-400 font-normal">-</span>
              )}
            </p>
          </div>

          {/* 中文名與英文名並排 */}
          <div className={`grid ${language === 'zh' ? 'grid-cols-2' : 'grid-cols-1'} gap-x-3 pt-2 border-t border-slate-200/60`}>
            {language === 'zh' && (
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-slate-400 block leading-tight">
                  中文名
                </span>
                <p className="text-[13px] font-bold text-slate-800 leading-snug mt-0.5 break-words">
                  {species.common_name_chi || <span className="text-slate-400 font-normal">-</span>}
                </p>
              </div>
            )}
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-slate-400 block leading-tight">
                {language === 'zh' ? '英文名' : 'English Common Name'}
              </span>
              <p className="text-[13px] font-bold text-slate-800 leading-snug mt-0.5 break-words">
                {species.common_name_eng || <span className="text-slate-400 font-normal">-</span>}
              </p>
            </div>
          </div>

          {/* 別名與同物異名（僅在有資料時顯示，避免空白欄位佔用高度） */}
          {hasAnyMobileAliases && (
            <div className="mt-2.5 pt-2.5 border-t border-slate-200/60 space-y-2">
              {language === 'zh' && chiAliases.length > 0 && (
                <div className="flex items-baseline gap-2 text-[12px] leading-snug">
                  <span className="text-[10px] font-bold text-slate-400 shrink-0">中文別名</span>
                  <span className="font-semibold text-slate-700 break-words">
                    {chiAliases.join('、')}
                  </span>
                </div>
              )}

              {engAliases.length > 0 && (
                <div className="flex items-baseline gap-2 text-[12px] leading-snug">
                  <span className="text-[10px] font-bold text-slate-400 shrink-0">
                    {language === 'zh' ? '英文別名' : 'Aliases'}
                  </span>
                  <span className="font-semibold text-slate-700 break-words">
                    {engAliases.join(' · ')}
                  </span>
                </div>
              )}

              {sciAliases.length > 0 && (
                <div className="text-[12px] leading-snug">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[10px] font-bold text-slate-400">
                      {language === 'zh' ? '同物異名' : 'Synonyms'}
                    </span>
                    {sciAliases.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setShowAllSynonyms(prev => !prev)}
                        className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-600 active:text-emerald-700"
                      >
                        <span>
                          {showAllSynonyms
                            ? (language === 'zh' ? '收起' : 'Less')
                            : (language === 'zh' ? `更多 (+${sciAliases.length - 2})` : `+${sciAliases.length - 2} more`)}
                        </span>
                        <ChevronDown className={`w-3 h-3 transition-transform duration-200 ${showAllSynonyms ? 'rotate-180' : ''}`} />
                      </button>
                    )}
                  </div>
                  <div className="space-y-0.5 font-semibold text-slate-700">
                    {sciAliases.slice(0, 2).map((syn, idx) => (
                      <div key={`m-syn-fixed-${idx}`} className="truncate">
                        {formatScientificName(syn, true)}
                      </div>
                    ))}
                    {sciAliases.length > 2 && (
                      <AnimatePresence initial={false}>
                        {showAllSynonyms && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
                            className="overflow-hidden space-y-0.5 pt-0.5"
                          >
                            {sciAliases.slice(2).map((syn, idx) => (
                              <div key={`m-syn-extra-${idx}`} className="truncate">
                                {formatScientificName(syn, true)}
                              </div>
                            ))}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2. 分類階層 2 欄緊湊網格 */}
        <div className="bg-slate-50/80 rounded-2xl p-3 border border-slate-100/80">
          <div className="flex items-center justify-between mb-2 px-0.5">
            <h3 className="text-[11px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
              <Layers className="w-3 h-3 text-emerald-500" />
              {language === 'zh' ? '分類階層' : 'Taxonomy'}
            </h3>
            <span className="text-[10px] font-medium text-slate-400">
              {language === 'zh' ? '點擊篩選' : 'Tap to filter'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {visibleLevels.map((level, idx) => {
              const isClickable = !level.isCurrent;
              return (
                <button
                  key={`m-tax-${idx}`}
                  type="button"
                  disabled={!isClickable}
                  onClick={() => isClickable && handleTaxonomyClick(level.id, level.eng || '', level.chi)}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-left transition-colors min-w-0 ${level.isCurrent
                    ? 'bg-emerald-50/90 border-emerald-200 ring-1 ring-emerald-500/15 cursor-default'
                    : 'bg-white border-slate-100 active:bg-emerald-50 active:border-emerald-300 cursor-pointer'
                    }`}
                >
                  <span
                    className={`shrink-0 flex items-center justify-center rounded-md border font-bold ${language === 'zh'
                      ? 'w-5 h-5 text-[10px]'
                      : 'px-1.5 h-5 text-[8px] font-black uppercase tracking-wider'
                      } ${level.isCurrent
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : 'bg-slate-100 border-slate-200 text-slate-600'
                      }`}
                  >
                    {language === 'zh' ? level.labelChi : level.labelEng}
                  </span>
                  <div className="flex flex-col min-w-0 flex-1">
                    <span className={`text-[12px] font-bold truncate leading-tight ${level.isCurrent ? 'text-emerald-900' : 'text-slate-800'}`}>
                      {level.id === 'species'
                        ? formatScientificName(level.eng ?? undefined)
                        : (language === 'zh' ? (level.chi || level.eng) : level.eng)
                      }
                    </span>
                    {language === 'zh' && level.eng && level.id !== 'species' && (
                      <span className={`text-[9px] font-medium text-slate-400 truncate leading-tight mt-0.5 ${level.isScientific ? 'italic font-serif' : ''}`}>
                        {level.eng}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Desktop Main Grid: Left = Basic Specs & Aliases (7 col), Right = Taxonomy Hierarchy (5 col) */}
      <div className="hidden lg:grid lg:grid-cols-12 gap-6 lg:gap-8">

        {/* Left Column: 基本資料 & 別名 (佔比 7/12 ~ 58.3%, 即 3:2 比例) */}
        <div className="lg:col-span-7 flex flex-col space-y-6">

          {/* 物種主名稱資訊卡片 */}
          <div className="bg-slate-50/80 rounded-2xl p-4.5 border border-slate-100/80 space-y-3">
            <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              {language === 'zh' ? '名稱與學名' : 'Names & Nomenclature'}
            </h3>

            <div className="space-y-2.5">
              {/* 1. 學名 */}
              <div>
                <span className="text-[11px] font-bold text-slate-400 block leading-tight">
                  {language === 'zh' ? '學名' : 'Scientific Name'}
                </span>
                <p className="text-sm font-bold text-slate-800 leading-snug">
                  {species.scientific_name ? (
                    <>
                      {formatScientificName(species.scientific_name, true)}
                      {species.author && (
                        <span className="text-xs font-normal text-slate-500 ml-1.5">
                          {species.author}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-slate-400 font-normal">-</span>
                  )}
                </p>
              </div>

              {/* 2 & 3. 中文名與英文名 (Desktop 2-column 排版) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
                {/* 中文名 (僅中文語系) */}
                {language === 'zh' && (
                  <div>
                    <span className="text-[11px] font-bold text-slate-400 block leading-tight">
                      中文名
                    </span>
                    <p className="text-sm font-bold text-slate-800 leading-snug">
                      {species.common_name_chi || <span className="text-slate-400 font-normal">-</span>}
                    </p>
                  </div>
                )}

                {/* 英文名 */}
                <div>
                  <span className="text-[11px] font-bold text-slate-400 block leading-tight">
                    {language === 'zh' ? '英文名' : 'English Common Name'}
                  </span>
                  <p className="text-sm font-bold text-slate-800 leading-snug">
                    {species.common_name_eng || <span className="text-slate-400 font-normal">-</span>}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 別名清單區塊 */}
          <div className="bg-slate-50/80 rounded-2xl p-4.5 border border-slate-100/80 space-y-3">
            <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
              <Tag className="w-3.5 h-3.5 text-emerald-500" />
              {language === 'zh' ? '別名與異名' : 'Aliases & Synonyms'}
            </h3>

            <div className="space-y-2.5">
              {/* 中文別名 (僅中文語系) */}
              {language === 'zh' && (
                <div>
                  <span className="text-[11px] font-bold text-slate-400 block leading-tight">
                    中文別名
                  </span>
                  <p className="text-sm font-bold text-slate-800 leading-snug">
                    {chiAliases.length > 0 ? chiAliases.join('、') : <span className="text-slate-400 font-normal">-</span>}
                  </p>
                </div>
              )}

              {/* 英文別名 */}
              <div>
                <span className="text-[11px] font-bold text-slate-400 block leading-tight">
                  {language === 'zh' ? '英文別名' : 'English Alias'}
                </span>
                <div className="text-sm font-bold text-slate-800 leading-snug">
                  {engAliases.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                      {engAliases.map((alias, idx) => (
                        <div key={`eng-alias-${idx}`} className="break-words leading-snug py-0.5">
                          {alias}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <span className="text-slate-400 font-normal">-</span>
                  )}
                </div>
              </div>

              {/* 同物異名 */}
              <div>
                <span className="text-[11px] font-bold text-slate-400 block leading-tight mb-1">
                  {language === 'zh' ? '同物異名' : 'Synonyms'}
                </span>
                <div className="text-sm font-bold text-slate-800 leading-snug">
                  {sciAliases.length > 0 ? (
                    <div>
                      {/* 1. 常駐展示的前 4 個項目：永遠固定，不套用 height 動畫，確保完全不受拉伸影響 */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                        {sciAliases.slice(0, 4).map((syn, idx) => (
                          <div key={`syn-fixed-${idx}`} className="truncate">
                            {formatScientificName(syn, true)}
                          </div>
                        ))}
                      </div>

                      {/* 2. 第 5 個起的擴展項目：套用高度過渡與透明度過渡動畫 */}
                      {sciAliases.length > 4 && (
                        <AnimatePresence>
                          {showAllSynonyms && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
                              className="overflow-hidden"
                            >
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 pt-1">
                                {sciAliases.slice(4).map((syn, idx) => (
                                  <div key={`syn-extra-${idx}`} className="truncate">
                                    {formatScientificName(syn, true)}
                                  </div>
                                ))}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      )}

                      {/* Toggle 按鈕 */}
                      {sciAliases.length > 4 && (
                        <button
                          onClick={() => setShowAllSynonyms(prev => !prev)}
                          className="mt-1.5 flex items-center gap-1 text-[11px] font-bold text-emerald-600 hover:text-emerald-700 transition-colors focus:outline-none"
                        >
                          <span>
                            {showAllSynonyms
                              ? (language === 'zh' ? '收起' : 'Show less')
                              : (language === 'zh' ? `顯示更多 (${sciAliases.length - 4})` : `Show more (${sciAliases.length - 4})`)}
                          </span>
                          <ChevronDown
                            className={`w-3 h-3 transition-transform duration-300 ${showAllSynonyms ? 'rotate-180' : ''}`}
                          />
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="text-slate-400 font-normal">-</span>
                  )}
                </div>
              </div>
            </div>
          </div>




        </div>

        {/* Right Column: 分類階層 (佔比 5/12) */}
        <div className="lg:col-span-5 flex flex-col justify-start">
          <div className="bg-slate-50/80 rounded-2xl p-5 border border-slate-100/80 space-y-4 h-full">
            <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest flex items-center gap-2 mb-2">
              <Layers className="w-3.5 h-3.5 text-emerald-500" />
              {language === 'zh' ? '分類階層' : 'Taxonomic Hierarchy'}
            </h3>

            {/* List Path without left connecting line */}
            <div className="flex flex-col space-y-2">
              {levels.map((level, idx) => {
                if (!level.chi && !level.eng) return null;
                const isClickable = !level.isCurrent;
                return (
                  <div key={idx} className="relative flex items-center py-0.5">
                    <div
                      onClick={() => isClickable && handleTaxonomyClick(level.id, level.eng || '', level.chi)}
                      className={`flex-1 py-2 px-3.5 rounded-xl border transition-all ${level.isCurrent
                        ? 'bg-emerald-50/90 border-emerald-200 shadow-sm ring-1 ring-emerald-500/20'
                        : 'bg-white border-slate-100 hover:border-emerald-300 hover:bg-emerald-50/40 hover:shadow-sm cursor-pointer'
                        }`}
                    >

                      <div className="flex items-center gap-3">
                        <div className={`shrink-0 ${language === 'zh' ? 'w-7' : 'w-[68px]'} flex items-center justify-start`}>
                          <div className={`flex items-center justify-center ${language === 'zh' ? 'w-7 h-5 rounded-md' : 'w-full h-5 px-1 rounded-md'} border text-center ${level.isCurrent ? 'bg-emerald-600 border-emerald-500 shadow-sm' : 'bg-slate-100 border-slate-200'}`}>
                            <span className={`${language === 'zh' ? 'text-[12px] font-bold' : 'text-[9px] font-black uppercase tracking-widest'} ${level.isCurrent ? 'text-white' : 'text-slate-600'}`}>
                              {language === 'zh' ? level.labelChi : level.labelEng}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-col min-w-0 flex-1">
                          <span className={`text-[13px] font-bold truncate leading-tight ${level.isCurrent ? 'text-emerald-900' : 'text-slate-800'}`}>
                            {level.id === 'species'
                              ? formatScientificName(level.eng ?? undefined)
                              : (language === 'zh' ? (level.chi || level.eng) : level.eng)
                            }
                          </span>
                          {language === 'zh' && level.eng && level.id !== 'species' && (
                            <span className={`text-[10px] font-medium text-slate-400 leading-tight mt-0.5 ${level.isScientific ? 'italic font-serif' : ''}`}>
                              {level.eng}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

      </div>



      {/* Expandable Area (2-in-1 Taxonomy Source Toggle) */}
      <div className="mt-3 sm:mt-8 pt-0">
        {(() => {
          const primaryData = taxonomyCache.primary;
          const isWcvp = primaryData ? primaryData.datasetKey === '2000' : isPlant;
          const isPrimaryActive = activeTreeSource === 'primary';
          const isInatActive = activeTreeSource === 'inat';

          return (
            <>
              {/* Mobile (< sm): 現代化單行雙來源滑動膠囊切換條 (Segmented Taxonomy Dock) */}
              <div className="sm:hidden">
                <div className="relative grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-100/85 border border-slate-200/70 shadow-inner">
                  {/* Option 1: WCVP / COL */}
                  <button
                    type="button"
                    aria-expanded={isPrimaryActive}
                    onClick={() => toggleTaxonomySource('primary')}
                    className={`relative z-10 flex items-center justify-center gap-1.5 h-10 px-2.5 rounded-xl transition-colors duration-200 focus:outline-none cursor-pointer ${
                      isPrimaryActive ? 'text-emerald-950' : 'text-slate-600 active:text-slate-900'
                    }`}
                  >
                    {isPrimaryActive && (
                      <motion.div
                        layoutId="mobile-taxonomy-active-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-xl bg-white shadow-[0_2px_10px_-2px_rgba(62,129,87,0.22)] ring-1 ring-emerald-200/90 -z-10"
                      />
                    )}
                    <div
                      className={`relative shrink-0 ${
                        isWcvp
                          ? 'h-4 w-9'
                          : 'h-4.5 w-4.5 rounded-md overflow-hidden shadow-2xs'
                      }`}
                    >
                      <Image
                        src={isWcvp ? '/images/partners/powo_logo.webp' : '/images/partners/col_logo.webp'}
                        alt={isWcvp ? 'WCVP' : 'COL'}
                        fill
                        sizes={isWcvp ? '36px' : '18px'}
                        className={isWcvp ? 'object-contain' : 'object-cover'}
                      />
                    </div>
                    <span className={`text-[12px] font-black tracking-tight truncate ${isPrimaryActive ? 'text-emerald-900' : 'text-slate-700'}`}>
                      {isWcvp ? 'WCVP' : 'COL'}
                    </span>
                    {loadingSource === 'primary' ? (
                      <Loader2 className="w-3.5 h-3.5 text-emerald-600 animate-spin shrink-0" />
                    ) : (
                      <ChevronDown
                        className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                          isPrimaryActive ? 'rotate-180 text-emerald-600' : 'text-slate-400'
                        }`}
                      />
                    )}
                  </button>

                  {/* Option 2: iNaturalist */}
                  <button
                    type="button"
                    aria-expanded={isInatActive}
                    onClick={() => toggleTaxonomySource('inat')}
                    className={`relative z-10 flex items-center justify-center gap-1.5 h-10 px-2.5 rounded-xl transition-colors duration-200 focus:outline-none cursor-pointer ${
                      isInatActive ? 'text-emerald-950' : 'text-slate-600 active:text-slate-900'
                    }`}
                  >
                    {isInatActive && (
                      <motion.div
                        layoutId="mobile-taxonomy-active-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-xl bg-white shadow-[0_2px_10px_-2px_rgba(62,129,87,0.22)] ring-1 ring-emerald-200/90 -z-10"
                      />
                    )}
                    <div className="relative h-4.5 w-4.5 shrink-0">
                      <Image
                        src="/INaturalist_logo.svg"
                        alt="iNaturalist"
                        fill
                        sizes="18px"
                        className="object-contain"
                      />
                    </div>
                    <span className={`text-[12px] font-black tracking-tight truncate ${isInatActive ? 'text-emerald-900' : 'text-slate-700'}`}>
                      iNaturalist
                    </span>
                    {loadingSource === 'inat' ? (
                      <Loader2 className="w-3.5 h-3.5 text-emerald-600 animate-spin shrink-0" />
                    ) : (
                      <ChevronDown
                        className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                          isInatActive ? 'rotate-180 text-emerald-600' : 'text-slate-400'
                        }`}
                      />
                    )}
                  </button>
                </div>
              </div>

              {/* Desktop / Tablet (sm+): 維持原本寬敞雙欄卡片按鈕 */}
              <div className="hidden sm:grid sm:grid-cols-2 gap-3">
                {/* Toggle 1: WCVP (Plant) / COL (Fauna & Fungi) */}
                <button
                  type="button"
                  aria-expanded={isPrimaryActive}
                  onClick={() => toggleTaxonomySource('primary')}
                  className={`w-full flex items-center justify-between px-5 py-3.5 rounded-2xl border transition-all duration-300 group cursor-pointer ${
                    isPrimaryActive
                      ? 'bg-gradient-to-r from-emerald-50/95 via-emerald-50/70 to-teal-50/50 text-emerald-950 border-emerald-200/80 shadow-xs'
                      : 'bg-slate-50/90 text-slate-700 border-slate-200/70 hover:bg-emerald-50/50 hover:border-emerald-200/70'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className={`relative shrink-0 transition-transform duration-300 group-hover:scale-[1.03] ${
                      isWcvp
                        ? 'h-8 w-[72px]'
                        : 'h-9 w-9 rounded-xl overflow-hidden shadow-xs'
                    }`}>
                      <Image
                        src={isWcvp ? '/images/partners/powo_logo.webp' : '/images/partners/col_logo.webp'}
                        alt={isWcvp ? 'Royal Botanic Gardens, Kew (WCVP)' : 'Catalogue of Life'}
                        fill
                        sizes={isWcvp ? '72px' : '36px'}
                        className={isWcvp ? 'object-contain' : 'object-cover'}
                      />
                    </div>
                    <div
                      aria-hidden="true"
                      className={`h-6 w-px shrink-0 transition-colors ${
                        isPrimaryActive ? 'bg-emerald-200/90' : 'bg-slate-200'
                      }`}
                    />
                    <span className={`text-sm font-black tracking-wider leading-tight truncate ${
                      isPrimaryActive ? 'text-emerald-900' : 'text-slate-700'
                    }`}>
                      {isWcvp
                        ? (language === 'zh' ? 'WCVP 分類階層' : 'WCVP Hierarchy')
                        : (language === 'zh' ? 'COL 分類階層' : 'COL Hierarchy')}
                    </span>
                  </div>
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                    isPrimaryActive
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'text-slate-400 group-hover:text-emerald-600'
                  }`}>
                    <ChevronDown className={`w-5 h-5 transition-transform duration-300 ${isPrimaryActive ? 'rotate-180' : ''}`} />
                  </div>
                </button>

                {/* Toggle 2: iNaturalist Taxonomy Tree */}
                <button
                  type="button"
                  aria-expanded={isInatActive}
                  onClick={() => toggleTaxonomySource('inat')}
                  className={`w-full flex items-center justify-between px-5 py-3.5 rounded-2xl border transition-all duration-300 group cursor-pointer ${
                    isInatActive
                      ? 'bg-gradient-to-r from-emerald-50/95 via-emerald-50/70 to-teal-50/50 text-emerald-950 border-emerald-200/80 shadow-xs'
                      : 'bg-slate-50/90 text-slate-700 border-slate-200/70 hover:bg-emerald-50/50 hover:border-emerald-200/70'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="relative h-8 w-8 shrink-0 transition-transform duration-300 group-hover:scale-105">
                      <Image
                        src="/INaturalist_logo.svg"
                        alt="iNaturalist"
                        fill
                        sizes="32px"
                        className="object-contain"
                      />
                    </div>
                    <div
                      aria-hidden="true"
                      className={`h-6 w-px shrink-0 transition-colors ${
                        isInatActive ? 'bg-emerald-200/90' : 'bg-slate-200'
                      }`}
                    />
                    <span className={`text-sm font-black tracking-wider leading-tight truncate ${
                      isInatActive ? 'text-emerald-900' : 'text-slate-700'
                    }`}>
                      {language === 'zh' ? 'iNaturalist 分類階層' : 'iNaturalist Hierarchy'}
                    </span>
                  </div>
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                    isInatActive
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'text-slate-400 group-hover:text-emerald-600'
                  }`}>
                    <ChevronDown className={`w-5 h-5 transition-transform duration-300 ${isInatActive ? 'rotate-180' : ''}`} />
                  </div>
                </button>
              </div>
            </>
          );
        })()}

        <AnimatePresence>
          {isExpanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.5 }}
              className="overflow-hidden"
            >
              <div className="pt-4 sm:pt-6">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={activeTreeSource}
                    initial={{ opacity: 0, x: activeTreeSource === 'inat' ? 14 : -14 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: activeTreeSource === 'inat' ? -14 : 14 }}
                    transition={{ duration: 0.22, ease: 'easeOut' }}
                    className="space-y-4 sm:space-y-6"
                  >
                    {isLoading ? (
                      <div className="py-20 flex flex-col items-center justify-center gap-4 bg-white/50 rounded-[2rem] border border-slate-100">
                        <Loader2 className="w-10 h-10 text-emerald-500 animate-spin" />
                        <span className="text-xs font-black text-slate-400 uppercase tracking-[0.2em]">
                          {language === 'zh' ? '正在獲取全球資料庫數據...' : 'Fetching Global Database...'}
                        </span>
                      </div>
                    ) : error ? (
                      <div className="p-8 bg-red-50 rounded-[2rem] border border-red-100 flex items-center gap-4 text-red-700">
                        <AlertCircle className="w-6 h-6" />
                        <p className="text-sm font-bold">{language === 'zh' ? `載入失敗: ${error}` : `Failed: ${error}`}</p>
                      </div>
                    ) : fullData && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
                        {/* Left: Classification Path */}
                        <div className="bg-white rounded-[2rem] px-4 py-3 md:px-6 md:py-4 shadow-sm border border-slate-100 flex flex-col">
                          {fullData.matchedStatus === 'synonym' && fullData.acceptedName && (
                            <div className="mb-3 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11px] leading-snug text-amber-900">
                              <span className="font-bold">
                                {language === 'zh' ? '接受名：' : 'Accepted Name: '}
                              </span>
                              <span>{formatScientificName(fullData.acceptedName, true, true)}</span>
                            </div>
                          )}
                          <div className="relative flex-1 flex flex-col -mx-1 md:mx-0">
                            {fullData.classification.map((item, idx) => {
                              const rankLower = item.rank.toLowerCase();
                              const rankMap: Record<string, string> = {
                                domain: '域', kingdom: '界', subkingdom: '亞界', phylum: '門', subphylum: '亞門',
                                infraphylum: '下門', parvphylum: '小門', superclass: '總綱',
                                class: '綱', subclass: '亞綱', infraclass: '下綱', megaclass: '巨綱', gigaclass: '大綱',
                                superorder: '總目', order: '目', suborder: '亞目', infraorder: '下目',
                                parvorder: '小目', superfamily: '總科', family: '科', subfamily: '亞科',
                                supertribe: '總族', tribe: '族', subtribe: '亞族', genus: '屬',
                                subgenus: '亞節', section: '節', subsection: '亞節', species: '種',
                                subspecies: '亞種'
                              };
                              const rankChi = rankMap[rankLower] || '';
                              const needsItalic = ['genus', 'subgenus', 'species', 'subspecies'].includes(rankLower);
                              const isFirst = idx === 0;
                              const isLast = idx === fullData.classification.length - 1;

                              return (
                                <div key={idx} className="grid grid-cols-[96px_28px_1fr] items-stretch group/line hover:bg-emerald-50/40 rounded-lg px-1 transition-colors duration-200">
                                  <div className="flex flex-col justify-center text-center pr-2 py-1.5">
                                    {language === 'zh' && rankChi && (
                                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter block leading-tight">{rankChi}</span>
                                    )}
                                    <span className="text-[9px] font-black text-slate-300 uppercase tracking-widest block leading-tight">{item.rank}</span>
                                  </div>

                                  {/* Modern Step Connector - 無縫貫穿上下節點 */}
                                  <div className="relative flex justify-center items-center">
                                    {fullData.classification.length > 1 && (
                                      <div
                                        className={`absolute w-[1.5px] bg-slate-200 ${isFirst
                                          ? 'top-1/2 bottom-0'
                                          : isLast
                                            ? 'top-0 bottom-1/2'
                                            : 'top-0 bottom-0'
                                          }`}
                                      />
                                    )}
                                    {/* Horizontal connector */}
                                    <div className="absolute left-1/2 w-2.5 h-[1.5px] bg-slate-200" />
                                    {/* Diamond Node */}
                                    <div className="relative w-2 h-2 bg-slate-300 rounded-[2px] rotate-45 group-hover/line:bg-emerald-500 group-hover/line:rotate-0 transition-all duration-300 z-10 shadow-xs" />
                                  </div>

                                  <div className="flex flex-wrap items-baseline gap-x-1.5 sm:gap-x-2 text-xs sm:text-sm text-slate-700 leading-snug pl-2 py-1.5 group-hover/line:translate-x-0.5 transition-transform">
                                    <span>
                                      {formatScientificName(item.authorship ? `${item.name} ${item.authorship}` : item.name, needsItalic, true)}
                                    </span>
                                    {language === 'zh' && item.commonName && item.commonName.toLowerCase() !== item.name.toLowerCase() && (
                                      <span className="text-[11px] sm:text-xs font-medium text-slate-400">
                                        {item.commonName}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Right: Subspecies & Synonyms */}
                        <div className="flex flex-col gap-6">
                          {/* 已知亞種 Card - UI 與同物異名保持一致 */}
                          <div className="bg-white rounded-[2rem] p-6 shadow-sm border border-slate-100 group flex flex-col overflow-hidden">
                            <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center justify-between gap-2">
                              <span className="flex items-center gap-2">
                                <Sparkles className="w-4 h-4 text-emerald-500" />
                                {isPlant
                                  ? (language === 'zh' ? '已知亞種／變種' : 'Known Subspecies / Varieties')
                                  : (language === 'zh' ? '已知亞種' : 'Known Subspecies')}
                              </span>
                              {fullData.subspecies.length > 5 && (
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold text-slate-500">
                                  {fullData.subspecies.length}
                                </span>
                              )}
                            </h3>
                            <div className={`pr-2 ${fullData.subspecies.length > 5
                              ? 'max-h-40 overflow-y-auto custom-scrollbar scrollbar-thin scrollbar-thumb-slate-200'
                              : 'flex-1'
                              }`}>
                              {fullData.subspecies.length > 0 ? (
                                <div className="space-y-1.5">
                                  {fullData.subspecies.map((sub, idx) => (
                                    <div key={idx} className="text-[12px] font-bold text-slate-700 leading-snug py-0.5">
                                      {formatScientificName(sub, true, true)}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-slate-400 text-xs font-normal">-</span>
                              )}
                            </div>
                          </div>

                          {/* 同物異名 Card */}
                          <div className="bg-white rounded-[2rem] p-6 shadow-sm border border-slate-100 group flex-1 flex flex-col overflow-hidden">
                            <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center justify-between gap-2">
                              <span className="flex items-center gap-2">
                                <Info className="w-4 h-4 text-emerald-500" />
                                {language === 'zh' ? '同物異名' : 'Synonyms'}
                              </span>
                              {fullData.synonyms.length > 5 && (
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold text-slate-500">
                                  {fullData.synonyms.length}
                                </span>
                              )}
                            </h3>
                            <div className={`pr-2 ${fullData.synonyms.length > 5
                              ? 'max-h-40 overflow-y-auto custom-scrollbar scrollbar-thin scrollbar-thumb-slate-200'
                              : 'flex-1'
                              }`}>
                              {fullData.synonyms.length > 0 ? (
                                <div className="space-y-1.5">
                                  {fullData.synonyms.map((syn, idx) => (
                                    <div key={idx} className="text-[12px] font-bold text-slate-700 leading-snug py-0.5">
                                      {formatScientificName(syn, true, true)}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-slate-400 text-xs font-normal">-</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                    {fullData && (
                      <div className="flex flex-col sm:flex-row items-center justify-center gap-x-3 gap-y-1.5 pb-4 text-[10px] font-medium text-slate-400 text-center">
                        <div className="flex flex-wrap items-center justify-center gap-1.5">
                          <span>
                            Source:{' '}
                            {fullData.source === 'inat' || fullData.datasetKey === 'inat'
                              ? 'iNaturalist'
                              : fullData.datasetKey === '2000'
                                ? `${fullData.datasetTitle || 'World Checklist of Vascular Plants'} (WCVP)`
                                : fullData.datasetKey === '3LXR' || !fullData.datasetTitle
                                  ? 'Catalogue of Life (COL)'
                                  : fullData.datasetTitle}
                          </span>
                          {fullData.datasetVersion && (
                            <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-mono font-bold whitespace-nowrap">
                              Release: {fullData.datasetVersion}
                            </span>
                          )}
                          {fullData.datasetIssued && (
                            <span className="text-slate-400 whitespace-nowrap">
                              Issued: {fullData.datasetIssued}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-center gap-1">
                          <span className="hidden sm:inline">•</span>
                          <span>{fullData.source === 'inat' || fullData.datasetKey === 'inat' ? 'Taxon ID:' : 'Usage ID:'}</span>
                          <code className="bg-slate-100 px-1.5 py-0.5 rounded text-emerald-600 font-mono">
                            {fullData.usageId}
                          </code>
                          {fullData.usageId && (
                            <a
                              href={
                                fullData.externalUrl ||
                                (fullData.source === 'inat' || fullData.datasetKey === 'inat'
                                  ? `https://www.inaturalist.org/taxa/${encodeURIComponent(fullData.usageId)}`
                                  : `https://www.checklistbank.org/dataset/${encodeURIComponent(fullData.datasetKey || '3LXR')}/taxon/${encodeURIComponent(fullData.usageId)}`)
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1 hover:bg-slate-200 rounded transition-colors text-slate-500 hover:text-emerald-600 inline-flex items-center"
                              title={
                                fullData.source === 'inat' || fullData.datasetKey === 'inat'
                                  ? 'View on iNaturalist'
                                  : `View on ${fullData.datasetTitle || 'Catalogue of Life'} (ChecklistBank)`
                              }
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

    </div>
  );
}
