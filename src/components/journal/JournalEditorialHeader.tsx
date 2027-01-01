'use client';

import React, { useMemo } from 'react';
import Image from 'next/image';
import { motion } from 'framer-motion';
import {
  Feather,
  Settings,
  ArrowUpRight,
  Clock,
  BookOpen,
  Compass,
} from 'lucide-react';
import { EcoArticle, EcoCategory } from '@/types/journal';

interface JournalEditorialHeaderProps {
  language: 'zh' | 'en';
  t: (key: string) => string;
  user: unknown;
  isAdmin: boolean;
  articles: EcoArticle[];
  categories: EcoCategory[];
  loading: boolean;
  onCreateArticle: () => void;
  onManageCategories: () => void;
  onOpenArticle: (article: EcoArticle) => void;
  getArticleTitle: (article: EcoArticle) => string;
  getArticleSummary: (article: EcoArticle) => string;
  getArticleContent: (article: EcoArticle) => string;
  getReadingTime: (content: string) => number;
}

/**
 * 生態誌專屬創意刊頭卡片（Editorial Field Monograph Masthead）
 * 結合博物期刊紙感肌理、香港山林等高線紋理、印章題字與互動式田野標本焦點卡
 */
export default function JournalEditorialHeader({
  language,
  t,
  user,
  isAdmin,
  articles,
  categories,
  loading,
  onCreateArticle,
  onManageCategories,
  onOpenArticle,
  getArticleTitle,
  getArticleSummary,
  getArticleContent,
  getReadingTime,
}: JournalEditorialHeaderProps) {
  // 僅統計已發佈文章作為公開期刊指標
  const publishedArticles = useMemo(
    () => articles.filter((a) => a.status === 'published'),
    [articles]
  );

  // 挑選右側田野焦點卡文章：優先選擇最新且附有封面的已發佈文章，其次為最新已發佈文章
  const featuredArticle = useMemo(() => {
    if (publishedArticles.length === 0) return null;
    const withCover = publishedArticles.find((a) => Boolean(a.cover_image));
    return withCover || publishedArticles[0];
  }, [publishedArticles]);

  const totalViews = useMemo(
    () => publishedArticles.reduce((sum, a) => sum + (a.views || 0), 0),
    [publishedArticles]
  );

  const currentYear = new Date().getFullYear();

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      aria-label={t('journal.title')}
      className="relative mb-10 overflow-hidden rounded-[2rem] border border-[#1E3528]/15 bg-[#F4F0E6] text-[#14281D] shadow-[0_24px_60px_-30px_rgba(20,40,29,0.22)]"
    >
      {/* 底層手工紙感細微點陣紋理 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.42]"
        style={{
          backgroundImage:
            'radial-gradient(rgba(26, 54, 38, 0.14) 0.75px, transparent 0.75px)',
          backgroundSize: '18px 18px',
        }}
      />

      {/* 右側與底部香港山陵等高線與植物葉脈印刷底紋 */}
      <svg
        aria-hidden="true"
        viewBox="0 0 900 420"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.14]"
      >
        {/* 等高線群 */}
        <path
          d="M-40 370 C 120 310, 220 390, 380 320 C 520 258, 630 175, 760 155 C 835 144, 895 165, 950 130"
          stroke="#264C37"
          strokeWidth="1.2"
        />
        <path
          d="M-40 398 C 140 338, 250 412, 415 344 C 555 286, 665 208, 795 190 C 860 180, 905 200, 960 170"
          stroke="#264C37"
          strokeWidth="1"
          strokeDasharray="4 6"
        />
        <path
          d="M460 -20 C 515 75, 585 112, 685 102 C 775 93, 835 40, 920 55"
          stroke="#3E8157"
          strokeWidth="1.1"
        />
        <path
          d="M525 -25 C 570 50, 630 78, 710 70 C 785 62, 835 20, 915 28"
          stroke="#3E8157"
          strokeWidth="0.9"
        />
        {/* 細緻蕨葉／植物枝脈線稿（右側背景點綴） */}
        <g stroke="#1E3F2C" strokeWidth="1" opacity="0.75">
          <path d="M515 415 C 535 325, 565 245, 610 155" />
          <path d="M538 345 C 515 332, 495 316, 482 296" />
          <path d="M548 310 C 576 300, 602 288, 622 272" />
          <path d="M562 268 C 538 256, 520 240, 506 220" />
          <path d="M575 232 C 602 222, 625 209, 643 192" />
          <path d="M590 194 C 570 184, 555 170, 545 154" />
        </g>
      </svg>

      {/* 左側深綠書脊色帶（模擬精裝自然誌封面裝幀） */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-2 sm:w-2.5 bg-gradient-to-b from-[#163022] via-[#2A5A3C] to-[#679758]"
      />

      {/* 頂部專欄眉標列 */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3528]/12 bg-[#ECE6D8]/55 px-6 py-2.5 pl-8 sm:px-10 sm:pl-12 text-[11px] font-mono tracking-[0.14em] uppercase text-[#3A5445]">
        <div className="flex items-center gap-2.5">
          <span className="inline-block h-2 w-2 rounded-full bg-[#3E8157]" />
          <span className="font-semibold text-[#183324]">
            HKBC · ECO COLUMN
          </span>
        </div>
        <div className="hidden md:flex items-center gap-1.5 text-[#4C6657]">
          <Compass className="h-3.5 w-3.5 text-[#679758]" />
          <span>HONG KONG · NATURE &amp; STORIES</span>
        </div>
        <div className="font-medium text-[#4C6657]">
          {currentYear} · {language === 'zh' ? '文章 · 資料 · 文創' : 'ARTICLES · INFO · CREATIVE'}
        </div>
      </div>

      {/* 主體雙欄不對稱排版 */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 px-6 py-7 pl-8 sm:px-10 sm:py-9 sm:pl-12 items-center">
        {/* 左側 7 欄：期刊刊頭與核心操作 */}
        <div className="lg:col-span-7 flex flex-col justify-between">
          <div>
            {/* 眉標線條與副標（摒棄發光膠囊） */}
            <div className="flex items-center gap-3 mb-4">
              <span className="h-[1.5px] w-8 bg-[#679758]" />
              <span className="text-xs font-bold tracking-[0.18em] uppercase text-[#2E5B40]">
                {t('journal.badge')}
              </span>
            </div>

            {/* 主標題 + 博物方印 */}
            <div className="flex items-start gap-3.5 sm:gap-4 mb-2">
              <h1 className="text-4xl sm:text-5xl lg:text-[3.75rem] font-black font-serif tracking-tight text-[#12261B] leading-[1.06]">
                {t('journal.title')}
              </h1>
              {/* 專欄小印章點綴 */}
              <div
                aria-hidden="true"
                className="mt-1 sm:mt-1.5 shrink-0 select-none rounded-[5px] border-[1.5px] border-[#B44B38]/80 bg-[#B44B38]/[0.06] px-1.5 py-1 text-[10px] sm:text-[11px] font-serif font-bold leading-[1.15] tracking-widest text-[#A63E2C] shadow-[inset_0_0_0_1px_rgba(180,75,56,0.18)]"
                style={{ writingMode: language === 'zh' ? 'vertical-rl' : 'horizontal-tb' }}
              >
                {language === 'zh' ? '專欄' : 'HK'}
              </div>
            </div>

            {/* 雙語副題 */}
            <p className="font-serif italic text-xs sm:text-sm tracking-wide text-[#4D6658] mb-5">
              {language === 'zh'
                ? 'Nature Articles, Eco Info & Creative Works'
                : '香港自然生態文章、資料與文創分享'}
            </p>

            {/* 導言段落（左側細線引導） */}
            <p className="max-w-xl border-l-2 border-[#679758]/55 pl-4 text-sm sm:text-base text-[#2E4237] leading-relaxed mb-7">
              {t('journal.subtitle')}
            </p>

            {/* 動作按鈕區 */}
            <div className="flex flex-wrap items-center gap-3">
              {user ? (
                <button
                  type="button"
                  onClick={onCreateArticle}
                  className="group inline-flex items-center gap-2.5 rounded-xl bg-[#163022] hover:bg-[#1F4430] active:scale-[0.99] px-5 py-3 text-sm font-bold text-[#F6F3EA] shadow-[0_10px_24px_-10px_rgba(22,48,34,0.55)] transition-all duration-200 cursor-pointer"
                >
                  <Feather className="h-4 w-4 text-[#98C379]" />
                  <span>{t('journal.submit_article')}</span>
                  <ArrowUpRight className="h-4 w-4 text-[#98C379] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </button>
              ) : (
                <div className="inline-flex items-center gap-2.5 rounded-xl border border-[#1E3528]/15 bg-[#FAF8F2]/85 px-4 py-2.5 text-xs font-medium text-[#354E40]">
                  <Feather className="h-3.5 w-3.5 text-[#679758] shrink-0" />
                  <span>
                    {language === 'zh'
                      ? '登入帳號即可分享你的生態文章、資料或文創作品'
                      : 'Sign in to share your nature articles, info, or creative works.'}
                  </span>
                </div>
              )}

              {isAdmin && (
                <button
                  type="button"
                  onClick={onManageCategories}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#1E3528]/20 bg-[#FAF8F2]/80 hover:bg-[#163022]/[0.06] hover:border-[#1E3528]/35 px-4 py-3 text-sm font-semibold text-[#183324] transition-all duration-200 cursor-pointer"
                >
                  <Settings className="h-4 w-4 text-[#3E8157]" />
                  <span>{t('journal.manage_categories')}</span>
                </button>
              )}
            </div>
          </div>

          {/* 左下專欄數據列 */}
          <div className="mt-7 pt-5 border-t border-[#1E3528]/12 grid grid-cols-3 gap-4 max-w-md">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#5B7365]">
                {language === 'zh' ? '文章總數' : 'Articles'}
              </div>
              <div className="mt-0.5 font-serif text-xl sm:text-2xl font-black text-[#14281D] tabular-nums">
                {loading ? '—' : String(publishedArticles.length).padStart(2, '0')}
              </div>
            </div>
            <div className="border-l border-[#1E3528]/12 pl-4">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#5B7365]">
                {language === 'zh' ? '專欄分類' : 'Categories'}
              </div>
              <div className="mt-0.5 font-serif text-xl sm:text-2xl font-black text-[#14281D] tabular-nums">
                {loading ? '—' : String(categories.length).padStart(2, '0')}
              </div>
            </div>
            <div className="border-l border-[#1E3528]/12 pl-4">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#5B7365]">
                {language === 'zh' ? '累計閱讀' : 'Reads'}
              </div>
              <div className="mt-0.5 font-serif text-xl sm:text-2xl font-black text-[#14281D] tabular-nums">
                {loading ? '—' : totalViews.toLocaleString()}
              </div>
            </div>
          </div>
        </div>

        {/* 右側 5 欄：互動式田野標本焦點卡（Field Dispatch Specimen Card） */}
        <div className="lg:col-span-5 relative flex items-center justify-center lg:justify-end">
          <div className="relative w-full max-w-[390px]">
            {/* 底層微傾斜的書頁／標本索引卡襯底 */}
            <div
              aria-hidden="true"
              className="absolute inset-0 translate-x-2 translate-y-2 rotate-[2deg] rounded-2xl border border-[#1E3528]/12 bg-[#E8E2D2]/85"
            />

            {loading ? (
              <div className="relative rounded-2xl border border-[#1E3528]/15 bg-[#FCFBF7] p-4 shadow-md animate-pulse">
                <div className="h-3 w-28 rounded bg-[#E6E0D0] mb-3" />
                <div className="h-36 w-full rounded-xl bg-[#EAE4D5] mb-4" />
                <div className="h-5 w-4/5 rounded bg-[#E6E0D0] mb-2" />
                <div className="h-3 w-2/3 rounded bg-[#EFEAE0]" />
              </div>
            ) : featuredArticle ? (
              <button
                type="button"
                onClick={() => onOpenArticle(featuredArticle)}
                className="group relative block w-full text-left rounded-2xl border border-[#1E3528]/18 bg-[#FCFBF7] p-4 shadow-[0_18px_36px_-22px_rgba(20,40,29,0.35)] transition-all duration-300 hover:-translate-y-1 hover:border-[#3E8157]/45 hover:shadow-[0_24px_45px_-20px_rgba(20,40,29,0.4)] cursor-pointer"
              >
                {/* 卡片頂部標本編號與精選標記 */}
                <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-dashed border-[#1E3528]/15">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex items-center rounded bg-[#163022] px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[#F4F0E6] uppercase">
                      {language === 'zh' ? '最新焦點' : 'FEATURED'}
                    </span>
                    {featuredArticle.eco_categories && (
                      <span className="truncate text-[11px] font-bold text-[#3E8157]">
                        {language === 'zh'
                          ? featuredArticle.eco_categories.name_chi
                          : featuredArticle.eco_categories.name_eng}
                      </span>
                    )}
                  </div>
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#1E3528]/15 text-[#183324] transition-colors duration-200 group-hover:bg-[#163022] group-hover:text-[#F4F0E6]">
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </div>

                {/* 封面視覺區 */}
                <div className="relative h-36 sm:h-40 w-full overflow-hidden rounded-xl border border-[#1E3528]/10 bg-[#1B3A2A] mb-3.5">
                  {featuredArticle.cover_image ? (
                    <Image
                      src={featuredArticle.cover_image}
                      alt={getArticleTitle(featuredArticle)}
                      fill
                      sizes="(max-width: 1024px) 100vw, 400px"
                      unoptimized
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                    />
                  ) : (
                    <div className="relative flex h-full w-full flex-col justify-between p-4 text-[#E8F2E4]">
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 240 120"
                        fill="none"
                        className="pointer-events-none absolute right-0 bottom-0 h-28 w-44 opacity-25"
                      >
                        <path
                          d="M35 115 C 85 75, 130 42, 215 18"
                          stroke="#A6D189"
                          strokeWidth="1.5"
                        />
                        <path
                          d="M85 80 C 78 52, 85 32, 102 18"
                          stroke="#A6D189"
                          strokeWidth="1.1"
                        />
                        <path
                          d="M125 56 C 145 58, 165 65, 185 80"
                          stroke="#A6D189"
                          strokeWidth="1.1"
                        />
                        <path
                          d="M158 38 C 154 22, 160 12, 172 6"
                          stroke="#A6D189"
                          strokeWidth="1.1"
                        />
                      </svg>
                      <span className="font-mono text-[10px] tracking-[0.16em] uppercase text-[#A6D189]">
                        LATEST PICK · ECO COLUMN
                      </span>
                      <span className="font-serif text-lg font-bold leading-snug line-clamp-2 text-[#F5F2E8]">
                        {getArticleTitle(featuredArticle)}
                      </span>
                    </div>
                  )}
                </div>

                {/* 文章標題與摘要 */}
                <h2 className="font-serif text-base sm:text-lg font-bold text-[#14281D] leading-snug line-clamp-2 group-hover:text-[#2E6947] transition-colors mb-1.5">
                  {getArticleTitle(featuredArticle)}
                </h2>
                <p className="text-xs text-[#4C6155] line-clamp-2 leading-relaxed mb-3">
                  {getArticleSummary(featuredArticle) ||
                    getArticleContent(featuredArticle).slice(0, 90)}
                </p>

                {/* 標本卡底部元資料 */}
                <div className="flex items-center justify-between pt-2.5 border-t border-[#1E3528]/10 text-[11px] text-[#556B5E]">
                  <span className="font-semibold text-[#233B2D] truncate max-w-[55%]">
                    {featuredArticle.profiles?.username || 'HKBC Contributor'}
                  </span>
                  <span className="inline-flex items-center gap-1 shrink-0 font-mono">
                    <Clock className="h-3 w-3 text-[#679758]" />
                    {getReadingTime(getArticleContent(featuredArticle))}{' '}
                    {language === 'zh' ? '分鐘' : 'min'}
                  </span>
                </div>
              </button>
            ) : (
              /* 尚無公開文章時的溫馨分享卡 */
              <div className="relative rounded-2xl border border-[#1E3528]/18 bg-[#FCFBF7] p-5 shadow-[0_18px_36px_-22px_rgba(20,40,29,0.28)]">
                <div className="flex items-center justify-between pb-3 mb-4 border-b border-dashed border-[#1E3528]/15 font-mono text-[10px] tracking-[0.14em] uppercase text-[#4D6658]">
                  <span>HKBC · ECO COLUMN</span>
                  <BookOpen className="h-3.5 w-3.5 text-[#679758]" />
                </div>
                <div className="flex flex-col items-center justify-center rounded-xl border border-[#1E3528]/10 bg-[#F4F0E6]/75 py-8 px-5 text-center">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 120 80"
                    fill="none"
                    className="h-16 w-24 mb-3 text-[#2E5B40]"
                  >
                    <path
                      d="M18 68 C 44 50, 72 28, 104 12"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                    <path
                      d="M44 50 C 36 34, 42 20, 56 14 C 58 28, 52 40, 44 50 Z"
                      stroke="currentColor"
                      strokeWidth="1.2"
                      fill="rgba(103,151,88,0.14)"
                    />
                    <path
                      d="M66 35 C 80 34, 94 40, 100 52 C 86 52, 74 46, 66 35 Z"
                      stroke="currentColor"
                      strokeWidth="1.2"
                      fill="rgba(103,151,88,0.14)"
                    />
                    <path
                      d="M78 26 C 72 16, 76 8, 86 5 C 88 14, 84 21, 78 26 Z"
                      stroke="currentColor"
                      strokeWidth="1.1"
                      fill="rgba(103,151,88,0.18)"
                    />
                  </svg>
                  <p className="font-serif text-sm font-bold text-[#14281D] mb-1">
                    {language === 'zh' ? '一起分享自然與生活' : 'Share Nature & Stories'}
                  </p>
                  <p className="text-xs text-[#556B5E] leading-relaxed">
                    {language === 'zh'
                      ? '不論是生態文章、實用資料還是文創故事，都歡迎在這裡與大家交流。'
                      : "Whether it's an article, handy info, or a creative story, share it with the community."}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.section>
  );
}
