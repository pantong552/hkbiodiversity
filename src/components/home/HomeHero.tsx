'use client';

import Image from 'next/image';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Search, ChevronDown, Sparkles, Loader2, Leaf, Bug, ArrowRight, CornerDownLeft, Camera, Dog, Check } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { SuggestionItem } from '@/app/api/species/suggest/route';
import { useInaturalistPhoto } from '@/hooks/useInaturalistPhoto';
import { useSpeciesPanel } from '@/context/SpeciesPanelContext';
import { SeaweedIcon } from '@/components/search/TaxaGroupSwitcher';

import { HighlightText } from '@/utils/formatters';

function MushroomIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M12 3C6.5 3 2.5 7.5 2.5 12.5c0 .3.2.5.5.5h18c.3 0 .5-.2.5-.5C21.5 7.5 17.5 3 12 3z" />
      <path d="M10 13v6a2 2 0 0 0 4 0v-6" />
      <circle cx="7.5" cy="8" r="1" fill="currentColor" />
      <circle cx="16.5" cy="8" r="1" fill="currentColor" />
      <circle cx="12" cy="6" r="1" fill="currentColor" />
    </svg>
  );
}

// 建議物種頭像/縮圖組件 (動態獲取 iNaturalist 圖片)
function SuggestionItemAvatar({ item, isSelected }: { item: SuggestionItem; isSelected: boolean }) {
  const { imageUrl, isLoading } = useInaturalistPhoto(
    item.inat_id || undefined,
    'square',
    true,
    {
      scientificName: item.hkbih_scientific_name?.trim() || item.scientific_name,
      chineseName: item.common_name_chi,
      enabled: item.taxa_group === 'FAUNA',
    }
  );
  const [imgError, setImgError] = useState(false);

  if (imageUrl && !imgError) {
    return (
      <div className={`w-10 h-10 md:w-11 md:h-11 rounded-2xl overflow-hidden shrink-0 border relative bg-slate-100 ${isSelected ? 'border-white/40 shadow-sm' : 'border-slate-100 shadow-sm'
        }`}>
        <Image
          src={imageUrl}
          alt={item.common_name_chi || item.scientific_name}
          fill
          sizes="44px"
          unoptimized
          onError={() => setImgError(true)}
          className="object-cover transition-transform duration-300 group-hover:scale-110"
        />
      </div>
    );
  }

  return (
    <div className={`w-10 h-10 md:w-11 md:h-11 rounded-2xl flex items-center justify-center shrink-0 font-bold transition-colors ${isSelected
      ? 'bg-white/20 text-white'
      : 'bg-emerald-50 text-emerald-600 border border-emerald-100'
      }`}>
      {isLoading ? (
        <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
      ) : item.taxa_group === 'FLORA' ? (
        <Leaf className="w-5 h-5" />
      ) : item.taxa_group === 'ALGAE' ? (
        <SeaweedIcon className="w-5 h-5" />
      ) : (
        <Bug className="w-5 h-5" />
      )}
    </div>
  );
}

export default function HomeHero() {
  const { language, t } = useLanguage();
  const { setAutoIdOpen, addSpecies, skipNextAutoCollapse, setIsFilterOpen } = useSpeciesPanel();
  const { isAuthorized, isLoading: isAuthLoading, requireAuth } = useAuth();
  const router = useRouter();

  const openAutoId = (featureName: string) => {
    if (isAuthLoading) {
      setAutoIdOpen(true);
      return;
    }
    requireAuth(() => setAutoIdOpen(true), featureName);
  };

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchType, setSearchType] = useState<'fauna' | 'flora' | 'fungi' | 'algae'>('fauna');
  const [showTypeDropdown, setShowTypeDropdown] = useState(false);

  const typeOptions = [
    {
      id: 'fauna' as const,
      label: language === 'zh' ? '動物' : 'Fauna',
      icon: Dog,
      iconColor: 'text-emerald-600',
      activeBg: 'bg-emerald-50 text-emerald-950 border-emerald-200/80',
    },
    {
      id: 'flora' as const,
      label: language === 'zh' ? '植物' : 'Flora',
      icon: Leaf,
      iconColor: 'text-emerald-600',
      activeBg: 'bg-emerald-50 text-emerald-950 border-emerald-200/80',
    },
    {
      id: 'fungi' as const,
      label: language === 'zh' ? '真菌' : 'Fungi',
      icon: MushroomIcon,
      iconColor: 'text-emerald-600',
      activeBg: 'bg-emerald-50 text-emerald-950 border-emerald-200/80',
    },
    {
      id: 'algae' as const,
      label: language === 'zh' ? '藻類' : 'Algae',
      icon: SeaweedIcon,
      iconColor: 'text-emerald-600',
      activeBg: 'bg-emerald-50 text-emerald-950 border-emerald-200/80',
    },
  ];

  const currentTypeOption = typeOptions.find(o => o.id === searchType) || typeOptions[0];
  const CurrentTypeIcon = currentTypeOption.icon;

  // Suggestions state
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [isSuggestLoading, setIsSuggestLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);
  const [isFocused, setIsFocused] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchContainerRef = useRef<HTMLFormElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Debounced Suggestion Fetching (限制：必須已登入且帳號 status 為 active 且輸入框 focus 才會抓取建議)
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed || !isAuthorized || !isFocused) {
      setSuggestions([]);
      setShowSuggestions(false);
      setIsSuggestLoading(false);
      return;
    }

    setIsSuggestLoading(true);
    setShowSuggestions(true);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/species/suggest?q=${encodeURIComponent(trimmed)}&type=${searchType}&limit=8`);
        if (res.ok) {
          const data = await res.json();
          setSuggestions(data.suggestions || []);
        } else {
          setSuggestions([]);
        }
      } catch (err) {
        console.error('Failed to fetch suggestions:', err);
        setSuggestions([]);
      } finally {
        setIsSuggestLoading(false);
        setSelectedIndex(-1);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery, searchType, isAuthorized, isFocused]);

  // Click outside to dismiss dropdowns
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowTypeDropdown(false);
      }
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
        setIsFocused(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Open species in Floating Panel AND navigate background to /database with keyword search
  const navigateToSpecies = useCallback((taxaId: string) => {
    if (!requireAuth(undefined, 'Quick Search 快速搜尋')) {
      setShowSuggestions(false);
      return;
    }

    setShowSuggestions(false);

    // 1. 儲存關鍵字搜尋條件於 sessionStorage (附帶 fromSpeciesClick 標記)
    const trimmed = searchQuery.trim();
    if (trimmed) {
      const payload = {
        q: trimmed,
        type: searchType,
        fromSpeciesClick: true
      };
      try {
        sessionStorage.setItem('hkbc_quick_search', JSON.stringify(payload));
      } catch (err) {
        console.error('Failed to save search payload', err);
      }
    }

    // 2. 跳過本次導航的自動收合浮動面板
    skipNextAutoCollapse();

    // 3. 確保行動模式下不會開啟側邊欄 (Sidebar)
    setIsFilterOpen(false);

    // 4. 切換背景頁面至 /database
    router.push('/database');

    // 5. 同時開啟浮動面板顯示選中的物種詳情
    addSpecies(taxaId);
  }, [searchQuery, searchType, router, addSpecies, skipNextAutoCollapse, requireAuth, setIsFilterOpen]);

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    if (!requireAuth(undefined, 'Quick Search 快速搜尋')) {
      setShowSuggestions(false);
      return;
    }

    // 如果有使用鍵盤選擇建議項目
    if (selectedIndex >= 0 && suggestions[selectedIndex]) {
      navigateToSpecies(suggestions[selectedIndex].taxa_id);
      return;
    }

    if (!searchQuery.trim()) return;

    // 儲存於 sessionStorage 並前往資料庫
    const payload = {
      q: searchQuery.trim(),
      type: searchType
    };

    try {
      sessionStorage.setItem('hkbc_quick_search', JSON.stringify(payload));
    } catch (err) {
      console.error('Failed to save search payload', err);
    }

    setShowSuggestions(false);
    router.push('/database');
  };

  // 鍵盤導航處理 (ArrowUp, ArrowDown, Escape, Enter)
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showSuggestions) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : -1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev > -1 ? prev - 1 : suggestions.length - 1));
    } else if (e.key === 'Escape') {
      setShowSuggestions(false);
      setSelectedIndex(-1);
    }
  };

  // 自動滾動選中的選項至可視區域
  useEffect(() => {
    if (selectedIndex >= 0 && listRef.current) {
      const activeEl = listRef.current.children[selectedIndex] as HTMLElement;
      if (activeEl) {
        activeEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }, [selectedIndex]);

  return (
    <section className="relative min-h-[calc(76vh+100px)] md:min-h-[calc(78vh+100px)] flex items-center justify-center pt-20 pb-28 md:pb-32 overflow-x-clip">
      {/* Background with Overlay */}
      <div className="absolute inset-0 z-0 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-slate-900/60 via-slate-900/35 via-55% to-white z-10" />
        {/* 強化底部邊緣柔霧羽化，與下方「探索已收錄物種」無縫銜接 */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[48%] z-10 pointer-events-none"
          style={{
            background:
              'linear-gradient(to bottom, rgba(255,255,255,0) 0%, rgba(255,255,255,0.25) 30%, rgba(255,255,255,0.72) 64%, rgba(255,255,255,0.96) 86%, #ffffff 100%)',
          }}
        />
        <Image
          src="/cloudinary/dpvdoeoc0/image/upload/f_auto,q_auto/v1798784995/hero_bg/sunlit-variegated-leaves.jpg"
          alt="Nature Background"
          fill
          priority
          sizes="100vw"
          unoptimized
          className="w-full h-full object-cover object-[center_35%] scale-105 animate-slow-zoom"
        />
      </div>

      <div className="container mx-auto px-6 relative z-40 text-center">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
          className="max-w-4xl mx-auto"
        >
          <h1 className="relative flex flex-col gap-6 md:gap-10">
            {/* 局部柔霧深墨綠暗暈：只托起標題層次，不壓暗四周葉片與光斑 */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 md:-inset-x-10 -inset-y-8 -z-10 blur-2xl"
              style={{
                background:
                  'radial-gradient(ellipse 68% 62% at 50% 50%, rgba(2, 24, 16, 0.46) 0%, rgba(2, 24, 16, 0.2) 52%, rgba(2, 24, 16, 0) 80%)',
              }}
            />

            {language === 'zh' ? (
              <div className="flex flex-col items-center gap-4 md:gap-6 drop-shadow-[0_10px_28px_rgba(2,20,14,0.6)]">
                {/* 第一行：偏左錯落（探尋 ── 山林海影） */}
                <motion.div
                  initial={{ opacity: 0, x: -24 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.2, duration: 0.8 }}
                  className="flex flex-col md:flex-row items-center md:items-baseline gap-y-1.5 md:gap-x-5 md:-translate-x-10 lg:-translate-x-16"
                >
                  <div className="flex items-center gap-3 md:gap-4">
                    <span className="text-lg md:text-2xl lg:text-[1.75rem] font-light tracking-[0.45em] text-emerald-50/90 pl-[0.45em]">
                      探尋
                    </span>
                    <span
                      aria-hidden="true"
                      className="hidden md:block w-10 lg:w-14 h-px bg-gradient-to-r from-white/75 via-emerald-200/60 to-transparent"
                    />
                  </div>
                  <span className="text-6xl sm:text-7xl md:text-8xl lg:text-[7.5rem] font-black tracking-tight text-white leading-none">
                    山林
                    <span className="bg-gradient-to-b from-white via-emerald-200 to-emerald-400 bg-clip-text text-transparent">
                      海影
                    </span>
                  </span>
                </motion.div>

                {/* 第二行：偏右錯落、左右反轉（自然誌銘 ── 共譜；手機版保持先讀「共譜」再讀「自然誌銘」） */}
                <motion.div
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.4, duration: 0.8 }}
                  className="flex flex-col-reverse md:flex-row items-center md:items-baseline gap-y-1.5 md:gap-x-5 md:translate-x-10 lg:translate-x-16"
                >
                  <span className="text-6xl sm:text-7xl md:text-8xl lg:text-[7.5rem] font-black tracking-tight text-white leading-none">
                    自然
                    <span className="bg-gradient-to-b from-white via-emerald-200 to-emerald-400 bg-clip-text text-transparent">
                      誌銘
                    </span>
                  </span>
                  <div className="flex items-center gap-3 md:gap-4">
                    <span
                      aria-hidden="true"
                      className="hidden md:block w-10 lg:w-14 h-px bg-gradient-to-l from-white/75 via-emerald-200/60 to-transparent"
                    />
                    <span className="text-lg md:text-2xl lg:text-[1.75rem] font-light tracking-[0.45em] text-emerald-50/90 pl-[0.45em]">
                      共譜
                    </span>
                  </div>
                </motion.div>
              </div>
            ) : (
              <div className="flex flex-col items-center text-center px-4 drop-shadow-[0_10px_28px_rgba(2,20,14,0.6)]">
                <motion.span
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2, duration: 0.8 }}
                  className="text-5xl md:text-8xl lg:text-[8.5rem] font-black tracking-tighter text-white leading-[0.85] mb-2 md:-translate-x-6"
                >
                  Tracing the{' '}
                  <span className="bg-gradient-to-b from-white via-emerald-200 to-emerald-400 bg-clip-text text-transparent">
                    wilds
                  </span>
                </motion.span>
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.4, duration: 0.8 }}
                  className="flex flex-col items-center md:translate-x-6"
                >
                  <span className="text-2xl md:text-5xl lg:text-[3.8rem] font-medium tracking-tight text-emerald-50/95 leading-tight">
                    scripting the <span className="italic font-light text-white">life</span> of our lands.
                  </span>
                </motion.div>
              </div>
            )}
          </h1>

          {/* Search Bar Container */}
          <form
            ref={searchContainerRef}
            onSubmit={handleSearch}
            className="relative max-w-3xl mx-auto group mt-10 md:mt-14 px-4"
          >
            <div className="absolute inset-0 bg-emerald-500/20 blur-3xl rounded-full group-focus-within:bg-emerald-500/40 transition-all duration-700 pointer-events-none" />
            <div className="relative flex items-center bg-white/95 backdrop-blur-2xl rounded-[2.5rem] p-1 md:p-1.5 shadow-2xl shadow-slate-900/20 border border-white">

              {/* Type Dropdown */}
              <div className="relative shrink-0" ref={dropdownRef}>
                <button
                  type="button"
                  onClick={() => setShowTypeDropdown(!showTypeDropdown)}
                  className="flex items-center gap-1 sm:gap-1.5 md:gap-2 px-2.5 sm:px-4 md:px-5 py-2.5 md:py-3.5 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-[2rem] transition-all font-black text-[11px] md:text-xs uppercase tracking-wider border border-slate-100 cursor-pointer shrink-0"
                  aria-label={currentTypeOption.label}
                  title={currentTypeOption.label}
                >
                  <CurrentTypeIcon className={`w-4 h-4 md:w-4 md:h-4 ${currentTypeOption.iconColor} shrink-0`} />
                  <span className="hidden sm:inline truncate">
                    {currentTypeOption.label}
                  </span>
                  <ChevronDown className={`w-3 h-3 md:w-4 md:h-4 text-slate-400 transition-transform duration-300 ${showTypeDropdown ? 'rotate-180' : ''}`} />
                </button>

                <AnimatePresence>
                  {showTypeDropdown && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.96 }}
                      transition={{ duration: 0.15, ease: 'easeOut' }}
                      className="absolute top-full left-0 mt-2 w-52 bg-white/95 backdrop-blur-xl rounded-2xl shadow-2xl border border-slate-200/90 overflow-hidden z-50 p-1.5 ring-1 ring-black/5"
                    >
                      <div className="px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-100 mb-1">
                        {language === 'zh' ? '切換物種類別' : 'Switch Taxa Group'}
                      </div>
                      {typeOptions.map((opt) => {
                        const isSelected = opt.id === searchType;
                        const Icon = opt.icon;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setSearchType(opt.id);
                              setShowTypeDropdown(false);
                            }}
                            className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-left transition-all duration-150 cursor-pointer ${isSelected
                              ? `${opt.activeBg} font-black shadow-2xs border`
                              : 'hover:bg-slate-50 text-slate-700 font-bold border border-transparent'
                              }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <Icon className={`w-4 h-4 ${isSelected ? '' : opt.iconColor}`} />
                              <span className="text-xs">{opt.label}</span>
                            </div>
                            {isSelected && (
                              <Check className="w-3.5 h-3.5 text-current shrink-0 stroke-[2.5]" />
                            )}
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Minimal Divider */}
              <div className="w-px h-6 md:h-8 bg-slate-200 mx-1 md:mx-2" />

              {/* Input Area */}
              <div className="flex-1 flex items-center px-2 md:px-4 min-w-0">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  readOnly={!isAuthorized}
                  inputMode={!isAuthorized ? 'none' : undefined}
                  onClick={(e) => {
                    if (!isAuthorized) {
                      e.preventDefault();
                      e.currentTarget.blur();
                      requireAuth(undefined, 'Quick Search 快速搜尋');
                    }
                  }}
                  onFocus={(e) => {
                    if (!isAuthorized) {
                      e.preventDefault();
                      e.currentTarget.blur();
                      requireAuth(undefined, 'Quick Search 快速搜尋');
                      return;
                    }
                    setIsFocused(true);
                    if (searchQuery.trim()) setShowSuggestions(true);
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder={t('search.placeholder')}
                  className="w-full bg-transparent border-none outline-none text-slate-800 font-bold placeholder:text-slate-400 py-3 md:py-4 text-sm md:text-lg truncate cursor-pointer"
                  suppressHydrationWarning
                />
                {isSuggestLoading && (
                  <Loader2 className="w-5 h-5 text-emerald-500 animate-spin shrink-0 ml-2" />
                )}
              </div>

              {/* AI 相片辨識按鈕 (圓形相機圖示按鈕) */}
              <button
                type="button"
                onClick={() => openAutoId('AI 相片 物種辨識')}
                className="w-10 h-10 md:w-14 md:h-14 shrink-0 flex items-center justify-center bg-emerald-50 hover:bg-emerald-100 text-emerald-700 hover:text-emerald-800 rounded-full border border-emerald-200/80 shadow-md shadow-emerald-900/5 hover:scale-105 active:scale-95 transition-all duration-300 mr-1.5 md:mr-2 cursor-pointer"
                title={language === 'zh' ? '相片 AI 物種辨識' : 'Species Photo Recognition'}
              >
                <Camera className="w-4 h-4 md:w-6 md:h-6" />
              </button>

              {/* Search Trigger*/}
              <button
                type="submit"
                className="w-10 h-10 md:w-14 md:h-14 shrink-0 flex items-center justify-center bg-emerald-600 hover:bg-emerald-500 text-white rounded-full shadow-lg shadow-emerald-200/40 hover:scale-105 active:scale-95 transition-all duration-300 mr-0.5 md:mr-1 cursor-pointer"
                title={language === 'zh' ? '搜尋物種' : 'Search Species'}
              >
                <Search className="w-4 h-4 md:w-6 md:h-6" />
              </button>
            </div>

            {/* Instant Search Suggestions Dropdown */}
            <AnimatePresence>
              {showSuggestions && searchQuery.trim().length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 12, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.98 }}
                  transition={{ duration: 0.2 }}
                  className="absolute top-full left-4 right-4 mt-3 bg-white/95 backdrop-blur-2xl rounded-3xl shadow-2xl border border-slate-100 overflow-hidden z-50 text-left p-2 md:p-3"
                >
                  {/* Header info */}
                  <div className="flex items-center justify-between px-3 py-2 text-[11px] font-black text-slate-400 uppercase tracking-wider border-b border-slate-100 mb-1">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                      {t('search.suggestions_title')}
                    </span>
                    <span>
                      {currentTypeOption.label}
                    </span>
                  </div>

                  {/* Loading Shimmer */}
                  {isSuggestLoading && suggestions.length === 0 && (
                    <div className="p-4 space-y-3">
                      {[1, 2, 3].map((i) => (
                        <div key={i} className="flex items-center gap-3 animate-pulse">
                          <div className="w-10 h-10 bg-slate-100 rounded-xl" />
                          <div className="flex-1 space-y-1.5">
                            <div className="h-4 bg-slate-100 rounded w-1/3" />
                            <div className="h-3 bg-slate-100 rounded w-1/2" />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* No Suggestions Found */}
                  {!isSuggestLoading && suggestions.length === 0 && (
                    <div className="py-8 px-4 text-center">
                      <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                        <Search className="w-6 h-6" />
                      </div>
                      <p className="text-sm font-bold text-slate-700">{t('search.no_suggestions')}</p>
                      <p className="text-xs text-slate-400 mt-1">{t('search.press_enter')}</p>
                    </div>
                  )}

                  {/* Suggestions List */}
                  {suggestions.length > 0 && (
                    <div ref={listRef} className="max-h-[340px] overflow-y-auto space-y-1 pr-1 custom-scrollbar">
                      {suggestions.map((item, index) => {
                        const isSelected = index === selectedIndex;
                        const mainName = item.scientific_name;
                        const subName = language === 'zh'
                          ? [item.common_name_chi, item.common_name_eng].filter(Boolean).join(' · ')
                          : [item.common_name_eng, item.common_name_chi].filter(Boolean).join(' · ');

                        return (
                          <div
                            key={item.taxa_id || index}
                            onClick={() => navigateToSpecies(item.taxa_id)}
                            onMouseEnter={() => setSelectedIndex(index)}
                            className={`flex items-center justify-between p-2.5 md:p-3 rounded-2xl cursor-pointer transition-all duration-200 group ${isSelected
                              ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/20 translate-x-1'
                              : 'hover:bg-slate-50 text-slate-800'
                              }`}
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              {/* Avatar / iNaturalist Photo */}
                              <SuggestionItemAvatar item={item} isSelected={isSelected} />

                              {/* Names & Category */}
                              <div className="flex flex-col min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className={`font-black text-sm md:text-base truncate ${isSelected ? 'text-white' : 'text-slate-800'}`}>
                                    <HighlightText text={mainName} query={searchQuery} isSelected={isSelected} isScientific={true} />
                                  </span>

                                  {/* Badge */}
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${isSelected
                                    ? 'bg-white/20 text-emerald-100'
                                    : 'bg-slate-100 text-slate-500'
                                    }`}>
                                    {item.category || item.taxa_group}
                                  </span>
                                </div>

                                <span className={`text-xs truncate not-italic font-normal ${isSelected ? 'text-emerald-100/90' : 'text-slate-400'}`}>
                                  <HighlightText text={subName} query={searchQuery} isSelected={isSelected} />
                                </span>
                              </div>
                            </div>

                            {/* Arrow Indicator */}
                            <div className={`shrink-0 ml-2 p-1.5 rounded-xl transition-all ${isSelected ? 'text-white bg-white/10' : 'text-slate-300 group-hover:text-emerald-600 group-hover:bg-emerald-50'
                              }`}>
                              <ArrowRight className="w-4 h-4" />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* View All / Enter Footer */}
                  <div
                    onClick={() => handleSearch()}
                    className="mt-2 pt-2 border-t border-slate-100 px-3 py-2.5 flex items-center justify-between rounded-xl hover:bg-slate-100/70 text-slate-600 cursor-pointer transition-colors"
                  >
                    <span className="text-xs font-bold flex items-center gap-1.5 text-emerald-600">
                      <Search className="w-3.5 h-3.5" />
                      {t('search.view_all')} &quot;<span className="font-extrabold underline">{searchQuery.trim()}</span>&quot;
                    </span>
                    <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1 bg-slate-100 px-2 py-1 rounded-md">
                      <CornerDownLeft className="w-3 h-3" /> Enter
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </form>
        </motion.div>
      </div>

      <style jsx global>{`
        @keyframes slow-zoom {
          from { transform: scale(1); }
          to { transform: scale(1.1); }
        }
        .animate-slow-zoom {
          animation: slow-zoom 20s ease-in-out infinite alternate;
        }
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(16, 185, 129, 0.2);
          border-radius: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(16, 185, 129, 0.5);
        }
      `}</style>
    </section>
  );
}
