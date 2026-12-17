import React from 'react';
import { Species } from '@/types/species';
import { useLanguage } from '@/context/LanguageContext';
import { Shield, Info } from 'lucide-react';
import { formatNativeStatus } from '@/utils/formatters';
import HkbwsCategoryInfoModal from './HkbwsCategoryInfoModal';

interface ConservationStatusProps {
  species: Species & {
    is_cap96?: string | boolean;
    is_cap586?: string | boolean;
    hk_rare_precious_note?: string | null;
    china_red_data_book_note?: string | null;
  };
}

export default function ConservationStatus({ species }: ConservationStatusProps) {
  const { language } = useLanguage();

  const isPlant = species.taxa_group === 'FLORA' || ('is_cap96' in species);

  // Helper formatting for Cap 96/586 Boolean-like values
  const formatYesNo = (val: unknown): string | null => {
    if (!val || val === 'No' || val === '沒有列入' || val === '非' || val === 'N' || val === 'n' || val === 'False' || val === false) return null;
    if (val === 'Y' || val === true || val === 'Yes' || val === 'y' || val === 'True') return language === 'zh' ? '是' : 'Yes';
    return typeof val === 'string' ? val : null;
  };

  const rawStatuses = isPlant ? [
    {
      labelChi: '林務條例 (第96章) 保育類',
      labelEng: 'Forests and Countryside Ordinance (Cap. 96)',
      value: formatYesNo(species.is_cap96),
      isHkbws: false
    },
    {
      labelChi: '保護瀕危動植物物種條例 (第586章)',
      labelEng: 'Protection of Endangered Species Ordinance (Cap. 586)',
      value: formatYesNo(species.is_cap586),
      isHkbws: false
    },
    {
      labelChi: '香港稀有及珍貴植物',
      labelEng: 'HK Rare and Precious Plants',
      value: species.hk_rare_precious_note === 'No' || !species.hk_rare_precious_note ? null : species.hk_rare_precious_note,
      isHkbws: false
    },
    {
      labelChi: '中國植物紅皮書',
      labelEng: 'China Plant Red Data Book',
      value: species.china_red_data_book_note === '沒有列入' || species.china_red_data_book_note === 'Not Listed' || !species.china_red_data_book_note ? null : species.china_red_data_book_note,
      isHkbws: false
    }
  ] : [
    { 
      labelChi: 'IUCN 紅皮書', 
      labelEng: 'IUCN Red List', 
      value: species.iucn,
      subValue: species.iucn_year ? String(species.iucn_year) : null,
      isHkbws: false
    },
    { 
      labelChi: '中國脊椎動物紅皮書', 
      labelEng: 'China Vertebrates Red List', 
      value: species.china_vertebrates_red_list,
      isHkbws: false
    },
    { 
      labelChi: '保護瀕危動植物物種條例（第586章）', 
      labelEng: 'Protection of Endangered Species Ordinance (Cap. 586)', 
      value: formatYesNo(species.cap586),
      isHkbws: false
    },
    { 
      labelChi: '野生動物保護條例（第170章）', 
      labelEng: 'Wild Animal Protection Ordinance (Cap. 170)', 
      value: formatYesNo(species.cap170),
      isHkbws: false
    },
    { 
      labelChi: 'CITES 附錄', 
      labelEng: 'CITES Appendix', 
      value: species.cites,
      isHkbws: false
    },
    { 
      labelChi: '香港原生概況', 
      labelEng: 'HK Native Status', 
      value: species.native_status ? formatNativeStatus(species.native_status, language) : null,
      isHkbws: false
    },
    ...(species.class_eng === 'Aves' ? [{ 
      labelChi: '鳥種類別（香港觀鳥會）', 
      labelEng: 'Category (HKBWS)', 
      value: species.hkbws_cat,
      isHkbws: true
    }] : []),
    ...(species.afcd ? [{ 
      labelChi: '漁農自然護理署 (AFCD) 評級', 
      labelEng: 'AFCD Rating', 
      value: species.afcd,
      isHkbws: false
    }] : []),
  ];

  // 過濾掉沒有值或為 '-' 的項目
  const validStatuses = rawStatuses.filter(s => s.value && s.value !== '-' && String(s.value).trim() !== '');

  // 若所有 field 都沒有值且沒有 endemic 資訊，整個卡片都不顯示
  if (validStatuses.length === 0 && !species.endemic) {
    return null;
  }

  return (
    <div className="rounded-[2rem] sm:rounded-[2.5rem] shadow-sm bg-white p-5 sm:p-8 border border-slate-100 w-full mb-6 sm:mb-12">
      <h2 className="text-xl sm:text-2xl font-black text-slate-800 mb-4 sm:mb-8 flex items-center gap-2 sm:gap-3">
        <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-emerald-50 border border-emerald-100/50 flex items-center justify-center text-emerald-600 shrink-0 shadow-xs">
          <Shield className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600" />
        </div>
        <span>{language === 'zh' ? '保育與現況' : 'Conservation Status'}</span>
      </h2>
      
      <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6">
        {validStatuses.map((status, idx) => (
          <div key={idx} className="flex flex-col group h-full">
            <span className="text-[11px] sm:text-xs font-bold text-slate-500 tracking-tight mb-1.5 sm:mb-3 transition-colors group-hover:text-emerald-600 sm:min-h-[32px] flex items-end">
              <span className="inline-flex items-center">
                {language === 'zh' ? status.labelChi : status.labelEng}
                {status.isHkbws && <HkbwsCategoryInfoModal />}
              </span>
            </span>
            <div className="text-xs sm:text-base font-bold sm:font-black px-3 sm:px-5 py-2 sm:py-3.5 rounded-xl sm:rounded-2xl transition-all flex items-center justify-center gap-1.5 text-center leading-tight bg-emerald-50 text-emerald-700 border border-emerald-200 group-hover:bg-emerald-100 group-hover:border-emerald-300 shadow-sm">
              <span>{status.value}</span>
              {'subValue' in status && status.subValue && (
                <span className="text-[10px] sm:text-xs font-bold text-emerald-600/80">
                  ({status.subValue})
                </span>
              )}
            </div>
          </div>
        ))}
        
        {/* Additional information if present */}
        {species.endemic && (
          <div className="col-span-2 lg:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-6 pt-3 sm:pt-4 border-t border-slate-50 mt-1 sm:mt-2">
            <div className="group">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 sm:mb-2 block">
                {language === 'zh' ? '特有種' : 'Endemicity'}
              </span>
              <div className="flex justify-between items-center px-3.5 sm:px-5 py-2.5 sm:py-4 bg-amber-50 rounded-xl sm:rounded-2xl border border-amber-100 group-hover:bg-amber-100 transition-colors">
                <span className="text-xs sm:text-sm font-bold sm:font-black text-amber-900">{species.endemic}</span>
                <Info className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400" />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
