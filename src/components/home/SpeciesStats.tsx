'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Info,
  Shuffle,
  ChevronRight,
  ExternalLink,
  Leaf,
  X,
} from 'lucide-react';
import { HomeStats, HomeTaxaGroupStat } from '@/lib/home';
import { useLanguage } from '@/context/LanguageContext';
import { useSpeciesPanel } from '@/context/SpeciesPanelContext';
import type { TaxaThumbnailPhoto } from '@/app/api/home/taxa-thumbnails/route';

interface SpeciesStatsProps {
  stats: HomeStats;
}

/**
 * 根據資料庫的 taxaType 與 group 動態產生對應的資料庫篩選連結
 */
function getDatabaseHref(item: HomeTaxaGroupStat): string {
  if (item.taxaType === 'flora') return '/database?type=flora';
  if (item.taxaType === 'fungi') return '/database?type=fungi';
  if (item.taxaType === 'algae') return '/database?type=algae';
  return `/database?type=fauna&taxa_group=${encodeURIComponent(item.group)}`;
}

function getTaxaItemKey(item: HomeTaxaGroupStat): string {
  return `${item.taxaType}:${item.group}`;
}

interface TaxaCircleCardProps {
  item: HomeTaxaGroupStat;
  primaryLabel: string;
  secondaryLabel: string;
  isSecondaryEnglish: boolean;
  photo: TaxaThumbnailPhoto | null;
  isFetching: boolean;
  index: number;
  language: string;
}

function TaxaCircleCard({
  item,
  primaryLabel,
  secondaryLabel,
  isSecondaryEnglish,
  photo,
  isFetching,
  index,
  language,
}: TaxaCircleCardProps) {
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [showMobileCredit, setShowMobileCredit] = useState(false);
  const { setIsFilterOpen } = useSpeciesPanel();

  const hasValidPhoto = Boolean(photo?.url) && failedUrl !== photo?.url;
  const isImageReady = hasValidPhoto && loadedUrl === photo?.url;
  const isPlaceholder = !hasValidPhoto && !isFetching;
  const href = getDatabaseHref(item);

  // 錯落律動感：交錯微下移，營造自然有機的視覺節奏
  const staggerOffsetClass =
    index % 2 === 1 ? 'translate-y-2.5 sm:translate-y-4' : 'translate-y-0';

  const toggleMobileCredit = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setShowMobileCredit((prev) => !prev);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.45,
        delay: Math.min(index * 0.025, 0.3),
        ease: [0.22, 1, 0.36, 1],
      }}
      viewport={{ once: true, margin: '-30px' }}
      className={`group relative flex flex-col items-center hover:z-30 focus-within:z-30 ${staggerOffsetClass}`}
    >
      {/* 飽滿圓形相片區（柔和自然光暈，無黑框，明確設定寬高避免 Image fill 高度為 0） */}
      <div className="relative w-[104px] h-[104px] sm:w-[120px] sm:h-[120px] lg:w-[136px] lg:h-[136px] shrink-0">
        {/* 可點擊圓形相片本體 */}
        <Link
          href={href}
          onClick={() => setIsFilterOpen(false)}
          className="block relative w-full h-full rounded-full overflow-hidden bg-emerald-50/50 shadow-[0_10px_28px_-8px_rgba(62,129,87,0.18)] group-hover:shadow-[0_16px_34px_-8px_rgba(62,129,87,0.3)] ring-[3px] ring-emerald-50/90 group-hover:ring-emerald-200/90 ring-offset-[3px] ring-offset-white transition-all duration-500 ease-out group-hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-4"
        >
          {/* 隨機 iNaturalist 生態相片（API 於首頁開啟即預抓，圖片本身採 lazy load） */}
          {hasValidPhoto && photo && (
            <Image
              key={photo.url}
              src={photo.url}
              alt={primaryLabel}
              fill
              unoptimized
              loading="lazy"
              decoding="async"
              sizes="(max-width: 640px) 104px, (max-width: 1024px) 120px, 136px"
              onLoad={() => setLoadedUrl(photo.url)}
              onError={() => setFailedUrl(photo.url)}
              className={`object-cover object-center transition-all duration-700 ease-out ${isImageReady
                ? 'opacity-100 scale-100 blur-0 group-hover:scale-110'
                : 'opacity-0 scale-95 blur-sm'
                }`}
            />
          )}

          {/* 極淡的底部柔霧，僅托出圖片內底部中央的 Credit Icon，桌面版 hover 時才浮現 */}
          {isImageReady && (
            <div
              className="absolute inset-x-0 bottom-0 h-[30%] pointer-events-none z-10 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity duration-300"
              style={{
                background:
                  'linear-gradient(to top, rgba(10, 28, 18, 0.42) 0%, rgba(10, 28, 18, 0.1) 60%, transparent 100%)',
              }}
            />
          )}

          {/* 載入中柔和 Nature Loader */}
          <div
            className={`absolute inset-0 flex items-center justify-center bg-emerald-50/40 z-10 transition-opacity duration-500 ${
              isImageReady || isPlaceholder
                ? 'opacity-0 pointer-events-none'
                : 'opacity-100'
            }`}
          >
            <div className="relative w-8 h-8 flex items-center justify-center">
              <div className="absolute inset-0 border-t-2 border-emerald-400/40 border-r-2 border-emerald-400/10 rounded-full animate-spin" />
              <Leaf className="w-3.5 h-3.5 text-emerald-600/60" />
            </div>
          </div>

          {/* 無圖片時的柔和自然漸層底色 */}
          {isPlaceholder && (
            <div className="absolute inset-0 bg-gradient-to-br from-emerald-50 via-emerald-100/70 to-teal-50 flex items-center justify-center">
              <Leaf className="w-6 h-6 text-emerald-600/35" />
            </div>
          )}
        </Link>

        {/* 右上角浮動數量徽章（柔和白底翠綠字，無硬邊框） */}
        {item.count > 0 && (
          <span className="pointer-events-none absolute -top-1 -right-1.5 z-20 inline-flex items-center px-2 py-0.5 rounded-full bg-white/95 backdrop-blur-sm text-emerald-700 text-[10px] font-extrabold tracking-tight tabular-nums shadow-[0_4px_14px_-2px_rgba(62,129,87,0.2)] transition-transform duration-300 group-hover:scale-105 group-hover:-translate-y-0.5">
            {item.count.toLocaleString()}
          </span>
        )}

        {/* 圖片內底部中央：無圈圈、無外框的極簡 Credit Icon（桌面版 hover 時才顯示） */}
        {photo && hasValidPhoto && (
          <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 z-30 group/info md:opacity-0 md:pointer-events-none md:group-hover:opacity-100 md:group-hover:pointer-events-auto md:group-focus-within:opacity-100 md:group-focus-within:pointer-events-auto transition-opacity duration-200">
            <button
              type="button"
              onClick={toggleMobileCredit}
              aria-label={language === 'zh' ? '檢視相片版權資訊' : 'View photo credit'}
              className="p-0.5 text-white/85 hover:text-emerald-200 transition-all duration-200 cursor-help flex items-center justify-center drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)] hover:scale-115"
            >
              <Info className="w-3.5 h-3.5 stroke-[2.2]" />
            </button>

            {/* Desktop Hover Tooltip（極簡 White Style，顯示於相片正下方不遮擋圖片） */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="hidden md:block absolute top-full left-1/2 -translate-x-1/2 mt-2.5 w-max max-w-[220px] bg-white/95 backdrop-blur-xl px-3 py-2 rounded-xl shadow-[0_10px_28px_-6px_rgba(15,23,42,0.16)] ring-1 ring-slate-200/70 opacity-0 invisible group-hover/info:opacity-100 group-hover/info:visible transition-all duration-200 -translate-y-1 group-hover/info:translate-y-0 z-40"
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="relative w-3.5 h-3.5 shrink-0">
                    <Image
                      src="/INaturalist_logo.svg"
                      alt="iNaturalist"
                      fill
                      className="object-contain"
                    />
                  </div>
                  {(photo.speciesNameChi || photo.scientificName) && (
                    <span className="text-[11px] text-emerald-700 font-bold truncate">
                      {language === 'zh'
                        ? photo.speciesNameChi || photo.scientificName
                        : photo.speciesNameEng || photo.scientificName}
                    </span>
                  )}
                </div>

                {photo.nativePageUrl && (
                  <a
                    href={photo.nativePageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    title="View on iNaturalist"
                    className="shrink-0 text-slate-400 hover:text-emerald-600 transition-colors"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              <p className="mt-1 text-[10px] text-slate-500 font-medium leading-snug break-words text-left">
                © {photo.attribution}
              </p>
            </div>

            {/* Mobile Credit Modal Portal（同步極簡 White Style） */}
            {showMobileCredit &&
              typeof document !== 'undefined' &&
              createPortal(
                <div
                  className="md:hidden fixed inset-0 z-[9999] flex items-center justify-center p-6 bg-slate-900/30 backdrop-blur-xs"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowMobileCredit(false);
                  }}
                >
                  <div
                    className="w-full max-w-xs bg-white rounded-2xl shadow-2xl ring-1 ring-slate-200/70 p-4 overflow-hidden"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <div className="relative w-4 h-4">
                          <Image
                            src="/INaturalist_logo.svg"
                            alt="iNaturalist"
                            fill
                            className="object-contain"
                          />
                        </div>
                        {(photo.speciesNameChi || photo.scientificName) && (
                          <span className="text-xs text-emerald-700 font-bold truncate">
                            {language === 'zh'
                              ? photo.speciesNameChi || photo.scientificName
                              : photo.speciesNameEng || photo.scientificName}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowMobileCredit(false)}
                        className="p-1 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600 transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <p className="text-xs text-slate-600 font-medium leading-relaxed">
                      © {photo.attribution}
                    </p>

                    {photo.nativePageUrl && (
                      <a
                        href={photo.nativePageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 flex items-center justify-center gap-1.5 w-full py-2 bg-emerald-50 hover:bg-emerald-100 rounded-xl text-emerald-700 font-bold text-xs transition-colors"
                      >
                        <span>View on iNaturalist</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>,
                document.body
              )}
          </div>
        )}
      </div>

      {/* 圓形外部下方：貼近圓形的柔和雙語排版 */}
      <Link
        href={href}
        onClick={() => setIsFilterOpen(false)}
        className="mt-3 sm:mt-3.5 flex flex-col items-center text-center max-w-[144px] focus-visible:outline-none"
      >
        {/* 主標題（柔和深石板色，hover 轉品牌森林綠） */}
        <h3 className="text-[13px] sm:text-sm font-extrabold text-slate-700 group-hover:text-emerald-700 tracking-wider leading-snug transition-colors duration-300 line-clamp-1">
          {primaryLabel}
        </h3>

        {/* 裝飾副標（寬字距英文 Taxa Group Name 或中文美學副標） */}
        {secondaryLabel && (
          <span
            className={`mt-1 leading-none transition-colors duration-300 line-clamp-1 ${
              isSecondaryEnglish
                ? 'text-[9px] font-semibold uppercase tracking-[0.22em] text-emerald-600/65 group-hover:text-emerald-600'
                : 'text-[10px] font-medium tracking-[0.24em] text-emerald-600/65 group-hover:text-emerald-600'
            }`}
          >
            {secondaryLabel}
          </span>
        )}

        {/* 互動中心展開柔綠微飾線 */}
        <span className="mt-1.5 h-[2px] w-0 group-hover:w-6 rounded-full bg-emerald-400/80 transition-all duration-300 ease-out" />
      </Link>
    </motion.div>
  );
}

export default function SpeciesStats({ stats }: SpeciesStatsProps) {
  const { language, t } = useLanguage();
  const [thumbnails, setThumbnails] = useState<Record<string, TaxaThumbnailPhoto | null>>({});
  const [isFetching, setIsFetching] = useState(true);
  const [isShuffling, setIsShuffling] = useState(false);
  const thumbnailsRef = useRef<Record<string, TaxaThumbnailPhoto | null>>({});

  thumbnailsRef.current = thumbnails;

  const itemsQuery = stats.taxaStats.map(getTaxaItemKey).join(',');

  const loadThumbnails = useCallback(
    async (excludeCurrent = false) => {
      if (!itemsQuery) {
        setIsFetching(false);
        return;
      }

      if (excludeCurrent) {
        setIsShuffling(true);
      } else {
        setIsFetching(true);
      }

      try {
        const params = new URLSearchParams({ items: itemsQuery });
        if (excludeCurrent) {
          params.set('refresh', '1');
          const currentIds = Object.values(thumbnailsRef.current)
            .map((p) => p?.photoId)
            .filter((id): id is number => Boolean(id));
          if (currentIds.length > 0) {
            params.set('exclude', currentIds.join(','));
          }
        }

        const res = await fetch(`/api/home/taxa-thumbnails?${params.toString()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;

        const data = (await res.json()) as {
          thumbnails?: Record<string, TaxaThumbnailPhoto | null>;
        };
        if (data.thumbnails) {
          setThumbnails(data.thumbnails);
        }
      } catch (error) {
        console.error('Failed to load taxa thumbnails:', error);
      } finally {
        setIsFetching(false);
        setIsShuffling(false);
      }
    },
    [itemsQuery]
  );

  useEffect(() => {
    loadThumbnails(false);
  }, [loadThumbnails]);

  if (!stats.taxaStats || stats.taxaStats.length === 0) {
    return null;
  }

  return (
    <section className="relative z-20 -mt-[148px] md:-mt-[164px] pt-2 md:pt-4 pb-14 md:pb-20 bg-gradient-to-b from-transparent via-white/95 via-[72px] to-white border-b border-slate-100/80">
      <div className="container mx-auto px-4 sm:px-6">
        {/* 區塊頂部導引列 */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10 md:mb-14">
          <div className="flex items-center gap-3">
            <div className="w-1.5 h-8 rounded-full bg-gradient-to-b from-emerald-400 to-emerald-600 shrink-0" />
            <div>
              <h2 className="text-lg sm:text-xl md:text-2xl font-black text-slate-800 tracking-tight leading-tight">
                {language === 'zh' ? '探索已收錄物種' : 'Explore Catalogued Species'}
              </h2>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-[0.18em] mt-0.5">
                {language === 'zh'
                  ? '瀏覽香港各類群生物名錄與生態資料'
                  : 'Browse recorded Hong Kong taxa and species profiles'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => loadThumbnails(true)}
              disabled={isFetching || isShuffling}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-slate-50/90 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 text-xs font-bold transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
              title={
                language === 'zh'
                  ? '為各分類群隨機更換一張 iNaturalist 相片'
                  : 'Shuffle random iNaturalist photos'
              }
            >
              <Shuffle className={`w-3.5 h-3.5 ${isShuffling ? 'animate-spin text-emerald-600' : ''}`} />
              <span>{language === 'zh' ? '換一批相片' : 'Shuffle'}</span>
            </button>

            <Link
              href="/database"
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white text-xs font-black transition-all duration-200 group"
            >
              <span>{language === 'zh' ? '完整資料庫' : 'Full Database'}</span>
              <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </Link>
          </div>
        </div>

        {/* 錯落節奏的精緻圓形生態頭像網格 */}
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-x-3 gap-y-7 sm:gap-x-5 sm:gap-y-9 lg:gap-x-6 lg:gap-y-10 pb-5">
          {stats.taxaStats.map((item, index) => {
            const key = getTaxaItemKey(item);
            const fallbackI18n = t('taxa.' + item.group);
            const hasI18n = fallbackI18n && fallbackI18n !== 'taxa.' + item.group;
            const chiLabel = item.labelChi || (hasI18n ? fallbackI18n : '');
            const engLabel = item.group;

            const primaryLabel = language === 'zh' ? chiLabel || engLabel : engLabel;
            const secondaryLabel =
              language === 'zh'
                ? engLabel
                : chiLabel && chiLabel !== engLabel
                  ? chiLabel
                  : '';
            const isSecondaryEnglish = language === 'zh';

            return (
              <TaxaCircleCard
                key={key}
                item={item}
                primaryLabel={primaryLabel}
                secondaryLabel={secondaryLabel}
                isSecondaryEnglish={isSecondaryEnglish}
                photo={thumbnails[key] || null}
                isFetching={isFetching}
                index={index}
                language={language}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}
