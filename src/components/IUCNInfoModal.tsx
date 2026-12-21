'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { IUCN_CONFIG } from '@/constants/statusStyles';

type IUCNStatus = 'EX' | 'EW' | 'CR' | 'EN' | 'VU' | 'NT' | 'LC' | 'DD' | 'NE';

interface IUCNCategory {
  nameZh: string;
  nameEn: string;
  explanationZh: string;
  explanationEn: string;
}

const IUCN_CATEGORY_REGISTRY: Record<IUCNStatus, IUCNCategory> = {
  EX: {
    nameZh: '絕滅',
    nameEn: 'Extinct',
    explanationZh: '沒有合理疑問，最後一個個體已經死亡。',
    explanationEn: 'There is no reasonable doubt that the last individual has died.',
  },
  EW: {
    nameZh: '野外絕滅',
    nameEn: 'Extinct in the Wild',
    explanationZh: '只在人工栽培、圈養，或過去分佈範圍以外的歸化族群中存活。',
    explanationEn: 'Known only to survive in cultivation, captivity, or as a naturalized population outside its former range.',
  },
  CR: {
    nameZh: '極危',
    nameEn: 'Critically Endangered',
    explanationZh: '在野外面臨極高的滅絕風險。',
    explanationEn: 'At an extremely high risk of extinction in the wild.',
  },
  EN: {
    nameZh: '瀕危',
    nameEn: 'Endangered',
    explanationZh: '在野外面臨非常高的滅絕風險。',
    explanationEn: 'At a very high risk of extinction in the wild.',
  },
  VU: {
    nameZh: '易危',
    nameEn: 'Vulnerable',
    explanationZh: '在野外面臨高的滅絕風險。',
    explanationEn: 'At a high risk of extinction in the wild.',
  },
  NT: {
    nameZh: '近危',
    nameEn: 'Near Threatened',
    explanationZh: '目前未達 CR、EN 或 VU 的受威脅門檻，但接近易危，或可能在不久將來達標。',
    explanationEn: 'Close to qualifying for a threatened category, or likely to qualify soon.',
  },
  LC: {
    nameZh: '無危',
    nameEn: 'Least Concern',
    explanationZh: '已評估但未達 CR、EN、VU 或 NT；常見且數量豐富的物種通常屬此類。',
    explanationEn: 'Evaluated but not eligible for CR, EN, VU, or NT; includes widespread and abundant species.',
  },
  DD: {
    nameZh: '數據缺乏',
    nameEn: 'Data Deficient',
    explanationZh: '現有資料不足以直接或間接評估滅絕風險。',
    explanationEn: 'Information is inadequate for a direct or indirect risk assessment.',
  },
  NE: {
    nameZh: '未評估',
    nameEn: 'Not Evaluated',
    explanationZh: '尚未按 IUCN 紅色名錄準則進行評估。',
    explanationEn: 'Not yet assessed against IUCN Red List criteria.',
  },
};

const subscribeToMount = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

interface IUCNInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function IUCNInfoModal({ isOpen, onClose }: IUCNInfoModalProps) {
  const { language } = useLanguage();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const mounted = useSyncExternalStore(
    subscribeToMount,
    getMountedSnapshot,
    getServerMountedSnapshot
  );

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    const previouslyFocusedElement = document.activeElement;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleEscape);
      if (previouslyFocusedElement instanceof HTMLElement) previouslyFocusedElement.focus();
    };
  }, [isOpen, onClose]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100000] flex items-center justify-center p-4 sm:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/40"
            style={{
              backdropFilter: 'blur(8px) saturate(110%)',
              WebkitBackdropFilter: 'blur(8px) saturate(110%)',
            }}
            aria-hidden="true"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="iucn-info-title"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            className="relative flex max-h-[min(820px,calc(100dvh-32px))] w-full max-w-[720px] flex-col overflow-hidden rounded-[2rem] bg-white shadow-[0_20px_50px_-12px_rgba(0,0,0,0.25)]"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
              <div className="flex min-w-0 items-center gap-2.5">
                <Image
                  src="/images/partners/iucn-red-list.webp"
                  alt="IUCN Red List"
                  width={32}
                  height={30}
                  className="h-7 w-auto shrink-0 object-contain"
                />
                <h2 id="iucn-info-title" className="truncate text-lg font-black text-slate-900">
                  {language === 'zh' ? 'IUCN 類別說明' : 'IUCN Category Explanations'}
                </h2>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={onClose}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
                aria-label={language === 'zh' ? '關閉 IUCN 類別說明' : 'Close IUCN category explanations'}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-y-auto px-4 py-4 sm:px-6">
              <div className="space-y-2">
                {(Object.keys(IUCN_CONFIG) as IUCNStatus[]).map((status) => {
                  const category = IUCN_CATEGORY_REGISTRY[status];
                  const config = IUCN_CONFIG[status];
                  return (
                    <div key={status} className="flex gap-3 rounded-2xl border border-slate-100 px-3 py-3 sm:gap-4 sm:px-4">
                      <span className={`inline-flex h-9 w-11 shrink-0 items-center justify-center rounded-lg border text-xs font-black ${config.styles}`}>
                        {status}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-black text-slate-800">
                          {language === 'zh' ? category.nameZh : category.nameEn}
                        </p>
                        <p className="mt-1 text-xs font-medium leading-relaxed text-slate-600">
                          {language === 'zh' ? category.explanationZh : category.explanationEn}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
