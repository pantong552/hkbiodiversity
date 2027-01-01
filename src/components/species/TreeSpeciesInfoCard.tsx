'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import { createPortal } from 'react-dom';
import {
  Heart,
  Info,
  ExternalLink,
  Loader2,
  X,
  ShieldCheck,
  Flower2,
} from 'lucide-react';
import type { Species } from '@/types/species';
import type { PlantSpecies } from '@/types/plants';
import type { TaxaType } from '@/components/search/TaxaGroupSwitcher';
import { useLanguage } from '@/context/LanguageContext';
import { useTaxonomy } from '@/context/TaxonomyContext';
import { useSpeciesPanel } from '@/context/SpeciesPanelContext';
import { useAuth } from '@/context/AuthContext';
import { useInaturalistPhoto } from '@/hooks/useInaturalistPhoto';
import { getIUCNConfig } from '@/constants/statusStyles';
import { formatNativeStatus, getSpeciesImageUrl } from '@/utils/formatters';
import { supabase as supabaseSingleton } from '@/lib/supabase';

interface TreeSpeciesInfoCardProps {
  species: Species | PlantSpecies;
  taxaType: TaxaType;
  onOpenProfile?: () => void;
  onTaxonomyClick?: (level: string, value: string) => void;
}

const PLACEHOLDER_IMAGE = '/images/placeholder/no-species-image.svg';

function getIntroductionText(
  species: Species | PlantSpecies,
  taxaType: TaxaType,
  language: 'zh' | 'en',
): string {
  if (taxaType === 'flora') {
    const p = species as PlantSpecies;
    const primary = language === 'zh'
      ? (p.diagnostic_features_chi || p.habitat_chi || p.remark_chi || p.diagnostic_features_eng || p.habitat_eng)
      : (p.diagnostic_features_eng || p.habitat_eng || p.remark_eng || p.diagnostic_features_chi || p.habitat_chi);
    return (primary || '').trim();
  }
  const s = species as Species;
  const primary = language === 'zh'
    ? (s.introduction_chi || s.description_chi || s.introduction_eng || s.description_eng)
    : (s.introduction_eng || s.description_eng || s.introduction_chi || s.description_chi);
  return (primary || '').trim();
}

export default function TreeSpeciesInfoCard({
  species,
  taxaType,
  onOpenProfile,
  onTaxonomyClick,
}: TreeSpeciesInfoCardProps) {
  const { language } = useLanguage();
  const { getTaxonomyChi } = useTaxonomy();
  const { profilePictureMap } = useSpeciesPanel();
  const { user } = useAuth();

  const isPlant = taxaType === 'flora';
  const faunaSpecies = !isPlant ? (species as Species) : null;
  const plantSpecies = isPlant ? (species as PlantSpecies) : null;

  const [isBookmarked, setIsBookmarked] = useState(false);
  const [isUpdatingFavorite, setIsUpdatingFavorite] = useState(false);
  const [showCreditModal, setShowCreditModal] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  // 圖片網址解析：全域即時狀態 > 資料庫欄位 > iNaturalist / HKBIH > 預設佔位圖
  const globalProfilePic = species.taxa_id ? profilePictureMap[species.taxa_id] : undefined;
  const effectiveSpecies = globalProfilePic !== undefined
    ? { ...species, profile_picture: globalProfilePic }
    : species;
  const rawFormattedUrl = getSpeciesImageUrl(effectiveSpecies, 'large');
  const formattedUrl = rawFormattedUrl && rawFormattedUrl !== PLACEHOLDER_IMAGE ? rawFormattedUrl : '';

  const isFauna = taxaType === 'fauna';
  const hkbihSciName = isFauna
    ? (faunaSpecies?.hkbih_scientific_name?.trim() || species.scientific_name)
    : undefined;

  const {
    imageUrl: inatPhoto,
    isLoading: isInatLoading,
    attribution,
    licenseCode,
    nativePageUrl,
  } = useInaturalistPhoto(
    formattedUrl ? undefined : species.inat_id,
    'medium',
    false,
    {
      scientificName: hkbihSciName,
      chineseName: species.common_name_chi,
      enabled: !formattedUrl && isFauna,
    },
  );

  const isHkbihPhoto = !formattedUrl && (licenseCode === 'HKBIH' || Boolean(inatPhoto?.includes('bih.gov.hk')));
  const cleanAttribution = attribution ? attribution.replace(/^©\s*/i, '').trim() : '';
  const displayImage = formattedUrl || inatPhoto || (isInatLoading ? '' : PLACEHOLDER_IMAGE);
  const isPlaceholder = displayImage === PLACEHOLDER_IMAGE;

  useEffect(() => {
    setImgLoaded(isPlaceholder);
  }, [displayImage, isPlaceholder]);

  // 查詢收藏狀態
  useEffect(() => {
    let active = true;
    const checkFavorite = async () => {
      if (!user || !species.taxa_id) {
        if (active) setIsBookmarked(false);
        return;
      }
      try {
        const { data } = await supabaseSingleton
          .from('user_favorites')
          .select('id')
          .eq('user_id', user.id)
          .eq('taxa_id', species.taxa_id)
          .maybeSingle();
        if (active) setIsBookmarked(Boolean(data));
      } catch (err) {
        console.error('Failed to check favorite status:', err);
      }
    };
    checkFavorite();
    return () => {
      active = false;
    };
  }, [user, species.taxa_id]);

  const toggleFavorite = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) {
      alert(language === 'zh' ? '請先登入' : 'Login required');
      return;
    }
    if (!species.taxa_id || isUpdatingFavorite) return;

    setIsUpdatingFavorite(true);
    try {
      if (isBookmarked) {
        await supabaseSingleton
          .from('user_favorites')
          .delete()
          .eq('user_id', user.id)
          .eq('taxa_id', species.taxa_id);
        setIsBookmarked(false);
      } else {
        await supabaseSingleton
          .from('user_favorites')
          .insert({ user_id: user.id, taxa_id: species.taxa_id });
        setIsBookmarked(true);
      }
    } catch (err) {
      console.error('Favorite toggle error:', err);
    } finally {
      setIsUpdatingFavorite(false);
    }
  }, [user, species.taxa_id, isBookmarked, isUpdatingFavorite, language]);

  const handleToggleCredit = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setShowCreditModal((prev) => !prev);
  }, []);

  // 整理不與上方 Breadcrumb / 標題重複的物種狀態與特徵資訊
  const iucnConfig = !isPlant && faunaSpecies?.iucn ? getIUCNConfig(faunaSpecies.iucn) : null;
  const nativeRaw = isPlant ? plantSpecies?.origin : faunaSpecies?.native_status;
  const nativeLabel = nativeRaw ? formatNativeStatus(nativeRaw, language) : '';
  const isNative = Boolean(nativeRaw && (nativeRaw.toLowerCase().includes('native') || nativeRaw.includes('原生')));

  const informalGroupEng = (!isPlant ? faunaSpecies?.informal_group_eng?.trim() : '') || '';
  const informalGroupLabel = informalGroupEng
    ? (language === 'zh' ? getTaxonomyChi('informal_group', taxaType, informalGroupEng) : informalGroupEng)
    : '';

  const protectionBadges: string[] = [];
  if (isPlant && plantSpecies) {
    if (plantSpecies.is_cap96 === 'Y' || plantSpecies.is_cap96 === true) protectionBadges.push('Cap. 96');
    if (plantSpecies.is_cap586 === 'Y' || plantSpecies.is_cap586 === true) protectionBadges.push('Cap. 586');
    if (plantSpecies.hk_rare_precious_note && plantSpecies.hk_rare_precious_note !== 'No') {
      protectionBadges.push(language === 'zh' ? '香港珍稀' : 'HK Rare');
    }
    if (plantSpecies.china_red_data_book_note && plantSpecies.china_red_data_book_note !== '沒有列入') {
      protectionBadges.push(language === 'zh' ? '中國紅皮書' : 'China Red Book');
    }
  } else if (faunaSpecies) {
    if (faunaSpecies.cap170 === 'Y') protectionBadges.push('Cap. 170');
    if (faunaSpecies.cap586 === 'Y') protectionBadges.push('Cap. 586');
  }

  const introText = getIntroductionText(species, taxaType, language);
  const hasMetadataChips = Boolean(
    iucnConfig
    || nativeLabel
    || informalGroupLabel
    || protectionBadges.length > 0
    || (isPlant && (plantSpecies?.flowering_period || plantSpecies?.fruiting_period)),
  );

  return (
    <div className="rounded-2xl border border-slate-100 bg-slate-50/50 overflow-hidden">
      {/* 純淨照片視窗（不重複疊加名稱或分類標籤，保留 Favourite 與 Credit 按鈕） */}
      <div
        onClick={onOpenProfile}
        className={`relative aspect-[16/10] w-full overflow-hidden bg-slate-100 ${onOpenProfile ? 'cursor-pointer group' : ''}`}
      >
        {displayImage ? (
          <Image
            src={displayImage}
            alt={species.scientific_name || 'Species photo'}
            fill
            sizes="(max-width: 1280px) 100vw, 480px"
            unoptimized
            onLoad={() => setImgLoaded(true)}
            className={`object-cover transition-all duration-500 ${
              isPlaceholder ? 'p-8 object-contain opacity-60' : 'group-hover:scale-[1.03]'
            } ${imgLoaded ? 'opacity-100' : 'opacity-0'}`}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Loader2 className="w-5 h-5 text-emerald-500 animate-spin" />
          </div>
        )}

        {/* 右上角懸浮按鈕：Favourite + Credit */}
        <div className="absolute top-2.5 right-2.5 z-20 flex flex-col gap-1.5 items-end">
          {/* Favourite 收藏按鈕 */}
          <button
            type="button"
            onClick={toggleFavorite}
            disabled={isUpdatingFavorite}
            title={isBookmarked
              ? (language === 'zh' ? '取消收藏' : 'Remove from favorites')
              : (language === 'zh' ? '加入收藏' : 'Add to favorites')}
            aria-label={isBookmarked ? 'Remove from favorites' : 'Add to favorites'}
            className={`
              w-8 h-8 rounded-full backdrop-blur-md border flex items-center justify-center transition-all cursor-pointer shadow-sm
              ${isUpdatingFavorite ? 'opacity-50 cursor-not-allowed' : ''}
              ${isBookmarked
                ? 'text-rose-500 border-rose-200 bg-rose-50/95'
                : isPlaceholder
                  ? 'text-slate-400 border-slate-200 bg-white/80 hover:bg-rose-50 hover:text-rose-500 hover:border-rose-200'
                  : 'text-white/95 border-white/25 bg-black/30 hover:bg-rose-50 hover:text-rose-500 hover:border-rose-200'}
            `}
          >
            {isUpdatingFavorite ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Heart className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
            )}
          </button>

          {/* Credit 照片來源與版權按鈕 */}
          {attribution && (
            <div className="group/credit relative">
              <button
                type="button"
                onClick={handleToggleCredit}
                title={language === 'zh' ? '照片來源與版權資訊' : 'Photo attribution & credit'}
                aria-label="Photo credit"
                className="w-8 h-8 rounded-full backdrop-blur-md border border-white/25 bg-black/30 hover:bg-black/50 text-white/90 hover:text-white flex items-center justify-center transition-all cursor-help shadow-sm"
              >
                <Info className="w-3.5 h-3.5" />
              </button>

              {/* 桌面版懸浮提示卡片 */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="hidden md:block absolute top-0 right-full mr-2 w-max min-w-[160px] max-w-[230px] bg-white/95 backdrop-blur-xl px-3 py-2 rounded-xl shadow-[0_10px_28px_-6px_rgba(15,23,42,0.18)] ring-1 ring-slate-200/80 opacity-0 invisible group-hover/credit:opacity-100 group-hover/credit:visible transition-all duration-200 translate-x-1 group-hover/credit:translate-x-0 z-30"
              >
                <div className="flex items-center justify-between gap-2">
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

              {/* 手機版彈出式版權資訊 */}
              {mounted && showCreditModal && createPortal(
                <div
                  className="md:hidden fixed inset-0 z-[9999] flex items-center justify-center p-6 bg-slate-900/30 backdrop-blur-xs"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowCreditModal(false);
                  }}
                >
                  <div
                    className="w-full max-w-xs bg-white rounded-2xl shadow-2xl ring-1 ring-slate-200/70 p-4"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between mb-2.5">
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
                        onClick={() => setShowCreditModal(false)}
                        className="p-1 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600"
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
                        className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 hover:text-emerald-700"
                      >
                        <span>{isHkbihPhoto ? 'View on HKBIH' : 'View on iNaturalist'}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>,
                document.body,
              )}
            </div>
          )}
        </div>
      </div>

      {/* 不重複的生態、保育狀態與物種簡介區 */}
      {(hasMetadataChips || introText) && (
        <div className="p-4 space-y-3 bg-white/80">
          {hasMetadataChips && (
            <div className="flex flex-wrap items-center gap-1.5">
              {iucnConfig && (
                <span
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border ${iucnConfig.styles}`}
                >
                  IUCN · {iucnConfig.label.en}
                </span>
              )}

              {nativeLabel && nativeLabel !== '-' && (
                <span
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                    isNative
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/70'
                      : 'bg-slate-100 text-slate-600 border-slate-200/70'
                  }`}
                >
                  {nativeLabel}
                </span>
              )}

              {informalGroupLabel && (
                <button
                  type="button"
                  onClick={() => onTaxonomyClick?.('informal_group_eng', informalGroupEng)}
                  className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-slate-100/80 text-slate-600 border border-slate-200/70 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition-colors cursor-pointer"
                >
                  {informalGroupLabel}
                </button>
              )}

              {protectionBadges.map((badge) => (
                <span
                  key={badge}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200/70"
                >
                  <ShieldCheck className="w-3 h-3" />
                  <span>{badge}</span>
                </span>
              ))}

              {isPlant && plantSpecies?.flowering_period && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-pink-50/80 text-pink-700 border border-pink-200/60">
                  <Flower2 className="w-3 h-3" />
                  <span>{language === 'zh' ? `花期 ${plantSpecies.flowering_period}` : `Fl. ${plantSpecies.flowering_period}`}</span>
                </span>
              )}
            </div>
          )}

          {introText && (
            <div className={hasMetadataChips ? 'pt-2.5 border-t border-slate-100' : ''}>
              <div className="text-[10.5px] font-bold tracking-[0.12em] uppercase text-slate-400 mb-1">
                {language === 'zh' ? '物種簡介' : 'INTRODUCTION'}
              </div>
              <p className="text-xs leading-relaxed text-slate-600 whitespace-pre-line line-clamp-6">
                {introText}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
