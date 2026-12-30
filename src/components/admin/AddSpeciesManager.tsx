'use client';

import React, { useState, useMemo } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import SpeciesDetailEditor, { type SpeciesEditorData } from './SpeciesDetailEditor';
import AlertModal from '@/components/ui/AlertModal';
import {
  Bug,
  Flower2,
  Sprout,
  Waves,
  ArrowLeft,
  CheckCircle2,
  Plus,
  ExternalLink,
  Sparkles,
  ChevronRight,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

export type NewSpeciesCategory = 'fauna' | 'flora' | 'fungi' | 'algae';

interface AddSpeciesManagerProps {
  onNavigateToManager?: (category: NewSpeciesCategory) => void;
}

interface CategoryConfig {
  id: NewSpeciesCategory;
  table: 'species' | 'plant_species' | 'fungi_species' | 'algae_species';
  titleZh: string;
  titleEn: string;
  subtitleZh: string;
  subtitleEn: string;
  badgeText: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  iconBg: string;
  icon: React.ReactNode;
}

const CATEGORY_CONFIGS: CategoryConfig[] = [
  {
    id: 'fauna',
    table: 'species',
    titleZh: '動物 Fauna',
    titleEn: 'Fauna',
    subtitleZh: '兩棲、爬行、鳥類、蝴蝶、昆蟲、魚類、哺乳類等動物物種',
    subtitleEn: 'Amphibians, reptiles, birds, butterflies, insects, fish, mammals, and other animals',
    badgeText: 'species (fauna_*)',
    accentBg: 'hover:bg-emerald-50/70',
    accentBorder: 'hover:border-emerald-300',
    accentText: 'text-emerald-700',
    iconBg: 'bg-emerald-100 text-emerald-700',
    icon: <Bug className="w-7 h-7" />,
  },
  {
    id: 'flora',
    table: 'plant_species',
    titleZh: '植物 Flora',
    titleEn: 'Flora',
    subtitleZh: '香港原生及外來維管植物、蕨類、喬木、灌木與草本植物',
    subtitleEn: 'Native and exotic vascular plants, ferns, trees, shrubs, and herbs in Hong Kong',
    badgeText: 'plant_species (flora_*)',
    accentBg: 'hover:bg-teal-50/70',
    accentBorder: 'hover:border-teal-300',
    accentText: 'text-teal-700',
    iconBg: 'bg-teal-100 text-teal-700',
    icon: <Flower2 className="w-7 h-7" />,
  },
  {
    id: 'fungi',
    table: 'fungi_species',
    titleZh: '真菌 Fungi',
    titleEn: 'Fungi',
    subtitleZh: '大型真菌、菇菌類、多孔菌、鬼筆菌與其他野生真菌',
    subtitleEn: 'Macrofungi, mushrooms, bracket fungi, stinkhorns, and other wild fungi',
    badgeText: 'fungi_species (fungi_*)',
    accentBg: 'hover:bg-amber-50/70',
    accentBorder: 'hover:border-amber-300',
    accentText: 'text-amber-700',
    iconBg: 'bg-amber-100 text-amber-700',
    icon: <Sprout className="w-7 h-7" />,
  },
  {
    id: 'algae',
    table: 'algae_species',
    titleZh: '藻類 Algae',
    titleEn: 'Algae',
    subtitleZh: '海藻、淡水藻類、綠藻、褐藻、紅藻與其他藻類物種',
    subtitleEn: 'Marine and freshwater algae including green, brown, red algae, and related taxa',
    badgeText: 'algae_species (algae_*)',
    accentBg: 'hover:bg-cyan-50/70',
    accentBorder: 'hover:border-cyan-300',
    accentText: 'text-cyan-700',
    iconBg: 'bg-cyan-100 text-cyan-700',
    icon: <Waves className="w-7 h-7" />,
  },
];

export default function AddSpeciesManager({ onNavigateToManager }: AddSpeciesManagerProps) {
  const { language } = useLanguage();
  const [selectedCategory, setSelectedCategory] = useState<NewSpeciesCategory | null>(null);
  const [isEditorDirty, setIsEditorDirty] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [editorResetKey, setEditorResetKey] = useState(0);
  const [createdSpecies, setCreatedSpecies] = useState<SpeciesEditorData | null>(null);

  const activeConfig = useMemo(
    () => CATEGORY_CONFIGS.find((c) => c.id === selectedCategory) || null,
    [selectedCategory]
  );

  // 依類別提供對應的初始預設欄位
  const initialData = useMemo<SpeciesEditorData>(() => {
    if (selectedCategory === 'fungi') {
      return { taxa_group: 'Macro fungi', iucn: 'NE', native_status: 'Native' };
    }
    return {};
  }, [selectedCategory]);

  const handleRequestBackToCategory = () => {
    if (isEditorDirty) {
      setShowLeaveConfirm(true);
    } else {
      setSelectedCategory(null);
      setCreatedSpecies(null);
      setIsEditorDirty(false);
    }
  };

  const handleConfirmDiscard = () => {
    setShowLeaveConfirm(false);
    setSelectedCategory(null);
    setCreatedSpecies(null);
    setIsEditorDirty(false);
  };

  const handleAddAnotherSameCategory = () => {
    setCreatedSpecies(null);
    setIsEditorDirty(false);
    setEditorResetKey((prev) => prev + 1);
  };

  return (
    <div className="h-full flex flex-col gap-3 min-h-0">
      {/* 步驟指示列 */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-white/60 backdrop-blur-xl border border-white rounded-2xl flex-shrink-0">
        <div className="flex items-center gap-2 text-xs font-bold">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl ${
              !selectedCategory
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
            }`}
          >
            <span className="w-4 h-4 rounded-full bg-white/20 flex items-center justify-center text-[10px] font-black">
              1
            </span>
            {language === 'zh' ? '選擇物種大類' : 'Select Category'}
          </span>

          <ChevronRight className="w-3.5 h-3.5 text-slate-300" />

          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl ${
              selectedCategory && !createdSpecies
                ? 'bg-emerald-600 text-white shadow-sm'
                : createdSpecies
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-slate-100 text-slate-400'
            }`}
          >
            <span className="w-4 h-4 rounded-full bg-white/20 flex items-center justify-center text-[10px] font-black">
              2
            </span>
            {language === 'zh' ? '輸入學名自動填寫並檢核提交' : 'Auto-fill, Verify & Submit'}
          </span>

          {activeConfig && (
            <span className={`ml-2 px-2.5 py-1 rounded-xl text-[11px] font-black border bg-white ${activeConfig.accentText} border-slate-200`}>
              {language === 'zh' ? activeConfig.titleZh : activeConfig.titleEn}
            </span>
          )}
        </div>

        {selectedCategory && !createdSpecies && (
          <button
            type="button"
            onClick={handleRequestBackToCategory}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-emerald-700 hover:border-emerald-200 text-xs font-bold transition-all cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{language === 'zh' ? '重新選擇類別' : 'Change Category'}</span>
          </button>
        )}
      </div>

      {/* 主內容區 */}
      <div className="flex-1 min-h-0 flex flex-col">
        <AnimatePresence mode="wait">
          {!selectedCategory ? (
            <motion.div
              key="step-category"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="flex-1 flex flex-col items-center justify-center p-4 md:p-8 overflow-y-auto"
            >
              <div className="w-full max-w-4xl space-y-6">
                <div className="text-center space-y-2">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-black uppercase tracking-wider">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{language === 'zh' ? '步驟 1 / 2' : 'Step 1 of 2'}</span>
                  </div>
                  <h3 className="text-2xl font-black text-slate-800 tracking-tight">
                    {language === 'zh' ? '請先選擇要新增的物種類別' : 'Choose the Category for the New Species'}
                  </h3>
                  <p className="text-xs font-medium text-slate-500 max-w-xl mx-auto">
                    {language === 'zh'
                      ? '選擇 Fauna、Flora、Fungi 或 Algae 後，系統將開啟詳細資料編輯面板，您可以輸入學名並透過 iNaturalist、COL 與 IUCN 自動填寫資料。'
                      : 'Select Fauna, Flora, Fungi, or Algae to open the species detail editor, where you can auto-fill fields from iNaturalist, COL, and IUCN by scientific name.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
                  {CATEGORY_CONFIGS.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat.id);
                        setCreatedSpecies(null);
                        setIsEditorDirty(false);
                        setEditorResetKey((prev) => prev + 1);
                      }}
                      className={`group text-left p-6 rounded-3xl bg-white/80 backdrop-blur-xl border border-slate-200/80 shadow-sm hover:shadow-xl transition-all duration-300 hover:-translate-y-1 flex flex-col justify-between gap-5 cursor-pointer ${cat.accentBg} ${cat.accentBorder}`}
                    >
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <div className={`p-3.5 rounded-2xl transition-transform duration-300 group-hover:scale-110 ${cat.iconBg}`}>
                            {cat.icon}
                          </div>
                          <span className="text-[10px] font-mono font-bold text-slate-400 bg-slate-50 border border-slate-100 px-2 py-1 rounded-lg">
                            {cat.badgeText}
                          </span>
                        </div>

                        <div className="space-y-1.5">
                          <h4 className="text-lg font-black text-slate-800 group-hover:text-emerald-800 transition-colors">
                            {language === 'zh' ? cat.titleZh : cat.titleEn}
                          </h4>
                          <p className="text-xs font-medium text-slate-500 leading-relaxed">
                            {language === 'zh' ? cat.subtitleZh : cat.subtitleEn}
                          </p>
                        </div>
                      </div>

                      <div className={`inline-flex items-center gap-1.5 text-xs font-black ${cat.accentText}`}>
                        <span>{language === 'zh' ? '選擇並開始新增' : 'Select & Continue'}</span>
                        <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          ) : createdSpecies && activeConfig ? (
            <motion.div
              key="step-created"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="flex-1 flex items-center justify-center p-6"
            >
              <div className="w-full max-w-lg bg-white rounded-3xl border border-emerald-100 shadow-xl shadow-emerald-100/40 p-8 text-center space-y-6">
                <div className="w-16 h-16 rounded-3xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-9 h-9" />
                </div>

                <div className="space-y-2">
                  <h3 className="text-xl font-black text-slate-800">
                    {language === 'zh' ? '物種新增成功！' : 'Species Added Successfully!'}
                  </h3>
                  <p className="text-xs font-semibold text-slate-500">
                    {language === 'zh'
                      ? `已成功寫入 ${activeConfig.titleZh} 資料庫。`
                      : `Successfully saved to ${activeConfig.titleEn} database.`}
                  </p>
                </div>

                <div className="rounded-2xl bg-slate-50 border border-slate-100 p-4 text-left space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-400">Taxa ID</span>
                    <span className="font-mono font-black text-emerald-700 bg-emerald-50 border border-emerald-100 px-2 py-0.5 rounded-md">
                      {String(createdSpecies.taxa_id || '')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-400">
                      {language === 'zh' ? '學名' : 'Scientific Name'}
                    </span>
                    <span className="font-serif italic font-black text-slate-800">
                      {String(createdSpecies.scientific_name || '')}
                    </span>
                  </div>
                  {(createdSpecies.common_name_chi || createdSpecies.common_name_eng) && (
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-400">
                        {language === 'zh' ? '俗名' : 'Common Name'}
                      </span>
                      <span className="font-bold text-slate-700">
                        {[createdSpecies.common_name_chi, createdSpecies.common_name_eng].filter(Boolean).join(' / ')}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={handleAddAnotherSameCategory}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-md shadow-emerald-200 transition-all cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{language === 'zh' ? '繼續新增物種' : 'Add Another Species'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory(null);
                      setCreatedSpecies(null);
                      setIsEditorDirty(false);
                    }}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-bold transition-all cursor-pointer"
                  >
                    <span>{language === 'zh' ? '切換其他類別' : 'Switch Category'}</span>
                  </button>

                  {onNavigateToManager && (
                    <button
                      type="button"
                      onClick={() => onNavigateToManager(activeConfig.id)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold transition-all cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{language === 'zh' ? '前往物種列表' : 'View in List'}</span>
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          ) : activeConfig ? (
            <motion.div
              key={`step-editor-${activeConfig.id}-${editorResetKey}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="flex-1 min-h-0 shadow-xl shadow-slate-200/50 rounded-3xl overflow-hidden"
            >
              <SpeciesDetailEditor
                key={`${activeConfig.table}-${editorResetKey}`}
                mode="create"
                table={activeConfig.table}
                data={initialData}
                onSave={(savedItem) => {
                  setCreatedSpecies(savedItem as SpeciesEditorData);
                  setIsEditorDirty(false);
                }}
                onCancel={handleRequestBackToCategory}
                onDirtyChange={setIsEditorDirty}
              />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      <AlertModal
        isOpen={showLeaveConfirm}
        onClose={() => setShowLeaveConfirm(false)}
        onConfirm={handleConfirmDiscard}
        title={language === 'zh' ? '尚未提交新增物種' : 'Unsaved New Species'}
        description={
          language === 'zh'
            ? '您目前有尚未提交的物種資料。如果返回重新選擇類別，已填寫的內容將會遺失。確定要返回嗎？'
            : 'You have unsaved species data. Returning to category selection will discard your input. Are you sure?'
        }
        confirmLabel={language === 'zh' ? '捨棄並返回' : 'Discard & Go Back'}
        cancelLabel={language === 'zh' ? '繼續編輯' : 'Continue Editing'}
        type="warning"
      />
    </div>
  );
}
