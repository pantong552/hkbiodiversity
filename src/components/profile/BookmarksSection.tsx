'use client';

import { useState, useEffect, useCallback } from 'react';
import { Trash2, Loader2, BookmarkX } from 'lucide-react';
import Image from 'next/image';
import { createClient } from '@/utils/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useSpeciesPanel } from '@/context/SpeciesPanelContext';
import { useTaxonomy } from '@/context/TaxonomyContext';
import { useInaturalistPhoto } from '@/hooks/useInaturalistPhoto';
import { formatScientificName, getSpeciesImageUrl } from '@/utils/formatters';

interface BookmarkedSpecies {
  id: number;
  taxa_id: string;
  inat_id: number;
  common_name_chi: string;
  common_name_eng: string;
  scientific_name: string;
  iucn: string;
  informal_group_eng: string;
  informal_group_chi: string;
  favorite_id: string;
  bookmarked_at: string;
  profile_picture?: string;
}

/**
 * 獨立的子元件，用來動態讀取 iNaturalist 圖片
 */
function BookmarkItem({ 
  species, 
  onRemove, 
  isRemoving, 
  idx 
}: { 
  species: BookmarkedSpecies, 
  onRemove: (id: string) => void,
  isRemoving: boolean,
  idx: number
}) {
  const { language } = useLanguage();
  const { getTaxonomyChi } = useTaxonomy();
  const { addSpecies, setIsAccountOpen } = useSpeciesPanel();
  const [imgLoaded, setImgLoaded] = useState(false);
  
  const { profilePictureMap } = useSpeciesPanel();

  // 優先序：全局即時狀態 > 指定封面 > iNaturalist (含 HKBIH 原始縮圖 fallback)
  const globalProfilePic = profilePictureMap[species.taxa_id];
  const effectiveSpecies = globalProfilePic !== undefined ? { ...species, profile_picture: globalProfilePic } : species;
  const rawLocalImage = getSpeciesImageUrl(effectiveSpecies, 'square');
  const localImage = rawLocalImage && rawLocalImage !== '/images/placeholder/no-species-image.svg' ? rawLocalImage : '';
  const isFaunaBookmark = !species.taxa_id?.startsWith('flora_')
    && !species.taxa_id?.startsWith('fungi_')
    && !species.taxa_id?.startsWith('algae_');
  const { imageUrl: inatPhoto, isLoading: isInatLoading } = useInaturalistPhoto(
    localImage ? undefined : species.inat_id,
    'square',
    false,
    {
      scientificName: species.scientific_name,
      chineseName: species.common_name_chi,
      enabled: !localImage && isFaunaBookmark,
    }
  );
  const displayImage = localImage || inatPhoto;

  return (
    <div
      className="group flex items-center gap-4 p-3 bg-white hover:bg-emerald-50/50 border border-slate-100 hover:border-emerald-200 rounded-2xl transition-all duration-300 cursor-pointer animate-in fade-in slide-in-from-left-4 duration-500"
      style={{ animationDelay: `${idx * 50}ms` }}
      onClick={() => {
        addSpecies(species.taxa_id);
        setIsAccountOpen(false);
      }}
    >
      {/* 物種縮圖 */}
      <div className="relative w-14 h-14 rounded-xl overflow-hidden flex-shrink-0 bg-slate-50 border border-slate-100 flex items-center justify-center">
        {(!displayImage || !imgLoaded) && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-50 z-10">
            {isInatLoading ? (
              <Loader2 className="w-4 h-4 text-emerald-300 animate-spin" />
            ) : !displayImage ? (
              <Image
                src="/images/placeholder/no-species-image.svg" 
                alt="No species image" 
                width={56}
                height={56}
                className="w-full h-full object-cover opacity-80"
              />
            ) : null}
          </div>
        )}
        
        {displayImage && (
          <Image
            src={displayImage}
            alt={(language === 'zh' ? species.common_name_chi : species.common_name_eng) || species.scientific_name || 'Species Image'}
            fill
            sizes="56px"
            unoptimized={displayImage.includes('/api/image/transform')}
            className={`object-cover group-hover:scale-110 transition-all duration-500 ${imgLoaded ? 'opacity-100' : 'opacity-0'}`}
            onLoad={() => setImgLoaded(true)}
          />
        )}
      </div>

      {/* 物種資訊 */}
      <div className="flex-1 min-w-0">
        <h4 className="text-sm font-bold text-slate-800 truncate group-hover:text-emerald-700 transition-colors">
          {language === 'zh' ? species.common_name_chi : species.common_name_eng}
        </h4>
        <div className="text-xs text-slate-400 font-serif tracking-wide truncate">
          {formatScientificName(species.scientific_name)}
        </div>
      </div>

      {/* 物種分類小標 */}
      <span className="hidden sm:inline-flex px-2.5 py-1 bg-slate-50 text-[10px] font-bold text-slate-400 rounded-lg border border-slate-100 flex-shrink-0 group-hover:bg-emerald-100 group-hover:text-emerald-700 transition-colors">
        {language === 'zh'
          ? (species.taxa_id.startsWith('flora_')
              ? getTaxonomyChi('category', 'flora', species.informal_group_eng)
              : species.informal_group_chi || getTaxonomyChi('informal_group', 'fauna', species.informal_group_eng))
          : species.informal_group_eng}
      </span>

      {/* 移除按鈕 */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onRemove(species.favorite_id);
        }}
        disabled={isRemoving}
        className="p-2.5 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all duration-300 opacity-0 group-hover:opacity-100 flex-shrink-0 cursor-pointer border border-transparent hover:border-red-100"
      >
        {isRemoving ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <Trash2 className="w-4 h-4" />
        )}
      </button>
    </div>
  );
}

export default function BookmarksSection() {
  const { user } = useAuth();
  const { language, t } = useLanguage();
  const supabase = createClient();

  const [bookmarks, setBookmarks] = useState<BookmarkedSpecies[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const fetchBookmarks = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);

    try {
      const { data, error } = await supabase
        .from('user_favorites')
        .select('id, taxa_id, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      
      if (!data || data.length === 0) {
          setBookmarks([]);
          setIsLoading(false);
          return;
      }

      // 依物種類群分組，以 .in() 批次查詢取代逐筆 N+1 查詢（最多僅需 4 次請求）
      const typedFavs = data as { id: string; taxa_id: string | null; created_at: string }[];
      const faunaIds = Array.from(new Set(typedFavs.map((f) => f.taxa_id).filter((id): id is string => Boolean(id && id.startsWith('fauna_')))));
      const floraIds = Array.from(new Set(typedFavs.map((f) => f.taxa_id).filter((id): id is string => Boolean(id && id.startsWith('flora_')))));
      const fungiIds = Array.from(new Set(typedFavs.map((f) => f.taxa_id).filter((id): id is string => Boolean(id && id.startsWith('fungi_')))));
      const algaeIds = Array.from(new Set(typedFavs.map((f) => f.taxa_id).filter((id): id is string => Boolean(id && id.startsWith('algae_')))));

      const [faunaRes, floraRes, fungiRes, algaeRes] = await Promise.all([
        faunaIds.length > 0
          ? supabase.from('species').select('*').in('taxa_id', faunaIds)
          : Promise.resolve({ data: [] as Record<string, unknown>[] }),
        floraIds.length > 0
          ? supabase.from('plant_species').select('*').in('taxa_id', floraIds)
          : Promise.resolve({ data: [] as Record<string, unknown>[] }),
        fungiIds.length > 0
          ? supabase.from('fungi_species').select('*').in('taxa_id', fungiIds)
          : Promise.resolve({ data: [] as Record<string, unknown>[] }),
        algaeIds.length > 0
          ? supabase.from('algae_species').select('*').in('taxa_id', algaeIds)
          : Promise.resolve({ data: [] as Record<string, unknown>[] }),
      ]);

      const faunaMap = new Map<string, Record<string, unknown>>();
      (faunaRes.data || []).forEach((row: Record<string, unknown>) => {
        if (typeof row.taxa_id === 'string') faunaMap.set(row.taxa_id, row);
      });

      const floraMap = new Map<string, Record<string, unknown>>();
      (floraRes.data || []).forEach((row: Record<string, unknown>) => {
        if (typeof row.taxa_id === 'string') floraMap.set(row.taxa_id, row);
      });

      const fungiMap = new Map<string, Record<string, unknown>>();
      (fungiRes.data || []).forEach((row: Record<string, unknown>) => {
        if (typeof row.taxa_id === 'string') fungiMap.set(row.taxa_id, row);
      });

      const algaeMap = new Map<string, Record<string, unknown>>();
      (algaeRes.data || []).forEach((row: Record<string, unknown>) => {
        if (typeof row.taxa_id === 'string') algaeMap.set(row.taxa_id, row);
      });

      const results = typedFavs.map((fav): BookmarkedSpecies | null => {
        if (!fav.taxa_id) return null;

        if (fav.taxa_id.startsWith('fauna_')) {
          const s = faunaMap.get(fav.taxa_id);
          if (!s) return null;
          return {
            ...s,
            favorite_id: fav.id,
            bookmarked_at: fav.created_at,
          } as BookmarkedSpecies;
        }

        if (fav.taxa_id.startsWith('flora_')) {
          const p = floraMap.get(fav.taxa_id);
          if (!p) return null;
          return {
            id: p.id as number,
            taxa_id: p.taxa_id as string,
            inat_id: p.inat_id as number,
            common_name_chi: (p.common_name_chi as string) || '',
            common_name_eng: (p.common_name_eng as string) || '',
            scientific_name: (p.scientific_name as string) || '',
            iucn: '',
            informal_group_eng: (p.category_eng as string) || '',
            informal_group_chi: '',
            profile_picture: p.profile_picture as string | undefined,
            favorite_id: fav.id,
            bookmarked_at: fav.created_at,
          };
        }

        if (fav.taxa_id.startsWith('fungi_')) {
          const f = fungiMap.get(fav.taxa_id);
          if (!f) return null;
          return {
            ...f,
            informal_group_eng: (f.informal_group_eng as string) || 'Macro-fungi',
            informal_group_chi: (f.informal_group_chi as string) || '',
            favorite_id: fav.id,
            bookmarked_at: fav.created_at,
          } as BookmarkedSpecies;
        }

        if (fav.taxa_id.startsWith('algae_')) {
          const a = algaeMap.get(fav.taxa_id);
          if (!a) return null;
          return {
            ...a,
            informal_group_eng: (a.informal_group_eng as string) || 'Algae',
            informal_group_chi: (a.informal_group_chi as string) || '',
            favorite_id: fav.id,
            bookmarked_at: fav.created_at,
          } as BookmarkedSpecies;
        }

        return null;
      });

      const validResults = results.filter((r): r is BookmarkedSpecies => r !== null && r.inat_id !== undefined);
      setBookmarks(validResults);
    } catch (err) {
      console.error('Error fetching bookmarks:', err);
    } finally {
      setIsLoading(false);
    }
  }, [user, supabase]);

  useEffect(() => {
    fetchBookmarks();
  }, [fetchBookmarks]);

  const removeBookmark = async (favoriteId: string) => {
    setRemovingId(favoriteId);
    try {
      const { error } = await supabase
        .from('user_favorites')
        .delete()
        .eq('id', favoriteId);

      if (error) throw error;

      setBookmarks((prev) => prev.filter((b) => b.favorite_id !== favoriteId));
    } catch (err) {
      console.error('Error removing bookmark:', err);
    } finally {
      setRemovingId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <Loader2 className="w-8 h-8 text-emerald-500 animate-spin" />
        <p className="text-sm font-bold text-slate-400">Loading...</p>
      </div>
    );
  }

  if (bookmarks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-5">
        <div className="w-20 h-20 bg-slate-50 rounded-3xl flex items-center justify-center border border-slate-100">
          <BookmarkX className="w-10 h-10 text-slate-300" />
        </div>
        <div className="text-center space-y-2">
          <p className="text-lg font-bold text-slate-500">{t('account.bookmarks_empty')}</p>
          <p className="text-sm text-slate-400 max-w-xs">{t('account.bookmarks_empty_hint')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-black uppercase tracking-widest text-slate-400">
          {bookmarks.length} {language === 'zh' ? '個收藏' : (bookmarks.length === 1 ? 'Bookmark' : 'Bookmarks')}
        </p>
      </div>

      <div className="grid gap-3">
        {bookmarks.map((species, idx) => (
          <BookmarkItem 
            key={species.favorite_id}
            species={species}
            onRemove={removeBookmark}
            isRemoving={removingId === species.favorite_id}
            idx={idx}
          />
        ))}
      </div>
    </div>
  );
}
