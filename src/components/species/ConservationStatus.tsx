import React from 'react';
import { Species } from '@/types/species';
import { useLanguage } from '@/context/LanguageContext';
import { Shield } from 'lucide-react';
import { formatNativeStatus } from '@/utils/formatters';
import HkbwsCategoryInfoModal from './HkbwsCategoryInfoModal';
import SpeciesSectionIcon from './SpeciesSectionIcon';

interface ConservationStatusProps {
  species: Species & {
    is_cap96?: string | boolean;
    is_cap586?: string | boolean;
    hk_rare_precious_note?: string | null;
    china_red_data_book_note?: string | null;
  };
  className?: string;
}

/**
 * 依據保育等級回傳純文字語意色
 */
function getStatusTextTone(value: string): string {
  const normalized = value.trim().toUpperCase();
  if (
    normalized === 'CR' ||
    normalized === 'EN' ||
    normalized === 'EX' ||
    normalized === 'EW' ||
    normalized.includes('CRITICALLY ENDANGERED') ||
    normalized.includes('ENDANGERED') ||
    normalized.includes('極危') ||
    normalized.includes('瀕危')
  ) {
    return 'text-rose-600';
  }
  if (
    normalized === 'VU' ||
    normalized === 'NT' ||
    normalized.includes('VULNERABLE') ||
    normalized.includes('NEAR THREATENED') ||
    normalized.includes('易危') ||
    normalized.includes('近危')
  ) {
    return 'text-amber-700';
  }
  if (normalized === 'DD' || normalized.includes('DATA DEFICIENT') || normalized.includes('數據缺乏')) {
    return 'text-slate-500';
  }
  return 'text-emerald-700';
}

export default function ConservationStatus({ species, className = '' }: ConservationStatusProps) {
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
    <section className={`rounded-[2rem] sm:rounded-[2.5rem] shadow-sm bg-white p-5 sm:p-6 border border-slate-100 w-full ${className}`}>
      {/* Header */}
      <div className="flex items-center gap-3 mb-4">
        <SpeciesSectionIcon icon={Shield} size="sm" />
        <h2 className="text-sm md:text-base font-black text-slate-800 leading-tight truncate">
          {language === 'zh' ? '保育與現況' : 'Conservation Status'}
        </h2>
      </div>

      {/* 無分隔線、無外框的極簡純文字清單 */}
      <dl className="space-y-2.5">
        {validStatuses.map((status, idx) => {
          const valStr = String(status.value);
          const textTone = getStatusTextTone(valStr);
          return (
            <div
              key={idx}
              className="flex items-baseline justify-between gap-3"
            >
              <dt className="inline-flex items-center text-xs font-semibold text-slate-500 leading-snug min-w-0">
                <span className="break-words">
                  {language === 'zh' ? status.labelChi : status.labelEng}
                </span>
                {status.isHkbws && <HkbwsCategoryInfoModal />}
              </dt>
              <dd
                className={`inline-flex items-baseline gap-1 shrink-0 max-w-[52%] text-xs font-black leading-snug text-right ${textTone}`}
              >
                <span className="break-words">{valStr}</span>
                {'subValue' in status && status.subValue && (
                  <span className="text-[11px] font-semibold opacity-70 whitespace-nowrap">
                    ({status.subValue})
                  </span>
                )}
              </dd>
            </div>
          );
        })}

        {species.endemic && (
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-xs font-semibold text-slate-500 leading-snug">
              {language === 'zh' ? '特有種' : 'Endemicity'}
            </dt>
            <dd className="text-xs font-black text-amber-700 leading-snug text-right">
              {species.endemic}
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
