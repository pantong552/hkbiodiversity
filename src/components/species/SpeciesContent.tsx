'use client';

import React from 'react';
import Image from 'next/image';
import { Species } from '@/types/species';
import { PlantSpecies } from '@/types/plants';
import { useLanguage } from '@/context/LanguageContext';
import { Bookmark, MapPinned, ExternalLink, Leaf, Loader2, Send } from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import { useAuth } from '@/context/AuthContext';
import TaxonomyDisplay from './TaxonomyDisplay';
import ConservationStatus from './ConservationStatus';
import CommentSection from '../comments/CommentSection';
import SpeciesPhotoGallery from './SpeciesPhotoGallery';
import FlightPeriodCard from './FlightPeriodCard';
import { useInaturalistSpeciesPhotos, InatGalleryPhoto } from '@/hooks/useInaturalistSpeciesPhotos';
import { fetchHkbihPrimaryPhoto, type HkbihPrimaryPhoto } from '@/utils/bgis';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { useRef } from 'react';
import SpeciesMap, { ObservationChart } from './SpeciesMap';
import GbifGlobalMap from './GbifGlobalMap';
import { formatScientificName, renderFormattedText } from '@/utils/formatters';
import CongenericExplorer from './CongenericExplorer';
import SimilarSpeciesExplorer from './SimilarSpeciesExplorer';
import BirdSoundCard from './BirdSoundCard';
import SpeciesContributionCard from './SpeciesContributionCard';
import HkbihSpeciesCard from './HkbihSpeciesCard';
import HerbariumSpeciesCard from './HerbariumSpeciesCard';
import PlantStructuredDetails, { hasPlantStructuredDetails, type PlantStructuredFields } from './PlantStructuredDetails';
import FungiStructuredDetails, { hasFungiStructuredDetails, type FungiStructuredFields } from './FungiStructuredDetails';
import { useRouter } from 'next/navigation';
import { useSpeciesPanel } from '@/context/SpeciesPanelContext';
import { useTaxonomy } from '@/context/TaxonomyContext';
import CuratorApplicationModal from '@/components/profile/CuratorApplicationModal';
import SpeciesSectionIcon from './SpeciesSectionIcon';



interface SpeciesContentProps {
  species: Species;
  showBreadcrumb?: boolean;
  refreshTrigger?: number;
  anatomyCard?: React.ReactNode;
}
type SpeciesWithPlantTaxonomy = Species & Partial<Pick<PlantSpecies, 'family_eng' | 'genus_eng' | 'oid'>> & PlantStructuredFields & FungiStructuredFields;
type SpeciesReference = { code: string; zh: string | null; en: string | null; url: string | null };

const SpeciesHeroBackground = ({ photos, defaultImage, isLoading }: { photos: InatGalleryPhoto[], defaultImage: string, isLoading: boolean }) => {
  const [index, setIndex] = React.useState(0);
  const [imgLoaded, setImgLoaded] = React.useState(false);
  const [isFullyReady, setIsFullyReady] = React.useState(false);
  const [mounted, setMounted] = React.useState(false);
  const [isVisible, setIsVisible] = React.useState(true);
  const photoSelectionSeed = React.useId();
  
  const containerRef = useRef<HTMLDivElement>(null);
  const [lastValidPhotos, setLastValidPhotos] = React.useState<InatGalleryPhoto[]>([]);

  // 1. 隨機挑選最多 5 張相片，固定留在 memory/disk cache 進行輪播
  const selectedPhotos = React.useMemo(() => {
    if (!photos || photos.length === 0) return [];
    if (photos.length <= 5) return photos;
    
    // 使用費雪-葉茲演算法亂數隨機洗牌，挑選前 5 張
    const getPhotoOrder = (photo: InatGalleryPhoto) => {
      const value = `${photoSelectionSeed}:${JSON.stringify(photo)}`;
      let hash = 2166136261;
      for (let i = 0; i < value.length; i++) {
        hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
      }
      return hash >>> 0;
    };
    return [...photos].sort((a, b) => getPhotoOrder(a) - getPhotoOrder(b)).slice(0, 5);
  }, [photos, photoSelectionSeed]);

  React.useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  // 2. 監聽 IntersectionObserver：只在 Hero Banner 在 viewport 可視範圍內才啟用切換計時器
  React.useEffect(() => {
    if (!containerRef.current) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(entry.isIntersecting);
      },
      { threshold: 0.1 } // 出現 10% 即視為在可視範圍
    );

    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // Handle seamless transition delay
  React.useEffect(() => {
    if (imgLoaded || (!isLoading && photos.length === 0 && mounted)) {
      const timer = setTimeout(() => setIsFullyReady(true), 300);
      return () => clearTimeout(timer);
    }
  }, [imgLoaded, isLoading, photos.length, mounted]);

  if (selectedPhotos.length > 0 && selectedPhotos !== lastValidPhotos) {
    setLastValidPhotos(selectedPhotos);
  }

  const displayPhotos = selectedPhotos.length > 0 ? selectedPhotos : lastValidPhotos;
  const hasPhotos = displayPhotos.length > 0;

  // 3. 切換定時器：只有當 displayPhotos > 1 且 Hero Banner 在可視範圍內 (isVisible) 才倒數切換
  React.useEffect(() => {
    if (displayPhotos.length <= 1 || !isVisible) return;
    
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % displayPhotos.length);
    }, 20000);
    
    return () => clearInterval(timer);
  }, [displayPhotos.length, isVisible]);

  const [isMobile, setIsMobile] = React.useState(false);
  React.useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  return (
    <div ref={containerRef} className="absolute inset-0 z-0 bg-slate-950 overflow-hidden">
      {/* Background Image Layer */}
      <AnimatePresence mode="wait">
        <motion.div
          key={hasPhotos ? `hero-${displayPhotos[index].id}` : (isLoading ? 'loading-state' : 'default-bg')}
          initial={{ opacity: 0 }}
          animate={{ opacity: (imgLoaded || (!isLoading && !hasPhotos)) ? 1 : 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 1.2, ease: "easeInOut" }}
          className="absolute inset-0"
        >
          {/* Background Image */}
          {(hasPhotos || (!isLoading && !hasPhotos)) && (
            <Image 
              src={hasPhotos ? (isMobile ? (displayPhotos[index].medium_url || displayPhotos[index].url) : (displayPhotos[index].large_url || displayPhotos[index].url)) : defaultImage} 
              alt="Species background"
              fill
              sizes="100vw"
              onLoad={() => index === 0 && setImgLoaded(true)}
              unoptimized={hasPhotos ? (isMobile ? (displayPhotos[index].medium_url || displayPhotos[index].url) : (displayPhotos[index].large_url || displayPhotos[index].url)).includes('/api/image/transform') : defaultImage.includes('/api/image/transform')}
              className="object-cover opacity-70"
              priority={index === 0}
            />
          )}
          
          {/* Individual Gradient Overlay */}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-900/40 to-transparent z-10" />

          {/* Dynamic Photo Credit Layer (Inside AnimatePresence for individual photo fade) */}
          {hasPhotos && (
            <div 
              className="absolute top-3 md:top-auto right-3 md:right-8 md:bottom-6 z-30 flex items-center gap-1.5 md:gap-2 max-w-[calc(100%-1.5rem)] md:max-w-none px-2.5 py-1 md:px-3 md:py-1.5 bg-black/40 backdrop-blur-md rounded-full border border-white/10 hover:bg-black/60 transition-colors group cursor-default pointer-events-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="text-[10px] font-medium text-white/90 tracking-wide drop-shadow-sm select-none truncate">
                {displayPhotos[index].attribution}
              </span>
              {displayPhotos[index].observationUrl && (
                <a 
                  href={displayPhotos[index].observationUrl} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="text-white/60 hover:text-emerald-400 p-0.5 rounded transition-colors shrink-0"
                  title="View on iNaturalist"
                >
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Global Nature Loader Overlay (Seamless Transition, outside AnimatePresence to be persistent) */}
      {!isFullyReady && (
        <div className={`
          absolute inset-0 flex flex-col items-center justify-center bg-slate-950 z-50 overflow-hidden
          transition-all duration-700 ease-in-out
          ${imgLoaded ? 'opacity-0 scale-105 blur-lg' : 'opacity-100 scale-100 blur-0'}
        `}>
          {/* Spinning Rings */}
          <div className="relative w-24 h-24 flex items-center justify-center">
            <div className="absolute inset-0 border-t-2 border-emerald-500/30 border-r-2 border-emerald-500/10 rounded-full animate-spin duration-[1500ms]"></div>
            <div className="absolute inset-4 border-b-2 border-emerald-500/40 border-l-2 border-emerald-500/5 rounded-full animate-spin-reverse duration-[2000ms]"></div>
            
            {/* Pulsing Leaf Center */}
            <div className="relative bg-slate-900 p-4 rounded-full shadow-2xl shadow-emerald-900/50 animate-pulse border border-emerald-500/20">
              <Leaf className="w-8 h-8 text-emerald-400 fill-emerald-500/20" />
            </div>
          </div>
          
          {/* Dot Animation */}
          <div className="mt-8 flex flex-col items-center gap-3">
            <span className="text-xs font-black uppercase tracking-[0.4em] text-emerald-400/30">Capturing Essence</span>
            <span className="flex gap-2">
              <span className="w-2 h-2 bg-emerald-500/60 rounded-full animate-bounce [animation-delay:-0.3s]"></span>
              <span className="w-2 h-2 bg-emerald-500/60 rounded-full animate-bounce [animation-delay:-0.15s]"></span>
              <span className="w-2 h-2 bg-emerald-500/60 rounded-full animate-bounce"></span>
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

export default function SpeciesContent({ species, showBreadcrumb = true, refreshTrigger = 0, anatomyCard }: SpeciesContentProps) {
  const shouldReduceMotion = useReducedMotion();
  const { language } = useLanguage();
  const { profile, isLoading: isAuthLoading, requireAuth } = useAuth();
  const [isCuratorApplicationOpen, setIsCuratorApplicationOpen] = React.useState(false);
  const { getTaxonomyChi } = useTaxonomy();
  const { isLightboxOpen, setPendingTaxonomyFilter, toggleExpand } = useSpeciesPanel();
  const router = useRouter();
  const { photos, isLoading } = useInaturalistSpeciesPhotos(species.inat_id);

  const plant = species as SpeciesWithPlantTaxonomy;
  const isPlant = species.taxa_group === 'FLORA' || String(species.taxa_id || '').startsWith('flora_');
  const isFungi = !isPlant && (String(species.taxa_group || '').trim().toUpperCase().includes('FUNGI') || String(species.taxa_id || '').startsWith('fungi_'));
  const isAlgae = !isPlant && !isFungi && (String(species.taxa_group || '').trim().toUpperCase() === 'ALGAE' || String(species.taxa_id || '').startsWith('algae_'));
  const isFauna = !isPlant && !isFungi && !isAlgae;
  const taxaType = isPlant ? 'flora' : isFungi ? 'fungi' : isAlgae ? 'algae' : 'fauna';

  const handleBreadcrumbClick = (levelId: string, value: string) => {
    if (!value) return;

    setPendingTaxonomyFilter({ level: levelId, value, taxaType });
    toggleExpand(false);

    if (typeof window !== 'undefined' && window.location.pathname !== '/database') {
      router.push('/database');
    }
  };


  const [refsList, setRefsList] = React.useState<SpeciesReference[]>([]);
  const [refsLoading, setRefsLoading] = React.useState(false);

  // 載入關聯的參考文獻
  React.useEffect(() => {
    async function fetchReferences() {
      if (!species.reference_codes) {
        setRefsList([]);
        return;
      }
      setRefsLoading(true);
      try {
        const codes = species.reference_codes.split(',').map(c => c.trim()).filter(Boolean);
        if (codes.length === 0) {
          setRefsList([]);
          return;
        }

        const supabase = createClient();
        const { data, error } = await supabase
          .from('references')
          .select('code, zh, en, url')
          .in('code', codes);

        if (!error && data) {
          // 依照 codes 的順序排列文獻
          const sorted = codes.map(code => data.find((r: SpeciesReference) => r.code === code)).filter((item): item is SpeciesReference => Boolean(item));
          setRefsList(sorted);
        }
      } catch (err) {
        console.error('Error fetching references:', err);
      } finally {
        setRefsLoading(false);
      }
    }
    fetchReferences();
  }, [species.reference_codes]);

  // 若 iNaturalist 無圖，動物物種改以 HKBIH 第 1 張圖作為上方 Hero 大 Banner
  const hkbihHeroQueryKey = `${species.hkbih_scientific_name?.trim() || species.scientific_name || ''}|${species.common_name_chi || ''}`;
  const [hkbihHeroState, setHkbihHeroState] = React.useState<{ key: string; photo: HkbihPrimaryPhoto | null } | null>(null);
  const shouldFetchHkbihHero = isFauna && !isLoading && photos.length === 0 && Boolean(species.hkbih_scientific_name?.trim() || species.scientific_name || species.common_name_chi);

  React.useEffect(() => {
    if (!shouldFetchHkbihHero) return;
    let cancelled = false;
    fetchHkbihPrimaryPhoto(
      species.hkbih_scientific_name?.trim() || species.scientific_name,
      species.common_name_chi
    ).then((photo) => {
      if (!cancelled) {
        setHkbihHeroState({ key: hkbihHeroQueryKey, photo });
      }
    }).catch(() => {
      if (!cancelled) {
        setHkbihHeroState({ key: hkbihHeroQueryKey, photo: null });
      }
    });
    return () => { cancelled = true; };
  }, [shouldFetchHkbihHero, hkbihHeroQueryKey, species.hkbih_scientific_name, species.scientific_name, species.common_name_chi]);

  const hkbihHeroPhoto = hkbihHeroState?.key === hkbihHeroQueryKey ? hkbihHeroState.photo : null;
  const isHkbihHeroLoading = shouldFetchHkbihHero && hkbihHeroState?.key !== hkbihHeroQueryKey;
  const heroPhotos = React.useMemo<InatGalleryPhoto[]>(() => {
    if (photos.length > 0) return photos;
    if (!hkbihHeroPhoto) return [];
    return [{
      id: `hkbih-hero-${species.taxa_id || species.scientific_name}`,
      url: hkbihHeroPhoto.originalUrl,
      small_url: hkbihHeroPhoto.thumbnailUrl,
      medium_url: hkbihHeroPhoto.originalUrl,
      large_url: hkbihHeroPhoto.originalUrl,
      original_url: hkbihHeroPhoto.originalUrl,
      attribution: hkbihHeroPhoto.attribution,
      licenseCode: 'HKBIH',
      nativePageUrl: hkbihHeroPhoto.speciesPageUrl,
      observationUrl: hkbihHeroPhoto.speciesPageUrl,
      observedOn: null,
    }];
  }, [photos, hkbihHeroPhoto, species.taxa_id, species.scientific_name]);

  const commonName = language === 'zh' ? species.common_name_chi : species.common_name_eng;
  const description = (isPlant || isFungi) ? '' : (language === 'zh' ? species.description_chi : species.description_eng);
  const habitat = isPlant ? '' : (language === 'zh' ? species.habitat_chi : species.habitat_eng);
  const hostPlants = language === 'zh' ? species.host_plants_chi : species.host_plants_eng;
  const remarks = language === 'zh' ? species.remarks_chi : species.remarks_eng;
  const hkDist = isPlant ? '' : (language === 'zh' ? species.hk_distribution_chi : species.hk_distribution_eng);
  const globalDist = isPlant ? '' : (language === 'zh' ? species.global_distribution_chi : species.global_distribution_eng);
  const introduction = language === 'zh' ? species.introduction_chi : species.introduction_eng;
  const microhabitat = language === 'zh' ? species.microhabitat_chi : species.microhabitat_eng;
  const diet = language === 'zh' ? species.diet_chi : species.diet_eng;
  const migration = language === 'zh' ? species.migration_chi : species.migration_eng;
  const reproduction = language === 'zh' ? species.reproduction_chi : species.reproduction_eng;
  const larva = language === 'zh' ? species.larva_chi : species.larva_eng;
  const flightPeriodMonths = Array.isArray(species.flight_period)
    ? Array.from(
        new Set(
          species.flight_period
            .map((m) => Number(m))
            .filter((m) => Number.isInteger(m) && m >= 1 && m <= 12)
        )
      ).sort((a, b) => a - b)
    : [];
  const speciesDistributionKey = String(species.taxa_id || species.id || species.scientific_name || '');
  const [emptyMapsState, setEmptyMapsState] = React.useState<{
    key: string;
    localEmpty: boolean;
    gbifEmpty: boolean;
  }>({
    key: speciesDistributionKey,
    localEmpty: false,
    gbifEmpty: false,
  });

  const handleLocalMapEmptyChange = React.useCallback(
    (isEmpty: boolean) => {
      setEmptyMapsState((prev) => {
        const base = prev.key === speciesDistributionKey
          ? prev
          : { key: speciesDistributionKey, localEmpty: false, gbifEmpty: false };
        if (base.localEmpty === isEmpty) return base;
        return { ...base, localEmpty: isEmpty };
      });
    },
    [speciesDistributionKey]
  );

  const handleGbifMapEmptyChange = React.useCallback(
    (isEmpty: boolean) => {
      setEmptyMapsState((prev) => {
        const base = prev.key === speciesDistributionKey
          ? prev
          : { key: speciesDistributionKey, localEmpty: false, gbifEmpty: false };
        if (base.gbifEmpty === isEmpty) return base;
        return { ...base, gbifEmpty: isEmpty };
      });
    },
    [speciesDistributionKey]
  );

  const hasLocalMapQuery = Boolean(
    species.inat_id || species.scientific_name || species.hkbih_scientific_name || species.ebird_species_code
  );
  const hasGbifMapQuery = Boolean(species.scientific_name);
  const isLocalMapEmpty =
    !hasLocalMapQuery || (emptyMapsState.key === speciesDistributionKey && emptyMapsState.localEmpty);
  const isGbifMapEmpty =
    !hasGbifMapQuery || (emptyMapsState.key === speciesDistributionKey && emptyMapsState.gbifEmpty);
  const isDistributionSectionHidden = isLocalMapEmpty && isGbifMapEmpty;

  const detailSections = [
    {
      title: language === 'zh' ? '物種簡介' : 'Introduction',
      content: introduction
    },
    {
      title: language === 'zh' ? '形態特徵' : 'Description',
      content: description
    },
    {
      title: language === 'zh' ? '棲息地' : 'Habitat',
      content: habitat
    },
    {
      title: language === 'zh' ? '微棲地' : 'Microhabitat',
      content: microhabitat
    },
    {
      title: language === 'zh' ? '寄主植物' : 'Host Plants',
      content: hostPlants
    },
    {
      title: language === 'zh' ? '食性' : 'Diet',
      content: diet
    },
    {
      title: language === 'zh' ? '遷徙' : 'Migration',
      content: migration
    },
    {
      title: language === 'zh' ? '繁殖' : 'Reproduction',
      content: reproduction
    },
    {
      title: language === 'zh' ? '幼蟲' : 'Larva',
      content: larva
    },
    {
      title: language === 'zh' ? '備註' : 'Remarks',
      content: remarks
    },
    {
      title: language === 'zh' ? '香港分布' : 'HK Distribution',
      content: hkDist
    },
    {
      title: language === 'zh' ? '全球分布' : 'Global Distribution',
      content: globalDist
    }
  ].filter(section => Boolean(section.content?.trim()));
  const detailContentKey = `${species.id ?? species.taxa_id ?? species.scientific_name}`;
  const hasPlantStructured = isPlant && hasPlantStructuredDetails(plant, language);
  const hasFungiStructured = isFungi && hasFungiStructuredDetails(plant, language);
  const hasSupabaseDetails = detailSections.length > 0 || hasPlantStructured || hasFungiStructured;
  const hasHerbariumRecord = isPlant && Number.isInteger(plant.oid) && Number(plant.oid) > 0;
  const hasDetailSourceTabs = isFauna || hasHerbariumRecord;
  const defaultDetailTab = hasSupabaseDetails
    ? 'supabase'
    : isFauna
      ? 'hkbih'
      : 'herbarium';
  const detailTabsId = React.useId();
  const [detailTabSelection, setDetailTabSelection] = React.useState<{
    contentKey: string;
    tab: 'supabase' | 'hkbih' | 'herbarium';
  }>({ contentKey: detailContentKey, tab: defaultDetailTab });
  const activeDetailTab = detailTabSelection.contentKey === detailContentKey
    ? detailTabSelection.tab
    : defaultDetailTab;

  return (
    <div className="bg-slate-50 min-h-full">
      {/* Breadcrumb Area - Inside Content but below Tabs */}
      {showBreadcrumb && (
        <div className="bg-white/60 backdrop-blur-sm border-b border-slate-100 px-8 py-3">
          <div className="max-w-7xl mx-auto flex items-center gap-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest flex-wrap">
            {isPlant ? (
              <>
                <span 
                  onClick={() => handleBreadcrumbClick('families', plant.family_eng || '')}
                  className="text-emerald-600 hover:text-emerald-700 hover:underline cursor-pointer transition-colors"
                >
                  {language === 'zh' ? getTaxonomyChi('family', taxaType, plant.family_eng || '') : plant.family_eng}
                </span>
                <span>/</span>
                <span 
                  onClick={() => handleBreadcrumbClick('genuses', plant.genus_eng || '')}
                  className="hover:text-emerald-600 hover:underline cursor-pointer transition-colors"
                >
                  {language === 'zh' ? getTaxonomyChi('genus', taxaType, plant.genus_eng || '') : plant.genus_eng}
                </span>
              </>
            ) : (
              <>
                <span 
                  onClick={() => handleBreadcrumbClick('phylum_eng', species.phylum_eng)}
                  className="hover:text-emerald-600 hover:underline cursor-pointer transition-colors"
                >
                  {language === 'zh' ? getTaxonomyChi('phylum', taxaType, species.phylum_eng) : species.phylum_eng}
                </span>
                <span>/</span>
                <span 
                  onClick={() => handleBreadcrumbClick('class_eng', species.class_eng)}
                  className="hover:text-emerald-600 hover:underline cursor-pointer transition-colors"
                >
                  {language === 'zh' ? getTaxonomyChi('class', taxaType, species.class_eng) : species.class_eng}
                </span>
                <span>/</span>
                <span 
                  onClick={() => handleBreadcrumbClick('order_eng', species.order_eng)}
                  className="hover:text-emerald-600 hover:underline cursor-pointer transition-colors"
                >
                  {language === 'zh' ? getTaxonomyChi('order', taxaType, species.order_eng) : species.order_eng}
                </span>
                <span>/</span>
                <span 
                  onClick={() => handleBreadcrumbClick('family_eng', species.family_eng)}
                  className="text-emerald-600 hover:text-emerald-700 hover:underline cursor-pointer transition-colors"
                >
                  {language === 'zh' ? getTaxonomyChi('family', taxaType, species.family_eng) : species.family_eng}
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Hero Header */}
      <div className="w-full h-[30vh] min-h-[300px] md:h-[40vh] md:min-h-[400px] bg-slate-950 relative overflow-hidden">
        <SpeciesHeroBackground 
          photos={heroPhotos} 
          defaultImage={'/images/placeholder/no-species-image.svg'} 
          isLoading={isLoading || isHkbihHeroLoading}
        />
        
        <div className={`absolute bottom-0 left-0 w-full px-4 pb-4 pt-6 sm:px-6 sm:pb-6 md:p-12 z-20 pointer-events-none transition-opacity duration-300 ${isLightboxOpen ? 'opacity-0' : 'opacity-100'}`}>
          <div className="max-w-7xl mx-auto pointer-events-auto">
            <div className="flex flex-col gap-0.5 md:gap-0 mb-1 md:mb-2">
              <h1 className="text-2xl sm:text-3xl md:text-5xl font-black text-white leading-snug md:leading-tight">
                {commonName}
              </h1>
              {language === 'zh' && species.common_name_eng && (
                <p className="text-sm sm:text-base md:text-xl text-emerald-200/60 font-medium tracking-wide">
                  {species.common_name_eng}
                </p>
              )}
            </div>
            <p className="text-sm sm:text-base md:text-xl text-emerald-50 font-serif tracking-wide">
              {formatScientificName(species.scientific_name)} <span className="text-emerald-200/60 text-xs md:text-sm ml-1.5 md:ml-2">{species.author}</span>
            </p>
          </div>
        </div>

      </div>
      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-6 py-6">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          
          {/* Left Column */}
          <div className="xl:col-span-9 space-y-6">
            

            {/* Taxonomy Section - Always Card Style now */}
            <section className="rounded-[2rem] sm:rounded-[2.5rem] shadow-sm bg-white p-4 sm:p-8 border border-slate-100">
              <TaxonomyDisplay species={species} />
            </section>

            {/* iNaturalist Photo Gallery */}
            <section className="rounded-[2rem] sm:rounded-[2.5rem] shadow-sm bg-white p-5 sm:p-8 border border-slate-100">
              <SpeciesPhotoGallery 
                taxaId={species.taxa_id || ''}
                inatId={species.inat_id || ''} 
                commonName={commonName} 
                scientificName={species.scientific_name}
                galleryImages={species.gallery_images || []}
                galleryImageCredits={species.gallery_image_credits || {}}
                galleryImageMetadata={species.gallery_image_metadata || {}}
              />
            </section>

            {anatomyCard}


            {(hasSupabaseDetails || hasDetailSourceTabs) && (
              <section className="rounded-[2rem] sm:rounded-[2.5rem] border border-slate-100 bg-white p-6 shadow-sm sm:p-8">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3 sm:mb-6">
                  <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                    <SpeciesSectionIcon icon={Bookmark} />
                    <h2 className="text-xl font-black text-slate-800 sm:text-2xl">
                      {language === 'zh' ? '詳細資料' : 'Species Details'}
                    </h2>
                  </div>
                  {hasDetailSourceTabs && (
                    <div
                      className="flex shrink-0 items-center gap-0.5 rounded-full border border-slate-200/80 bg-slate-100/80 p-0.5 shadow-inner"
                      role="tablist"
                      aria-label={language === 'zh' ? '詳細資料來源' : 'Species detail sources'}
                    >
                      <button
                        id={`${detailTabsId}-supabase-tab`}
                        type="button"
                        role="tab"
                        aria-label={language === 'zh' ? 'HKBC 資料' : 'HKBC data'}
                        aria-selected={activeDetailTab === 'supabase'}
                        aria-controls={`${detailTabsId}-supabase-panel`}
                        onClick={() => setDetailTabSelection({ contentKey: detailContentKey, tab: 'supabase' })}
                        className={`flex min-h-9 items-center justify-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-bold transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1 motion-reduce:transition-none sm:gap-2 ${
                          activeDetailTab === 'supabase'
                            ? 'bg-white text-emerald-800 shadow-sm ring-1 ring-emerald-200/80'
                            : 'text-slate-500 hover:-translate-y-px hover:bg-white hover:text-emerald-700 hover:shadow-sm active:translate-y-0'
                        }`}
                      >
                        <Image
                          src="/logo.svg"
                          alt=""
                          width={24}
                          height={24}
                          className="h-5 w-5 shrink-0 object-contain"
                        />
                        <span className="hidden sm:inline">HKBC</span>
                      </button>
                      {isFauna && (
                        <button
                          id={`${detailTabsId}-hkbih-tab`}
                          type="button"
                          role="tab"
                          aria-label="HKBIH"
                          aria-selected={activeDetailTab === 'hkbih'}
                          aria-controls={`${detailTabsId}-hkbih-panel`}
                          onClick={() => setDetailTabSelection({ contentKey: detailContentKey, tab: 'hkbih' })}
                          className={`flex min-h-9 items-center justify-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-bold transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1 motion-reduce:transition-none sm:gap-2 ${
                            activeDetailTab === 'hkbih'
                              ? 'bg-white text-emerald-800 shadow-sm ring-1 ring-emerald-200/80'
                              : 'text-slate-500 hover:-translate-y-px hover:bg-white hover:text-emerald-700 hover:shadow-sm active:translate-y-0'
                          }`}
                        >
                          <Image
                            src="/images/partners/hkbih.webp"
                            alt=""
                            width={24}
                            height={24}
                            className="h-5 w-5 shrink-0 object-contain"
                          />
                          <span className="hidden sm:inline">HKBIH</span>
                        </button>
                      )}
                      {hasHerbariumRecord && (
                        <button
                          id={`${detailTabsId}-herbarium-tab`}
                          type="button"
                          role="tab"
                          aria-label={language === 'zh' ? '香港植物標本室' : 'Hong Kong Herbarium'}
                          aria-selected={activeDetailTab === 'herbarium'}
                          aria-controls={`${detailTabsId}-herbarium-panel`}
                          onClick={() => setDetailTabSelection({ contentKey: detailContentKey, tab: 'herbarium' })}
                          className={`flex min-h-9 items-center justify-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-bold transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1 motion-reduce:transition-none sm:gap-2 ${
                            activeDetailTab === 'herbarium'
                              ? 'bg-white text-emerald-800 shadow-sm ring-1 ring-emerald-200/80'
                              : 'text-slate-500 hover:-translate-y-px hover:bg-white hover:text-emerald-700 hover:shadow-sm active:translate-y-0'
                          }`}
                        >
                          <Image
                            src="/images/partners/HKherbarium_logo.webp"
                            alt=""
                            width={24}
                            height={24}
                            className="h-5 w-5 shrink-0 object-contain"
                          />
                          <span className="hidden sm:inline">{language === 'zh' ? '香港植物標本室' : 'HK Herbarium'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <AnimatePresence mode="wait" initial={false}>
                  {activeDetailTab === 'supabase' ? (
                    <motion.div
                      key="supabase-details"
                      id={`${detailTabsId}-supabase-panel`}
                      role={hasDetailSourceTabs ? 'tabpanel' : undefined}
                      aria-labelledby={hasDetailSourceTabs ? `${detailTabsId}-supabase-tab` : undefined}
                      initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: shouldReduceMotion ? 0 : -4 }}
                      transition={{ duration: shouldReduceMotion ? 0.12 : 0.24, ease: 'easeOut' }}
                      className="min-h-20"
                    >
                      {hasSupabaseDetails ? (
                        <div className="space-y-6">
                          {detailSections.length > 0 && (
                            <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                              {detailSections.map(section => (
                                <article key={section.title} className="rounded-2xl border border-slate-100 bg-slate-50 px-3.5 py-3 sm:px-4 sm:py-3.5">
                                  <h3 className="mb-1.5 text-sm font-black text-slate-800">
                                    {section.title}
                                  </h3>
                                  <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">
                                    {section.content}
                                  </p>
                                </article>
                              ))}
                            </div>
                          )}
                          {hasPlantStructured && (
                            <PlantStructuredDetails
                              plant={plant}
                              speciesKey={detailContentKey}
                              language={language}
                            />
                          )}
                          {hasFungiStructured && (
                            <FungiStructuredDetails
                              fungi={plant}
                              language={language}
                            />
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm leading-relaxed text-slate-500">
                          <p>{language === 'zh' ? '暫無詳細資料。' : 'No details are available.'}</p>
                          {!isAuthLoading && profile?.role !== 'admin' && profile?.role !== 'curator' && (
                            <>
                              <p>{language === 'zh' ? '邀請你成為展策人，和我們一起編寫。' : 'Become a Curator and help us write this page together.'}</p>
                              <button
                                type="button"
                                onClick={() => requireAuth(() => setIsCuratorApplicationOpen(true), '申請策展人')}
                                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1"
                              >
                                <Send className="size-3.5" />
                                {language === 'zh' ? '申請策展人' : 'Apply to become a Curator'}
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </motion.div>
                  ) : isFauna ? (
                    <motion.div
                      key="hkbih-details"
                      id={`${detailTabsId}-hkbih-panel`}
                      role="tabpanel"
                      aria-labelledby={`${detailTabsId}-hkbih-tab`}
                      initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: shouldReduceMotion ? 0 : -4 }}
                      transition={{ duration: shouldReduceMotion ? 0.12 : 0.24, ease: 'easeOut' }}
                      className="min-h-20"
                    >
                      <HkbihSpeciesCard
                        scientificName={species.scientific_name}
                        hkbihScientificName={species.hkbih_scientific_name}
                        chineseName={species.common_name_chi}
                      />
                    </motion.div>
                  ) : hasHerbariumRecord ? (
                    <motion.div
                      key="herbarium-details"
                      id={`${detailTabsId}-herbarium-panel`}
                      role="tabpanel"
                      aria-labelledby={`${detailTabsId}-herbarium-tab`}
                      initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 1, y: shouldReduceMotion ? 0 : -4 }}
                      transition={{ duration: shouldReduceMotion ? 0.12 : 0.24, ease: 'easeOut' }}
                      className="min-h-20"
                    >
                      <HerbariumSpeciesCard oid={Number(plant.oid)} language={language === 'zh' ? 'zh' : 'en'} />
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </section>
            )}

            {flightPeriodMonths.length > 0 && (
              <FlightPeriodCard
                months={flightPeriodMonths}
                language={language}
              />
            )}

            <CuratorApplicationModal
              isOpen={isCuratorApplicationOpen}
              onClose={() => setIsCuratorApplicationOpen(false)}
              profile={profile}
            />

            {/* Distribution（當本地與全球地圖皆無資料時，整個地理分布區塊不顯示） */}
            {(hasLocalMapQuery || hasGbifMapQuery) && (
              <section className={isDistributionSectionHidden ? 'hidden' : 'space-y-6'}>
                <h2 className="text-xl sm:text-2xl font-black text-slate-800 flex items-center gap-2.5 sm:gap-3">
                  <SpeciesSectionIcon icon={MapPinned} />
                  <span>{language === 'zh' ? '地理分布' : 'Distribution'}</span>
                </h2>
                
                {hasLocalMapQuery && (
                  <SpeciesMap
                    taxonId={species.inat_id ?? 0}
                    scientificName={species.scientific_name}
                    hkbihScientificName={species.hkbih_scientific_name}
                    chineseName={species.common_name_chi}
                    taxaGroup={species.taxa_group}
                    ebirdSpeciesCode={species.ebird_species_code}
                    iucn={species.iucn}
                    onEmptyChange={handleLocalMapEmptyChange}
                  />
                )}

                {/* GBIF 全球分布地圖 */}
                {hasGbifMapQuery && (
                  <GbifGlobalMap
                    scientificName={species.scientific_name}
                    kingdom={isPlant ? 'Plantae' : isFauna ? 'Animalia' : isFungi ? 'Fungi' : undefined}
                    onEmptyChange={handleGbifMapEmptyChange}
                  />
                )}
              </section>
            )}

            {/* Temporal Observation Trends Card - Placed above Conservation Status */}
            {(species.inat_id || species.scientific_name || species.hkbih_scientific_name || species.ebird_species_code) && (
              <ObservationChart
                taxonId={species.inat_id ?? 0}
                scientificName={species.scientific_name}
                hkbihScientificName={species.hkbih_scientific_name}
                chineseName={species.common_name_chi}
                ebirdSpeciesCode={species.ebird_species_code}
                isBirdGroup={String(species.taxa_group || '').trim().toUpperCase() === 'BIRD'}
                language={language === 'zh' ? 'zh' : 'en'}
              />
            )}

            {/* Conservation Status（小螢幕／平板顯示於主欄，xl 以上移至右側欄） */}
            <div className="xl:hidden">
              <ConservationStatus species={species} />
            </div>

            {/* Bird Sound Recordings Card (Xeno-Canto) */}
            {String(species.taxa_group || '').trim().toUpperCase() === 'BIRD' && (
              <BirdSoundCard
                scientificName={species.scientific_name}
                commonName={language === 'zh' ? species.common_name_chi : species.common_name_eng}
              />
            )}

            {/* Similar Species Section（小螢幕／平板顯示於主欄，xl 以上移至右側欄） */}
            <div className="xl:hidden">
              <SimilarSpeciesExplorer species={species} isMobile={true} />
            </div>

            {/* References */}
            {species.reference_codes && (
              <section className="rounded-[2rem] sm:rounded-[2.5rem] shadow-sm bg-slate-900 text-slate-300 p-8">
                <h2 className="text-xl font-bold text-white mb-6 flex items-center gap-3">
                  <SpeciesSectionIcon icon={ExternalLink} variant="dark" size="sm" />
                  <span>{language === 'zh' ? '參考文獻' : 'References'}</span>
                </h2>
                {refsLoading ? (
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                    <span>Loading references...</span>
                  </div>
                ) : refsList.length === 0 ? (
                  <p className="text-xs text-slate-500 italic">No references found for codes: {species.reference_codes}</p>
                ) : (
                  <ul className="space-y-4 text-xs leading-relaxed opacity-80 list-disc pl-5">
                    {refsList.map((ref, idx) => (
                      <li key={idx} className="leading-relaxed">
                        <span className="align-middle">{renderFormattedText(language === 'zh' ? ref.zh : ref.en)}</span>
                        {ref.url && (
                          <a
                            href={ref.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center text-emerald-400 hover:text-emerald-300 transition-colors ml-1.5 align-middle p-0.5 hover:scale-105"
                            title={language === 'zh' ? '開啟連結' : 'Open Link'}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {/* 館員修訂歷史與貢獻者表揚卡片 */}
            <SpeciesContributionCard speciesId={String(species.id || species.taxa_id || '')} refreshTrigger={refreshTrigger} />

            {/* 社群討論系統 */}
            <div className="xl:hidden">
              <CongenericExplorer species={species} isMobile={true} />
            </div>
            
            <CommentSection taxaId={species.taxa_id || ''} />
          </div>

          {/* Right Column - Sticky Sidebar */}
          <div className="xl:col-span-3 hidden xl:block">
            <div className="sticky top-8 flex flex-col gap-4 max-h-[calc(100dvh-7.5rem)]">
              {/* Conservation Status */}
              <ConservationStatus species={species} className="shrink-0" />

              {/* Same-Genus Explorer */}
              <CongenericExplorer species={species} />

              {/* Similar Species Explorer */}
              <SimilarSpeciesExplorer species={species} />
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
