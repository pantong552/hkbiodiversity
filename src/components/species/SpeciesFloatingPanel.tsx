'use client';

import Image from 'next/image';
import React, { useState, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ChevronUp, Loader2, Share2, Check } from 'lucide-react';
import { useSpeciesPanel } from '@/context/SpeciesPanelContext';
import { useLanguage } from '@/context/LanguageContext';
import { supabase } from '@/lib/supabase';
import { Species } from '@/types/species';
import SpeciesContent from './SpeciesContent';
import { useShare } from '@/hooks/useShare';
import { useInaturalistPhoto } from '@/hooks/useInaturalistPhoto';
import { usePathname } from 'next/navigation';
import { getSpeciesImageUrl, parseAliases } from '@/utils/formatters';
import { useTaxonomy } from '@/context/TaxonomyContext';
import { useAuth } from '@/context/AuthContext';
import { Sliders } from 'lucide-react';
import SpeciesEditModal from './SpeciesEditModal';
import SpeciesAnatomyCard from './SpeciesAnatomyCard';
import AdminDraftReviewBanner from './AdminDraftReviewBanner';
import { SpeciesDraft } from '@/types/speciesDraft';
import { AnatomyIllustration, EMPTY_ANATOMY_ILLUSTRATION } from '@/types/anatomy';
import { anatomyIllustrationToDatabase, anatomyIllustrationToLegacyColumns, mapAnatomyIllustrations } from '@/utils/anatomy';

const resolveSpeciesTableName = (species: Species): 'plant_species' | 'fungi_species' | 'algae_species' | 'species' => {
  if (species.taxa_group === 'FLORA' || String(species.taxa_id || '').startsWith('flora_')) {
    return 'plant_species';
  }
  if (species.taxa_group === 'FUNGI' || String(species.taxa_id || '').startsWith('fungi_')) {
    return 'fungi_species';
  }
  if (species.taxa_group === 'ALGAE' || String(species.taxa_id || '').startsWith('algae_')) {
    return 'algae_species';
  }
  return 'species';
};

const subscribeToWindowResize = (onChange: () => void) => {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
};
const getWindowWidth = () => window.innerWidth;
const getServerWindowWidth = () => 0;

// --- Subcomponent: Species Tab Preview (Tooltip) ---
function SpeciesTabPreview({ 
  species, 
  language, 
  visible,
  xOffset = 0
}: { 
  id: string, 
  species: Species | null, 
  language: string, 
  visible: boolean,
  xOffset?: number
}) {
  const { getTaxonomyChi } = useTaxonomy();
  const isFaunaPreview = Boolean(species)
    && species?.taxa_group !== 'FLORA'
    && String(species?.taxa_group || '').trim().toUpperCase() !== 'FUNGI'
    && String(species?.taxa_group || '').trim().toUpperCase() !== 'ALGAE'
    && !String(species?.taxa_id || '').startsWith('algae_');
  const { imageUrl, isLoading } = useInaturalistPhoto(
    species?.inat_id || undefined,
    'square',
    false,
    {
      scientificName: species?.hkbih_scientific_name?.trim() || species?.scientific_name,
      chineseName: species?.common_name_chi,
      enabled: isFaunaPreview,
    }
  );
  const { profilePictureMap } = useSpeciesPanel();
  const windowWidth = useSyncExternalStore(
    subscribeToWindowResize,
    getWindowWidth,
    getServerWindowWidth
  );
  const leftEdge = xOffset - 112;
  const rightEdge = xOffset + 112;
  const shiftX = !visible || windowWidth === 0
    ? 0
    : leftEdge < 16
      ? 16 - leftEdge
      : rightEdge > windowWidth - 16
        ? windowWidth - 16 - rightEdge
        : 0;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 10 }}
          transition={{ type: 'spring', damping: 20, stiffness: 300 }}
          style={{ 
            left: xOffset,
            x: `calc(-50% + ${shiftX}px)`
          }}
          className="hidden md:block absolute bottom-[calc(100%+16px)] z-[9999] pointer-events-none"
        >
          <div className="w-56 overflow-hidden rounded-3xl bg-white border border-white/40 shadow-[0_20px_50px_rgba(0,0,0,0.2)] ring-1 ring-black/5 flex flex-col">
            {/* Visual Header / Photo */}
            <div className="relative h-32 w-full bg-slate-100 overflow-hidden">
              {(() => {
                // 優先序：全局即時狀態 > 資料庫原始資料 > iNaturalist
                const taxaId = species?.taxa_id;
                const globalProfilePic = taxaId ? profilePictureMap[taxaId] : undefined;
                const effectiveSpecies = globalProfilePic !== undefined ? { ...species, profile_picture: globalProfilePic } : species;
                
                // 提升尺寸至 medium 以解決模糊問題（排除無 inat_id 時的 placeholder，讓 HKBIH fallback 生效）
                const rawDisplayImage = getSpeciesImageUrl(effectiveSpecies, 'medium');
                const displayImage = rawDisplayImage && rawDisplayImage !== '/images/placeholder/no-species-image.svg' ? rawDisplayImage : '';
                if (!displayImage && isLoading) {
                  return (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <Loader2 className="w-6 h-6 text-emerald-500 animate-spin" />
                    </div>
                  );
                }
                const finalImage = displayImage || imageUrl;
                if (finalImage) {
                  return (
                    <Image
                      src={finalImage} 
                      alt={species?.common_name_chi || 'Species'} 
                      fill
                      sizes="224px"
                      unoptimized
                      className="object-cover"
                      onError={(e) => {
                        // 當圖片代理或載入失敗時降級為預設圖片
                        (e.currentTarget as HTMLImageElement).src = '/images/placeholder/no-species-image.svg';
                      }}
                    />
                  );
                }
                return (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-50">
                    <Image
                      src="/images/placeholder/no-species-image.svg" 
                      alt="No species image" 
                      fill
                      sizes="224px"
                      className="object-cover opacity-80"
                    />
                  </div>
                );
              })()}
              {/* Overlay Gradient */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
              {/* Group Badge */}
              {species && (
                <div className="absolute bottom-3 left-3 px-2 py-0.5 bg-emerald-500 text-white rounded-lg text-[8px] font-black tracking-widest uppercase">
                  {species.taxa_group}
                </div>
              )}
            </div>

            {/* Info Area */}
            <div className="p-4 flex flex-col gap-1">
              <h4 className="text-sm font-black text-slate-900 leading-tight">
                {species ? (
                  (language === 'zh' ? species.common_name_chi : species.common_name_eng) || species.scientific_name
                ) : 'Loading...'}
              </h4>
              {species && (
                <p className="text-[10px] font-medium text-slate-500 italic leading-none whitespace-normal">
                  {species.scientific_name}
                </p>
              )}
              {species && (() => {
                const chiAliases = parseAliases(species.alias_common_name_chi);
                const engAliases = parseAliases(species.alias_common_name_eng);
                const firstAlias = language === 'zh' ? (chiAliases[0] || engAliases[0]) : (engAliases[0] || chiAliases[0]);
                if (!firstAlias) return null;
                return (
                  <p className="text-[9px] font-medium text-emerald-600 truncate mt-0.5">
                    AKA: {firstAlias}
                  </p>
                );
              })()}
               {species && (
                <div className="mt-2 flex items-center gap-1.5 opacity-60">
                   <div className="w-1 h-1 rounded-full bg-slate-400" />
                   <span className="text-[8px] font-bold uppercase tracking-widest">
                     {language === 'zh' ? getTaxonomyChi('family', species.taxa_group === 'FLORA' ? 'flora' : species.taxa_group === 'FUNGI' ? 'fungi' : (species.taxa_group === 'ALGAE' || String(species.taxa_id || '').startsWith('algae_')) ? 'algae' : 'fauna', species.family_eng) : species.family_eng}
                   </span>
                </div>
              )}
            </div>

          </div>
          {/* Arrow - 指示位置需補償 shift 的位移以保持準確對齊 */}
          <div 
            className="absolute top-full left-1/2 -mt-1 border-8 border-transparent border-t-white transition-transform duration-200"
            style={{ transform: `translateX(calc(-50% - ${shiftX}px))` }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function SpeciesFloatingPanel() {
  const { 
    openSpeciesIds, 
    activeSpeciesId, 
    isExpanded, 
    removeSpecies, 
    setActiveSpecies, 
    toggleExpand,
    isFilterOpen,
    isEditModalOpen,
    setIsEditModalOpen,
    isLightboxOpen,
    skipAutoCollapseRef

  } = useSpeciesPanel();
  
  const { language } = useLanguage();
  const { profile } = useAuth();
  const pathname = usePathname();
  const [speciesData, setSpeciesData] = useState<Record<string, Species>>({});
  const [isLoading, setIsLoading] = useState<Record<string, boolean>>({});
  const [hoveredTabId, setHoveredTabId] = useState<string | null>(null);
  const [tooltipX, setTooltipX] = useState<number>(0);
  const [showRightGradient, setShowRightGradient] = useState(false);
  const tabsRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const scrollPositionsRef = useRef<Record<string, number>>({});
  const lastScrolledSpeciesIdRef = useRef<string | null>(null);
  const { share, isCopied } = useShare();

  const isCanEdit = profile?.role === 'admin' || profile?.role === 'curator';
  const activeSpecies = activeSpeciesId ? speciesData[activeSpeciesId] : null;
  const [reviewDraft, setReviewDraft] = useState<SpeciesDraft | null>(null);
  const [bannerRefreshKey, setBannerRefreshKey] = useState(0);

  const handleApproveDraft = async (draft: SpeciesDraft, updatedData?: Record<string, unknown>) => {
    if (!activeSpecies || !profile) return;
    const targetTable = resolveSpeciesTableName(activeSpecies);
    const finalData: Record<string, unknown> = { ...(updatedData || draft.draft_data) };
    const savedAnatomy = finalData.anatomy_illustrations ?? finalData.anatomy_illustration;
    const anatomyIllustrations: AnatomyIllustration[] | undefined = savedAnatomy === undefined
      ? undefined
      : mapAnatomyIllustrations({ illustrations: Array.isArray(savedAnatomy) ? savedAnatomy : [savedAnatomy] });
    delete finalData.anatomy_illustrations;
    delete finalData.anatomy_illustration;

    // 1. 更新正式物種表
    const { error: updateError } = await supabase
      .from(targetTable)
      .update(finalData)
      .eq('id', activeSpecies.id);

    if (updateError) throw updateError;

    if (anatomyIllustrations) {
      const firstIllustration = anatomyIllustrations[0] || EMPTY_ANATOMY_ILLUSTRATION;
      const { error: anatomyError } = await supabase
        .from('species_anatomy_illustrations')
        .upsert({
          table_name: targetTable,
          species_taxa_id: String(activeSpecies.taxa_id || activeSpecies.id),
          illustrations: anatomyIllustrations?.map(anatomyIllustrationToDatabase) || [],
          ...anatomyIllustrationToLegacyColumns(firstIllustration),
          updated_at: new Date().toISOString()
        }, { onConflict: 'table_name,species_taxa_id' });

      if (anatomyError) throw anatomyError;
    }

    // 2. 更新 species_drafts 狀態為 approved
    const { error: draftError } = await supabase
      .from('species_drafts')
      .update({
        status: 'approved',
        draft_data: { ...finalData, ...(anatomyIllustrations ? { anatomy_illustrations: anatomyIllustrations } : {}) }, // 將草稿的內容也更新為管理員最終修改並發布的內容
        approved_by: profile.id,
        approved_by_name: profile.username || profile.email?.split('@')[0],
        approved_at: new Date().toISOString()
      })
      .eq('id', draft.id);

    if (draftError) throw draftError;

    // 重新載入該物種最新資料
    const { data } = await supabase.from(targetTable).select('*').eq('id', activeSpecies.id).maybeSingle();
    if (data && activeSpeciesId) {
      setSpeciesData(prev => ({ ...prev, [activeSpeciesId]: data as Species }));
    }
    setReviewDraft(null);
    setBannerRefreshKey(prev => prev + 1);
  };

  const handleRejectDraft = async (draft: SpeciesDraft, reason: string) => {
    if (!profile || !activeSpecies) return;
    const targetTable = resolveSpeciesTableName(activeSpecies);
    
    const { error } = await supabase
      .from('species_drafts')
      .update({
        status: 'rejected',
        rejection_reason: reason,
        approved_by: profile.id,
        approved_by_name: profile.username || profile.email?.split('@')[0],
        approved_at: new Date().toISOString()
      })
      .eq('id', draft.id);

    if (error) throw error;

    const { data } = await supabase.from(targetTable).select('*').eq('id', activeSpecies.id).maybeSingle();
    if (data && activeSpeciesId) {
      setSpeciesData(prev => ({ ...prev, [activeSpeciesId]: data as Species }));
    }
    setReviewDraft(null);
    setBannerRefreshKey(prev => prev + 1);
  };

  // Check if tabs are scrollable to show gradient
  useEffect(() => {
    const checkScroll = () => {
      if (tabsRef.current) {
        const { scrollWidth, clientWidth, scrollLeft } = tabsRef.current;
        // 只有當內容寬度大於容器寬度，且還沒滾動到底部時才顯示右側漸變
        setShowRightGradient(scrollWidth > clientWidth && (scrollLeft + clientWidth < scrollWidth - 1));
      }
    };

    const tabsEl = tabsRef.current;
    if (tabsEl) {
      checkScroll();
      tabsEl.addEventListener('scroll', checkScroll);
      window.addEventListener('resize', checkScroll);
      return () => {
        tabsEl.removeEventListener('scroll', checkScroll);
        window.removeEventListener('resize', checkScroll);
      };
    }
  }, [openSpeciesIds]);

  // --- Keyboard & Browser Navigation Hijacking ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Backspace to collapse (if not in input)
      if (isExpanded && e.key === 'Backspace') {
        const target = e.target as HTMLElement;
        const isInput = target.tagName === 'INPUT' || 
                        target.tagName === 'TEXTAREA' || 
                        target.isContentEditable ||
                        target.closest('.prose');
        
        if (!isInput) {
          e.preventDefault();
          toggleExpand(false);
        }
      }
      
      // ESC key to collapse
      if (isExpanded && e.key === 'Escape') {
        toggleExpand(false);
      }
    };

    // --- Browser Back Hijacking ---
    const handlePopState = () => {
      // When user presses back button, the browser pops the state.
      // If our dummy state is gone but the panel is still open in UI, close the UI.
      if (isExpanded) {
        // Here we just update the UI state. 
        // We don't need history.back() because the browser ALREADY went back.
        toggleExpand(false);
      }
    };

    // Manage history stack based on expanded state
    // We only push a state if we don't already have ours on top
    if (isExpanded) {
      if (window.history.state?.panelOpen !== true) {
        window.history.pushState({ panelOpen: true }, '');
      }
      window.addEventListener('popstate', handlePopState);
    } 

    window.addEventListener('keydown', handleKeyDown);
    
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('popstate', handlePopState);
      
      // If we are unmounting or closing via UI click, and our dummy state is still in history,
      // we don't handle it here to avoid race conditions during rapid clicks.
      // Instead, we let the NEXT render cycle or popstate handle it if possible.
    };
  }, [isExpanded, toggleExpand]);



  // Auto-collapse panel when navigating to any new page (e.g. Home, Database, Eco-journal, Manage, etc.)
  // EXCEPT when navigating intentionally from search bar dropdown species click
  const prevPathnameRef = useRef(pathname);
  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      if (skipAutoCollapseRef.current) {
        skipAutoCollapseRef.current = false;
      } else if (isExpanded) {
        toggleExpand(false);
      }
      prevPathnameRef.current = pathname;
    }
  }, [pathname, isExpanded, toggleExpand, skipAutoCollapseRef]);



  // --- Auto-scroll to active tab ---
  useEffect(() => {
    if (activeSpeciesId && tabsRef.current) {
      // 稍微延遲以確保 DOM 元素已渲染且佈局穩定 (特別是新增標籤時)
      const timer = setTimeout(() => {
        const activeTabEl = tabsRef.current?.querySelector(`[data-active="true"]`);
        if (activeTabEl) {
          activeTabEl.scrollIntoView({
            behavior: 'smooth',
            block: 'nearest',
            inline: 'center'
          });
        }
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [activeSpeciesId]);

  const handleShare = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!activeSpeciesId || !speciesData[activeSpeciesId]) return;
    
    const species = speciesData[activeSpeciesId];
    const commonName = language === 'zh' ? species.common_name_chi : species.common_name_eng;
    
    // 生成資料庫頁面代參數連結，確保開啟完整環境
    const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const shareUrl = `${baseUrl}/database?species=${activeSpeciesId}`;
    
    share({
      title: `${commonName} | HK Biodiversity`,
      text: `在香港生物多樣性圖鑑查看 ${commonName} (${species.scientific_name}) 的詳細資料`,
      url: shareUrl
    });
  };

  // 當 openSpeciesIds 改變時，自動清空已經關閉的物種資料快取，
  // 這樣再次打開該物種時，就會重新向 supabase 抓取最新資料。
  useEffect(() => {
    setSpeciesData(prev => {
      const nextData = { ...prev };
      let changed = false;
      
      Object.keys(nextData).forEach(id => {
        if (!openSpeciesIds.includes(id)) {
          delete nextData[id];
          changed = true;
        }
      });
      
      return changed ? nextData : prev;
    });
  }, [openSpeciesIds]);

  // 1. Fetch data for new IDs
  useEffect(() => {
    // 確保當前啟動的物種有資料
    const idsToFetch = [...openSpeciesIds];
    if (activeSpeciesId && !idsToFetch.includes(activeSpeciesId)) {
        idsToFetch.push(activeSpeciesId);
    }

    idsToFetch.forEach(async (id) => {
      // 增加 id 存在保護
      if (!id || typeof id !== 'string') return;
      
      if (!speciesData[id] && !isLoading[id]) {
        // 先設置 Loading 狀態，防止觸發無限更新，我們使用函數式更新並檢查
        setIsLoading(prev => {
           if (prev[id]) return prev;
           return { ...prev, [id]: true };
        });

        try {
          const isFauna = id.startsWith('fauna_');
          const isFlora = id.startsWith('flora_');
          const isFungi = id.startsWith('fungi_');
          const isAlgae = id.startsWith('algae_');
          
          let data: Species | null = null;

          if (isFauna) {
            const { data: faunaData } = await supabase
                .from('species')
                .select('*')
                .eq('taxa_id', id)
                .maybeSingle();
            data = faunaData;
          } else if (isFlora) {
            const { data: plantData } = await supabase
                .from('plant_species')
                .select('*')
                .eq('taxa_id', id)
                .maybeSingle();
            
            if (plantData) {
                // 映射植物欄位到 Species 結構，使 SpeciesContent 能正確顯示
                data = {
                    ...plantData,
                    taxa_id: plantData.taxa_id,
                    inat_id: plantData.inat_id, 
                    common_name_chi: plantData.common_name_chi,
                    common_name_eng: plantData.common_name_eng,
                    taxa_group: 'FLORA', 
                    family_eng: plantData.family_eng,
                    genus_eng: plantData.genus_eng,
                    phylum_eng: 'Tracheophyta',
                    class_eng: plantData.category_eng,
                    order_eng: plantData.family_eng,
                    remarks_chi: plantData.remark_chi,
                    remarks_eng: plantData.remark_eng,
                    hk_distribution_chi: plantData.local_distribution_chi,
                    hk_distribution_eng: plantData.local_distribution_eng,
                    global_distribution_chi: plantData.global_distribution_chi,
                    global_distribution_eng: plantData.global_distribution_eng,
                    is_cap96: plantData.is_cap96,
                    is_cap586: plantData.is_cap586,
                    hk_rare_precious_note: plantData.hk_rare_precious_note,
                    china_red_data_book_note: plantData.china_red_data_book_note,
                };

            }
          } else if (isFungi) {
              const { data: fungiData } = await supabase
                .from('fungi_species')
                .select('*')
                .eq('taxa_id', id)
                .maybeSingle();
            
            if (fungiData) {
                data = {
                    ...fungiData,
                    taxa_group: 'FUNGI'
                };
            }
          } else if (isAlgae) {
              const { data: algaeData } = await supabase
                .from('algae_species')
                .select('*')
                .eq('taxa_id', id)
                .maybeSingle();

            if (algaeData) {
                data = algaeData as Species;
            }
          }
          
          if (data) {
            setSpeciesData(prev => ({ ...prev, [id]: data as Species }));
          }
        } catch (err) {
          console.error(`Failed to fetch species ${id}:`, err);
        } finally {
          setIsLoading(prev => {
            const newState = { ...prev };
            delete newState[id];
            return newState;
          });
        }
      }
    });
    // 去除 speciesData 與 isLoading 的依賴項，避免無限地歸觸發
    // 我們只在 ID 列表變動時檢查是否需要抓取
  }, [openSpeciesIds, activeSpeciesId, speciesData, isLoading]);

  // 2. Prevent Background Scroll & Double Scrollbar
  useEffect(() => {
    if (isExpanded && activeSpeciesId) {
      // 獲取捲動軸寬度，防止 body 鎖定時頁面抖動
      const scrollBarWidth = window.innerWidth - document.documentElement.clientWidth;
      document.body.style.overflow = 'hidden';
      document.body.style.paddingRight = `${scrollBarWidth}px`;
    } else {
      document.body.style.overflow = '';
      document.body.style.paddingRight = '';
    }

    return () => {
      document.body.style.overflow = '';
      document.body.style.paddingRight = '';
    };
  }, [isExpanded, activeSpeciesId]);

  // 3. 維護每個物種分頁獨立的捲動位置：已關閉的分頁清除紀錄，下次重開時從最頂顯示
  useEffect(() => {
    const openSet = new Set(openSpeciesIds);
    for (const id of Object.keys(scrollPositionsRef.current)) {
      if (!openSet.has(id)) {
        delete scrollPositionsRef.current[id];
      }
    }
  }, [openSpeciesIds]);

  // 4. 切換物種或展開面板時恢復該物種的獨立捲動位置（新開的物種自動捲至最頂 0）
  const hasActiveSpeciesData = Boolean(activeSpecies);
  useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !activeSpeciesId || !isExpanded) return;

    const targetScrollTop = scrollPositionsRef.current[activeSpeciesId] ?? 0;
    lastScrolledSpeciesIdRef.current = activeSpeciesId;

    const applyScrollTop = () => {
      if (scrollContainerRef.current && lastScrolledSpeciesIdRef.current === activeSpeciesId) {
        scrollContainerRef.current.scrollTop = targetScrollTop;
        // 派發 scroll 事件以同步 Header 顯示狀態（特別是新開分頁回到最頂時）
        scrollContainerRef.current.dispatchEvent(new Event('scroll'));
      }
    };

    applyScrollTop();
    const rafId = requestAnimationFrame(applyScrollTop);
    return () => cancelAnimationFrame(rafId);
  }, [activeSpeciesId, isExpanded, hasActiveSpeciesData]);

  const handlePanelScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (!activeSpeciesId || !isExpanded) return;
    if (lastScrolledSpeciesIdRef.current !== activeSpeciesId) return;
    scrollPositionsRef.current[activeSpeciesId] = e.currentTarget.scrollTop;
  };

  if (openSpeciesIds.length === 0) return null;

  return (
    <motion.div 
      initial={false}
      animate={{ 
        height: isExpanded ? '100dvh' : '64px',
        opacity: 1,
        y: 0
      }}
      transition={{ 
        height: isExpanded 
          ? { type: 'spring', stiffness: 120, damping: 20, mass: 0.8 }
          : { duration: 0.4, ease: [0.32, 0.72, 0, 1] }, // Smooth cubic for collapsing
        opacity: { duration: 0.2 },
        y: { duration: 0.3 }
      }}
      className={`fixed bottom-0 left-0 w-full z-50 flex flex-col ${isExpanded && !isFilterOpen ? 'pointer-events-auto' : 'pointer-events-none'}`}
    >
      {/* Background Filler for Tab Bar Area (Prevents seeing content behind the container) */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-slate-50 pointer-events-none -z-10"
          />
        )}
      </AnimatePresence>

      {/* Main Panel Content (Only visible when expanded) */}
      <motion.div 
        ref={scrollContainerRef}
        id="species-panel-scroll-container" 
        onScroll={handlePanelScroll}
        initial={false}
        animate={{ 
          opacity: isExpanded ? 1 : 0,
          y: 0,
          pointerEvents: isExpanded ? 'auto' : 'none'
        }}
        transition={{ 
          duration: isExpanded ? 0.5 : 0.25, 
          ease: "easeInOut"
        }}
        className={`flex-1 no-scrollbar bg-slate-50 relative shrink-0 ${isExpanded ? 'overflow-y-auto' : 'overflow-hidden'}`}
      >
        {/* Static Header Safe Area - Naturally scrolls out of view, preventing layout thrashing */}
        {isExpanded && (
          <div className="w-full shrink-0 h-24 md:h-28 lg:h-32" />
        )}

        <AnimatePresence mode="popLayout">
          {activeSpeciesId && (
            <motion.div
              key={activeSpeciesId}
              initial={{ opacity: 0, x: 10, scale: 0.98 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -10, scale: 0.98 }}
              transition={{ 
                duration: 0.3,
                ease: "circOut"
              }}
              className="h-full"
            >
              {speciesData[activeSpeciesId] ? (
                <>
                  <AdminDraftReviewBanner
                    speciesId={String(speciesData[activeSpeciesId].id || speciesData[activeSpeciesId].taxa_id || activeSpeciesId)}
                    tableName={resolveSpeciesTableName(speciesData[activeSpeciesId])}
                    refreshTrigger={bannerRefreshKey}
                    onApproved={async () => {
                      // 重新載入物種資料
                      const targetTable = resolveSpeciesTableName(speciesData[activeSpeciesId]);
                      const { data } = await supabase.from(targetTable).select('*').eq('id', speciesData[activeSpeciesId].id).maybeSingle();
                      if (data) {
                        setSpeciesData(prev => ({ ...prev, [activeSpeciesId]: data as Species }));
                      }
                      setBannerRefreshKey(prev => prev + 1);
                    }}
                    onOpenReviewModal={(draft) => {
                      setReviewDraft(draft);
                      setIsEditModalOpen(true);
                    }}
                  />
                  <SpeciesContent
                    species={speciesData[activeSpeciesId]}
                    showBreadcrumb={true}
                    refreshTrigger={bannerRefreshKey}
                    anatomyCard={
                      <SpeciesAnatomyCard
                      tableName={resolveSpeciesTableName(speciesData[activeSpeciesId])}
                      speciesTaxaId={String(speciesData[activeSpeciesId].taxa_id || speciesData[activeSpeciesId].id)}
                      refreshKey={bannerRefreshKey}
                      />
                    }
                  />
                </>
              ) : (
                <div className="h-full flex flex-col items-center justify-center py-20">
                  <Loader2 className="w-12 h-12 text-emerald-500 animate-spin mb-4" />
                  <p className="text-slate-400 font-bold uppercase tracking-widest text-xs">
                    {language === 'zh' ? '正在載入物種詳情...' : 'Loading species details...'}
                  </p>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      <div className={`w-full flex justify-center pointer-events-auto relative overflow-visible ${isEditModalOpen || isLightboxOpen ? 'hidden' : ''}`}>

        {/* Global Tooltip Portal (Rendered here to escape internal Tab overflow) */}
        {openSpeciesIds.map(id => (
          <SpeciesTabPreview 
            key={`tooltip-${id}`}
            id={id} 
            species={speciesData[id] || null} 
            language={language} 
            visible={hoveredTabId === id} 
            xOffset={tooltipX}
          />
        ))}

        <div className="w-full bg-white/80 backdrop-blur-3xl border-t border-slate-200 shadow-[0_-10px_50px_rgba(0,0,0,0.1)] px-4 md:px-6 py-2 md:py-1.5 flex items-center justify-between">
          <div className="flex-1 min-w-0 overflow-hidden relative">
            <div 
              ref={tabsRef}
              className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 md:py-1 scroll-smooth"
            >
            {openSpeciesIds.map((id) => {
              const species = speciesData[id];
              const isActive = activeSpeciesId === id;
              const loading = isLoading[id];
              
              return (
                <motion.div 
                  key={id}
                  layout
                  onClick={() => {
                    setActiveSpecies(id);
                    if (!isExpanded) toggleExpand(true);
                  }}
                  onMouseEnter={(e) => {
                    setHoveredTabId(id);
                    const rect = e.currentTarget.getBoundingClientRect();
                    const parentRect = e.currentTarget.offsetParent?.getBoundingClientRect();
                    if (parentRect) {
                      const centerX = rect.left + (rect.width / 2) - parentRect.left;
                      setTooltipX(centerX);
                    }
                  }}
                  onMouseLeave={() => setHoveredTabId(null)}
                  data-active={isActive}
                  className={`
                    group relative flex items-center gap-2.5 px-3 md:px-3.5 py-1.5 md:py-1.5 rounded-xl md:rounded-2xl border transition-colors cursor-pointer whitespace-nowrap min-h-[36px] md:min-h-[38px] z-10
                    ${isActive 
                      ? 'border-slate-800 bg-slate-900 text-white shadow-xl shadow-slate-200'
                      : 'bg-white/50 border-slate-100 text-slate-500 hover:bg-white hover:border-emerald-200'}
                  `}
                >
                  {loading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <div className="flex flex-col items-start leading-none gap-0.5">
                      <span className={`text-[11px] font-black tracking-tight ${species && !(language === 'zh' ? species.common_name_chi : species.common_name_eng) ? 'italic' : ''}`}>
                        {species ? (
                          (language === 'zh' ? species.common_name_chi : species.common_name_eng) || species.scientific_name
                        ) : `Loading...`}
                      </span>
                      {!loading && species && (
                        <span className={`text-[8px] font-bold uppercase tracking-wider opacity-60 ${isActive ? 'text-emerald-400' : 'text-slate-400'}`}>
                          {species.taxa_group}
                        </span>
                      )}
                    </div>
                  )}
                  <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      removeSpecies(id);
                    }}
                    className={`
                      p-1 rounded-lg transition-colors ml-0.5
                      ${isActive ? 'hover:bg-white/20 text-white' : 'hover:bg-red-50 text-slate-300 hover:text-red-500'}
                    `}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </motion.div>
              );
            })}
            </div>
            {/* Fade effect to indicate more tabs on the right - Only shows when scrollable */}
            <AnimatePresence>
              {showRightGradient && (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute top-0 -right-1 bottom-0 w-12 bg-gradient-to-l from-white to-transparent pointer-events-none z-20" 
                />
              )}
            </AnimatePresence>
          </div>

          {/* Action Buttons - Fixed on the right */}
          <div className="flex items-center gap-1.5 md:gap-2 shrink-0 ml-2 md:ml-4 relative">
            <AnimatePresence>
              {isCopied && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.9, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: 10 }}
                  className="absolute bottom-full mb-6 right-0 z-[100] whitespace-nowrap bg-slate-900/95 backdrop-blur-xl text-white px-5 py-2.5 rounded-2xl shadow-2xl flex items-center gap-3 border border-white/10"
                >
                  <div className="w-5 h-5 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400">
                    <Check className="w-3 h-3" />
                  </div>
                  <span className="text-[11px] font-black tracking-widest uppercase">
                    {language === 'zh' ? '連結已複製' : 'Link copied'}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* EDIT SPECIES DETAIL Button for Admin / Curator (Only visible when floating panel is expanded) */}
            {isExpanded && isCanEdit && activeSpecies && (
              <button 
                onClick={() => setIsEditModalOpen(true)}
                title={language === 'zh' ? '編輯物種詳情' : 'Edit species detail'}
                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl shadow-md shadow-emerald-600/20 hover:scale-105 active:scale-95 transition-all duration-300 border border-emerald-500 flex items-center gap-1.5 shrink-0"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span className="hidden md:inline text-[11px] uppercase tracking-wider">{language === 'zh' ? '編輯物種詳情' : 'EDIT SPECIES DETAIL'}</span>
              </button>
            )}

            {/* Share Button */}
            <button 
              onClick={handleShare}
              title={language === 'zh' ? '分享此物種' : 'Share species'}
              className={`
                p-2 md:p-2 rounded-xl transition-all duration-300 flex items-center justify-center border
                ${activeSpeciesId 
                  ? 'bg-white border-slate-100 text-slate-600 shadow-sm hover:border-emerald-200 hover:text-emerald-600 hover:-translate-y-0.5 active:scale-95' 
                  : 'bg-slate-50 border-slate-100 text-slate-300 cursor-not-allowed opacity-50'}
              `}
            >
              <Share2 className="w-4 h-4 md:w-4 md:h-4" />
            </button>

            {/* Expand/Collapse Toggle */}
            <button 
              onClick={() => toggleExpand()}
              className="p-2 md:p-2 bg-emerald-600 text-white rounded-xl shadow-md shadow-emerald-600/20 hover:bg-emerald-700 hover:scale-105 transition-all active:scale-95 border border-emerald-500 flex items-center gap-1 group overflow-hidden"
            >
              <motion.div
                initial={false}
                animate={{ rotate: isExpanded ? 180 : 0 }}
                transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                className="flex items-center justify-center"
              >
                <ChevronUp className="w-4 h-4 md:w-4 md:h-4" />
              </motion.div>
              
              <AnimatePresence mode="wait" initial={false}>
                <motion.span 
                  key={`${language}-${isExpanded ? 'hide' : 'view'}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.15 }}
                  className="hidden md:inline-block w-10 text-center text-[10px] font-black uppercase tracking-widest"
                >
                  {language === 'zh'
                    ? (isExpanded ? '隱藏' : '檢視')
                    : (isExpanded ? 'Hide' : 'View')}
                </motion.span>
              </AnimatePresence>
            </button>
          </div>
        </div>
      </div>

      {/* Edit Species Detail Modal */}
      {activeSpecies && isCanEdit && (
        <SpeciesEditModal
          isOpen={isEditModalOpen}
          onClose={() => {
            setIsEditModalOpen(false);
            setReviewDraft(null);
          }}
          species={activeSpecies}
          tableName={resolveSpeciesTableName(activeSpecies)}
          reviewDraft={reviewDraft}
          onApproveDraft={handleApproveDraft}
          onRejectDraft={handleRejectDraft}
          onSuccess={async () => {
            if (activeSpeciesId) {
              const targetTable = resolveSpeciesTableName(activeSpecies);
              const { data } = await supabase.from(targetTable).select('*').eq('id', activeSpecies.id).maybeSingle();
              if (data) {
                setSpeciesData(prev => ({ ...prev, [activeSpeciesId]: data as Species }));
              }
            }
            setBannerRefreshKey(prev => prev + 1);
          }}
        />
      )}
    </motion.div>
  );
}
