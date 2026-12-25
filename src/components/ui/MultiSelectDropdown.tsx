'use client';

import { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo, type ReactNode } from 'react';
import { ChevronDown, Search, Check, CheckSquare, Filter, RotateCcw } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../../context/LanguageContext';
import { motion, AnimatePresence, useDragControls } from 'framer-motion';
import { formatScientificName } from '../../utils/formatters';
import { useMobileBackHandler } from '../../hooks/useMobileBackHandler';

export interface MultiSelectOption {
  name: string;
  display: string;
  count?: number;
  searchAliases?: string[];
}

type Option = MultiSelectOption;

interface MultiSelectDropdownProps {
  label: string;
  options: Option[];
  selectedValues: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  align?: 'left' | 'right';
  minWidth?: string;
  dropdownWidth?: string;
  variant?: 'default' | 'minimal';
  inferredValue?: string;
  getDisplayLabel?: (val: string) => string;
  /** When false, bilingual English in parentheses is not italic (e.g. taxa group common names). Default true. */
  italicizeEnglish?: boolean;
  /** When true, leaves room for a fixed bottom navigation bar on mobile (h-12). */
  hasBottomNav?: boolean;
  /** When false, automatically closes the dropdown/drawer (e.g., parent sidebar closed or switched). */
  isParentOpen?: boolean;
}

interface DesktopDropdownOptionProps {
  option: Option;
  displayLabel: ReactNode;
  matchedAlias?: ReactNode;
  isSelected: boolean;
  italicizeEnglish: boolean;
  onToggle: (name: string) => void;
}

function DesktopDropdownOption({
  option,
  displayLabel,
  matchedAlias,
  isSelected,
  italicizeEnglish,
  onToggle,
}: DesktopDropdownOptionProps) {
  const [marquee, setMarquee] = useState({
    chineseActive: false,
    chineseDistance: 0,
    englishActive: false,
    englishDistance: 0,
  });
  const chineseViewportRef = useRef<HTMLSpanElement>(null);
  const chineseTextRef = useRef<HTMLSpanElement>(null);
  const englishViewportRef = useRef<HTMLSpanElement>(null);
  const englishTextRef = useRef<HTMLSpanElement>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isHoveredRef = useRef(false);
  const isFocusedRef = useRef(false);

  const displayText = typeof displayLabel === 'string' ? displayLabel : '';
  const bilingualMatch = displayText.match(/^([^(]+)\s*\((.+)\)$/);
  const chineseName = bilingualMatch?.[1].trim();
  const englishName = bilingualMatch?.[2].trim() ?? displayText;

  const startMarquee = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      const chineseViewport = chineseViewportRef.current;
      const chineseText = chineseTextRef.current;
      const englishViewport = englishViewportRef.current;
      const englishText = englishTextRef.current;
      const chineseDistance = chineseViewport && chineseText && chineseText.scrollWidth > chineseViewport.clientWidth
        ? chineseText.scrollWidth - chineseViewport.clientWidth
        : 0;
      const englishDistance = englishViewport && englishText && englishText.scrollWidth > englishViewport.clientWidth
        ? englishText.scrollWidth - englishViewport.clientWidth
        : 0;

      setMarquee({
        chineseActive: chineseDistance > 0,
        chineseDistance,
        englishActive: englishDistance > 0,
        englishDistance,
      });
    }, 500);
  };

  const stopMarqueeIfInactive = () => {
    if (isHoveredRef.current || isFocusedRef.current) return;
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = null;
    setMarquee({
      chineseActive: false,
      chineseDistance: 0,
      englishActive: false,
      englishDistance: 0,
    });
  };

  useEffect(() => () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
  }, []);

  return (
    <button
      type="button"
      onClick={() => onToggle(option.name)}
      onMouseEnter={() => {
        isHoveredRef.current = true;
        startMarquee();
      }}
      onMouseLeave={() => {
        isHoveredRef.current = false;
        stopMarqueeIfInactive();
      }}
      onFocus={() => {
        isFocusedRef.current = true;
        startMarquee();
      }}
      onBlur={() => {
        isFocusedRef.current = false;
        stopMarqueeIfInactive();
      }}
      className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl transition-all text-left group/item ${
        isSelected
          ? 'bg-emerald-50/50 text-emerald-700'
          : 'text-slate-600 hover:bg-slate-50 hover:text-emerald-900'
      }`}
    >
      <div className="flex items-center gap-2 overflow-hidden flex-1 min-w-0">
        <div className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-all ${isSelected ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-slate-200 text-transparent group-hover/item:border-emerald-300'}`}>
          <Check className="w-3 h-3 stroke-[3px]" />
        </div>
        <div className="flex flex-col min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5 min-w-0 flex-1">
            {chineseName && (
              <span
                ref={chineseViewportRef}
                className={`text-xs font-bold shrink-0 max-w-[45%] overflow-hidden whitespace-nowrap ${isSelected ? 'text-emerald-800' : 'text-slate-800 group-hover/item:text-slate-900'}`}
              >
                <span
                  ref={chineseTextRef}
                  className="inline-block whitespace-nowrap"
                  style={{
                    transform: marquee.chineseActive ? `translateX(-${marquee.chineseDistance}px)` : 'translateX(0)',
                    transition: marquee.chineseActive
                      ? `transform ${Math.max(2, marquee.chineseDistance / 45)}s linear`
                      : 'transform 150ms linear',
                  }}
                >
                  {chineseName}
                </span>
              </span>
            )}
            <span ref={englishViewportRef} className="text-[11px] min-w-0 flex-1 overflow-hidden whitespace-nowrap">
              <span
                ref={englishTextRef}
                className={`${chineseName
                  ? `${isSelected ? 'text-emerald-600/80 font-medium' : 'text-slate-400 font-normal'} ${italicizeEnglish ? 'italic' : 'not-italic'} tracking-tight text-[11px]`
                  : `text-xs font-bold ${isSelected ? 'text-emerald-700' : 'text-slate-700'}`
                } inline-block whitespace-nowrap`}
                style={{
                  transform: marquee.englishActive ? `translateX(-${marquee.englishDistance}px)` : 'translateX(0)',
                  transition: marquee.englishActive
                    ? `transform ${Math.max(2, marquee.englishDistance / 45)}s linear`
                    : 'transform 150ms linear',
                }}
              >
                {chineseName ? `(${englishName})` : displayLabel}
              </span>
            </span>
          </div>
          {matchedAlias && (
            <span className="truncate text-[10px] font-medium text-emerald-600/80">
              ≈ {matchedAlias}
            </span>
          )}
        </div>
      </div>
      <span className={`text-[9px] font-bold shrink-0 ${isSelected ? 'text-emerald-600/70' : 'text-slate-300'}`}>
        {option.count}
      </span>
    </button>
  );
}

export default function MultiSelectDropdown({
  label,
  options,
  selectedValues,
  onChange,
  placeholder,
  align = 'left',
  minWidth = '240px',
  dropdownWidth,
  variant = 'default',
  inferredValue,
  getDisplayLabel,
  italicizeEnglish = true,
  hasBottomNav = false,
  isParentOpen = true,
}: MultiSelectDropdownProps) {
  const { language, t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const mobileDrawerDragControls = useDragControls();
  const [searchTerm, setSearchTerm] = useState('');
  const [isMobileView, setIsMobileView] = useState(false);
  const [localSelected, setLocalSelected] = useState<string[]>(selectedValues);
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    maxHeight: number;
    placement: 'bottom' | 'top';
  }>({ top: 0, left: 0, maxHeight: 420, placement: 'bottom' });
  
  const dropdownRef = useRef<HTMLDivElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useMobileBackHandler(isOpen && isMobileView, () => setIsOpen(false), 767);

  // 當所屬側邊欄關閉或切換至其他分頁時，自動關閉下拉選單／抽屜
  useEffect(() => {
    if (!isParentOpen) {
      setIsOpen(false);
    }
  }, [isParentOpen]);

  // 當外部 selectedValues 改變時同步（例如重設篩選）
  useEffect(() => {
    setLocalSelected(selectedValues);
  }, [selectedValues]);

  // 開啟選單時確保本地狀態與外部同步
  useEffect(() => {
    if (isOpen) {
      setLocalSelected(selectedValues);
    }
  }, [isOpen, selectedValues]);

  // 偵測是否為行動端
  useEffect(() => {
    const checkMobile = () => setIsMobileView(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // 更新位置邏輯（自動偵測視窗四邊空間，避免下拉選單被截斷）
  const updatePosition = useCallback(() => {
    if (!dropdownRef.current) return;
    const rect = dropdownRef.current.getBoundingClientRect();
    const margin = 12;
    const gap = 8;
    const parsedMinWidth = Number.parseFloat(minWidth) || 240;
    const parsedDropdownWidth = dropdownWidth ? Number.parseFloat(dropdownWidth) : undefined;
    const estimatedWidth = portalRef.current?.offsetWidth
      || parsedDropdownWidth
      || Math.max(rect.width, parsedMinWidth);
    const estimatedHeight = portalRef.current?.offsetHeight || 410;

    const spaceBelow = window.innerHeight - rect.bottom - gap - margin;
    const spaceAbove = rect.top - gap - margin;
    const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

    const maxLeft = Math.max(margin, window.innerWidth - estimatedWidth - margin);
    const preferredLeft = align === 'right' ? rect.right - estimatedWidth : rect.left;
    const left = Math.min(Math.max(preferredLeft, margin), maxLeft);

    if (openUpward) {
      setCoords({
        top: undefined,
        bottom: Math.max(margin, window.innerHeight - rect.top + gap),
        left,
        maxHeight: Math.max(180, spaceAbove),
        placement: 'top',
      });
    } else {
      setCoords({
        top: Math.max(margin, rect.bottom + gap),
        bottom: undefined,
        left,
        maxHeight: Math.max(180, spaceBelow),
        placement: 'bottom',
      });
    }
  }, [align, dropdownWidth, minWidth]);

  // 開啟時與實際尺寸測量後立即校正位置
  useLayoutEffect(() => {
    if (!isOpen || isMobileView) return;
    updatePosition();
  }, [isOpen, isMobileView, updatePosition, searchTerm, options.length]);

  // 點擊外部關閉與位置更新
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        // 也要檢查是否點擊在 Portal 內容上 (透過 z-index 和 fixed 定位通常沒問題，但保險起見)
        const portalElements = document.querySelectorAll('.dropdown-portal-content');
        let clickedInsidePortal = false;
        portalElements.forEach(el => {
          if (el.contains(event.target as Node)) clickedInsidePortal = true;
        });
        
        if (!clickedInsidePortal) {
          setIsOpen(false);
        }
      }
    };

    if (isOpen && !isMobileView) {
      document.addEventListener('mousedown', handleClickOutside);
      window.addEventListener('scroll', updatePosition, true);
      window.addEventListener('resize', updatePosition);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [isOpen, isMobileView, updatePosition]);

  // 自動聚焦 (僅限桌面端)
  useEffect(() => {
    if (isOpen && inputRef.current && !isMobileView) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [isOpen, isMobileView]);

  const filteredOptions = useMemo(() => {
    const search = searchTerm.trim().toLowerCase();
    if (!search) {
      return options.map((opt) => ({ option: opt, matchedAlias: undefined as string | undefined }));
    }
    return options.flatMap((opt) => {
      const display = (opt.display || '').toLowerCase();
      const name = (opt.name || '').toLowerCase();
      if (display.includes(search) || name.includes(search)) {
        return [{ option: opt, matchedAlias: undefined as string | undefined }];
      }
      const matchedAlias = opt.searchAliases?.find((alias) => alias.toLowerCase().includes(search));
      if (matchedAlias) {
        return [{ option: opt, matchedAlias }];
      }
      return [];
    });
  }, [options, searchTerm]);

  const handleApply = () => {
    onChange(localSelected);
    setIsOpen(false);
  };

  const toggleOption = (name: string) => {
    setLocalSelected(prev => 
      prev.includes(name) ? prev.filter(v => v !== name) : [...prev, name]
    );
  };

  const toggleAll = () => {
    if (localSelected.length === options.length) {
      setLocalSelected([]);
    } else {
      setLocalSelected(options.map(o => o.name));
    }
  };

  const handleReset = () => {
    setLocalSelected([]);
    onChange([]);
    setIsOpen(false);
  };

  const selectedCount = selectedValues.length;
  const localCount = localSelected.length;
  const isAllSelected = localSelected.length === options.length && options.length > 0;
  const isSomeSelected = localSelected.length > 0 && localSelected.length < options.length;
  const displayPlaceholder = placeholder !== undefined ? placeholder : t('search.sidebar_placeholder');

  const hasInferred = selectedCount === 0 && !!inferredValue;
  const hasActiveSelection = selectedCount > 0 || hasInferred;

  const isScientific = label.toLowerCase().includes('scientific name') || label.includes('學名');

  const triggerLabel = useMemo<ReactNode>(() => {
    if (selectedCount === 0) {
      if (inferredValue) return inferredValue;
      return displayPlaceholder;
    }
    
    // 如果選取數量 <= 3（或列表選項數量 <= 5），直接列出選取的名稱（如「鞘翅目, 鱗翅目」），而非顯示「全部」
    if (selectedCount <= 3 || options.length <= 5) {
      const matchedMap = new Map(options.map(o => [o.name, o.display]));
      const displayNames = selectedValues.map(val => {
        const found = matchedMap.get(val);
        if (found) return found;
        if (getDisplayLabel) return getDisplayLabel(val);
        return val;
      });
      if (displayNames.length > 0) {
        if (isScientific) {
          return displayNames.map((name, idx) => (
            <span key={`${name}-${idx}`}>
              {idx > 0 && ', '}
              {formatScientificName(name)}
            </span>
          ));
        }
        return displayNames.join(', ');
      }
    }

    if (options.length > 0 && selectedValues.length >= options.length) {
      return language === 'zh' ? "全部" : "All";
    }
    
    return `${selectedCount} ${language === 'zh' ? (t('filter.selected') || '項') : 'items'}`;
  }, [selectedCount, options, selectedValues, displayPlaceholder, inferredValue, getDisplayLabel, isScientific, t, language]);

  return (
    <div className="relative w-full min-w-0" ref={dropdownRef}>
      {/* 觸發按鈕 */}
      <button
        onClick={() => {
          if (!isOpen) updatePosition();
          setIsOpen(!isOpen);
        }}
        className={`flex items-center justify-between gap-1.5 min-w-0 transition-all group tracking-wide ${
          variant === 'minimal'
            ? `px-1 py-0.5 rounded-md hover:bg-slate-100/50 ${hasActiveSelection ? 'text-emerald-600' : 'text-slate-300'}`
            : `w-full px-3 py-1.5 rounded-xl text-[11px] font-black border ${
                isOpen || hasActiveSelection
                  ? 'bg-white border-emerald-200 shadow-xl shadow-emerald-50/50 ring-4 ring-emerald-50/30' 
                  : 'bg-slate-50/50 border-slate-100 text-slate-400 hover:bg-white hover:border-emerald-100'
              }`
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
          <Filter className={`${variant === 'minimal' ? 'w-3 h-3' : 'w-3 h-3'} shrink-0 ${hasActiveSelection ? 'text-emerald-500' : 'text-slate-300'}`} />
          {variant !== 'minimal' && (
            <span className={`truncate text-[11px] font-black ${hasActiveSelection ? 'text-emerald-800' : ''}`}>{triggerLabel}</span>
          )}
          {variant === 'minimal' && selectedCount > 0 && (
            <span className="text-[10px] font-black">{selectedCount}</span>
          )}
        </div>
        <ChevronDown className={`w-2.5 h-2.5 shrink-0 text-slate-400 transition-transform duration-300 ${isOpen ? 'rotate-180 text-emerald-600' : 'group-hover:text-slate-600'}`} />
      </button>

      {/* 桌面端下拉內容 - 使用 Portal + Framer Motion */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {isOpen && !isMobileView && (
            <motion.div 
              ref={portalRef}
              initial={{ opacity: 0, scale: 0.95, y: coords.placement === 'top' ? 10 : -10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: coords.placement === 'top' ? 10 : -10 }}
              transition={{ duration: 0.15, ease: "easeOut" }}
              className={`fixed flex flex-col bg-white border border-slate-100 rounded-2xl shadow-2xl z-[9999] overflow-hidden outline-none dropdown-portal-content ${
                coords.placement === 'top'
                  ? (align === 'right' ? 'origin-bottom-right' : 'origin-bottom-left')
                  : (align === 'right' ? 'origin-top-right' : 'origin-top-left')
              }`}
              style={{ 
                top: coords.top,
                bottom: coords.bottom,
                left: coords.left,
                minWidth,
                width: dropdownWidth,
                maxWidth: 'calc(100vw - 24px)',
                maxHeight: coords.maxHeight,
                pointerEvents: 'auto'
              }}
            >
              {/* 搜尋欄 */}
              <div className="shrink-0 p-3 border-b border-slate-50 flex items-center bg-slate-50/30">
                <Search className="w-3.5 h-3.5 text-slate-400 ml-1 shrink-0" />
                <input
                  ref={inputRef}
                  type="text"
                  placeholder={displayPlaceholder}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-transparent border-none focus:ring-0 text-[11px] font-bold placeholder:text-slate-400 text-emerald-900 ml-2 py-1 outline-none"
                />
              </div>

              {/* 全選欄 */}
              <div className="shrink-0 px-3 py-2 border-b border-slate-50 flex items-center justify-between">
                <button 
                  onClick={toggleAll}
                  className="flex items-center gap-2 group/all"
                >
                  <div className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-all ${isAllSelected ? 'bg-emerald-600 border-emerald-600 text-white' : isSomeSelected ? 'bg-emerald-50 border-emerald-500 text-emerald-600' : 'bg-white border-slate-200 group-hover/all:border-emerald-300'}`}>
                    {isAllSelected ? <Check className="w-3 h-3 stroke-[3px]" /> : isSomeSelected ? <div className="w-2 h-0.5 bg-emerald-600 rounded-full" /> : null}
                  </div>
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest group-hover/all:text-emerald-700">{language === 'zh' ? '全選' : 'All'}</span>
                </button>
                <span className="text-[9px] font-bold text-slate-300 uppercase tracking-widest">{filteredOptions.length} {language === 'zh' ? '個項目' : 'items'}</span>
              </div>
              
              <div className="min-h-0 flex-1 max-h-[260px] overflow-y-auto scrollbar-thin scrollbar-thumb-slate-200 p-1.5 space-y-0.5">
                {filteredOptions.length === 0 ? (
                  <div className="text-center py-6 text-slate-400 text-[10px] font-bold uppercase tracking-widest">
                    {t('dropdown.no_results')}
                  </div>
                ) : (
                  <>
                    {filteredOptions.slice(0, 500).map(({ option: opt, matchedAlias }) => {
                      const isScientific = label.toLowerCase().includes('scientific name') || label.includes('學名');
                      const displayLabel = isScientific ? formatScientificName(opt.display) : opt.display;
                      const formattedAlias = matchedAlias && isScientific
                        ? formatScientificName(matchedAlias)
                        : matchedAlias;
                      return (
                        <DesktopDropdownOption
                          key={opt.name}
                          option={opt}
                          displayLabel={displayLabel}
                          matchedAlias={formattedAlias}
                          isSelected={localSelected.includes(opt.name)}
                          italicizeEnglish={italicizeEnglish}
                          onToggle={toggleOption}
                        />
                      );
                    })}
                    {filteredOptions.length > 500 && (
                      <div className="text-center py-2 bg-slate-50/50 rounded-lg mt-1">
                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest italic px-2">
                          {language === 'zh' 
                            ? '僅顯示前 500 個項目，請透過搜尋縮細範圍' 
                            : 'Showing top 500 items only. Use search to refine.'}
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>
              
              {/* 操作按鈕 */}
              <div className="shrink-0 p-3 border-t border-slate-50 bg-slate-50/30 flex items-center gap-2">
                <button 
                  onClick={() => setIsOpen(false)}
                  className="flex-1 py-2 text-[10px] font-black text-slate-400 hover:text-slate-600 transition-colors uppercase tracking-widest"
                >
                  {language === 'zh' ? '取消' : 'Cancel'}
                </button>
                <button 
                  onClick={handleReset}
                  className="p-2 text-slate-300 hover:text-emerald-600 hover:bg-emerald-50 rounded-xl transition-all group/reset"
                  title={language === 'zh' ? '重設' : 'Reset'}
                >
                  <RotateCcw className="w-4 h-4 group-active/reset:rotate-[-180deg] transition-transform duration-500" />
                </button>
                <button 
                  onClick={handleApply}
                  className="flex-1 py-2 bg-emerald-600 text-white rounded-xl text-[10px] font-black hover:bg-emerald-700 transition-all shadow-md shadow-emerald-200 uppercase tracking-widest active:scale-95"
                >
                  {language === 'zh' ? '確定' : 'OK'}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}


      {/* 行動端抽屜式選取器（依列表長度自適應高度，最高佔屏高 90%） */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {isOpen && isMobileView && (
            <>
              <motion.div
                key="mobile-multiselect-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                onClick={() => setIsOpen(false)}
                className={`fixed inset-x-0 top-0 bg-slate-900/45 backdrop-blur-[2px] ${
                  hasBottomNav ? 'bottom-12 z-[104]' : 'bottom-0 z-[999]'
                }`}
              />
              <motion.div
                key="mobile-multiselect-drawer"
                role="dialog"
                aria-modal="true"
                aria-label={label}
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 25, stiffness: 220 }}
                drag="y"
                dragControls={mobileDrawerDragControls}
                dragListener={false}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragMomentum={false}
                dragElastic={{ top: 0.05, bottom: 0.8 }}
                onDragEnd={(_, info) => {
                  if (info.offset.y > 80 || info.velocity.y > 250) {
                    setIsOpen(false);
                  }
                }}
                onWheel={(event) => event.stopPropagation()}
                className={`fixed inset-x-0 bottom-0 flex flex-col rounded-t-[2rem] border-t border-slate-200/80 bg-white shadow-2xl shadow-slate-950/25 ${
                  hasBottomNav
                    ? 'z-[105] max-h-[min(calc(90dvh_+_3rem),calc(100dvh_-_1rem))] pb-12'
                    : 'z-[1000] max-h-[90dvh]'
                }`}
              >
                {/* 頂部拖曳把手與標題列 */}
                <div
                  onPointerDown={(event) => {
                    if (event.target instanceof Element && event.target.closest('button, a')) return;
                    event.stopPropagation();
                    mobileDrawerDragControls.start(event);
                  }}
                  className="shrink-0 touch-none cursor-grab select-none rounded-t-[2rem] border-b border-slate-100 bg-white px-4 pb-3 pt-2 text-slate-900 active:cursor-grabbing"
                >
                  <div
                    aria-hidden="true"
                    className="mx-auto mb-2.5 h-1.5 w-12 shrink-0 rounded-full bg-slate-200"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckSquare className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                      <h3 className="font-black text-sm uppercase tracking-[0.2em] truncate min-w-0">{label}</h3>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={toggleAll}
                        className="px-3 py-1.5 bg-slate-50 rounded-xl text-[10px] font-black uppercase tracking-widest text-slate-500 border border-slate-100 whitespace-nowrap"
                      >
                        {isAllSelected
                          ? (language === 'zh' ? '取消全選' : 'Deselect All')
                          : (language === 'zh' ? '全選' : 'Select All')}
                      </button>
                      <button
                        type="button"
                        onClick={handleReset}
                        className="px-3 py-1.5 bg-slate-50 rounded-xl text-[10px] font-black uppercase tracking-widest text-emerald-600 border border-emerald-100 whitespace-nowrap"
                      >
                        {language === 'zh' ? '重設' : 'Reset'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="shrink-0 px-4 py-3 bg-slate-50/50 border-b border-slate-100/70">
                  <div className="relative group">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-300" />
                    <input
                      ref={inputRef}
                      type="text"
                      placeholder={language === 'zh' ? "搜尋項目..." : "Search items..."}
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-2xl focus:border-emerald-500 outline-none shadow-sm text-sm font-bold placeholder:text-slate-300"
                    />
                  </div>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2.5 space-y-1.5">
                  {filteredOptions.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-slate-300">
                      <Search className="w-10 h-10 mb-3 opacity-20" />
                      <p className="font-black text-xs uppercase tracking-widest">
                        {language === 'zh' ? '找不到結果' : 'No results found'}
                      </p>
                    </div>
                  ) : (
                    <>
                      {filteredOptions.slice(0, 500).map(({ option: opt, matchedAlias }) => {
                        const isSelected = localSelected.includes(opt.name);
                        const isScientific = label.toLowerCase().includes('scientific name') || label.includes('學名');
                        const displayValue = isScientific ? formatScientificName(opt.display) : opt.display;
                        return (
                          <button
                            key={opt.name}
                            type="button"
                            onClick={() => toggleOption(opt.name)}
                            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl transition-all border ${
                              isSelected
                                ? 'bg-emerald-50 border-emerald-600'
                                : 'bg-white border-slate-100'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <div className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-all ${isSelected ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-slate-200 text-transparent'}`}>
                                <Check className="w-3.5 h-3.5 stroke-[3px]" />
                              </div>
                              <div className="flex flex-col items-start min-w-0 flex-1 leading-tight">
                              {(() => {
                                const bilingualMatch = typeof displayValue === 'string' ? displayValue.match(/^([^(]+)\s*\((.+)\)$/) : null;
                                if (bilingualMatch) {
                                  const [, chi, en] = bilingualMatch;
                                  if (language === 'zh') {
                                    return (
                                      <div className="flex flex-col items-start min-w-0 flex-1 leading-tight">
                                        <span className={`font-black text-[13px] truncate max-w-full ${isSelected ? 'text-emerald-950' : 'text-slate-800'}`}>
                                          {chi.trim()}
                                        </span>
                                        <span className={`text-xs min-w-0 max-w-full ${isSelected ? 'text-emerald-700/80 font-medium' : 'text-slate-400 font-normal'} ${italicizeEnglish ? 'italic' : 'not-italic'} tracking-tight truncate`}>
                                          ({en.trim()})
                                        </span>
                                      </div>
                                    );
                                  }
                                  return (
                                    <div className="flex items-baseline gap-2 min-w-0 flex-1 leading-tight">
                                      <span className={`font-black text-[13px] truncate shrink-0 max-w-[45%] ${isSelected ? 'text-emerald-950' : 'text-slate-800'}`}>
                                        {chi.trim()}
                                      </span>
                                      <span className={`text-xs min-w-0 flex-1 ${isSelected ? 'text-emerald-700/80 font-medium' : 'text-slate-400 font-normal'} ${italicizeEnglish ? 'italic' : 'not-italic'} tracking-tight truncate`}>
                                        ({en.trim()})
                                      </span>
                                    </div>
                                  );
                                }
                                return (
                                  <span className={`font-black text-[13px] text-left truncate max-w-full ${isSelected ? 'text-emerald-900' : 'text-slate-700'}`}>{displayValue}</span>
                                );
                              })()}
                              {matchedAlias && (
                                <span className="truncate max-w-full text-[11px] font-medium text-emerald-600/80">
                                  ≈ {isScientific ? formatScientificName(matchedAlias) : matchedAlias}
                                </span>
                              )}
                              </div>
                            </div>
                            <span className={`text-xs font-bold shrink-0 tabular-nums ${isSelected ? 'text-emerald-600/70' : 'text-slate-400'}`}>
                              {opt.count}
                            </span>
                          </button>
                        );
                      })}
                      {filteredOptions.length > 500 && (
                        <div className="text-center py-4 bg-slate-50 rounded-2xl mt-4">
                          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic px-4">
                            {language === 'zh'
                              ? '僅顯示前 500 個項目，請利用搜尋縮小範圍'
                              : 'Showing top 500 items only. Use search to refine.'}
                          </p>
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className={`shrink-0 p-3 bg-white border-t border-slate-100 flex items-center gap-3 shadow-[0_-10px_40px_rgba(0,0,0,0.08)] ${hasBottomNav ? '' : 'pb-[max(0.75rem,env(safe-area-inset-bottom))]'}`}>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="flex-1 py-3 text-xs font-black text-slate-400 uppercase tracking-widest"
                  >
                    {language === 'zh' ? '取消' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={handleApply}
                    className="flex-[2] py-3 bg-emerald-600 text-white rounded-2xl font-black text-sm uppercase tracking-[0.2em] shadow-sm shadow-emerald-600/15 active:scale-[0.98] transition-all"
                  >
                    {language === 'zh' ? `套用所選 (${localCount})` : `Apply Selection (${localCount})`}
                  </button>
                </div>

                {/* 底部緩衝裙邊，防止彈簧回彈或上拉至極限時露出底部空隙 */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-full -mt-1 h-[50dvh] bg-white"
                />
              </motion.div>
            </>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
}
