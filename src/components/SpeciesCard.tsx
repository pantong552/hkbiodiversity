'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Image from 'next/image';
import { Heart, Info, ExternalLink, Leaf, Loader2, X } from 'lucide-react';
import { Species } from '../types/species';
import { PlantSpecies } from '../types/plants';
import { useLanguage } from '../context/LanguageContext';
import { useSpeciesPanel } from '../context/SpeciesPanelContext';
import { useAuth } from '../context/AuthContext';
import { useInaturalistPhoto } from '../hooks/useInaturalistPhoto';
import { getIUCNConfig } from '../constants/statusStyles';
import { supabase as supabaseSingleton } from '@/lib/supabase';
import { createPortal } from 'react-dom';
import { formatScientificName, formatNativeStatus, getSpeciesImageUrl } from '../utils/formatters';
import { useTaxonomy } from '@/context/TaxonomyContext';

interface SpeciesCardProps {
  species: Species | PlantSpecies;
  isPlant?: boolean;
  mode?: 'detail' | 'photo';
  priority?: boolean;
  onTaxonomyClick?: (level: string, value: string) => void;
}

export default function SpeciesCard({ 
  species, 
  isPlant = false,
  mode = 'detail',
  priority = false,
  onTaxonomyClick
}: SpeciesCardProps) {
  const { language } = useLanguage();
  const { getTaxonomyChi } = useTaxonomy();
  const { addSpecies, profilePictureMap } = useSpeciesPanel();
  const { user } = useAuth();
  
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [showTooltip, setShowTooltip] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const badgeListRef = useRef<HTMLDivElement>(null);
  const badgeDragRef = useRef<{ pointerId: number; startX: number; scrollLeft: number } | null>(null);
  const didDragBadgesRef = useRef(false);
  const [badgeScrollEdges, setBadgeScrollEdges] = useState({ left: false, right: false });
  const [hasBadgeOverflow, setHasBadgeOverflow] = useState(false);
  const [isBadgeHovered, setIsBadgeHovered] = useState(false);
  const [isDraggingBadges, setIsDraggingBadges] = useState(false);

  // Normalize data for consistent rendering
  const normalized = useMemo(() => {
    const isFungi = !isPlant && (
      String((species as Species).taxa_id || '').startsWith('fungi_') ||
      String((species as Species).taxa_group || '').toUpperCase().includes('FUNGI')
    );
    const isAlgae = !isPlant && !isFungi && (
      String((species as Species).taxa_id || '').startsWith('algae_') ||
      String((species as Species).taxa_group || '').toUpperCase() === 'ALGAE'
    );
    const taxaType = isPlant ? 'flora' : (isFungi ? 'fungi' : isAlgae ? 'algae' : 'fauna');
    
    if (isPlant) {
      const p = species as PlantSpecies;
      return {
        id: p.id,
        inat_id: p.inat_id,
        common_name_chi: p.common_name_chi,
        common_name_eng: p.common_name_eng,
        scientific_name: p.scientific_name,
        author: p.author,
        taxa_group: p.category_eng ? {
          label: language === 'zh' ? getTaxonomyChi('category', taxaType, p.category_eng) : p.category_eng,
          value: p.category_eng,
          level: 'categories'
        } : null,
        order: null, 
        family: p.family_eng ? { 
          label: language === 'zh' ? getTaxonomyChi('family', taxaType, p.family_eng) : p.family_eng, 
          value: p.family_eng, 
          level: 'families' 
        } : null,
        iucn: null, 
        origin: p.origin,
        months: p.flowering_months?.length > 0 ? p.flowering_months : p.fruiting_months
      };

    } else {
      const s = species as Species;
      return {
        id: s.id,
        inat_id: s.inat_id,
        common_name_chi: s.common_name_chi,
        common_name_eng: s.common_name_eng,
        scientific_name: s.scientific_name,
        author: s.author,
        taxa_group: s.informal_group_eng ? { 
          label: language === 'zh' ? getTaxonomyChi('informal_group', taxaType, s.informal_group_eng) : s.informal_group_eng,
          value: s.informal_group_eng,
          level: 'informal_group_eng'
        } : null,
        order: s.order_eng ? { 
          label: language === 'zh' ? getTaxonomyChi('order', taxaType, s.order_eng) : s.order_eng,
          value: s.order_eng,
          level: 'order_eng'
        } : null,
        family: s.family_eng ? { 
          label: language === 'zh' ? getTaxonomyChi('family', taxaType, s.family_eng) : s.family_eng,
          value: s.family_eng,
          level: 'family_eng'
        } : null,
        iucn: s.iucn,
        origin: null,
        months: null
      };
    }
  }, [species, isPlant, language, getTaxonomyChi]);

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  const placeholderImage = '/images/placeholder/no-species-image.svg';
  
  // Current logic for determining if we should use iNaturalist
  // Show loader if we are in INAT mode and the fade-out isn't finished
  // 尺寸判斷：圖庫模式使用 medium，詳情卡片使用 large
  const isPhoto = mode === 'photo';
  
  // displayImage 優先序：全局即時狀態 > 資料庫原始資料 > iNaturalist Hook (含 HKBIH fallback) > 佔位圖
  const globalProfilePic = species.taxa_id ? profilePictureMap[species.taxa_id] : undefined;
  const effectiveSpecies = globalProfilePic !== undefined ? { ...species, profile_picture: globalProfilePic } : species;
  const rawFormattedUrl = getSpeciesImageUrl(effectiveSpecies, isPhoto ? 'medium' : 'large');
  // 排除 getSpeciesImageUrl 在無 inat_id 時回傳的 placeholder，讓無 inat_id 物種仍可觸發 HKBIH fallback
  const formattedUrl = rawFormattedUrl && rawFormattedUrl !== placeholderImage ? rawFormattedUrl : '';

  const isFaunaCard = !isPlant
    && String((species as Species).taxa_group || '').trim().toUpperCase() !== 'FUNGI'
    && String((species as Species).taxa_group || '').trim().toUpperCase() !== 'ALGAE'
    && !String((species as Species).taxa_id || '').startsWith('fungi_')
    && !String((species as Species).taxa_id || '').startsWith('algae_');
  const hkbihSciName = isFaunaCard ? ((species as Species).hkbih_scientific_name?.trim() || normalized.scientific_name) : undefined;
  const { imageUrl: inatPhoto, isLoading: isInatLoading, attribution, licenseCode, nativePageUrl } = useInaturalistPhoto(
    formattedUrl ? undefined : normalized.inat_id,
    'medium',
    false,
    {
      scientificName: hkbihSciName,
      chineseName: normalized.common_name_chi,
      enabled: !formattedUrl && isFaunaCard,
    }
  );
  const isHkbihPhoto = !formattedUrl && (licenseCode === 'HKBIH' || Boolean(inatPhoto?.includes('bih.gov.hk')));
  const cleanAttribution = attribution ? attribution.replace(/^©\s*/i, '').trim() : '';

  const displayImage = formattedUrl || inatPhoto || (isInatLoading ? '' : placeholderImage);
  
  const isPlaceholder = displayImage === placeholderImage;

  // 如果是 placeholder（無圖片），直接標記為已載入
  // 注意：imgLoaded 由 <Image> 的 onLoad 負責觸發（有實際圖片時）
  useEffect(() => {
    if (isPlaceholder) {
      setImgLoaded(true);
    }
  }, [isPlaceholder]);

  // Check bookmark status
  useEffect(() => {
    let isMounted = true;
    const checkBookmark = async () => {
      if (!user || !species.taxa_id) {
        if (isMounted) setIsBookmarked(false);
        return;
      }
      try {
        const { data } = await supabaseSingleton
          .from('user_favorites')
          .select('id')
          .eq('user_id', user.id)
          .eq('taxa_id', species.taxa_id)
          .maybeSingle();
        if (isMounted) setIsBookmarked(!!data);
      } catch (err) {
        console.error('Bookmark error:', err);
      }
    };
    checkBookmark();
    return () => { isMounted = false; };
  }, [user, species.taxa_id]);

  const toggleFavorite = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) { alert(language === 'zh' ? '請先登入' : 'Login required'); return; }
    if (isUpdating) return;
    try {
      if (isBookmarked) {
        await supabaseSingleton.from('user_favorites')
            .delete()
            .eq('user_id', user.id)
            .eq('taxa_id', species.taxa_id);
        setIsBookmarked(false);
      } else {
        await supabaseSingleton.from('user_favorites').insert({ 
            user_id: user.id, 
            taxa_id: species.taxa_id
        });
        setIsBookmarked(true);
      }
    } catch (err) { console.error('Favorite error:', err); } finally { setIsUpdating(false); }
  }, [user, species.taxa_id, isBookmarked, isUpdating, language]);

  const iucnConfig = !isPlant && normalized.iucn ? getIUCNConfig(normalized.iucn) : null;

  const updateBadgeScrollEdges = useCallback(() => {
    const badgeList = badgeListRef.current;
    if (!badgeList) return;

    const nextEdges = {
      left: badgeList.scrollLeft > 1,
      right: badgeList.scrollLeft + badgeList.clientWidth < badgeList.scrollWidth - 1,
    };
    const hasOverflow = badgeList.scrollWidth > badgeList.clientWidth + 1;
    setHasBadgeOverflow((current) => current === hasOverflow ? current : hasOverflow);
    setBadgeScrollEdges((current) => (
      current.left === nextEdges.left && current.right === nextEdges.right ? current : nextEdges
    ));
  }, []);

  useEffect(() => {
    const badgeList = badgeListRef.current;
    if (!badgeList) return;

    updateBadgeScrollEdges();
    const resizeObserver = new ResizeObserver(updateBadgeScrollEdges);
    resizeObserver.observe(badgeList);
    badgeList.querySelectorAll('button').forEach((badge) => resizeObserver.observe(badge));
    return () => resizeObserver.disconnect();
  }, [normalized, updateBadgeScrollEdges]);

  useEffect(() => {
    if (!isBadgeHovered || !hasBadgeOverflow || isDraggingBadges) return;

    let animationFrame = 0;
    const hoverDelay = window.setTimeout(() => {
      let previousTime: number | null = null;
      let direction = 1;
      let scrollPosition = badgeListRef.current?.scrollLeft ?? 0;
      let pauseUntil = 0;

      const animateScroll = (time: number) => {
        const badgeList = badgeListRef.current;
        if (!badgeList) return;

        if (previousTime !== null) {
          if (time < pauseUntil) {
            previousTime = time;
            animationFrame = window.requestAnimationFrame(animateScroll);
            return;
          }

          const maxScroll = badgeList.scrollWidth - badgeList.clientWidth;
          const distance = (time - previousTime) * 0.03;
          let nextScroll = scrollPosition + direction * distance;

          if (nextScroll >= maxScroll) {
            nextScroll = maxScroll;
            direction = -1;
            pauseUntil = time + 1000;
          } else if (nextScroll <= 0) {
            nextScroll = 0;
            direction = 1;
            pauseUntil = time + 1000;
          }
          scrollPosition = nextScroll;
          badgeList.scrollLeft = nextScroll;
        }

        previousTime = time;
        animationFrame = window.requestAnimationFrame(animateScroll);
      };

      animationFrame = window.requestAnimationFrame(animateScroll);
    }, 500);

    return () => {
      window.clearTimeout(hoverDelay);
      window.cancelAnimationFrame(animationFrame);
    };
  }, [hasBadgeOverflow, isBadgeHovered, isDraggingBadges]);

  const handleBadgePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || (!badgeScrollEdges.right && !badgeScrollEdges.left)) return;

    setIsDraggingBadges(true);
    badgeDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      scrollLeft: event.currentTarget.scrollLeft,
    };
    didDragBadgesRef.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleBadgePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = badgeDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const delta = event.clientX - drag.startX;
    if (Math.abs(delta) > 4) {
      didDragBadgesRef.current = true;
      event.preventDefault();
      event.currentTarget.scrollLeft = drag.scrollLeft - delta;
    }
  };

  const handleBadgePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (badgeDragRef.current?.pointerId !== event.pointerId) return;

    badgeDragRef.current = null;
    setIsDraggingBadges(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    window.setTimeout(() => {
      didDragBadgesRef.current = false;
    }, 0);
  };

  const toggleTooltip = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowTooltip(!showTooltip);
  };

  return (
    <div 
      onClick={() => species.taxa_id && addSpecies(species.taxa_id)} 
      className={`
        group relative bg-white border border-slate-200/50 shadow-[0_2px_10px_rgba(0,0,0,0.06)]
        hover:shadow-[0_10px_30px_rgba(0,0,0,0.12)] hover:-translate-y-1.5 transition-all duration-500 flex flex-col cursor-pointer
        ${isPhoto ? 'rounded-2xl' : 'rounded-[1.5rem]'}
      `}
    >
      {/* Image Container with Overlay */}
      <div className={`relative overflow-hidden bg-slate-100 transition-colors duration-500 ${isPhoto ? 'h-40 sm:h-48 rounded-2xl' : 'h-48 rounded-t-[1.5rem]'} ${isPlaceholder ? 'bg-slate-50' : 'bg-slate-100'}`}>
        {/* Image Component (Hidden until ready if using INAT) */}
        {displayImage && (
          <Image
            src={displayImage}
            alt={normalized.common_name_chi || normalized.scientific_name || 'Species Image'}
            fill
            priority={priority}
            unoptimized={displayImage.includes('/api/image/transform')}
            onLoad={() => setImgLoaded(true)}
            onError={() => setImgLoaded(true)}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, (max-width: 1280px) 33vw, 25vw"
            className={`
              object-cover transition-all duration-1000 ease-out
              ${!imgLoaded ? 'opacity-0 scale-95 blur-sm grayscale' : 'opacity-100 group-hover:scale-110 blur-0 grayscale-0'}
            `}
          />
        )}

        {/* Professional Nature Loader Overlay：純 CSS crossfade，imgLoaded 後漸隱但不被 unmount */}
        <div className={`
          absolute inset-0 flex flex-col items-center justify-center bg-slate-50 z-20 overflow-hidden
          transition-opacity duration-700 ease-in-out
          ${imgLoaded ? 'opacity-0 pointer-events-none' : 'opacity-100'}
        `}>
            {/* Spinning Rings */}
            <div className="relative w-16 h-16 flex items-center justify-center scale-90 sm:scale-100">
              <div className="absolute inset-0 border-t-2 border-emerald-500/30 border-r-2 border-emerald-500/10 rounded-full animate-spin duration-1000"></div>
              <div className="absolute inset-2 border-b-2 border-emerald-500/40 border-l-2 border-emerald-500/5 rounded-full animate-spin-reverse duration-[1500ms]"></div>
              
              {/* Pulsing Leaf Center */}
              <div className="relative bg-white p-2.5 rounded-full shadow-xl shadow-emerald-100/50 animate-pulse">
                <Leaf className="w-6 h-6 text-emerald-600 fill-emerald-50/50" />
              </div>
            </div>
            
            {/* Dot Animation */}
            <div className="mt-4 flex flex-col items-center gap-1.5">
              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-800/40">Exploring</span>
              <span className="flex gap-1.5">
                <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce [animation-delay:-0.3s]"></span>
                <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce [animation-delay:-0.15s]"></span>
                <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce"></span>
              </span>
            </div>
        </div>
        
        {/* Bottom Title Overlay for Detail Mode */}
        {!isPhoto && (
          <div className={`
            absolute inset-x-0 bottom-0 px-3 pb-2.5 pt-12 z-10 transition-colors duration-500
            ${isPlaceholder 
              ? 'bg-gradient-to-t from-slate-100/80 via-slate-50/20 to-transparent' 
              : 'bg-gradient-to-t from-black/80 via-black/40 to-transparent'}
          `}>
            <h3 className={`
              text-xl font-black tracking-tight leading-tight transition-colors duration-500
              ${isPlaceholder ? 'text-slate-900' : 'text-white drop-shadow-md'}
            `}>
              {language === 'zh' ? normalized.common_name_chi : normalized.common_name_eng}
            </h3>
            <p className={`
              text-xs font-serif mt-1 transition-colors duration-500
              ${isPlaceholder ? 'text-slate-500' : 'text-white/80 drop-shadow-sm'}
            `}>
              {formatScientificName(normalized.scientific_name)}
            </p>
          </div>
        )}

        {/* Bottom Shade Fade for Photo Mode */}
        {isPhoto && (
          <div className={`
            absolute inset-x-0 bottom-0 h-1/2 pointer-events-none transition-colors duration-500
            ${isPlaceholder 
              ? 'bg-gradient-to-t from-slate-100/80 via-slate-50/20 to-transparent' 
              : 'bg-gradient-to-t from-black/80 via-black/40 to-transparent'}
          `} />
        )}
      </div>

      {/* Top Overlay Controls */}
      <div className="absolute top-3 left-3 right-3 flex justify-between items-start z-20 pointer-events-none">
        {/* Badges - left side */}
        <div className="flex flex-col gap-1.5">
          {!isPhoto && iucnConfig && (
            <span className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider backdrop-blur-md shadow-lg border pointer-events-auto ${iucnConfig.styles}`}>
              {iucnConfig.label.en}
            </span>
          )}
          {!isPhoto && isPlant && normalized.origin && (
            <span className={`
              px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest shadow-lg pointer-events-auto w-max
              ${(normalized.origin.toLowerCase() === 'native' || normalized.origin === '原生')
                ? 'bg-emerald-500 text-white' 
                : 'bg-indigo-500 text-white'}
            `}>
              {formatNativeStatus(normalized.origin, language)}
            </span>
          )}
        </div>

        {/* Action Buttons - right side */}
        <div className="flex flex-col gap-2 items-end pointer-events-auto ml-auto">
          {/* Heart Button */}
          {!isPhoto && (
            <button 
              onClick={toggleFavorite}
              disabled={isUpdating}
              className={`
                w-7 h-7 rounded-full backdrop-blur-md border flex items-center justify-center transition-all cursor-pointer
                ${isUpdating ? 'opacity-50 cursor-not-allowed' : ''}
                ${isBookmarked 
                  ? 'text-rose-500 border-rose-200 bg-rose-50/90 shadow-sm' 
                  : isPlaceholder
                    ? 'text-slate-400 border-slate-200 bg-white/60 hover:bg-rose-50 hover:text-rose-500 hover:border-rose-100 shadow-sm'
                    : 'text-white/90 border-white/20 bg-black/20 hover:bg-rose-50 hover:text-rose-500 hover:border-rose-100 shadow-sm'
                }
              `}
            >
              {isUpdating ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Heart className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
              )}
            </button>
          )}
          
          {/* attribution tooltip */}
          {attribution && (
            <div className="group/info relative">
              {/* Info Button Trigger */}
              <button 
                onClick={toggleTooltip}
                className="w-7 h-7 bg-black/20 hover:bg-black/40 backdrop-blur-md border border-white/10 rounded-full text-white/80 hover:text-white transition-all duration-300 cursor-help flex items-center justify-center"
              >
                <Info className="w-3.5 h-3.5" />
              </button>
              
              {/* Desktop Tooltip (Minimal White Style) */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="hidden md:block absolute top-0 right-full mr-2.5 w-max min-w-[155px] max-w-[220px] bg-white/95 backdrop-blur-xl px-3 py-2 rounded-xl shadow-[0_10px_28px_-6px_rgba(15,23,42,0.16)] ring-1 ring-slate-200/70 opacity-0 invisible group-hover/info:opacity-100 group-hover/info:visible transition-all duration-200 translate-x-1.5 group-hover/info:translate-x-0 z-30"
              >
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div className="relative w-3.5 h-3.5 shrink-0">
                      <Image 
                        src={isHkbihPhoto ? '/images/partners/hkbih.webp' : '/INaturalist_logo.svg'} 
                        alt={isHkbihPhoto ? 'HKBIH' : 'iNaturalist'} 
                        fill
                        className="object-contain"
                      />
                    </div>
                    <span className="text-[11px] text-emerald-700 font-bold truncate">
                      {isHkbihPhoto ? 'HKBIH' : 'iNaturalist'}
                    </span>
                  </div>
                  
                  {nativePageUrl && (
                    <a 
                      href={nativePageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      title={isHkbihPhoto ? 'View on HKBIH' : 'View on iNaturalist'}
                      className="shrink-0 text-slate-400 hover:text-emerald-600 transition-colors"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                <p className="mt-1 text-[10px] text-slate-500 font-medium leading-snug break-words text-left">
                  © {cleanAttribution}
                </p>
              </div>

              {/* Mobile Portal (Minimal White Style) */}
              {mounted && showTooltip && createPortal(
                <div 
                  className="md:hidden fixed inset-0 z-[9999] flex items-center justify-center p-6 bg-slate-900/30 backdrop-blur-xs transition-all duration-300"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowTooltip(false);
                  }}
                >
                  <div 
                    className="w-full max-w-xs bg-white rounded-2xl shadow-2xl ring-1 ring-slate-200/70 p-4 overflow-hidden animate-in fade-in zoom-in duration-200"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <div className="relative w-4 h-4">
                          <Image
                            src={isHkbihPhoto ? '/images/partners/hkbih.webp' : '/INaturalist_logo.svg'}
                            alt={isHkbihPhoto ? 'HKBIH' : 'iNaturalist'}
                            fill
                            className="object-contain"
                          />
                        </div>
                        <span className="text-xs text-emerald-700 font-bold">
                          {isHkbihPhoto ? 'HKBIH' : 'iNaturalist'}
                        </span>
                      </div>
                      <button 
                        type="button"
                        onClick={() => setShowTooltip(false)}
                        className="p-1 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600 transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <p className="text-xs text-slate-600 font-medium leading-relaxed">
                      © {cleanAttribution}
                    </p>

                    {nativePageUrl && (
                      <a 
                        href={nativePageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 flex items-center justify-center gap-1.5 w-full py-2 bg-emerald-50 hover:bg-emerald-100 rounded-xl text-emerald-700 font-bold text-xs transition-colors"
                      >
                        <span>{isHkbihPhoto ? 'View on HKBIH' : 'View on iNaturalist'}</span>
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
      </div>

      {/* Content Area - Taxonomy tags like the old UI */}
      {!isPhoto ? (
        <div className="p-2 md:px-3 md:py-2 bg-white flex flex-col gap-2 rounded-b-[1.5rem]">
          {/* Taxonomy Tags - Ultra Compact */}
          <div
            ref={badgeListRef}
            onMouseEnter={() => {
              updateBadgeScrollEdges();
              setIsBadgeHovered(true);
            }}
            onMouseLeave={() => setIsBadgeHovered(false)}
            onScroll={updateBadgeScrollEdges}
            onClick={(event) => {
              if (!didDragBadgesRef.current) return;
              event.preventDefault();
              event.stopPropagation();
              didDragBadgesRef.current = false;
            }}
            onPointerDown={handleBadgePointerDown}
            onPointerMove={handleBadgePointerMove}
            onPointerUp={handleBadgePointerUp}
            onPointerCancel={handleBadgePointerUp}
            className={`-my-1 flex w-full flex-nowrap gap-1 md:gap-1.5 items-center relative z-30 min-w-0 overflow-x-auto py-1 no-scrollbar select-none ${badgeScrollEdges.left || badgeScrollEdges.right ? 'cursor-grab active:cursor-grabbing' : ''}`}
            style={badgeScrollEdges.left || badgeScrollEdges.right ? {
              maskImage: `linear-gradient(to right, ${badgeScrollEdges.left ? 'transparent' : 'black'} 0, black 24px, black calc(100% - 24px), ${badgeScrollEdges.right ? 'transparent' : 'black'} 100%)`,
              WebkitMaskImage: `linear-gradient(to right, ${badgeScrollEdges.left ? 'transparent' : 'black'} 0, black 24px, black calc(100% - 24px), ${badgeScrollEdges.right ? 'transparent' : 'black'} 100%)`,
            } : undefined}
          >
            {[normalized.order, normalized.family, normalized.taxa_group].filter((tax): tax is { label: string; value: string; level: string } => tax !== null && typeof tax === 'object').map((tax, i) => (
              <button 
                key={i}
                type="button"
                onClick={(e) => {
                  if (didDragBadgesRef.current) {
                    e.preventDefault();
                    e.stopPropagation();
                    didDragBadgesRef.current = false;
                    return;
                  }
                  if (onTaxonomyClick && tax.level && tax.value) {
                    e.preventDefault();
                    e.stopPropagation();
                    onTaxonomyClick(tax.level, tax.value);
                  }
                }}
                className={`
                  shrink-0 whitespace-nowrap px-2 py-0.5 md:px-2.5 md:py-1 bg-slate-50 text-[10px] md:text-[11px] font-bold text-slate-500 rounded-lg border border-slate-100 uppercase tracking-tight transition-all relative z-40
                  ${onTaxonomyClick 
                    ? 'hover:bg-emerald-500 hover:text-white hover:border-emerald-500 cursor-pointer active:scale-95 shadow-sm hover:shadow-md pointer-events-auto' 
                    : 'group-hover:border-emerald-100 group-hover:bg-emerald-50/50'
                  }
                `}
              >
                {tax.label}
              </button>
            ))}

          </div>
        </div>
      ) : (
        <div className="absolute bottom-0 inset-x-0 p-3 pt-6 pointer-events-none z-10">
          <div className="mb-0">
            <h3 className={`
              font-black tracking-tight leading-tight transition-colors duration-500 text-sm line-clamp-1
              ${isPlaceholder ? 'text-slate-900' : 'text-white text-sm drop-shadow-md'}
            `}>
              {language === 'zh' ? normalized.common_name_chi : normalized.common_name_eng}
            </h3>
            <div className={`
              text-[10px] tracking-wide truncate transition-colors duration-500
              ${isPlaceholder ? 'text-slate-500' : 'text-white/80 drop-shadow-sm'}
            `}>
              {formatScientificName(normalized.scientific_name)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
