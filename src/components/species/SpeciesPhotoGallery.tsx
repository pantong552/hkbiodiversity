'use client';

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  ChevronLeft, 
  ChevronRight, 
  Maximize2, 
  ImageIcon, 
  Loader2,
  ExternalLink,
  Calendar,
  Star,
  Trash2,
  ShieldCheck
} from 'lucide-react';
import { useInaturalistSpeciesPhotos, InatGalleryPhoto } from '@/hooks/useInaturalistSpeciesPhotos';
import { useLanguage } from '@/context/LanguageContext';
import { useSpeciesPanel } from '@/context/SpeciesPanelContext';
import { useAuth } from '@/context/AuthContext';
import type { SpeciesGalleryPhotoMetadata } from '@/types/species';
import EnrichedLightbox from '../ui/EnrichedLightbox';
import PhotoUploadModal from './PhotoUploadModal';
import DeleteConfirmModal from '../ui/DeleteConfirmModal';
import { Upload } from 'lucide-react';
import { getSpeciesImageVariantUrl } from '@/utils/formatters';


interface SpeciesPhotoGalleryProps {
  taxaId: string; // 全局唯一 ID (如 fauna_123)
  inatId: number | string; // iNaturalist ID
  commonName?: string;
  scientificName?: string;
  galleryImages?: string[];
  galleryImageCredits?: Record<string, string>;
  galleryImageMetadata?: Record<string, SpeciesGalleryPhotoMetadata>;
}

function getGalleryPhotoKey(url: string) {
  try {
    const parsedUrl = new URL(url, 'https://gallery.invalid');
    const sourceUrl = parsedUrl.searchParams.get('url') || url;
    const decodedUrl = decodeURIComponent(sourceUrl);
    const photoId = decodedUrl.match(/\/photos\/(\d+)\//)?.[1];
    return photoId ? `inat:${photoId}` : decodedUrl;
  } catch {
    return url;
  }
}

export default function SpeciesPhotoGallery({ 
  taxaId,
  inatId, 
  commonName,
  scientificName,
  galleryImages = [],
  galleryImageCredits = {},
  galleryImageMetadata = {}
}: SpeciesPhotoGalleryProps) {
  const { language } = useLanguage();
  const { profile } = useAuth();
  const { setGalleryOpen, isUploadModalOpen, setUploadModalOpen } = useSpeciesPanel();
  const { photos: fetchedPhotos, isLoading, hasMore, loadMore, dataScope, setScope, hasHkPhotos, deletePhoto } = useInaturalistSpeciesPhotos(inatId, taxaId);
  
  const [isDeletingPhoto, setIsDeletingPhoto] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  const [switchingToScope, setSwitchingToScope] = useState<'hongkong' | 'global' | null>(null);

  const handleSelectScope = (nextScope: 'hongkong' | 'global') => {
    if (isLoading || nextScope === dataScope) return;
    if (nextScope === 'hongkong' && !hasHkPhotos) {
      setShowTooltip(true);
      return;
    }
    setSwitchingToScope(nextScope);
    setScope(nextScope);
  };
  
  const [photos, setPhotos] = useState<InatGalleryPhoto[]>([]);
  const isSwitchingScope = isLoading && switchingToScope !== null;
  const isInitialLoading = isLoading && photos.length === 0 && !isSwitchingScope;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [showTooltip, setShowTooltip] = useState(false);
  const scopeSwitchRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const loadMoreSentinelRef = useRef<HTMLButtonElement>(null);

  // 點擊外部自動關閉 Research Grade 說明 Tooltip（支援行動裝置點擊展開）
  useEffect(() => {
    if (!showTooltip) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (scopeSwitchRef.current && !scopeSwitchRef.current.contains(event.target as Node)) {
        setShowTooltip(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [showTooltip]);

  const priorityPhotos = useMemo(() => galleryImages
    .filter((url): url is string => typeof url === 'string' && url.trim() !== '')
    .slice(0, 10)
    .map((url, index) => {
      const fetchedPhoto = fetchedPhotos.find(photo =>
        [photo.large_url, photo.medium_url, photo.original_url, photo.url].some(photoUrl => getGalleryPhotoKey(photoUrl) === getGalleryPhotoKey(url))
      );
      const savedPhoto = galleryImageMetadata[url] || Object.entries(galleryImageMetadata)
        .find(([savedUrl]) => getGalleryPhotoKey(savedUrl) === getGalleryPhotoKey(url))?.[1];
      const savedCredit = galleryImageCredits[url] || Object.entries(galleryImageCredits)
        .find(([savedUrl]) => getGalleryPhotoKey(savedUrl) === getGalleryPhotoKey(url))?.[1];
      const fallbackPhoto = savedPhoto || {
        id: `curated-${index}-${url}`,
        url,
        small_url: getSpeciesImageVariantUrl(url, 'small'),
        medium_url: getSpeciesImageVariantUrl(url, 'medium'),
        large_url: url,
        original_url: url,
        attribution: savedCredit || '',
        licenseCode: null,
        nativePageUrl: null,
        observationUrl: null,
        observedOn: null
      };

      return fetchedPhoto ? {
        ...fallbackPhoto,
        ...fetchedPhoto,
        attribution: fetchedPhoto.attribution || fallbackPhoto.attribution,
        observedOn: fetchedPhoto.observedOn || fallbackPhoto.observedOn,
        observationUrl: fetchedPhoto.observationUrl || fallbackPhoto.observationUrl,
        nativePageUrl: fetchedPhoto.nativePageUrl || fallbackPhoto.nativePageUrl
      } : fallbackPhoto;
    }), [galleryImages, galleryImageCredits, galleryImageMetadata, fetchedPhotos]);

  const curatedPhotoKeys = useMemo(() => new Set(priorityPhotos.flatMap(photo => [
    photo.url,
    photo.small_url,
    photo.medium_url,
    photo.large_url,
    photo.original_url
  ].map(getGalleryPhotoKey))), [priorityPhotos]);

  const orderedPhotos = useMemo(() => [
    ...priorityPhotos,
    ...fetchedPhotos.filter(photo => ![
      photo.url,
      photo.small_url,
      photo.medium_url,
      photo.large_url,
      photo.original_url
    ].some(url => curatedPhotoKeys.has(getGalleryPhotoKey(url))))
  ], [priorityPhotos, fetchedPhotos, curatedPhotoKeys]);

  // 3. 橫向滾動無限加載 (Intersection Observer + Scroll Boundary Listener)
  useEffect(() => {
    if (!hasMore || isLoading) return;

    const container = thumbRef.current;
    const sentinel = loadMoreSentinelRef.current;
    if (!container || !sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry.isIntersecting) {
          console.log('[Gallery] Sentinel visible, triggering loadMore...');
          loadMore();
        }
      },
      {
        root: container,
        rootMargin: '0px 250px 0px 0px', // 提早 250px 觸發載入
        threshold: 0.01
      }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, isLoading, loadMore]);

  // 切換大圖當靠近末端時，預先觸發載入更多
  useEffect(() => {
    if (hasMore && !isLoading && photos.length > 0 && currentIndex >= photos.length - 3) {
      loadMore();
    }
  }, [currentIndex, photos.length, hasMore, isLoading, loadMore]);

  useEffect(() => {
    // 切換香港／全球載入期間保留原有相片作為背景，避免整個圖庫清空閃爍
    if (isLoading && switchingToScope !== null) {
      return;
    }

    if (!isLoading && switchingToScope !== null) {
      setPhotos(orderedPhotos);
      setCurrentIndex(0);
      setSwitchingToScope(null);
      return;
    }

    if (isLoading && fetchedPhotos.length === 0) {
      setPhotos(priorityPhotos);
      setCurrentIndex(0);
      return;
    }

    setPhotos(orderedPhotos);
  }, [fetchedPhotos, isLoading, orderedPhotos, priorityPhotos, switchingToScope]);

  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768); // 使用 md breakpoint 作為界線
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [showLeftArrow, setShowLeftArrow] = useState(false);
  const [showRightArrow, setShowRightArrow] = useState(false);

  const checkArrows = useCallback(() => {
    if (thumbRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = thumbRef.current;
      setShowLeftArrow(scrollLeft > 20);
      setShowRightArrow(scrollLeft < scrollWidth - clientWidth - 20);

      // 雙重保障：滾動接近右端 150px 時自動觸發加載更多
      if (hasMore && !isLoading && scrollLeft + clientWidth >= scrollWidth - 150) {
        loadMore();
      }
    }
  }, [hasMore, isLoading, loadMore]);

  useEffect(() => {
    checkArrows();
    const currentThumbRef = thumbRef.current;
    if (currentThumbRef) {
      currentThumbRef.addEventListener('scroll', checkArrows);

      const handleWheelScroll = (e: WheelEvent) => {
        if (e.deltaY !== 0) {
          e.preventDefault();
          currentThumbRef.scrollLeft += e.deltaY;
        }
      };

      currentThumbRef.addEventListener('wheel', handleWheelScroll, { passive: false });
      window.addEventListener('resize', checkArrows);
      
      return () => {
        if (currentThumbRef) {
          currentThumbRef.removeEventListener('scroll', checkArrows);
          currentThumbRef.removeEventListener('wheel', handleWheelScroll);
        }
        window.removeEventListener('resize', checkArrows);
      };
    }
  }, [photos, checkArrows]);
  useEffect(() => {
    setGalleryOpen(isLightboxOpen);
  }, [isLightboxOpen, setGalleryOpen]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!thumbRef.current) return;
    setIsDragging(true);
    setStartX(e.pageX - thumbRef.current.offsetLeft);
    setScrollLeft(thumbRef.current.scrollLeft);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !thumbRef.current) return;
    e.preventDefault();
    const x = e.pageX - thumbRef.current.offsetLeft;
    const walk = (x - startX) * 1.5;
    thumbRef.current.scrollLeft = scrollLeft - walk;
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const scrollByAmount = (amount: number) => {
    if (thumbRef.current) {
      thumbRef.current.scrollBy({ left: amount, behavior: 'smooth' });
    }
  };

  const currentPhoto = photos[currentIndex];

  const handleNext = () => {
    if (currentIndex < photos.length - 1) {
      setCurrentIndex(prev => prev + 1);
    }
  };

  const handlePrev = () => {
    if (currentIndex > 0) {
      setCurrentIndex(prev => prev - 1);
    }
  };

  const canDeleteCurrentPhoto = useMemo(() => {
    if (!currentPhoto || !currentPhoto.isCommunityPhoto) return false;
    if (!profile) return false;
    if (profile.role === 'admin' || profile.role === 'curator') return true;
    return currentPhoto.uploaderUserId === profile.id;
  }, [currentPhoto, profile]);

  const handleDeletePhoto = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentPhoto || !canDeleteCurrentPhoto || isDeletingPhoto) return;
    setIsDeleteModalOpen(true);
  };

  const confirmDeletePhoto = async () => {
    if (!currentPhoto || !canDeleteCurrentPhoto || isDeletingPhoto) return;

    setIsDeletingPhoto(true);
    try {
      console.log('[Gallery UI] Calling deletePhoto API for photoId:', currentPhoto.id);
      await deletePhoto(currentPhoto.id);
      console.log('[Gallery UI] deletePhoto API call succeeded');
      window.dispatchEvent(new CustomEvent('species-anatomy-photo-deleted', {
        detail: { taxaId, photoId: currentPhoto.id }
      }));
      setIsDeleteModalOpen(false);
      if (currentIndex > 0 && currentIndex >= photos.length - 1) {
        setCurrentIndex(prev => prev - 1);
      }
    } catch (err: unknown) {
      console.error('[Gallery UI] Failed to delete photo:', err);
      const message = err instanceof Error ? err.message : '';
      alert((language === 'zh' ? '刪除照片失敗：' : 'Failed to delete photo: ') + message);
    } finally {
      setIsDeletingPhoto(false);
    }
  };

  useEffect(() => {
    if (thumbRef.current && !isDragging) {
      const activeThumb = thumbRef.current.children[currentIndex] as HTMLElement;
      if (activeThumb) {
        const containerWidth = thumbRef.current.offsetWidth;
        const thumbOffset = activeThumb.offsetLeft;
        const thumbWidth = activeThumb.offsetWidth;
        
        thumbRef.current.scrollTo({
          left: thumbOffset - (containerWidth / 2) + (thumbWidth / 2),
          behavior: 'smooth'
        });
      }
    }
  }, [currentIndex, isDragging]);

  // Header、Switch 與圖庫框架始終保持掛載，避免切換香港／全球時整塊重繪

  return (
    <section className="space-y-4 sm:space-y-6">
      <div className="flex items-center justify-between gap-2 mb-4 sm:mb-6">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-emerald-50 flex items-center justify-center shrink-0">
            <ImageIcon className="w-4 h-4 sm:w-5 h-5 text-emerald-500" />
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-800 truncate">
            {language === 'zh' ? '圖庫' : 'Gallery'}
          </h2>
        </div>
        
        <div className="flex items-center gap-2 shrink-0">
          <div className="relative flex items-center">
            
            <button
              onClick={() => setUploadModalOpen(true)}
              className="flex items-center justify-center gap-1.5 sm:gap-2 bg-emerald-500 text-white border border-emerald-400 h-[42px] w-[42px] sm:w-auto sm:h-auto sm:pl-3 sm:pr-4 sm:py-2 rounded-xl sm:rounded-2xl shadow-lg shadow-emerald-500/20 transition-all hover:bg-emerald-600 active:scale-95 group font-bold mr-1 sm:mr-2 shrink-0"
            >
              <div className="flex items-center justify-center shrink-0">
                <Upload className="w-5 h-5 sm:w-6 h-6 text-white stroke-[2.5]" />
              </div>
              <div className="hidden sm:flex flex-col items-start leading-none gap-0.5">
                <span className="text-[9px] sm:text-[10px] font-black tracking-tight uppercase">Upload</span>
                <span className="text-[7px] sm:text-[8px] font-bold uppercase opacity-80">
                  {language === 'zh' ? '相片提供' : 'Share Photo'}
                </span>
              </div>
            </button>

            {inatId ? (
              <div
                ref={scopeSwitchRef}
                onMouseEnter={() => setShowTooltip(true)}
                onMouseLeave={() => setShowTooltip(false)}
                className="relative flex items-center"
              >
                <div
                  role="group"
                  aria-label={language === 'zh' ? '切換香港或全球相片' : 'Switch between Hong Kong and Global photos'}
                  className="flex items-center h-[42px] p-1 rounded-full bg-slate-100/90 backdrop-blur-md border border-slate-200/80 shadow-inner"
                >
                  {/* iNaturalist 來源徽章（點擊可於行動裝置切換 Research Grade 說明） */}
                  <button
                    type="button"
                    onClick={() => setShowTooltip((prev) => !prev)}
                    aria-label={
                      language === 'zh'
                        ? '相片來源說明：僅顯示 iNaturalist 研究級相片'
                        : 'Photo source info: iNaturalist Research Grade photos only'
                    }
                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white flex items-center justify-center shadow-xs border border-slate-200/70 overflow-hidden relative shrink-0 cursor-pointer transition-transform active:scale-95 hover:border-emerald-300"
                  >
                    <Image
                      src="/INaturalist_logo.svg"
                      alt="iNaturalist"
                      fill
                      sizes="32px"
                      className="object-contain p-1.5"
                    />
                  </button>

                  <div aria-hidden="true" className="w-px h-4 bg-slate-200/90 mx-1 sm:mx-1.5 shrink-0" />

                  {/* 雙選項滑動開關：香港 / 全球（純色膠囊左右平移動畫） */}
                  <div className="relative grid grid-cols-2 items-center">
                    <motion.span
                      aria-hidden="true"
                      initial={false}
                      animate={{ x: dataScope === 'global' ? '100%' : '0%' }}
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className={`absolute top-0 bottom-0 left-0 w-1/2 rounded-full shadow-sm transition-colors duration-250 ${
                        dataScope === 'global'
                          ? 'bg-sky-600 shadow-sky-600/20'
                          : 'bg-emerald-600 shadow-emerald-600/20'
                      }`}
                    />
                    <button
                      type="button"
                      aria-pressed={dataScope === 'hongkong'}
                      disabled={isLoading || (!hasHkPhotos && dataScope === 'global')}
                      onClick={() => handleSelectScope('hongkong')}
                      className={`relative z-10 flex items-center justify-center min-w-[52px] sm:min-w-[64px] px-2.5 sm:px-3.5 h-8 rounded-full text-[11px] sm:text-xs font-extrabold tracking-tight transition-colors duration-200 whitespace-nowrap select-none ${
                        dataScope === 'hongkong'
                          ? 'text-white cursor-default'
                          : !hasHkPhotos
                            ? 'text-slate-400 opacity-45 cursor-not-allowed'
                            : 'text-slate-500 hover:text-emerald-700 cursor-pointer'
                      }`}
                    >
                      <span>{language === 'zh' ? '香港' : 'HK'}</span>
                    </button>

                    <button
                      type="button"
                      aria-pressed={dataScope === 'global'}
                      disabled={isLoading}
                      onClick={() => handleSelectScope('global')}
                      className={`relative z-10 flex items-center justify-center min-w-[52px] sm:min-w-[64px] px-2.5 sm:px-3.5 h-8 rounded-full text-[11px] sm:text-xs font-extrabold tracking-tight transition-colors duration-200 whitespace-nowrap select-none ${
                        dataScope === 'global'
                          ? 'text-white cursor-default'
                          : 'text-slate-500 hover:text-sky-700 cursor-pointer'
                      }`}
                    >
                      <span>{language === 'zh' ? '全球' : 'Global'}</span>
                    </button>
                  </div>
                </div>

                <AnimatePresence>
                  {showTooltip && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.96 }}
                      transition={{ duration: 0.16 }}
                      className="absolute right-0 top-full mt-2 w-56 p-3 bg-slate-900/95 backdrop-blur-md border border-white/10 text-white rounded-2xl shadow-xl z-50 pointer-events-none"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-black text-emerald-400 mb-1">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>iNaturalist · Research Grade</span>
                      </div>
                      <p className="text-[10px] leading-relaxed text-slate-200 font-medium">
                        {language === 'zh'
                          ? '僅顯示 iNaturalist 研究級（Research Grade）相片，可點擊切換香港或全球紀錄。'
                          : 'Displays iNaturalist Research Grade photos only. Tap to switch between HK and Global records.'}
                      </p>
                      {!hasHkPhotos && dataScope === 'global' && (
                        <p className="mt-1.5 pt-1.5 border-t border-white/10 text-[10px] leading-snug font-semibold text-amber-300">
                          {language === 'zh'
                            ? '目前暫無香港研究級相片，預設顯示全球紀錄。'
                            : 'No Hong Kong Research Grade photos yet; showing Global records.'}
                        </p>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ) : null}
          </div>
        </div>
      </div>
      {photos.length === 0 && !isLoading ? (
        <div className="w-full p-12 flex flex-col items-center justify-center bg-slate-50 rounded-[2.5rem] border-2 border-dashed border-slate-200 text-slate-400">
          <ImageIcon className="w-12 h-12 mb-4 opacity-20" />
          <p className="font-medium">
            {language === 'zh' ? '暫無野外觀察照片' : 'No field observations found'}
          </p>
          <p className="text-xs mt-2 opacity-60">
            {language === 'zh' ? '歡迎點擊上方「上傳」按鈕提供相片' : 'Welcome to contribute by clicking the "Upload" button above'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-1 gap-2.5 sm:gap-3">
          <div className="relative aspect-[4/3] sm:aspect-[16/10] bg-slate-900 rounded-[1.5rem] sm:rounded-[2.5rem] overflow-hidden group">
            {currentPhoto && (
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentPhoto.id}
                  initial={{ opacity: 0, scale: 1.03 }}
                  animate={{ opacity: isSwitchingScope ? 0.45 : 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.35, ease: 'easeOut' }}
                  drag={isSwitchingScope ? false : 'x'}
                  dragConstraints={{ left: 0, right: 0 }}
                  dragElastic={0.2}
                  onDragEnd={(_, info) => {
                    if (info.offset.x < -50) handleNext();
                    if (info.offset.x > 50) handlePrev();
                  }}
                  className="absolute inset-0 cursor-grab active:cursor-grabbing"
                >
                  <Image
                    src={isMobile ? currentPhoto.medium_url : currentPhoto.large_url}
                    alt={commonName || 'Species observation'}
                    fill
                    className="object-cover"
                    unoptimized={(isMobile ? currentPhoto.medium_url : currentPhoto.large_url)?.includes('/api/image/transform')}
                    sizes="(max-width: 768px) 100vw, (max-width: 1024px) 80vw, 1200px"
                  />
                </motion.div>
              </AnimatePresence>
            )}

            {/* 保留框架的切換／載入過渡層 */}
            <AnimatePresence>
              {(isSwitchingScope || isInitialLoading) && (
                <motion.div
                  key="gallery-transition-overlay"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                  className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/45 backdrop-blur-md p-4"
                >
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.96 }}
                    transition={{ duration: 0.22, ease: 'easeOut' }}
                    className="flex items-center gap-3 px-4 py-2.5 sm:px-5 sm:py-3 rounded-2xl bg-slate-900/90 border border-white/15 shadow-2xl text-white"
                  >
                    <Loader2
                      className={`w-4 h-4 sm:w-5 sm:h-5 animate-spin shrink-0 ${
                        switchingToScope === 'global' ? 'text-sky-400' : 'text-emerald-400'
                      }`}
                    />
                    <span className="text-xs sm:text-sm font-bold tracking-wide whitespace-nowrap">
                      {isSwitchingScope
                        ? switchingToScope === 'global'
                          ? (language === 'zh' ? '正在切換至全球相片...' : 'Switching to Global photos...')
                          : (language === 'zh' ? '正在切換至香港相片...' : 'Switching to Hong Kong photos...')
                        : (language === 'zh' ? '正在載入相片...' : 'Loading photos...')}
                    </span>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
  
            {/* 移動端底部簡化資訊層 */}
            <div className="absolute inset-x-0 bottom-0 p-3 sm:p-6 bg-gradient-to-t from-black/80 via-black/30 to-transparent">
              <div className="flex items-end justify-between gap-3 sm:gap-4">
                <div className="flex flex-col items-start min-w-0">
                  {currentPhoto?.observedOn && (
                    <p className="text-white/70 text-[9px] sm:text-[10px] drop-shadow-md flex items-center gap-1.5 mb-1 tracking-wider uppercase font-medium">
                      <Calendar className="w-3 h-3" />
                      {new Date(currentPhoto.observedOn).toLocaleDateString(language === 'zh' ? 'zh-HK' : 'en-GB', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric'
                      })}
                    </p>
                  )}
                  <div className="flex items-center gap-2 max-w-full">
                    <p className="text-white font-bold text-xs sm:text-sm drop-shadow-md truncate">
                      {currentPhoto?.attribution}
                    </p>
                    {currentPhoto?.observationUrl && (
                      <a 
                        href={currentPhoto.observationUrl} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="p-1.5 bg-white/10 hover:bg-emerald-500 rounded-lg text-white transition-all backdrop-blur-md border border-white/20 active:scale-95"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
                <button 
                  onClick={() => setIsLightboxOpen(true)}
                  aria-label={language === 'zh' ? '全螢幕檢視' : 'View fullscreen'}
                  className="p-2 sm:p-2.5 bg-white/10 backdrop-blur-md border border-white/20 rounded-xl text-white hover:bg-emerald-500 transition-all duration-200 shadow-lg shrink-0 sm:opacity-0 sm:pointer-events-none sm:group-hover:opacity-100 sm:group-hover:pointer-events-auto sm:focus-visible:opacity-100 sm:focus-visible:pointer-events-auto"
                >
                  <Maximize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>
              </div>
            </div>
  
            {/* 電腦版箭頭 - 僅 hover 主圖時顯示 */}
            <button 
              onClick={handlePrev}
              disabled={currentIndex === 0}
              aria-label={language === 'zh' ? '上一張相片' : 'Previous photo'}
              className={`hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/20 backdrop-blur-md border border-white/20 text-white transition-all duration-200 shadow-lg ${currentIndex === 0 ? 'opacity-0 scale-50 pointer-events-none' : 'opacity-0 pointer-events-none group-hover:opacity-85 group-hover:pointer-events-auto hover:!opacity-100 hover:bg-white/20 focus-visible:opacity-100 focus-visible:pointer-events-auto active:scale-90'}`}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button 
              onClick={handleNext}
              disabled={currentIndex === photos.length - 1}
              aria-label={language === 'zh' ? '下一張相片' : 'Next photo'}
              className={`hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/20 backdrop-blur-md border border-white/20 text-white transition-all duration-200 shadow-lg ${currentIndex === photos.length - 1 ? 'opacity-0 scale-50 pointer-events-none' : 'opacity-0 pointer-events-none group-hover:opacity-85 group-hover:pointer-events-auto hover:!opacity-100 hover:bg-white/20 focus-visible:opacity-100 focus-visible:pointer-events-auto active:scale-90'}`}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
  
            {/* 張數指示器 - 調整至行動端邊角 */}
            <div className="absolute top-4 right-4 sm:top-6 sm:right-6 flex items-center gap-2">
              {/* 刪除相片按鈕 (擁有者 / Admin / Curator) */}
              {canDeleteCurrentPhoto && (
                <button
                  onClick={handleDeletePhoto}
                  disabled={isDeletingPhoto}
                  className="flex items-center gap-2.5 px-4 h-[34px] leading-none bg-rose-500/80 hover:bg-rose-600 border border-rose-400 text-white backdrop-blur-md rounded-xl transition-all shadow-lg active:scale-95 disabled:opacity-50"
                  title={language === 'zh' ? '刪除這張相片' : 'Delete Photo'}
                >
                  {isDeletingPhoto ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="text-[11px] font-black uppercase tracking-wider hidden sm:inline leading-none">
                    {language === 'zh' ? '刪除相片' : 'Delete'}
                  </span>
                </button>
              )}

              {photos.length > 0 && (
                <span className="px-3 py-1.5 bg-black/40 backdrop-blur-md border border-white/10 rounded-xl text-white text-[9px] sm:text-[10px] font-black tracking-widest">
                  {currentIndex + 1} / {photos.length}
                </span>
              )}
            </div>
          </div>
  
          <div className={`relative group/thumbs transition-opacity duration-300 ${isSwitchingScope ? 'opacity-50 pointer-events-none' : 'opacity-100'}`}>
            <AnimatePresence>
              {showLeftArrow && (
                <motion.button
                  key="left-arrow-btn"
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  onClick={() => scrollByAmount(-300)}
                  className="absolute left-0 top-1/2 -translate-y-1/2 z-10 p-2 bg-white/80 backdrop-blur-md border border-slate-200 rounded-full shadow-lg text-slate-600 hover:text-emerald-500 transition-all -translate-x-1/2"
                >
                  <ChevronLeft className="w-5 h-5" />
                </motion.button>
              )}
              {showRightArrow && (
                <motion.button
                  key="right-arrow-btn"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  onClick={() => scrollByAmount(300)}
                  className="absolute right-0 top-1/2 -translate-y-1/2 z-10 p-2 bg-white/80 backdrop-blur-md border border-slate-200 rounded-full shadow-lg text-slate-600 hover:text-emerald-500 transition-all translate-x-1/2"
                >
                  <ChevronRight className="w-5 h-5" />
                </motion.button>
              )}
            </AnimatePresence>
  
            <div 
              ref={thumbRef}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              style={(() => {
                if (!showLeftArrow && !showRightArrow) return undefined;
                const leftStop = showLeftArrow ? 'transparent 8px, black 48px' : 'black 0';
                const rightStop = showRightArrow ? 'black calc(100% - 48px), transparent calc(100% - 8px)' : 'black 100%';
                const mask = `linear-gradient(to right, ${leftStop}, ${rightStop})`;
                return { maskImage: mask, WebkitMaskImage: mask };
              })()}
              className={`-mx-2 flex gap-3 sm:gap-3.5 overflow-x-auto pb-2.5 pt-2 no-scrollbar scroll-smooth px-2 items-center cursor-grab active:cursor-grabbing ${isDragging ? 'select-none' : ''}`}
            >
              {photos.map((photo, index) => {
                const isSelected = galleryImages.some(url =>
                  [photo.large_url, photo.medium_url, photo.original_url, photo.url]
                    .some(photoUrl => getGalleryPhotoKey(photoUrl) === getGalleryPhotoKey(url))
                );
                return (
                  <button
                    key={photo.id || `photo-idx-${index}`}
                    onClick={() => !isDragging && setCurrentIndex(index)}
                    title={isSelected ? (language === 'zh' ? '已選圖片' : 'Selected photo') : undefined}
                    className={`relative flex-shrink-0 w-24 sm:w-28 aspect-square rounded-2xl overflow-hidden transition-all duration-300 ${index === currentIndex ? 'ring-2 ring-emerald-500 ring-offset-2 ring-offset-white scale-[1.03]' : 'opacity-60 hover:opacity-100'}`}
                  >
                    <Image
                      src={photo.small_url || photo.url}
                      alt="Thumb"
                      fill
                      unoptimized={(photo.small_url || photo.url)?.includes('/api/image/transform')}
                      className="object-cover pointer-events-none"
                      sizes="(min-width: 640px) 112px, 96px"
                    />
                    {isSelected && (
                      <span className="absolute right-1.5 top-1.5 text-amber-300/80 drop-shadow-sm">
                        <Star className="h-3 w-3 fill-current" strokeWidth={1.75} />
                      </span>
                    )}
                  </button>
                );
              })}
  
              {hasMore && (
                <button
                  type="button"
                  ref={loadMoreSentinelRef}
                  onClick={() => !isLoading && loadMore()}
                  disabled={isLoading}
                  className="flex-shrink-0 w-24 sm:w-28 aspect-square rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 flex flex-col items-center justify-center text-slate-500 gap-1.5 shadow-xs relative overflow-hidden group select-none transition-all active:scale-95 disabled:cursor-not-allowed"
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-slate-100/50 to-transparent -translate-x-full animate-[shimmer_1.5s_infinite]" />
                  <Loader2 className={`w-5 h-5 text-emerald-500 relative z-10 ${isLoading ? 'animate-spin' : 'group-hover:scale-110 transition-transform'}`} />
                  <span className="text-[8px] font-black text-slate-500 uppercase tracking-widest relative z-10">
                    {isLoading 
                      ? (language === 'zh' ? '載入中...' : 'Loading...') 
                      : (language === 'zh' ? '載入更多' : 'Load More')}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <PhotoUploadModal 
        isOpen={isUploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        taxonId={taxaId}
        language={language}
        onUploadSuccess={() => setScope(dataScope)}
      />

      <EnrichedLightbox 
        isOpen={isLightboxOpen}
        onClose={() => setIsLightboxOpen(false)}
        photos={photos}
        currentIndex={currentIndex}
        onNavigate={(index) => setCurrentIndex(index)}
        commonName={commonName}
        scientificName={scientificName}
        taxaId={taxaId}
        onDeletePhoto={async (photoId) => {
          await deletePhoto(photoId);
        }}
      />

      <DeleteConfirmModal 
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={confirmDeletePhoto}
        isLoading={isDeletingPhoto}
      />

      <style jsx global>{`
        .no-scrollbar::-webkit-scrollbar {
          display: none;
        }
        .no-scrollbar {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
        @keyframes shimmer {
          100% {
            transform: translateX(100%);
          }
        }
      `}</style>
    </section>
  );
}
