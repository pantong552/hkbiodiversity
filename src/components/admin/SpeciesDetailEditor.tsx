'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createClient } from '@/utils/supabase/client';
import { useLanguage } from '@/context/LanguageContext';
import { useTaxonomy } from '@/context/TaxonomyContext';
import { useAuth } from '@/context/AuthContext';
import Image from 'next/image';
import { 
  Save, 
  RotateCcw, 
  X, 
  Loader2, 
  FileText, 
  Lock, 
  Layers, 
  ShieldAlert, 
  MapPin, 
  Plus,
  ExternalLink,
  Search,
  BookOpen,
  ChevronDown,
  Check,
  Sparkles,
  Info,
  ImageIcon,
  GripVertical,
  Upload,
  Wand2,
  AlertTriangle,
  CheckCircle2,
  Microscope,
  Sprout
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { getSpeciesImageVariantUrl, renderFormattedText } from '@/utils/formatters';
import { useInaturalistSpeciesPhotos, type InatGalleryPhoto } from '@/hooks/useInaturalistSpeciesPhotos';
import type { SpeciesGalleryPhotoMetadata } from '@/types/species';

const COMMUNITY_PHOTO_LICENSES = ['CC BY', 'CC BY-SA', 'CC BY-ND', 'CC BY-NC', 'CC BY-NC-SA', 'CC BY-NC-ND'];
export type SpeciesEditorData = Record<string, unknown> & {
  taxa_id?: string | number;
  inat_id?: number;
  taxa_group?: string;
  scientific_name?: string;
  common_name_chi?: string;
  common_name_eng?: string;
  profile_picture?: string | null;
  gallery_images?: string[];
  gallery_image_credits?: Record<string, string>;
  gallery_image_metadata?: Record<string, SpeciesGalleryPhotoMetadata>;
};
type SpeciesLookup = { taxa_id: string; scientific_name: string; common_name_chi: string | null; common_name_eng: string | null };
type ReferenceRow = {
  code: string;
  zh: string;
  en: string;
  created_by?: string | null;
  updated_by?: string | null;
  creator?: { username: string };
  updater?: { username: string };
  [key: string]: unknown;
};

interface SpeciesGalleryPickerProps {
  value: string[];
  credits: Record<string, string>;
  metadata: Record<string, SpeciesGalleryPhotoMetadata>;
  photos: InatGalleryPhoto[];
  taxaId: string;
  supabase: ReturnType<typeof createClient>;
  isLoading: boolean;
  hasMore: boolean;
  dataScope: 'hongkong' | 'global';
  hasHkPhotos: boolean;
  hasInatId: boolean;
  onLoadMore: () => void;
  onScopeChange: (scope: 'hongkong' | 'global') => void;
  onChange: (images: string[], credits: Record<string, string>, metadata: Record<string, SpeciesGalleryPhotoMetadata>) => void;
  language: string;
}

function getGalleryPhotoKey(url: string) {
  try {
    const parsedUrl = new URL(url, 'https://gallery.invalid');
    const sourceUrl = parsedUrl.searchParams.get('url') || url;
    const photoId = sourceUrl.match(/\/photos\/(\d+)\//)?.[1];
    return photoId ? `inat:${photoId}` : sourceUrl;
  } catch {
    return url;
  }
}

function SpeciesGalleryPicker({ value, credits, metadata, photos, taxaId, supabase, isLoading, hasMore, dataScope, hasHkPhotos, hasInatId, onLoadMore, onScopeChange, onChange, language }: SpeciesGalleryPickerProps) {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [communityCredits, setCommunityCredits] = useState<Record<string, string>>({});
  const [communityMetadata, setCommunityMetadata] = useState<Record<string, InatGalleryPhoto>>({});
  const [isLoadingCommunityPhotos, setIsLoadingCommunityPhotos] = useState(true);
  const [communityPhotoRefresh, setCommunityPhotoRefresh] = useState(0);
  const [uploadAuthor, setUploadAuthor] = useState('');
  const [uploadLicense, setUploadLicense] = useState('CC BY');
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [uploadMessage, setUploadMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const uploadInputRef = React.useRef<HTMLInputElement>(null);
  const [isLicenseDropdownOpen, setIsLicenseDropdownOpen] = useState(false);
  const licenseDropdownRef = React.useRef<HTMLDivElement>(null);
  const licenseTriggerRef = React.useRef<HTMLButtonElement>(null);
  const licenseOptionRefs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const licenseOptionsId = React.useId();

  const getPhotoUrls = (photo: InatGalleryPhoto) => [photo.large_url, photo.medium_url, photo.original_url, photo.url];
  const isPhotoSelected = (photo: InatGalleryPhoto) => {
    const photoKeys = new Set(getPhotoUrls(photo).map(getGalleryPhotoKey));
    return value.some(url => photoKeys.has(getGalleryPhotoKey(url)));
  };
  const getPhoto = (url: string) => photos.find(photo =>
    getPhotoUrls(photo).some(photoUrl => getGalleryPhotoKey(photoUrl) === getGalleryPhotoKey(url))
  );

  useEffect(() => {
    if (!isLicenseDropdownOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!licenseDropdownRef.current?.contains(event.target as Node)) setIsLicenseDropdownOpen(false);
    };
    const handleDropdownKeys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsLicenseDropdownOpen(false);
        licenseTriggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', handleDropdownKeys);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', handleDropdownKeys);
    };
  }, [isLicenseDropdownOpen]);

  useEffect(() => {
    let isActive = true;

    async function loadCommunityCredits() {
      if (!taxaId) {
        setIsLoadingCommunityPhotos(false);
        return;
      }

      const { data, error } = await supabase
        .from('species_community_photos')
        .select('id, image_url, author_name, license, created_at, user_id')
        .eq('taxa_id', taxaId)
        .eq('media_type', 'photo');

      if (!isActive) return;
      if (error || !data) {
        setIsLoadingCommunityPhotos(false);
        return;
      }

      const nextCredits: Record<string, string> = {};
      const nextMetadata: Record<string, InatGalleryPhoto> = {};
      data.forEach((photo: { id: string; image_url: string; author_name: string; license: string; created_at: string; user_id: string }) => {
        const attribution = `© ${photo.author_name} (${photo.license})`;
        const imageUrl = photo.image_url.includes('res.cloudinary.com')
          ? photo.image_url.replace('/upload/', '/upload/f_auto,q_auto/')
          : photo.image_url;
        nextCredits[getGalleryPhotoKey(photo.image_url)] = attribution;
        nextCredits[getGalleryPhotoKey(imageUrl)] = attribution;
        const communityPhoto: InatGalleryPhoto = {
          id: photo.id,
          url: imageUrl,
          small_url: imageUrl.includes('res.cloudinary.com') ? imageUrl.replace('/upload/f_auto,q_auto/', '/upload/f_auto,q_auto,w_400,c_limit/') : imageUrl,
          medium_url: imageUrl.includes('res.cloudinary.com') ? imageUrl.replace('/upload/f_auto,q_auto/', '/upload/f_auto,q_auto,w_800,c_limit/') : imageUrl,
          large_url: imageUrl,
          original_url: imageUrl,
          attribution,
          licenseCode: photo.license,
          nativePageUrl: null,
          observationUrl: null,
          observedOn: photo.created_at,
          isCommunityPhoto: true,
          uploaderUserId: photo.user_id
        };
        nextMetadata[getGalleryPhotoKey(photo.image_url)] = communityPhoto;
        nextMetadata[getGalleryPhotoKey(imageUrl)] = communityPhoto;
      });
      setCommunityCredits(nextCredits);
      setCommunityMetadata(nextMetadata);
      setIsLoadingCommunityPhotos(false);
    }

    setIsLoadingCommunityPhotos(true);
    loadCommunityCredits();
    return () => {
      isActive = false;
    };
  }, [taxaId, supabase, communityPhotoRefresh]);

  const togglePhoto = (photo: InatGalleryPhoto) => {
    const photoKeys = new Set(getPhotoUrls(photo).map(getGalleryPhotoKey));
    const isSelected = value.some(url => photoKeys.has(getGalleryPhotoKey(url)));
    if (isSelected) {
      const nextValue = value.filter(url => !photoKeys.has(getGalleryPhotoKey(url)));
      const nextCredits = Object.fromEntries(Object.entries(credits).filter(([url]) => nextValue.includes(url)));
      const nextMetadata = Object.fromEntries(Object.entries(metadata).filter(([url]) => nextValue.includes(url)));
      onChange(nextValue, nextCredits, nextMetadata);
      return;
    }
    if (value.length >= 10) return;
    const url = photo.large_url || photo.original_url || photo.url;
    if (url && !value.includes(url)) {
      onChange([...value, url], { ...credits, [url]: photo.attribution }, { ...metadata, [url]: photo });
    }
  };

  const handleDrop = (targetIndex: number) => {
    if (draggedIndex === null || draggedIndex === targetIndex) return;
    const nextValue = [...value];
    const [draggedImage] = nextValue.splice(draggedIndex, 1);
    nextValue.splice(targetIndex, 0, draggedImage);
    onChange(nextValue, credits, metadata);
  };

  const movePhoto = (index: number, offset: number) => {
    const nextIndex = index + offset;
    if (nextIndex < 0 || nextIndex >= value.length) return;
    const nextValue = [...value];
    [nextValue[index], nextValue[nextIndex]] = [nextValue[nextIndex], nextValue[index]];
    onChange(nextValue, credits, metadata);
  };

  const selectedPhotos: InatGalleryPhoto[] = value.map((url, index) => {
    const key = getGalleryPhotoKey(url);
    const photo = getPhoto(url);
    const savedPhoto = metadata[url] || communityMetadata[key];
    const attribution = photo?.attribution || savedPhoto?.attribution || credits[url] || communityCredits[key] || '';
    const fallbackPhoto = savedPhoto || {
      id: `selected-${index}-${getGalleryPhotoKey(url)}`,
      url,
      small_url: getSpeciesImageVariantUrl(url, 'small'),
      medium_url: getSpeciesImageVariantUrl(url, 'medium'),
      large_url: url,
      original_url: url,
      attribution,
      licenseCode: null,
      nativePageUrl: null,
      observationUrl: null,
      observedOn: null
    };
    return photo ? {
      ...fallbackPhoto,
      ...photo,
      attribution,
      observedOn: photo.observedOn || fallbackPhoto.observedOn,
      observationUrl: photo.observationUrl || fallbackPhoto.observationUrl,
      nativePageUrl: photo.nativePageUrl || fallbackPhoto.nativePageUrl
    } : { ...fallbackPhoto, attribution };
  });
  const availablePhotos = [
    ...selectedPhotos.filter(photo => !photo.isCommunityPhoto),
    ...photos.filter(photo => !photo.isCommunityPhoto && !selectedPhotos.some(selectedPhoto =>
      getPhotoUrls(selectedPhoto).some(url => getPhotoUrls(photo).some(photoUrl => getGalleryPhotoKey(url) === getGalleryPhotoKey(photoUrl)))
    ))
  ];
  const communityPhotos = [...new Map(Object.values(communityMetadata).map(photo => [photo.id, photo])).values()];

  const handleCommunityPhotoUpload = async (file: File) => {
    const isZh = language === 'zh';
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type)) {
      setUploadMessage({ type: 'error', text: isZh ? '僅支援 JPG、PNG、WEBP、AVIF 格式。' : 'Only JPG, PNG, WEBP, and AVIF formats are supported.' });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadMessage({ type: 'error', text: isZh ? '檔案大小不能超過 10MB。' : 'Image size must not exceed 10MB.' });
      return;
    }
    if (!uploadAuthor.trim()) {
      setUploadMessage({ type: 'error', text: isZh ? '請先填寫圖片作者。' : 'Enter the image author before uploading.' });
      return;
    }

    const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;
    if (!cloudName || !uploadPreset) {
      setUploadMessage({ type: 'error', text: isZh ? '缺少 Cloudinary 上傳設定。' : 'Cloudinary upload configuration is missing.' });
      return;
    }

    setIsUploadingPhoto(true);
    setUploadMessage(null);
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error(isZh ? '請先登入再上傳圖片。' : 'Sign in before uploading an image.');

      const safeTaxaId = taxaId.replace(/[^a-zA-Z0-9_-]+/g, '_');
      const safeAuthor = uploadAuthor.trim().replace(/[^a-zA-Z0-9_-]+/g, '_');
      const formData = new FormData();
      formData.append('file', file);
      formData.append('upload_preset', uploadPreset);
      formData.append('public_id', `${safeTaxaId}_${safeAuthor}_${Date.now()}`);

      const cloudResponse = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
        method: 'POST',
        body: formData
      });
      const cloudData = await cloudResponse.json();
      if (!cloudResponse.ok || !cloudData.secure_url || !cloudData.public_id) {
        throw new Error(cloudData.error?.message || (isZh ? 'Cloudinary 上傳失敗。' : 'Cloudinary upload failed.'));
      }

      const { error } = await supabase
        .from('species_community_photos')
        .insert({
          taxa_id: taxaId,
          image_url: cloudData.secure_url,
          author_name: uploadAuthor.trim(),
          license: uploadLicense,
          media_type: 'photo',
          user_id: user.id,
          cloudinary_public_id: cloudData.public_id
        });
      if (error) throw error;

      setUploadMessage({ type: 'success', text: isZh ? '照片已加入使用者上傳。' : 'Photo added to user uploads.' });
      setCommunityPhotoRefresh(refresh => refresh + 1);
    } catch (error) {
      const message = error instanceof Error ? error.message : (isZh ? '圖片上傳失敗。' : 'Image upload failed.');
      setUploadMessage({ type: 'error', text: message });
    } finally {
      setIsUploadingPhoto(false);
      if (uploadInputRef.current) uploadInputRef.current.value = '';
    }
  };

  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-slate-100 bg-slate-50/40 p-4">
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            {language === 'zh' ? '已選圖片' : 'Selected images'} ({value.length}/10)
          </span>
          <span className="text-[10px] font-semibold text-emerald-700">
            {language === 'zh' ? '第一張會作為封面' : 'First image is the profile picture'}
          </span>
        </div>
        {value.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white/60 py-6 text-center text-xs font-semibold text-slate-400">
            {language === 'zh' ? '尚未選擇圖片' : 'No images selected'}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {value.map((url, index) => {
              const photo = getPhoto(url) || metadata[url] || communityMetadata[getGalleryPhotoKey(url)];
              const credit = photo?.attribution || credits[url] || communityCredits[getGalleryPhotoKey(url)];
              return (
                <div
                  key={`${url}-${index}`}
                  draggable
                  onDragStart={(event) => {
                    setDraggedIndex(index);
                    event.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    handleDrop(index);
                    setDraggedIndex(null);
                  }}
                  onDragEnd={() => setDraggedIndex(null)}
                  className={`overflow-hidden rounded-xl border border-emerald-100 bg-white shadow-sm ${draggedIndex === index ? 'opacity-40' : ''} cursor-grab active:cursor-grabbing`}
                >
                  <div className="relative aspect-square bg-slate-100">
                    <Image src={photo?.small_url || url} alt="" fill unoptimized draggable={false} className="object-cover" sizes="160px" />
                    {index === 0 && (
                      <span className="absolute left-1.5 top-1.5 rounded-md bg-emerald-700 px-1.5 py-1 text-[9px] font-black text-white">
                        {language === 'zh' ? '封面' : 'COVER'}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1 border-t border-slate-100 px-2 py-1.5 text-[9px] leading-snug">
                    <div className="flex gap-1">
                      <span className="shrink-0 font-bold text-slate-400">Credit</span>
                      <span className="min-w-0 truncate text-slate-600" title={photo?.attribution || ''}>
                        {credit || (language === 'zh' ? '未提供' : 'Not provided')}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-1 p-1.5">
                    <span className="flex min-w-0 items-center gap-1 truncate text-[10px] font-bold text-slate-500">
                      <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      {index + 1}
                    </span>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button type="button" onClick={() => movePhoto(index, -1)} disabled={index === 0} title={language === 'zh' ? '向前' : 'Move earlier'} className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30">
                        <ChevronDown className="h-3.5 w-3.5 rotate-180" />
                      </button>
                      <button type="button" onClick={() => movePhoto(index, 1)} disabled={index === value.length - 1} title={language === 'zh' ? '向後' : 'Move later'} className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30">
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => {
                        const nextValue = value.filter((_, selectedIndex) => selectedIndex !== index);
                        const nextCredits = Object.fromEntries(Object.entries(credits).filter(([creditUrl]) => nextValue.includes(creditUrl)));
                        const nextMetadata = Object.fromEntries(Object.entries(metadata).filter(([metadataUrl]) => nextValue.includes(metadataUrl)));
                        onChange(nextValue, nextCredits, nextMetadata);
                      }} title={language === 'zh' ? '移除' : 'Remove'} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-500">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <section className="rounded-xl border border-slate-200 bg-white/70 p-3">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-emerald-50 p-2 text-emerald-700"><ImageIcon className="h-4 w-4" /></span>
            <div>
              <h3 className="text-sm font-black text-slate-800">
                {language === 'zh' ? '從 iNaturalist 物種照片中選擇' : 'Select from iNaturalist species photos'}
              </h3>
              <p className="text-[10px] text-slate-500">
                {language === 'zh' ? '點選照片即可加入或移出物種圖庫' : 'Select photos to add or remove them from the species gallery'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
            {value.length >= 10 && <span className="text-[10px] font-bold text-amber-600">{language === 'zh' ? '已達上限' : 'Limit reached'}</span>}
            {hasInatId && (
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="group" aria-label={language === 'zh' ? '照片範圍' : 'Photo scope'}>
                <button
                  type="button"
                  onClick={() => onScopeChange('hongkong')}
                  disabled={isLoading || (!hasHkPhotos && dataScope === 'global')}
                  aria-pressed={dataScope === 'hongkong'}
                  className={`rounded-md px-2.5 py-1 text-[10px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${dataScope === 'hongkong' ? 'bg-emerald-600 text-white' : 'text-slate-500 hover:bg-slate-50'}`}
                >
                  {language === 'zh' ? '本地' : 'Local'}
                </button>
                <button
                  type="button"
                  onClick={() => onScopeChange('global')}
                  disabled={isLoading || dataScope === 'global'}
                  aria-pressed={dataScope === 'global'}
                  className={`rounded-md px-2.5 py-1 text-[10px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${dataScope === 'global' ? 'bg-blue-600 text-white' : 'text-slate-500 hover:bg-slate-50'}`}
                >
                  {language === 'zh' ? '全球' : 'Global'}
                </button>
              </div>
            )}
          </div>
        </div>
        {availablePhotos.length === 0 && !isLoading ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white/60 py-6 text-center text-xs font-semibold text-slate-400">
            {language === 'zh' ? '目前沒有可選照片' : 'No photos available'}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {availablePhotos.map(photo => {
              const selected = isPhotoSelected(photo);
              return (
                <button key={photo.id} type="button" onClick={() => togglePhoto(photo)} disabled={!selected && value.length >= 10} title={selected ? (language === 'zh' ? '點擊移除' : 'Click to remove') : (language === 'zh' ? '加入圖庫' : 'Add to gallery')} className={`relative aspect-square overflow-hidden rounded-xl bg-slate-100 ring-offset-2 transition hover:ring-2 hover:ring-emerald-500 disabled:cursor-not-allowed ${!selected && value.length >= 10 ? 'opacity-45' : ''}`}>
                  <Image src={photo.small_url || photo.url} alt="" fill unoptimized className="object-cover" sizes="120px" />
                  {selected && <span className="absolute inset-0 flex items-center justify-center bg-slate-900/30"><Check className="h-6 w-6 text-white" /></span>}
                  {!selected && <span className="absolute bottom-1 right-1 rounded-md bg-white/90 p-1 text-emerald-700"><Plus className="h-3.5 w-3.5" /></span>}
                </button>
              );
            })}
          </div>
        )}
        {(hasMore || isLoading) && (
          <button type="button" onClick={onLoadMore} disabled={isLoading} className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50">
            {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {isLoading ? (language === 'zh' ? '載入中...' : 'Loading...') : (language === 'zh' ? '載入更多照片' : 'Load more photos')}
          </button>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white/70 p-3">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-blue-50 p-2 text-blue-700"><Upload className="h-4 w-4" /></span>
            <div>
              <h3 className="text-sm font-black text-slate-800">{language === 'zh' ? '使用者上傳' : 'User uploads'}</h3>
              <p className="text-[10px] text-slate-500">
                {language === 'zh' ? '上傳照片或從社群照片中選擇' : 'Upload a photo or select one shared by the community'}
              </p>
            </div>
          </div>
          <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-500">{communityPhotos.length}</span>
        </div>
        <div className="mb-3 flex flex-col items-stretch gap-2 sm:flex-row sm:items-end">
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-[10px] font-bold text-slate-500">{language === 'zh' ? '圖片作者' : 'Image author'}</span>
            <input
              value={uploadAuthor}
              disabled={isUploadingPhoto}
              onChange={(event) => setUploadAuthor(event.target.value)}
              placeholder={language === 'zh' ? '輸入作者名稱' : 'Author name'}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 outline-none focus:border-emerald-500 disabled:bg-slate-100"
            />
          </label>
          <label className="sm:w-36">
            <span className="mb-1 block text-[10px] font-bold text-slate-500">{language === 'zh' ? '圖片授權' : 'Image license'}</span>
            <div ref={licenseDropdownRef} className="relative">
              <button
                ref={licenseTriggerRef}
                type="button"
                role="combobox"
                aria-label={language === 'zh' ? '圖片授權' : 'Image license'}
                aria-haspopup="listbox"
                aria-expanded={isLicenseDropdownOpen}
                aria-controls={licenseOptionsId}
                disabled={isUploadingPhoto}
                onClick={() => setIsLicenseDropdownOpen(open => !open)}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                  event.preventDefault();
                  setIsLicenseDropdownOpen(true);
                  const selectedIndex = COMMUNITY_PHOTO_LICENSES.indexOf(uploadLicense);
                  requestAnimationFrame(() => licenseOptionRefs.current[selectedIndex]?.focus());
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 outline-none hover:border-emerald-400 focus:border-emerald-500 disabled:bg-slate-100"
              >
                {uploadLicense}<ChevronDown className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform ${isLicenseDropdownOpen ? 'rotate-180' : ''}`} />
              </button>
              {isLicenseDropdownOpen && (
                <div id={licenseOptionsId} role="listbox" aria-label={language === 'zh' ? '圖片授權選項' : 'Image license options'} className="absolute right-0 top-full z-50 mt-1 max-h-56 min-w-full overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-xl">
                  {COMMUNITY_PHOTO_LICENSES.map((license, index) => (
                    <button
                      key={license}
                      ref={(element) => { licenseOptionRefs.current[index] = element; }}
                      type="button"
                      role="option"
                      aria-selected={uploadLicense === license}
                      onClick={() => {
                        setUploadLicense(license);
                        setIsLicenseDropdownOpen(false);
                        licenseTriggerRef.current?.focus();
                      }}
                      onKeyDown={(event) => {
                        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                        event.preventDefault();
                        const nextIndex = event.key === 'ArrowDown'
                          ? (index + 1) % COMMUNITY_PHOTO_LICENSES.length
                          : (index - 1 + COMMUNITY_PHOTO_LICENSES.length) % COMMUNITY_PHOTO_LICENSES.length;
                        licenseOptionRefs.current[nextIndex]?.focus();
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-emerald-50 focus:bg-emerald-50 focus:outline-none"
                    >
                      {license}{uploadLicense === license && <Check className="h-3.5 w-3.5 text-emerald-700" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </label>
          <input
            ref={uploadInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            className="hidden"
            disabled={isUploadingPhoto}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) void handleCommunityPhotoUpload(file);
            }}
          />
          <button
            type="button"
            disabled={isUploadingPhoto || !uploadAuthor.trim()}
            onClick={() => uploadInputRef.current?.click()}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isUploadingPhoto ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            {isUploadingPhoto ? (language === 'zh' ? '上傳中…' : 'Uploading…') : (language === 'zh' ? '上傳圖片' : 'Upload photo')}
          </button>
        </div>
        {uploadMessage && <p role={uploadMessage.type === 'error' ? 'alert' : 'status'} className={`mb-2 text-xs ${uploadMessage.type === 'error' ? 'text-rose-600' : 'text-emerald-700'}`}>{uploadMessage.text}</p>}
        {isLoadingCommunityPhotos ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 bg-white/60 py-5 text-xs font-semibold text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {language === 'zh' ? '載入使用者上傳照片…' : 'Loading user uploads...'}
          </div>
        ) : communityPhotos.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white/60 py-5 text-center text-xs font-semibold text-slate-400">
            {language === 'zh' ? '目前沒有使用者上傳的照片' : 'No user-uploaded photos available'}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {communityPhotos.map(photo => {
              const selected = isPhotoSelected(photo);
              return (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => togglePhoto(photo)}
                  disabled={!selected && value.length >= 10}
                  title={`${selected ? (language === 'zh' ? '點擊移除' : 'Click to remove') : (language === 'zh' ? '加入圖庫' : 'Add to gallery')}: ${photo.attribution}`}
                  className={`relative aspect-square overflow-hidden rounded-xl bg-slate-100 ring-offset-2 transition hover:ring-2 hover:ring-emerald-500 disabled:cursor-not-allowed ${!selected && value.length >= 10 ? 'opacity-45' : ''}`}
                >
                  <Image src={photo.small_url || photo.url} alt={photo.attribution} fill unoptimized className="object-cover" sizes="120px" />
                  {selected && <span className="absolute inset-0 flex items-center justify-center bg-slate-900/30"><Check className="h-6 w-6 text-white" /></span>}
                  {!selected && <span className="absolute bottom-1 right-1 rounded-md bg-white/90 p-1 text-emerald-700"><Plus className="h-3.5 w-3.5" /></span>}
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

interface SimilarSpeciesPickerProps {
  value: string;
  onChange: (value: string) => void;
  table: string;
  supabase: ReturnType<typeof createClient>;
  language: string;
}

function SimilarSpeciesPicker({ value, onChange, table, supabase, language }: SimilarSpeciesPickerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SpeciesLookup[]>([]);
  const [selectedDetails, setSelectedDetails] = useState<SpeciesLookup[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  // 監聽點擊外部關閉下拉選單
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // 解析並加載已選物種詳情
  useEffect(() => {
    async function loadSelectedDetails() {
      const ids = value.split(',').map(id => id.trim()).filter(Boolean);
      if (ids.length === 0) {
        setSelectedDetails([]);
        return;
      }
      const targetTable = table === 'plant_species'
        ? 'plant_species'
        : table === 'fungi_species'
          ? 'fungi_species'
          : table === 'algae_species'
            ? 'algae_species'
            : 'species';
      const { data, error } = await supabase
        .from(targetTable)
        .select('taxa_id, scientific_name, common_name_chi, common_name_eng')
        .in('taxa_id', ids);
      
      if (!error && data) {
        // 保留原 ids 的順序
        const sorted = ids.map(id => data.find((item: SpeciesLookup) => item.taxa_id === id)).filter((item): item is SpeciesLookup => Boolean(item));
        setSelectedDetails(sorted);
      }
    }
    loadSelectedDetails();
  }, [value, table, supabase]);

  // 搜尋處理
  useEffect(() => {
    if (!searchQuery.trim()) {
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      const targetTable = table === 'plant_species'
        ? 'plant_species'
        : table === 'fungi_species'
          ? 'fungi_species'
          : table === 'algae_species'
            ? 'algae_species'
            : 'species';
      const ids = value.split(',').map(id => id.trim()).filter(Boolean);

      const { data, error } = await supabase
        .from(targetTable)
        .select('taxa_id, scientific_name, common_name_chi, common_name_eng')
        .or(`scientific_name.ilike.%${searchQuery}%,common_name_chi.ilike.%${searchQuery}%,common_name_eng.ilike.%${searchQuery}%`)
        .limit(8);

      if (!error && data) {
        // 過濾已選中的項目
        const filtered = data.filter((item: SpeciesLookup) => !ids.includes(item.taxa_id));
        setSearchResults(filtered);
      }
      setIsSearching(false);
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery, value, table, supabase]);

  const visibleSearchResults = searchQuery.trim() ? searchResults : [];

  // 新增選擇
  const handleSelect = (item: SpeciesLookup) => {
    const ids = value.split(',').map(id => id.trim()).filter(Boolean);
    if (!ids.includes(item.taxa_id)) {
      const newIds = [...ids, item.taxa_id];
      onChange(newIds.join(', '));
    }
    setSearchQuery('');
    setShowDropdown(false);
  };

  // 移除選擇
  const handleRemove = (taxaId: string) => {
    const ids = value.split(',').map(id => id.trim()).filter(Boolean);
    const newIds = ids.filter(id => id !== taxaId);
    onChange(newIds.join(', '));
  };

  return (
    <div ref={containerRef} className="relative flex flex-col gap-3 w-full bg-slate-50/30 border border-slate-100/80 rounded-2xl p-4">
      {/* 搜尋框 */}
      <div className="relative">
        <div className="flex items-center bg-white border border-slate-200 focus-within:border-emerald-500 focus-within:ring-1 focus-within:ring-emerald-500/20 rounded-xl px-3 py-2 transition-all shadow-sm">
          <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
          <input
            type="text"
            placeholder={language === 'zh' ? '搜尋物種中文名稱、英文名稱或學名...' : 'Search common name or scientific name...'}
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setShowDropdown(true);
            }}
            onFocus={() => setShowDropdown(true)}
            className="w-full bg-transparent border-none outline-none text-xs font-semibold text-slate-700 placeholder:text-slate-400"
          />
          {searchQuery && (
            <button
              onClick={() => {
                setSearchQuery('');
                setSearchResults([]);
              }}
              className="text-slate-400 hover:text-slate-600 transition-colors p-0.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* 搜尋下拉結果 */}
        <AnimatePresence>
          {showDropdown && (searchQuery.trim() !== '') && (
            <motion.div
              initial={{ opacity: 0, y: -5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -5 }}
              className="absolute z-50 left-0 right-0 mt-1 bg-white/95 backdrop-blur-md border border-slate-100 rounded-xl shadow-xl max-h-60 overflow-y-auto custom-scrollbar"
            >
              {isSearching ? (
                <div className="p-3 text-center text-xs text-slate-400 font-bold flex items-center justify-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                  <span>{language === 'zh' ? '搜尋中...' : 'Searching...'}</span>
                </div>
              ) : visibleSearchResults.length === 0 ? (
                <div className="p-3 text-center text-xs text-slate-400 font-bold">
                  {language === 'zh' ? '未找到符合的物種' : 'No matching species found'}
                </div>
              ) : (
                visibleSearchResults.map((item) => {
                  const chiName = item.common_name_chi;
                  const engName = item.common_name_eng;
                  const showName = chiName && engName ? `${chiName} (${engName})` : (chiName || engName || '');
                  return (
                    <button
                      key={item.taxa_id}
                      onClick={() => handleSelect(item)}
                      className="w-full text-left px-4 py-2.5 hover:bg-emerald-50/50 flex flex-col transition-colors border-b border-slate-50 last:border-0 cursor-pointer"
                    >
                      <span className="text-xs font-bold text-slate-700">
                        {showName}
                        <span className="text-[10px] font-medium text-slate-400 ml-2">({item.taxa_id})</span>
                      </span>
                      <span className="text-[10px] text-slate-400 font-serif italic">{item.scientific_name}</span>
                    </button>
                  );
                })
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 已選物種列表 */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
          {language === 'zh' ? '已選擇的相似物種' : 'Selected Similar Species'} ({selectedDetails.length})
        </span>
        {selectedDetails.length === 0 ? (
          <div className="text-center py-4 border border-dashed border-slate-200 rounded-xl text-slate-400 text-xs font-bold bg-white/20">
            {language === 'zh' ? '尚未選擇任何相似物種' : 'No similar species selected yet'}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {selectedDetails.map((item) => {
              const chiName = item.common_name_chi;
              const engName = item.common_name_eng;
              const displayName = language === 'zh' ? (chiName || engName) : (engName || chiName);
              return (
                <motion.div
                  key={item.taxa_id}
                  layout
                  className="flex items-center gap-2 pl-3 pr-2 py-1.5 bg-white border border-slate-100 rounded-xl shadow-sm hover:border-emerald-200 transition-colors"
                >
                  <div className="flex flex-col min-w-0">
                    <span className="text-xs font-bold text-slate-700 truncate leading-snug">
                      {displayName}
                    </span>
                    <span className="text-[9px] font-serif italic text-slate-400 leading-none mt-0.5">{item.scientific_name}</span>
                  </div>
                  <button
                    onClick={() => handleRemove(item.taxa_id)}
                    className="p-1 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-all cursor-pointer hover:scale-105"
                    title={language === 'zh' ? '移除' : 'Remove'}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

interface CustomSelectProps {
  value: string;
  onChange: (val: string) => void;
  options: string[];
  isFieldDirty: boolean;
  language: string;
}

function CustomSelect({ value, onChange, options, isFieldDirty, language }: CustomSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectedLabel = value
    ? value
    : (language === 'zh' ? '-- 空白 / 未設定 --' : '-- Blank / Not set --');

  return (
    <div ref={containerRef} className="relative w-full">
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl text-xs font-semibold transition-all duration-200 outline-none border cursor-pointer ${
          isFieldDirty
            ? 'border-emerald-400 font-bold bg-white text-emerald-950 shadow-xs ring-1 ring-emerald-500/20'
            : 'bg-slate-50/50 hover:bg-slate-50 border-slate-100 hover:border-slate-200 text-slate-700'
        } ${isOpen ? 'ring-2 ring-emerald-500/20 border-emerald-500 bg-white' : ''}`}
      >
        <span className={!value ? 'text-slate-400 font-normal italic' : ''}>
          {selectedLabel}
        </span>
        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180 text-emerald-600' : ''}`} />
      </button>

      {/* Custom Dropdown Menu */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 4, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="absolute z-50 left-0 right-0 bg-white/95 backdrop-blur-xl border border-slate-200/90 shadow-2xl rounded-2xl p-1.5 flex flex-col gap-0.5 max-h-56 overflow-y-auto custom-scrollbar"
          >
            {/* Blank Option */}
            <button
              type="button"
              onClick={() => {
                onChange('');
                setIsOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                !value
                  ? 'bg-emerald-50 text-emerald-800 font-bold'
                  : 'text-slate-400 hover:bg-slate-50 hover:text-slate-600'
              }`}
            >
              <span className="italic">{language === 'zh' ? '-- 空白 / 未設定 --' : '-- Blank / Not set --'}</span>
              {!value && <Check className="w-3.5 h-3.5 text-emerald-600" />}
            </button>

            {/* Value Options */}
            {options.map((opt) => {
              const isSelected = value === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    onChange(opt);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-50 text-emerald-900 shadow-2xs'
                      : 'text-slate-700 hover:bg-slate-50 hover:text-emerald-700'
                  }`}
                >
                  <span>{opt}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface CustomMultiSelectProps {
  selectedValues: string[];
  onChange: (nextValues: string[]) => void;
  options: { value: string; label: string }[];
  separator: string;
  isFieldDirty: boolean;
  language: string;
}

function CustomMultiSelect({
  selectedValues,
  onChange,
  options,
  separator,
  isFieldDirty,
  language,
}: CustomMultiSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const displayLabels = selectedValues.map((val) => {
    const matched = options.find((opt) => opt.value === val);
    return matched ? matched.label : val;
  });

  const selectedLabel = displayLabels.length > 0
    ? displayLabels.join(separator)
    : (language === 'zh' ? '-- 空白 / 未設定 --' : '-- Blank / Not set --');

  const toggleOption = (optionValue: string) => {
    const exists = selectedValues.includes(optionValue);
    const nextValues = exists
      ? selectedValues.filter((item) => item !== optionValue)
      : [...selectedValues, optionValue];
    onChange(nextValues);
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all duration-200 outline-none border cursor-pointer ${
          isFieldDirty
            ? 'border-emerald-400 font-bold bg-white text-emerald-950 shadow-xs ring-1 ring-emerald-500/20'
            : 'bg-slate-50/50 hover:bg-slate-50 border-slate-100 hover:border-slate-200 text-slate-700'
        } ${isOpen ? 'ring-2 ring-emerald-500/20 border-emerald-500 bg-white' : ''}`}
      >
        <span className={`truncate text-left ${selectedValues.length === 0 ? 'text-slate-400 font-normal italic' : ''}`}>
          {selectedLabel}
        </span>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180 text-emerald-600' : ''}`} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 4, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="absolute z-50 left-0 right-0 bg-white/95 backdrop-blur-xl border border-slate-200/90 shadow-2xl rounded-2xl p-1.5 flex flex-col gap-0.5 max-h-60 overflow-y-auto custom-scrollbar"
          >
            <button
              type="button"
              onClick={() => {
                onChange([]);
                setIsOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                selectedValues.length === 0
                  ? 'bg-emerald-50 text-emerald-800 font-bold'
                  : 'text-slate-400 hover:bg-slate-50 hover:text-slate-600'
              }`}
            >
              <span className="italic">{language === 'zh' ? '-- 空白 / 未設定 --' : '-- Blank / Not set --'}</span>
              {selectedValues.length === 0 && <Check className="w-3.5 h-3.5 text-emerald-600" />}
            </button>

            {options.map((opt) => {
              const isSelected = selectedValues.includes(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => toggleOption(opt.value)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-50 text-emerald-900 shadow-2xs'
                      : 'text-slate-700 hover:bg-slate-50 hover:text-emerald-700'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                    isSelected
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-300 bg-white'
                  }`}>
                    {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

type SourceType = 'journal' | 'book' | 'web';

interface ReferencePickerProps {
  value: string;
  onChange: (value: string) => void;
  supabase: ReturnType<typeof createClient>;
  language: string;
}

function ReferencePicker({ value, onChange, supabase, language }: ReferencePickerProps) {
  const [allReferences, setAllReferences] = useState<ReferenceRow[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  // 新增參考文獻 Modal 狀態
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formCode, setFormCode] = useState('');
  const [formZh, setFormZh] = useState('');
  const [formEn, setFormEn] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // APA Helper 狀態
  const [showHelper, setShowHelper] = useState(false);
  const [helperType, setHelperType] = useState<SourceType>('web');
  const [helperAuthor, setHelperAuthor] = useState('');
  const [helperYear, setHelperYear] = useState('');
  const [helperTitle, setHelperTitle] = useState('');
  const [helperSource, setHelperSource] = useState('');
  const [helperVolIssue, setHelperVolIssue] = useState('');
  const [helperPages, setHelperPages] = useState('');
  const [helperUrl, setHelperUrl] = useState('');
  const [helperPreview, setHelperPreview] = useState('');

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const loadAllReferences = useCallback(async () => {
    setIsSearching(true);
    try {
      const { data: refData, error: refError } = await supabase
        .from('references')
        .select('*')
        .order('code', { ascending: true });
        
      if (refError) throw refError;

      if (!refData || refData.length === 0) {
        setAllReferences([]);
        return;
      }

      // 收集 user ids
      const userIds = Array.from(
        new Set(
          refData
            .flatMap((r: ReferenceRow) => [r.created_by, r.updated_by])
            .filter(Boolean)
        )
      );

      let profileMap: Record<string, string> = {};
      if (userIds.length > 0) {
        const { data: profileData } = await supabase
          .from('profiles')
          .select('id, username')
          .in('id', userIds);

        if (profileData) {
          profileMap = profileData.reduce((acc: Record<string, string>, p: { id: string; username: string | null }) => {
            if (p.id) acc[p.id] = p.username || '';
            return acc;
          }, {} as Record<string, string>);
        }
      }

      const enrichedRefs = refData.map((r: ReferenceRow) => ({
        ...r,
        creator: r.created_by && profileMap[r.created_by] ? { username: profileMap[r.created_by] } : null,
        updater: r.updated_by && profileMap[r.updated_by] ? { username: profileMap[r.updated_by] } : null
      }));

      setAllReferences(enrichedRefs);
    } catch (err) {
      console.error('Error loading references:', err);
    } finally {
      setIsSearching(false);
    }
  }, [supabase]);

  useEffect(() => {
    loadAllReferences();
  }, [loadAllReferences]);

  const selectedRefs = useMemo(() => {
    const codes = value.split(',').map(c => c.trim()).filter(Boolean);
    return codes.map(code => allReferences.find(r => r.code === code)).filter((item): item is ReferenceRow => Boolean(item));
  }, [value, allReferences]);

  const dropdownResults = useMemo(() => {
    const codes = value.split(',').map(c => c.trim()).filter(Boolean);
    
    // 如果沒有輸入任何搜尋字，預設列出所有未選取文獻供直接選擇
    if (!searchQuery.trim()) {
      return allReferences.filter(r => !codes.includes(r.code)).slice(0, 15);
    }
    
    const q = searchQuery.toLowerCase();
    return allReferences.filter(r => 
      !codes.includes(r.code) && 
      (r.code.toLowerCase().includes(q) || 
       r.zh.toLowerCase().includes(q) || 
       r.en.toLowerCase().includes(q))
    ).slice(0, 8);
  }, [searchQuery, allReferences, value]);

  const handleSelect = (code: string) => {
    const codes = value.split(',').map(c => c.trim()).filter(Boolean);
    if (!codes.includes(code)) {
      const newCodes = [...codes, code];
      onChange(newCodes.join(', '));
    }
    setSearchQuery('');
    setShowDropdown(false);
  };

  const handleRemove = (code: string) => {
    const codes = value.split(',').map(c => c.trim()).filter(Boolean);
    const newCodes = codes.filter(c => c !== code);
    onChange(newCodes.join(', '));
  };

  const handleMoveUp = (index: number) => {
    if (index === 0) return;
    const codes = value.split(',').map(c => c.trim()).filter(Boolean);
    const temp = codes[index];
    codes[index] = codes[index - 1];
    codes[index - 1] = temp;
    onChange(codes.join(', '));
  };

  const handleMoveDown = (index: number) => {
    const codes = value.split(',').map(c => c.trim()).filter(Boolean);
    if (index === codes.length - 1) return;
    const temp = codes[index];
    codes[index] = codes[index + 1];
    codes[index + 1] = temp;
    onChange(codes.join(', '));
  };

  // 開啟新增參考文獻 Modal
  const handleOpenAddModal = () => {
    // 自動計算最小未使用的 ref_N 代碼 (包含重用空置代碼)
    const numbers = allReferences
      .map(r => {
        const match = r.code.match(/^ref_(\d+)$/i);
        return match ? parseInt(match[1], 10) : null;
      })
      .filter((n): n is number => n !== null);
      
    let nextNum = 1;
    while (numbers.includes(nextNum)) {
      nextNum++;
    }
    
    setFormCode(`ref_${nextNum}`);
    setFormZh('');
    setFormEn('');
    setFormUrl('');
    setFormError('');
    setShowHelper(false);
    setIsModalOpen(true);
  };

  // 提交新增參考文獻
  const handleCreateReference = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formCode.trim() || !formZh.trim() || !formEn.trim()) {
      setFormError(language === 'zh' ? '請填寫所有必要欄位' : 'Please fill in all required fields');
      return;
    }

    setSubmitting(true);
    setFormError('');

    try {
      const { data: authData } = await supabase.auth.getUser();
      const currentUserId = authData?.user?.id || null;

      const { data, error } = await supabase
        .from('references')
        .insert({
          code: formCode.trim(),
          zh: formZh.trim(),
          en: formEn.trim(),
          url: formUrl.trim() || null,
          created_by: currentUserId,
          updated_by: currentUserId
        })
        .select()
        .single();

      if (error) {
        if (error.code === '23505') {
          throw new Error(language === 'zh' ? '編碼已存在，請使用不同的編碼' : 'Code already exists. Please use a unique code.');
        }
        throw error;
      }
      
      if (data) {
        // 更新本地參考文獻清單
        setAllReferences(prev => [...prev, data].sort((a, b) => a.code.localeCompare(b.code)));
        // 自動選取新增的文獻
        handleSelect(data.code);
      }
      setIsModalOpen(false);
    } catch (err: unknown) {
      console.error('Error saving reference:', err);
      setFormError(err instanceof Error ? err.message : (language === 'zh' ? '儲存失敗，請重試' : 'Failed to save reference. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  // APA 7 格式即時預覽生成邏輯
  useEffect(() => {
    if (!showHelper) return;
    
    const authorStr = helperAuthor.trim() || 'Author';
    const yearStr = helperYear.trim() ? `(${helperYear.trim()})` : '(n.d.)';
    const titleStr = helperTitle.trim() ? `*${helperTitle.trim()}*` : 'Title';
    const sourceStr = helperSource.trim();
    const urlStr = helperUrl.trim();
    
    let preview = '';
    
    if (helperType === 'journal') {
      const volIssueStr = helperVolIssue.trim() ? `, *${helperVolIssue.trim()}*` : '';
      const pagesStr = helperPages.trim() ? `, ${helperPages.trim()}` : '';
      preview = `${authorStr}. ${yearStr}. ${helperTitle.trim() || 'Title'}. ${sourceStr ? `*${sourceStr}*` : 'Journal'}${volIssueStr}${pagesStr}.${urlStr ? ` ${urlStr}` : ''}`;
    } else if (helperType === 'book') {
      preview = `${authorStr}. ${yearStr}. ${titleStr}. ${sourceStr || 'Publisher'}.${urlStr ? ` ${urlStr}` : ''}`;
    } else { // web
      preview = `${authorStr}. ${yearStr}. ${helperTitle.trim() || 'Title'}. ${sourceStr ? `${sourceStr}.` : ''} ${language === 'zh' ? '擷取自' : 'Retrieved from'} ${urlStr || 'URL'}`;
    }
    
    setHelperPreview(preview);
  }, [helperType, helperAuthor, helperYear, helperTitle, helperSource, helperVolIssue, helperPages, helperUrl, showHelper, language]);

  const handleApplyHelper = (lang: 'zh' | 'en') => {
    if (lang === 'zh') {
      setFormZh(helperPreview);
    } else {
      setFormEn(helperPreview);
    }
    setHelperAuthor('');
    setHelperYear('');
    setHelperTitle('');
    setHelperSource('');
    setHelperVolIssue('');
    setHelperPages('');
    setHelperUrl('');
    setShowHelper(false);
  };

  return (
    <div ref={containerRef} className="relative flex flex-col gap-3 w-full bg-slate-50/30 border border-slate-100/80 rounded-2xl p-4">
      {/* 搜尋與新增按鈕區域 */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <div className="flex items-center bg-white border border-slate-200 focus-within:border-emerald-500 focus-within:ring-1 focus-within:ring-emerald-500/20 rounded-xl px-3 py-2 transition-all shadow-sm">
            <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
            <input
              type="text"
              placeholder={language === 'zh' ? '搜尋文獻代碼、內容...' : 'Search reference code, content...'}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowDropdown(true);
              }}
              onFocus={() => setShowDropdown(true)}
              onClick={() => setShowDropdown(true)}
              className="w-full bg-transparent border-none outline-none text-xs font-semibold text-slate-700 placeholder:text-slate-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                }}
                className="text-slate-400 hover:text-slate-600 transition-colors p-0.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <AnimatePresence>
            {showDropdown && (
              <motion.div
                initial={{ opacity: 0, y: -5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                className="absolute z-50 left-0 right-0 mt-1 bg-white/95 backdrop-blur-md border border-slate-100 rounded-xl shadow-xl max-h-60 overflow-y-auto custom-scrollbar"
              >
                {isSearching ? (
                  <div className="p-3 text-center text-xs text-slate-400 font-bold flex items-center justify-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                    <span>{language === 'zh' ? '載入中...' : 'Loading...'}</span>
                  </div>
                ) : dropdownResults.length === 0 ? (
                  <div className="p-3 text-center text-xs text-slate-400 font-bold">
                    {language === 'zh' ? '未找到符合的文獻' : 'No matching references found'}
                  </div>
                ) : (
                  dropdownResults.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => handleSelect(item.code)}
                      className="w-full text-left px-4 py-2.5 hover:bg-emerald-50/50 flex flex-col transition-colors border-b border-slate-50 last:border-0 cursor-pointer"
                    >
                      <span className="text-xs font-bold text-slate-700">
                        [{item.code}]
                      </span>
                      <span className="text-[10px] text-slate-400 truncate mt-0.5">
                        {language === 'zh' ? item.zh : item.en}
                      </span>
                    </button>
                  ))
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* 新增參考文獻按鈕 */}
        <button
          type="button"
          onClick={handleOpenAddModal}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs hover:shadow-md transition-all shrink-0 cursor-pointer"
          title={language === 'zh' ? '新增參考文獻' : 'Add Reference'}
        >
          <Plus className="w-4 h-4" />
          <span>{language === 'zh' ? '新增參考文獻' : 'Add Reference'}</span>
        </button>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
          {language === 'zh' ? '已選擇的參考文獻' : 'Selected References'} ({selectedRefs.length})
        </span>
        {selectedRefs.length === 0 ? (
          <div className="text-center py-4 border border-dashed border-slate-200 rounded-xl text-slate-400 text-xs font-bold bg-white/20">
            {language === 'zh' ? '尚未選擇任何參考文獻' : 'No references selected yet'}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {selectedRefs.map((item, idx) => {
              const text = language === 'zh' ? item.zh : item.en;
              const creatorName = item.creator?.username;
              const updaterName = item.updater?.username;

              return (
                <motion.div
                  key={item.code}
                  layout
                  className="flex items-center justify-between gap-3 p-3 bg-white border border-slate-100 rounded-xl shadow-sm hover:border-emerald-200 transition-colors"
                >
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono font-bold text-emerald-700 bg-emerald-50 border border-emerald-100 rounded px-1.5 py-0.5 w-max">
                        {item.code}
                      </span>
                      {creatorName && (
                        <span className="text-[9px] font-bold text-slate-400 bg-slate-50 border border-slate-100 rounded px-1.5 py-0.2" title={language === 'zh' ? `建立者: ${creatorName}` : `Created by: ${creatorName}`}>
                          @{creatorName}
                        </span>
                      )}
                      {updaterName && updaterName !== creatorName && (
                        <span className="text-[9px] font-bold text-emerald-600 bg-emerald-50/50 border border-emerald-100 rounded px-1.5 py-0.2" title={language === 'zh' ? `最後修改: ${updaterName}` : `Updated by: ${updaterName}`}>
                          ✎ {updaterName}
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-semibold text-slate-600 leading-relaxed mt-1.5">
                      {renderFormattedText(text)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleMoveUp(idx)}
                      disabled={idx === 0}
                      className="p-1 rounded-lg text-slate-450 hover:text-emerald-600 hover:bg-slate-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      title={language === 'zh' ? '上移' : 'Move Up'}
                    >
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveDown(idx)}
                      disabled={idx === selectedRefs.length - 1}
                      className="p-1 rounded-lg text-slate-450 hover:text-emerald-600 hover:bg-slate-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      title={language === 'zh' ? '下移' : 'Move Down'}
                    >
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(item.code)}
                      className="p-1 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-all cursor-pointer hover:scale-105"
                      title={language === 'zh' ? '移除' : 'Remove'}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* 新增參考文獻 Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Overlay */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            
            {/* Modal Body */}
            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 15 }}
              className="relative w-full max-w-4xl bg-white/95 backdrop-blur-2xl border border-slate-100 rounded-[2.5rem] shadow-2xl p-6 md:p-8 flex flex-col md:flex-row gap-6 max-h-[90vh] overflow-hidden z-10"
            >
              {/* 左側：表單編輯區域 */}
              <div className="flex-1 flex flex-col min-h-0 overflow-y-auto custom-scrollbar pr-1">
                <div className="flex items-center gap-2 mb-4 shrink-0">
                  <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <h3 className="text-md font-black text-slate-800">
                    {language === 'zh' ? '新增參考文獻' : 'Add Reference'}
                  </h3>
                </div>

                <form onSubmit={handleCreateReference} className="flex-1 flex flex-col gap-4">
                  {/* Code */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider flex items-center justify-between">
                      <span>{language === 'zh' ? '文獻唯一代碼 (Code)' : 'Unique Code'}</span>
                      <span className="text-[9px] text-slate-300 font-mono">(自動生成 / Auto-generated)</span>
                    </label>
                    <input 
                      type="text"
                      required
                      readOnly
                      value={formCode}
                      className="w-full bg-slate-100 border border-slate-200 text-slate-400 rounded-xl px-4 py-2.5 text-xs font-semibold cursor-not-allowed outline-none select-none"
                    />
                  </div>

                  {/* 中文 */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                        {language === 'zh' ? '中文 APA 7th 格式內容' : 'Chinese APA 7th Content'}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setHelperType('web');
                          setShowHelper(!showHelper);
                        }}
                        className="text-[9px] font-black text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 px-2 py-1 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>APA 產生器</span>
                      </button>
                    </div>
                    <textarea 
                      required
                      rows={3}
                      placeholder={language === 'zh' ? '請輸入符合 APA 第 7 版格式的中文文獻內容...' : 'Enter reference in APA 7th format...'}
                      value={formZh}
                      onChange={(e) => setFormZh(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-100 hover:border-slate-200 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/20 rounded-xl px-4 py-3 text-sm font-semibold text-slate-700 outline-none transition-all custom-scrollbar leading-relaxed"
                    />
                  </div>

                  {/* 英文 */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                      {language === 'zh' ? '英文 APA 7th 格式內容' : 'English APA 7th Content'}
                    </label>
                    <textarea 
                      required
                      rows={3}
                      placeholder={language === 'zh' ? '請輸入符合 APA 第 7 版格式的英文文獻內容...' : 'Enter reference in APA 7th format...'}
                      value={formEn}
                      onChange={(e) => setFormEn(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-100 hover:border-slate-200 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/20 rounded-xl px-4 py-3 text-sm font-semibold text-slate-700 outline-none transition-all custom-scrollbar leading-relaxed"
                    />
                  </div>

                  {/* 超連結 */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                      {language === 'zh' ? '文獻超連結 / Hyperlink (URL)' : 'Hyperlink (URL)'}
                    </label>
                    <input 
                      type="url"
                      placeholder="e.g. https://www.example.com"
                      value={formUrl}
                      onChange={(e) => setFormUrl(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-100 hover:border-slate-200 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/20 rounded-xl px-4 py-2.5 text-xs font-semibold text-slate-700 outline-none transition-all"
                    />
                  </div>

                  {formError && (
                    <div className="p-3 bg-red-50 border border-red-100 text-red-600 rounded-xl text-xs font-bold flex items-start gap-1.5">
                      <Info className="w-4 h-4 shrink-0" />
                      <span>{formError}</span>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex justify-end gap-3 mt-4 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsModalOpen(false)}
                      className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50 transition-all cursor-pointer"
                    >
                      {language === 'zh' ? '取消' : 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold shadow-md hover:bg-emerald-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {submitting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        language === 'zh' ? '儲存並選取' : 'Save & Select'
                      )}
                    </button>
                  </div>
                </form>
              </div>

              {/* 右側：APA 7th Formatter Helper 區域 */}
              <AnimatePresence>
                {showHelper && (
                  <motion.div 
                    initial={{ width: 0, opacity: 0 }}
                    animate={{ width: 340, opacity: 1 }}
                    exit={{ width: 0, opacity: 0 }}
                    className="w-[340px] shrink-0 border-l border-slate-100 pl-6 flex flex-col min-h-0 overflow-y-auto custom-scrollbar justify-between"
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                          {language === 'zh' ? 'APA 產生輔助器' : 'APA Generator Helper'}
                        </span>
                        <button 
                          type="button"
                          onClick={() => setShowHelper(false)}
                          className="p-1 hover:bg-slate-50 rounded-lg text-slate-400 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {/* 類型選擇 */}
                      <div className="flex border border-slate-200 rounded-xl overflow-hidden text-xs font-bold shrink-0">
                        {(['web', 'journal', 'book'] as const).map(type => (
                          <button
                            key={type}
                            type="button"
                            onClick={() => setHelperType(type)}
                            className={`flex-1 py-2 transition-colors cursor-pointer ${helperType === type ? 'bg-emerald-600 text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'}`}
                          >
                            {type === 'web' 
                              ? (language === 'zh' ? '網頁/資料庫' : 'Web/Database') 
                              : type === 'journal' 
                              ? (language === 'zh' ? '期刊' : 'Journal') 
                              : (language === 'zh' ? '圖書' : 'Book')}
                          </button>
                        ))}
                      </div>

                      {/* 產生器欄位 */}
                      <div className="space-y-3.5">
                        <div className="flex flex-col gap-1.5">
                          <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                            {language === 'zh' ? '作者 (Authors)' : 'Authors'}
                          </label>
                          <input 
                            type="text"
                            placeholder={language === 'zh' ? 'e.g. 葉國樑 或 Yip, K. L.' : 'e.g. Yip, K. L. or AFCD'}
                            value={helperAuthor}
                            onChange={(e) => setHelperAuthor(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-100 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/10"
                          />
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                            {language === 'zh' ? '出版年份 (Year)' : 'Year'}
                          </label>
                          <input 
                            type="text"
                            placeholder="e.g. 2010"
                            value={helperYear}
                            onChange={(e) => setHelperYear(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-100 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/10"
                          />
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                            {language === 'zh' ? '標題 (Title)' : 'Title'}
                          </label>
                          <input 
                            type="text"
                            placeholder={language === 'zh' ? 'e.g. 香港蝴蝶圖誌' : 'e.g. Butterflies of HK'}
                            value={helperTitle}
                            onChange={(e) => setHelperTitle(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-100 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/10"
                          />
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                            {helperType === 'journal' 
                              ? (language === 'zh' ? '期刊名稱 (Journal)' : 'Journal Name') 
                              : helperType === 'book' 
                              ? (language === 'zh' ? '出版社 (Publisher)' : 'Publisher') 
                              : (language === 'zh' ? '網站名稱 (Website)' : 'Website Name')}
                          </label>
                          <input 
                            type="text"
                            placeholder={helperType === 'journal' 
                              ? (language === 'zh' ? 'e.g. 香港學報' : 'e.g. Journal of Ecology') 
                              : helperType === 'book' 
                              ? (language === 'zh' ? 'e.g. 郊野公園之友會' : 'e.g. Friends of Country Parks') 
                              : (language === 'zh' ? 'e.g. 漁農自然護理署' : 'e.g. AFCD')}
                            value={helperSource}
                            onChange={(e) => setHelperSource(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-100 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/10"
                          />
                        </div>

                        {helperType === 'journal' && (
                          <div className="grid grid-cols-2 gap-3">
                            <div className="flex flex-col gap-1.5">
                              <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                                {language === 'zh' ? '卷期 (Vol/Issue)' : 'Vol/Issue'}
                              </label>
                              <input 
                                type="text"
                                placeholder="e.g. 1(2)"
                                value={helperVolIssue}
                                onChange={(e) => setHelperVolIssue(e.target.value)}
                                className="w-full bg-slate-50 border border-slate-100 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 outline-none"
                              />
                            </div>
                            <div className="flex flex-col gap-1.5">
                              <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                                {language === 'zh' ? '頁碼 (Pages)' : 'Pages'}
                              </label>
                              <input 
                                type="text"
                                placeholder="e.g. 10-15"
                                value={helperPages}
                                onChange={(e) => setHelperPages(e.target.value)}
                                className="w-full bg-slate-50 border border-slate-100 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 outline-none"
                              />
                            </div>
                          </div>
                        )}

                        <div className="flex flex-col gap-1.5">
                          <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                            {language === 'zh' ? '連結網址 (URL / DOI)' : 'URL / DOI'}
                          </label>
                          <input 
                            type="text"
                            placeholder="e.g. https://..."
                            value={helperUrl}
                            onChange={(e) => setHelperUrl(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-100 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/10"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Preview & Apply */}
                    <div className="mt-4 pt-3.5 border-t border-slate-100 bg-slate-50/50 p-3 rounded-xl space-y-3 shrink-0">
                      <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                        {language === 'zh' ? 'APA 格式即時預覽：' : 'APA Live Preview:'}
                      </span>
                      <p className="text-xs font-bold text-slate-700 bg-white border border-slate-100 p-2.5 rounded-xl leading-relaxed select-all">
                        {helperPreview}
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleApplyHelper('zh')}
                          className="flex-1 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-xl text-xs font-bold border border-emerald-100 transition-colors cursor-pointer"
                        >
                          {language === 'zh' ? '帶入中文' : 'Apply to Zh'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApplyHelper('en')}
                          className="flex-1 py-2 bg-slate-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
                        >
                          {language === 'zh' ? '帶入英文' : 'Apply to En'}
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface FieldConfig {
  key: string;
  labelChi: string;
  labelEng: string;
  type: 'text' | 'number' | 'textarea' | 'select' | 'months';
  readOnly?: boolean;
  options?: string[];
}

interface FieldGroup {
  id: string;
  nameChi: string;
  nameEng: string;
  icon: React.ReactNode;
  fields: FieldConfig[];
}

interface SpeciesDetailEditorProps {
  table: string;
  data: object | null;
  mode?: 'edit' | 'create';
  originalData?: object;
  publishedOriginal?: object;
  onSave: (updatedItem: object, affectedUpdates?: Record<string, string>) => void;
  onCancel: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
  saveButtonLabel?: string;
  hideHeader?: boolean;
  onRegisterSave?: (saveFn: () => void) => void;
  disableDirectDatabaseUpdate?: boolean;
  externalDirty?: boolean;
  allowUnchangedSave?: boolean;
  additionalTab?: {
    id: string;
    nameChi: string;
    nameEng: string;
    icon: React.ReactNode;
    content: React.ReactNode;
    dirty?: boolean;
  };
}

interface SyncLookupMeta {
  originalName: string;
  resolvedName: string;
  nameWasRevised: boolean;
  inatFound: boolean;
  colFound: boolean;
  colRemark: string;
  colDatasetKey?: string;
  colDatasetAlias?: string;
  colDatasetVersion?: string;
  iucnCode: string;
  iucnLabel: string;
  iucnYear?: number | null;
  iucnRemark: string;
  isAves?: boolean;
  ebirdFound?: boolean;
  ebirdSpeciesCode?: string;
  ebirdComName?: string;
  ebirdRemark?: string;
  existingSpecies: {
    taxa_id: string;
    scientific_name: string;
    common_name_chi?: string | null;
  } | null;
}

const VIRTUAL_TAXONOMY_CHI_KEYS = new Set([
  'phylum_chi',
  'class_chi',
  'order_chi',
  'family_chi',
  'genus_chi',
  'informal_group_chi',
  'category_chi',
]);

// 1. 動物 (species) 欄位組配置
const faunaFieldGroups = (): FieldGroup[] => [
  {
    id: 'basic',
    nameChi: '基本資訊',
    nameEng: 'Basic Info',
    icon: <FileText className="w-4 h-4" />,
    fields: [
      { key: 'taxa_id', labelChi: '物種 ID', labelEng: 'Taxa ID', type: 'text', readOnly: true },
      { key: 'inat_id', labelChi: 'iNaturalist ID', labelEng: 'iNaturalist ID', type: 'number' },
      { key: 'col_usage_id', labelChi: 'Catalogue of Life ID', labelEng: 'Catalogue of Life ID', type: 'text' },
      { key: 'ebird_species_code', labelChi: 'eBird Species Code', labelEng: 'eBird Species Code', type: 'text' },
      { key: 'taxa_group', labelChi: '物種分類群', labelEng: 'Taxa Group', type: 'text' },
      { key: 'informal_group_eng', labelChi: '非正式群組 (英)', labelEng: 'Informal Group (Eng)', type: 'text' },
      { key: 'informal_group_chi', labelChi: '非正式群組 (中)', labelEng: 'Informal Group (Chi)', type: 'text', readOnly: true },
      { key: 'common_name_chi', labelChi: '中文名', labelEng: 'Common Name (Chi)', type: 'text' },
      { key: 'common_name_eng', labelChi: '英文名', labelEng: 'Common Name (Eng)', type: 'text' },
      { key: 'scientific_name', labelChi: '學名', labelEng: 'Scientific Name', type: 'text' },
      { key: 'author', labelChi: '命名者', labelEng: 'Author', type: 'text' },
      { key: 'alias_scientific_name', labelChi: '學名別名', labelEng: 'Alias Scientific Name', type: 'text' },
      {key: 'alias_common_name_chi', labelChi: '中文別名', labelEng: 'Alias Common Name (Chi)', type: 'text'},
      {key: 'alias_common_name_eng', labelChi: '英文別名', labelEng: 'Alias Common Name (Eng)', type: 'text'},
    ]
  },
  {
    id: 'taxonomy',
    nameChi: '分類學資訊',
    nameEng: 'Taxonomy',
    icon: <Layers className="w-4 h-4" />,
    fields: [
      {key: 'phylum_eng', labelChi: '門 (英)', labelEng: 'Phylum (Eng)', type: 'text'},
      {key: 'phylum_chi', labelChi: '門 (中)', labelEng: 'Phylum (Chi)', type: 'text', readOnly: true},
      {key: 'class_eng', labelChi: '綱 (英)', labelEng: 'Class (Eng)', type: 'text'},
      {key: 'class_chi', labelChi: '綱 (中)', labelEng: 'Class (Chi)', type: 'text', readOnly: true},
      {key: 'order_eng', labelChi: '目 (英)', labelEng: 'Order (Eng)', type: 'text'},
      {key: 'order_chi', labelChi: '目 (中)', labelEng: 'Order (Chi)', type: 'text', readOnly: true},
      {key: 'family_eng', labelChi: '科 (英)', labelEng: 'Family (Eng)', type: 'text'},
      {key: 'family_chi', labelChi: '科 (中)', labelEng: 'Family (Chi)', type: 'text', readOnly: true},
      {key: 'genus_eng', labelChi: '屬 (英)', labelEng: 'Genus (Eng)', type: 'text'},
      {key: 'genus_chi', labelChi: '屬 (中)', labelEng: 'Genus (Chi)', type: 'text', readOnly: true},
      {key: 'species_eng', labelChi: '種 (英)', labelEng: 'Species (Eng)', type: 'text'},
      {key: 'sub_species_eng', labelChi: '亞種 (英)', labelEng: 'Sub-species (Eng)', type: 'text'},
    ]
  },
  {
    id: 'conservation',
    nameChi: '保護與生存狀態',
    nameEng: 'Conservation',
    icon: <ShieldAlert className="w-4 h-4" />,
    fields: [
      {key: 'iucn', labelChi: 'IUCN 評級', labelEng: 'IUCN Status', type: 'select', options: ['LC', 'NT', 'VU', 'EN', 'CR', 'EW', 'EX','DD']},
      {key: 'iucn_year', labelChi: 'IUCN 評估年份', labelEng: 'IUCN Assessment Year', type: 'number'},
      {key: 'cites', labelChi: 'CITES 評級', labelEng: 'CITES Status', type: 'text'},
      {key: 'afcd', labelChi: 'AFCD 評級', labelEng: 'AFCD Rating', type: 'text'},
      {key: 'hkbws_cat', labelChi: 'HKBWS 鳥種類別', labelEng: 'HKBWS Category', type: 'select', options: ['I', 'IIA', 'IIB', 'IIC', 'III']},
      {key: 'cap170', labelChi: '野生動物保護條例 (第170章)', labelEng: 'Wild Animal Protection Ordinance (Cap. 170)', type: 'select', options: ['Y', 'N']},
      {key: 'cap586', labelChi: '保護瀕危動植物物種條例 (第586章)', labelEng: 'Protection of Endangered Species Ordinance (Cap. 586)', type: 'select', options: ['Y', 'N']},
      {key: 'china_vertebrates_red_list', labelChi: '中國脊椎動物紅皮書', labelEng: 'China Vertebrates Red List', type: 'select', options: ['Least Concern', 'Near Threatened', 'Vulnerable', 'Endangered', 'Critically Endangered', 'Data Deficient']},
      {key: 'endemic', labelChi: '特有種', labelEng: 'Endemicity', type: 'text'},
      {key: 'native_status', labelChi: '原生概況', labelEng: 'Native Status', type: 'select', options: ['Native', 'Exotic', 'Vagrant', 'Reintroduced', 'Uncertain']},
    ]
  },
  {
    id: 'descriptions',
    nameChi: '描述與分布',
    nameEng: 'Descriptions',
    icon: <MapPin className="w-4 h-4" />,
    fields: [
      {key: 'introduction_chi', labelChi: '物種簡介 (中)', labelEng: 'Introduction (Chi)', type: 'textarea'},
      {key: 'introduction_eng', labelChi: '物種簡介 (英)', labelEng: 'Introduction (Eng)', type: 'textarea'},
      {key: 'description_chi', labelChi: '形態特徵 (中)', labelEng: 'Description (Chi)', type: 'textarea'},
      {key: 'description_eng', labelChi: '形態特徵 (英)', labelEng: 'Description (Eng)', type: 'textarea'},
      {key: 'habitat_chi', labelChi: '棲息地 (中)', labelEng: 'Habitat (Chi)', type: 'textarea'},
      {key: 'habitat_eng', labelChi: '棲息地 (英)', labelEng: 'Habitat (Eng)', type: 'textarea'},
      {key: 'microhabitat_chi', labelChi: '微棲地 (中)', labelEng: 'Microhabitat (Chi)', type: 'textarea'},
      {key: 'microhabitat_eng', labelChi: '微棲地 (英)', labelEng: 'Microhabitat (Eng)', type: 'textarea'},
      {key: 'host_plants_chi', labelChi: '寄主植物 (中)', labelEng: 'Host Plants (Chi)', type: 'textarea'},
      {key: 'host_plants_eng', labelChi: '寄主植物 (英)', labelEng: 'Host Plants (Eng)', type: 'textarea'},
      {key: 'diet_chi', labelChi: '食性 (中)', labelEng: 'Diet (Chi)', type: 'textarea'},
      {key: 'diet_eng', labelChi: '食性 (英)', labelEng: 'Diet (Eng)', type: 'textarea'},
      {key: 'migration_chi', labelChi: '遷徙 (中)', labelEng: 'Migration (Chi)', type: 'textarea'},
      {key: 'migration_eng', labelChi: '遷徙 (英)', labelEng: 'Migration (Eng)', type: 'textarea'},
      {key: 'reproduction_chi', labelChi: '繁殖 (中)', labelEng: 'Reproduction (Chi)', type: 'textarea'},
      {key: 'reproduction_eng', labelChi: '繁殖 (英)', labelEng: 'Reproduction (Eng)', type: 'textarea'},
      {key: 'larva_chi', labelChi: '幼蟲 (中)', labelEng: 'Larva (Chi)', type: 'textarea'},
      {key: 'larva_eng', labelChi: '幼蟲 (英)', labelEng: 'Larva (Eng)', type: 'textarea'},
      {key: 'flight_period', labelChi: '飛行期 (月份)', labelEng: 'Flight Period (Months)', type: 'months'},
      {key: 'hk_distribution_chi', labelChi: '香港分布 (中)', labelEng: 'HK Distribution (Chi)', type: 'textarea'},
      {key: 'hk_distribution_eng', labelChi: '香港分布 (英)', labelEng: 'HK Distribution (Eng)', type: 'textarea'},
      {key: 'global_distribution_chi', labelChi: '全球分布 (中)', labelEng: 'Global Distribution (Chi)', type: 'textarea'},
      {key: 'global_distribution_eng', labelChi: '全球分布 (英)', labelEng: 'Global Distribution (Eng)', type: 'textarea'},
      {key: 'remarks_chi', labelChi: '備註 (中)', labelEng: 'Remarks (Chi)', type: 'textarea'},
      {key: 'remarks_eng', labelChi: '備註 (英)', labelEng: 'Remarks (Eng)', type: 'textarea'},
    ]
  }
];

// 2. 植物 (plant_species) 欄位組配置
const floraFieldGroups = (): FieldGroup[] => [
  {
    id: 'basic',
    nameChi: '基本資訊',
    nameEng: 'Basic Info',
    icon: <FileText className="w-4 h-4" />,
    fields: [
      { key: 'taxa_id', labelChi: '物種 ID', labelEng: 'Taxa ID', type: 'text', readOnly: true },
      { key: 'oid', labelChi: 'OID', labelEng: 'OID', type: 'number', readOnly: true },
      { key: 'inat_id', labelChi: 'iNaturalist ID', labelEng: 'iNaturalist ID', type: 'number' },
      { key: 'col_usage_id', labelChi: 'Catalogue of Life ID', labelEng: 'Catalogue of Life ID', type: 'text' },
      { key: 'category_chi', labelChi: '植物類別 (中)', labelEng: 'Category (Chi)', type: 'text', readOnly: true },
      { key: 'category_eng', labelChi: '植物類別 (英)', labelEng: 'Category (Eng)', type: 'text' },
      { key: 'common_name_chi', labelChi: '中文名', labelEng: 'Common Name (Chi)', type: 'text' },
      { key: 'common_name_eng', labelChi: '英文名', labelEng: 'Common Name (Eng)', type: 'text' },
      { key: 'scientific_name', labelChi: '學名', labelEng: 'Scientific Name', type: 'text' },
      { key: 'author', labelChi: '命名者', labelEng: 'Author', type: 'text' },
      { key: 'origin', labelChi: '來源狀態', labelEng: 'Origin Status', type: 'text' },
      { key: 'alias_scientific_name', labelChi: '學名別名', labelEng: 'Alias Scientific Name', type: 'text' },
      { key: 'alias_common_name_chi', labelChi: '中文別名', labelEng: 'Alias Common Name (Chi)', type: 'text' },
      { key: 'alias_common_name_eng', labelChi: '英文別名', labelEng: 'Alias Common Name (Eng)', type: 'text' },
    ]
  },
  {
    id: 'taxonomy',
    nameChi: '分類學資訊',
    nameEng: 'Taxonomy',
    icon: <Layers className="w-4 h-4" />,
    fields: [
      { key: 'family_chi', labelChi: '科 (中)', labelEng: 'Family (Chi)', type: 'text', readOnly: true },
      { key: 'family_eng', labelChi: '科 (英)', labelEng: 'Family (Eng)', type: 'text' },
      { key: 'genus_chi', labelChi: '屬 (中)', labelEng: 'Genus (Chi)', type: 'text', readOnly: true },
      { key: 'genus_eng', labelChi: '屬 (英)', labelEng: 'Genus (Eng)', type: 'text' },
    ]
  },
  {
    id: 'conservation',
    nameChi: '保護與生存狀態',
    nameEng: 'Conservation',
    icon: <ShieldAlert className="w-4 h-4" />,
    fields: [
      { key: 'is_cap96', labelChi: '林務條例 (第96章)', labelEng: 'Cap. 96 Status', type: 'text' },
      { key: 'is_cap586', labelChi: '保護瀕危動植物物種條例 (第586章)', labelEng: 'Cap. 586 Status', type: 'text' },
      { key: 'hk_rare_precious_note', labelChi: '香港稀有及珍貴植物', labelEng: 'HK Rare & Precious', type: 'text' },
      { key: 'china_red_data_book_note', labelChi: '中國植物紅皮書', labelEng: 'China Plant Red Data Book', type: 'text' },
    ]
  },
  {
    id: 'descriptions',
    nameChi: '描述與分布',
    nameEng: 'Descriptions',
    icon: <MapPin className="w-4 h-4" />,
    fields: [
      { key: 'local_distribution_chi', labelChi: '本地分布 (中)', labelEng: 'Local Distribution (Chi)', type: 'textarea' },
      { key: 'local_distribution_eng', labelChi: '本地分布 (英)', labelEng: 'Local Distribution (Eng)', type: 'textarea' },
      { key: 'global_distribution_chi', labelChi: '全球分布 (中)', labelEng: 'Global Distribution (Chi)', type: 'textarea' },
      { key: 'global_distribution_eng', labelChi: '全球分布 (英)', labelEng: 'Global Distribution (Eng)', type: 'textarea' },
      { key: 'habitat_chi', labelChi: '生境 (中)', labelEng: 'Habitat (Chi)', type: 'textarea' },
      { key: 'habitat_eng', labelChi: '生境 (英)', labelEng: 'Habitat (Eng)', type: 'textarea' },
      { key: 'usage_chi', labelChi: '用途 (中)', labelEng: 'Usage (Chi)', type: 'textarea' },
      { key: 'usage_eng', labelChi: '用途 (英)', labelEng: 'Usage (Eng)', type: 'textarea' },
      { key: 'remark_chi', labelChi: '備註 (中)', labelEng: 'Remarks (Chi)', type: 'textarea' },
      { key: 'remark_eng', labelChi: '備註 (英)', labelEng: 'Remarks (Eng)', type: 'textarea' },
      { key: 'flowering_period', labelChi: '花期 (文字描述)', labelEng: 'Flowering Period', type: 'text' },
      { key: 'fruiting_period', labelChi: '果期 (文字描述)', labelEng: 'Fruiting Period', type: 'text' },
    ]
  }
];

const FUNGI_LIFE_MODE_OPTIONS = [
  'Endophytic',
  'Lichens',
  'Mycorrhizal',
  'Pathogenic',
  'Saprobic',
  'Symbiotic',
];

const FUNGI_LIFE_MODE_FALLBACK_CHI: Record<string, string> = {
  Endophytic: '內生菌',
  Lichens: '地衣',
  Mycorrhizal: '菌根菌',
  Pathogenic: '病原菌',
  Saprobic: '腐生菌',
  Symbiotic: '共生菌',
};

function parseFungiLifeModes(raw: unknown): string[] {
  if (raw === null || raw === undefined) return [];
  const text = String(raw).trim();
  if (!text) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of text.split(/[,，、;；]/)) {
    const token = part.trim();
    if (!token) continue;
    const matched = FUNGI_LIFE_MODE_OPTIONS.find(
      (opt) => opt.toLowerCase() === token.toLowerCase()
    ) ?? token;
    if (!seen.has(matched)) {
      seen.add(matched);
      result.push(matched);
    }
  }
  return result;
}

// 3. 真菌 (fungi_species) 欄位組配置 (排除 hkbws_cat, afcd, china_vertebrates_red_list, cites, ebird_species_code, cap170, cap586)
const fungiFieldGroups = (): FieldGroup[] => [
  {
    id: 'basic',
    nameChi: '基本資訊',
    nameEng: 'Basic Info',
    icon: <FileText className="w-4 h-4" />,
    fields: [
      { key: 'taxa_id', labelChi: '物種 ID', labelEng: 'Taxa ID', type: 'text', readOnly: true },
      { key: 'inat_id', labelChi: 'iNaturalist ID', labelEng: 'iNaturalist ID', type: 'number' },
      { key: 'col_usage_id', labelChi: 'Catalogue of Life ID', labelEng: 'Catalogue of Life ID', type: 'text' },
      { key: 'taxa_group', labelChi: '物種分類群', labelEng: 'Taxa Group', type: 'text' },
      { key: 'informal_group_eng', labelChi: '非正式群組 (英)', labelEng: 'Informal Group (Eng)', type: 'text' },
      { key: 'life_mode_eng', labelChi: '生活型態 (英)', labelEng: 'Life Mode (Eng)', type: 'select', options: FUNGI_LIFE_MODE_OPTIONS },
      { key: 'life_mode_chi', labelChi: '生活型態 (中)', labelEng: 'Life Mode (Chi)', type: 'select', options: Object.values(FUNGI_LIFE_MODE_FALLBACK_CHI) },
      { key: 'common_name_chi', labelChi: '中文名', labelEng: 'Common Name (Chi)', type: 'text' },
      { key: 'common_name_eng', labelChi: '英文名', labelEng: 'Common Name (Eng)', type: 'text' },
      { key: 'scientific_name', labelChi: '學名', labelEng: 'Scientific Name', type: 'text' },
      { key: 'author', labelChi: '命名者', labelEng: 'Author', type: 'text' },
      { key: 'alias_scientific_name', labelChi: '學名別名', labelEng: 'Alias Scientific Name', type: 'text' },
      { key: 'alias_common_name_chi', labelChi: '中文別名', labelEng: 'Alias Common Name (Chi)', type: 'text' },
      { key: 'alias_common_name_eng', labelChi: '英文別名', labelEng: 'Alias Common Name (Eng)', type: 'text' },
    ]
  },
  {
    id: 'taxonomy',
    nameChi: '分類學資訊',
    nameEng: 'Taxonomy',
    icon: <Layers className="w-4 h-4" />,
    fields: [
      { key: 'phylum_eng', labelChi: '門 (英)', labelEng: 'Phylum (Eng)', type: 'text' },
      { key: 'phylum_chi', labelChi: '門 (中)', labelEng: 'Phylum (Chi)', type: 'text', readOnly: true },
      { key: 'class_eng', labelChi: '綱 (英)', labelEng: 'Class (Eng)', type: 'text' },
      { key: 'class_chi', labelChi: '綱 (中)', labelEng: 'Class (Chi)', type: 'text', readOnly: true },
      { key: 'order_eng', labelChi: '目 (英)', labelEng: 'Order (Eng)', type: 'text' },
      { key: 'order_chi', labelChi: '目 (中)', labelEng: 'Order (Chi)', type: 'text', readOnly: true },
      { key: 'family_eng', labelChi: '科 (英)', labelEng: 'Family (Eng)', type: 'text' },
      { key: 'family_chi', labelChi: '科 (中)', labelEng: 'Family (Chi)', type: 'text', readOnly: true },
      { key: 'genus_eng', labelChi: '屬 (英)', labelEng: 'Genus (Eng)', type: 'text' },
      { key: 'genus_chi', labelChi: '屬 (中)', labelEng: 'Genus (Chi)', type: 'text', readOnly: true },
      { key: 'species_eng', labelChi: '種 (英)', labelEng: 'Species (Eng)', type: 'text' },
      { key: 'sub_species_eng', labelChi: '亞種 (英)', labelEng: 'Sub-species (Eng)', type: 'text' },
    ]
  },
  {
    id: 'conservation',
    nameChi: '保護與生存狀態',
    nameEng: 'Conservation',
    icon: <ShieldAlert className="w-4 h-4" />,
    fields: [
      { key: 'iucn', labelChi: 'IUCN 評級', labelEng: 'IUCN Status', type: 'select', options: ['LC', 'NT', 'VU', 'EN', 'CR', 'EW', 'EX', 'DD', 'NE'] },
      { key: 'iucn_year', labelChi: 'IUCN 評估年份', labelEng: 'IUCN Assessment Year', type: 'number' },
      { key: 'endemic', labelChi: '特有種', labelEng: 'Endemicity', type: 'text' },
      { key: 'native_status', labelChi: '原生概況', labelEng: 'Native Status', type: 'select', options: ['Native', 'Exotic', 'Reintroduced', 'Uncertain'] },
    ]
  },
  {
    id: 'morphology',
    nameChi: '形態與鑑定',
    nameEng: 'Morphology & ID',
    icon: <Microscope className="w-4 h-4" />,
    fields: [
      { key: 'diagnostic_features_chi', labelChi: '鑑定要點 (中)', labelEng: 'Diagnostic Features (Chi)', type: 'textarea' },
      { key: 'diagnostic_features_eng', labelChi: '鑑定要點 (英)', labelEng: 'Diagnostic Features (Eng)', type: 'textarea' },
      { key: 'spore_print_color_chi', labelChi: '孢子印顏色 (中)', labelEng: 'Spore Print Color (Chi)', type: 'text' },
      { key: 'spore_print_color_eng', labelChi: '孢子印顏色 (英)', labelEng: 'Spore Print Color (Eng)', type: 'text' },
      { key: 'fruiting_body_chi', labelChi: '子實體整體大小、形狀、質地 (中)', labelEng: 'Fruiting Body (Chi)', type: 'textarea' },
      { key: 'fruiting_body_eng', labelChi: '子實體整體大小、形狀、質地 (英)', labelEng: 'Fruiting Body (Eng)', type: 'textarea' },
      { key: 'cap_chi', labelChi: '菌蓋 (中)', labelEng: 'Cap (Chi)', type: 'textarea' },
      { key: 'cap_eng', labelChi: '菌蓋 (英)', labelEng: 'Cap (Eng)', type: 'textarea' },
      { key: 'hymenophore_chi', labelChi: '菌褶／菌管／菌孔／菌齒 (中)', labelEng: 'Hymenophore (Chi)', type: 'textarea' },
      { key: 'hymenophore_eng', labelChi: '菌褶／菌管／菌孔／菌齒 (英)', labelEng: 'Hymenophore (Eng)', type: 'textarea' },
      { key: 'stipe_chi', labelChi: '菌柄，連菌環、菌托 (中)', labelEng: 'Stipe, Ring & Volva (Chi)', type: 'textarea' },
      { key: 'stipe_eng', labelChi: '菌柄，連菌環、菌托 (英)', labelEng: 'Stipe, Ring & Volva (Eng)', type: 'textarea' },
      { key: 'flesh_chi', labelChi: '菌肉顏色、變色反應、氣味、味道 (中)', labelEng: 'Flesh (Chi)', type: 'textarea' },
      { key: 'flesh_eng', labelChi: '菌肉顏色、變色反應、氣味、味道 (英)', labelEng: 'Flesh (Eng)', type: 'textarea' },
      { key: 'spores_chi', labelChi: '孢子形狀、大小、紋飾 (中)', labelEng: 'Spores (Chi)', type: 'textarea' },
      { key: 'spores_eng', labelChi: '孢子形狀、大小、紋飾 (英)', labelEng: 'Spores (Eng)', type: 'textarea' },
    ]
  },
  {
    id: 'ecology',
    nameChi: '生態與用途',
    nameEng: 'Ecology & Usage',
    icon: <Sprout className="w-4 h-4" />,
    fields: [
      { key: 'fruiting_season_chi', labelChi: '子實體出現季節 (中)', labelEng: 'Fruiting Season (Chi)', type: 'text' },
      { key: 'fruiting_season_eng', labelChi: '子實體出現季節 (英)', labelEng: 'Fruiting Season (Eng)', type: 'text' },
      { key: 'substrate_chi', labelChi: '生長基質 (中)', labelEng: 'Substrate (Chi)', type: 'textarea' },
      { key: 'substrate_eng', labelChi: '生長基質 (英)', labelEng: 'Substrate (Eng)', type: 'textarea' },
      { key: 'growth_habit_chi', labelChi: '生長習性 (中)', labelEng: 'Growth Habit (Chi)', type: 'text' },
      { key: 'growth_habit_eng', labelChi: '生長習性 (英)', labelEng: 'Growth Habit (Eng)', type: 'text' },
      { key: 'hk_abundance_chi', labelChi: '香港常見程度 (中)', labelEng: 'HK Abundance (Chi)', type: 'text' },
      { key: 'hk_abundance_eng', labelChi: '香港常見程度 (英)', labelEng: 'HK Abundance (Eng)', type: 'text' },
      { key: 'usage_chi', labelChi: '用途 (中)', labelEng: 'Usage (Chi)', type: 'textarea' },
      { key: 'usage_eng', labelChi: '用途 (英)', labelEng: 'Usage (Eng)', type: 'textarea' },
    ]
  },
  {
    id: 'descriptions',
    nameChi: '描述與分布',
    nameEng: 'Descriptions',
    icon: <MapPin className="w-4 h-4" />,
    fields: [
      { key: 'introduction_chi', labelChi: '物種簡介 (中)', labelEng: 'Introduction (Chi)', type: 'textarea' },
      { key: 'introduction_eng', labelChi: '物種簡介 (英)', labelEng: 'Introduction (Eng)', type: 'textarea' },
      { key: 'habitat_chi', labelChi: '生境 (中)', labelEng: 'Habitat (Chi)', type: 'textarea' },
      { key: 'habitat_eng', labelChi: '生境 (英)', labelEng: 'Habitat (Eng)', type: 'textarea' },
      { key: 'microhabitat_chi', labelChi: '微生境 (中)', labelEng: 'Microhabitat (Chi)', type: 'textarea' },
      { key: 'microhabitat_eng', labelChi: '微生境 (英)', labelEng: 'Microhabitat (Eng)', type: 'textarea' },
      { key: 'hk_distribution_chi', labelChi: '香港分布 (中)', labelEng: 'HK Distribution (Chi)', type: 'textarea' },
      { key: 'hk_distribution_eng', labelChi: '香港分布 (英)', labelEng: 'HK Distribution (Eng)', type: 'textarea' },
      { key: 'global_distribution_chi', labelChi: '全球分布 (中)', labelEng: 'Global Distribution (Chi)', type: 'textarea' },
      { key: 'global_distribution_eng', labelChi: '全球分布 (英)', labelEng: 'Global Distribution (Eng)', type: 'textarea' },
      { key: 'remarks_chi', labelChi: '備註 (中)', labelEng: 'Remarks (Chi)', type: 'textarea' },
      { key: 'remarks_eng', labelChi: '備註 (英)', labelEng: 'Remarks (Eng)', type: 'textarea' },
    ]
  }
];

export default function SpeciesDetailEditor({ table, data: inputData, mode = 'edit', originalData, publishedOriginal: propPublishedOriginal, onSave, onCancel, onDirtyChange, saveButtonLabel, hideHeader, onRegisterSave, disableDirectDatabaseUpdate, externalDirty = false, allowUnchangedSave = false, additionalTab }: SpeciesDetailEditorProps) {
  const isCreateMode = mode === 'create';
  const data = useMemo(() => (inputData ?? {}) as SpeciesEditorData, [inputData]);
  const { language } = useLanguage();
  const { profile } = useAuth();
  const { getTaxonomyChi } = useTaxonomy();
  const supabase = useMemo(() => createClient(), []);
  
  const [formValues, setFormValues] = useState<SpeciesEditorData>({});
  const [originalValues, setOriginalValues] = useState<SpeciesEditorData>({});
  const [activeTab, setActiveTab] = useState<string>('basic');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // 自動查詢填寫狀態 (iNat + COL + IUCN)
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupStatus, setLookupStatus] = useState<{
    type: 'success' | 'warning' | 'error';
    message: string;
    meta?: SyncLookupMeta;
    filledCount?: number;
  } | null>(null);

  const effectiveInatId = typeof formValues.inat_id === 'number'
    ? formValues.inat_id
    : (typeof data?.inat_id === 'number' ? data.inat_id : undefined);
  const effectiveTaxaId = formValues.taxa_id != null
    ? String(formValues.taxa_id)
    : (data?.taxa_id == null ? undefined : String(data.taxa_id));
  const { photos: galleryPhotos, isLoading: isLoadingGalleryPhotos, hasMore: hasMoreGalleryPhotos, loadMore: loadMoreGalleryPhotos, dataScope: galleryPhotoScope, setScope: setGalleryPhotoScope, hasHkPhotos: hasHkGalleryPhotos } = useInaturalistSpeciesPhotos(effectiveInatId, effectiveTaxaId);

  // 1. 初始化資料 (formValues 裝草稿/編輯中資料，publishedOriginal 裝純淨正本發布資料)
  useEffect(() => {
    if (data) {
      setFormValues({ ...data });
    }
  }, [data]);

  // 使用 useMemo 確保正本發布資料 (propPublishedOriginal / originalData) 不會因為 state 異步落後或被改動
  const publishedOriginal = useMemo(() => {
    const base = propPublishedOriginal ?? originalData;
    return base ? { ...(base as SpeciesEditorData) } : null;
  }, [propPublishedOriginal, originalData]);

  useEffect(() => {
    if (originalData) {
      setOriginalValues({ ...originalData });
    } else if (data) {
      setOriginalValues({ ...data });
    }
  }, [originalData, data]);

  // 2. 獲取當前資料表預定義的分組
  const baseGroups = useMemo(() => {
    return table === 'plant_species' 
      ? floraFieldGroups()
      : table === 'fungi_species'
        ? fungiFieldGroups()
        : faunaFieldGroups();
  }, [table]);

  // 3. 收集所有未在預定義分組中列出的欄位 (Others Tab) -> 保證擴展性
  const finalGroups = useMemo(() => {
    if (!data) return baseGroups;

    const definedKeys = new Set(baseGroups.flatMap(g => g.fields.map(f => f.key)));
    
    // 排除系統內建主鍵與索引、時間欄位
    const ignoredKeys = ['id', 'taxa_id', 'fts', 'created_at', 'updated_at', 'flowering_months', 'fruiting_months', 'reference_codes', 'gallery_images'];
    if (table === 'plant_species') {
      ignoredKeys.push('ebird_species_code', 'species_eng');
    }
    if (table === 'fungi_species') {
      ignoredKeys.push('hkbws_cat', 'afcd', 'china_vertebrates_red_list', 'cites', 'ebird_species_code', 'cap170', 'cap586');
    }

    const otherLabelMap: Record<string, { labelChi: string; labelEng: string }> = {
      similar_species: { labelChi: '相似物種 (taxa_id清單)', labelEng: 'Similar Species (taxa_ids)' },
      hkbih_scientific_name: { labelChi: 'HKBIH 學名 (選填)', labelEng: 'HKBIH Scientific Name (Optional)' }
    };

    ignoredKeys.push('profile_picture');
    ignoredKeys.push('gallery_image_credits');
    ignoredKeys.push('gallery_image_metadata');

    const otherFields = Object.keys(data)
      .filter(key => !definedKeys.has(key) && !ignoredKeys.includes(key))
      .map(key => {
        const val = data[key];
        const isNum = typeof val === 'number';
        const customLabel = otherLabelMap[key];
        return {
          key,
          labelChi: customLabel ? customLabel.labelChi : key,
          labelEng: customLabel ? customLabel.labelEng : key,
          type: isNum ? 'number' : 'text'
        } as FieldConfig;
      });

    const groups = [...baseGroups];
    const descriptionsIndex = groups.findIndex((group) => group.id === 'descriptions');
    groups.splice(descriptionsIndex + 1, 0, {
      id: 'gallery',
      nameChi: '圖庫',
      nameEng: 'Gallery',
      icon: <ImageIcon className="w-4 h-4" />,
      fields: [
        { key: 'gallery_images', labelChi: '優先顯示圖片', labelEng: 'Priority images', type: 'text' }
      ]
    });
    if (additionalTab) {
      groups.splice(descriptionsIndex + 2, 0, {
        id: additionalTab.id,
        nameChi: additionalTab.nameChi,
        nameEng: additionalTab.nameEng,
        icon: additionalTab.icon,
        fields: []
      });
    }
    if (otherFields.length > 0) {
      groups.push({
        id: 'others',
        nameChi: '其他屬性',
        nameEng: 'Others',
        icon: <Plus className="w-4 h-4" />,
        fields: otherFields
      });
    }

    // 無論如何，都在最後加上獨立的「參考文獻」分頁
    groups.push({
      id: 'references',
      nameChi: '參考文獻',
      nameEng: 'References',
      icon: <BookOpen className="w-4 h-4" />,
      fields: [
        { key: 'reference_codes', labelChi: '物種參考文獻 (APA 7th)', labelEng: 'Species References (APA 7th)', type: 'text' }
      ]
    });

    return groups;
  }, [additionalTab, baseGroups, data, table]);

  // 4. 偵測是否有欄位被修改
  const isDirty = useMemo(() => {
    return externalDirty || JSON.stringify(formValues) !== JSON.stringify(originalValues);
  }, [externalDirty, formValues, originalValues]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  // 5. 處理欄位異動
  const handleFieldChange = (key: string, val: string, type: FieldConfig['type']) => {
    let finalVal: string | number | null = val;
    if (type === 'number') {
      finalVal = val === '' ? null : Number(val);
    }
    if (table === 'fungi_species' && (key === 'life_mode_eng' || key === 'life_mode_chi')) {
      const resolveChiForEng = (eng: string) => {
        const mappedChi = getTaxonomyChi('life_mode', 'fungi', eng);
        return mappedChi && mappedChi !== eng
          ? mappedChi
          : (FUNGI_LIFE_MODE_FALLBACK_CHI[eng] ?? eng);
      };

      const selectedEngModes = key === 'life_mode_eng'
        ? parseFungiLifeModes(val)
        : (() => {
            if (!val.trim()) return [];
            const seen = new Set<string>();
            const result: string[] = [];
            for (const part of val.split(/[,，、;；]/)) {
              const chiToken = part.trim();
              if (!chiToken) continue;
              const matchedEng = FUNGI_LIFE_MODE_OPTIONS.find((eng) => {
                const chi = resolveChiForEng(eng);
                return chi === chiToken || FUNGI_LIFE_MODE_FALLBACK_CHI[eng] === chiToken;
              });
              if (matchedEng && !seen.has(matchedEng)) {
                seen.add(matchedEng);
                result.push(matchedEng);
              }
            }
            return result;
          })();

      if (selectedEngModes.length === 0) {
        setFormValues(prev => ({ ...prev, life_mode_eng: null, life_mode_chi: null }));
        return;
      }
      const chiParts = selectedEngModes.map(resolveChiForEng);
      setFormValues(prev => ({
        ...prev,
        life_mode_eng: selectedEngModes.join(', '),
        life_mode_chi: chiParts.join('、'),
      }));
      return;
    }
    setFormValues(prev => ({ ...prev, [key]: finalVal }));
  };

  const handleGalleryImagesChange = (images: string[], credits: Record<string, string>, metadata: Record<string, SpeciesGalleryPhotoMetadata>) => {
    setFormValues(prev => ({
      ...prev,
      gallery_images: images,
      gallery_image_credits: credits,
      gallery_image_metadata: metadata,
      profile_picture: images[0] || null
    }));
  };

  // 6. 恢復原狀
  const handleReset = () => {
    setFormValues({ ...originalValues });
    setLookupStatus(null);
  };

  // 6.5 透過 iNaturalist + COL + IUCN 自動查詢並填入欄位（對齊 scripts/sync_inat_col_iucn.py）
  const handleAutoFillByScientificName = useCallback(async () => {
    const targetName = String(formValues.scientific_name || '').trim();
    if (!targetName) {
      setLookupStatus({
        type: 'error',
        message: language === 'zh' ? '請先輸入學名（Scientific Name）。' : 'Please enter a scientific name first.',
      });
      return;
    }

    setLookupLoading(true);
    setLookupStatus(null);
    try {
      const response = await fetch('/api/species/sync-lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scientificName: targetName,
          table,
        }),
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || (language === 'zh' ? '自動查詢失敗' : 'Auto-fill lookup failed'));
      }

      if (!result.found) {
        setLookupStatus({
          type: 'warning',
          message: result.remark || (language === 'zh' ? '在 iNaturalist 與 COL 找不到對應物種，請確認學名拼寫或手動填寫。' : 'No matching taxon found in iNaturalist or COL. Please verify spelling or fill manually.'),
        });
        return;
      }

      const fetchedFields = (result.fields || {}) as Record<string, string | number | null>;
      const meta = result.meta as SyncLookupMeta | undefined;

      // 合併填入表單欄位（備註欄位若有既有文字則附加，避免覆蓋手動筆記）
      setFormValues(prev => {
        const next: SpeciesEditorData = { ...prev };
        Object.entries(fetchedFields).forEach(([key, value]) => {
          if (value === null || value === undefined || value === '') return;
          if (key === 'remarks_eng' || key === 'remarks_chi' || key === 'remark_eng' || key === 'remark_chi') {
            const existingText = String(prev[key] || '').trim();
            const incomingText = String(value).trim();
            if (!existingText) {
              next[key] = incomingText;
            } else if (!existingText.includes(incomingText)) {
              next[key] = `${existingText}\n${incomingText}`;
            }
          } else {
            next[key] = value;
          }
        });
        return next;
      });

      const filledCount = Object.values(fetchedFields).filter(v => v !== null && v !== undefined && v !== '').length;
      setLookupStatus({
        type: meta?.existingSpecies ? 'warning' : 'success',
        message: language === 'zh'
          ? `已自動填寫 ${filledCount} 個欄位，請檢核資料後再提交。`
          : `Auto-filled ${filledCount} fields. Please verify all details before submitting.`,
        meta,
        filledCount,
      });
    } catch (err) {
      setLookupStatus({
        type: 'error',
        message: err instanceof Error
          ? err.message
          : (language === 'zh' ? '查詢過程發生錯誤，請稍後再試。' : 'An error occurred during lookup. Please try again.'),
      });
    } finally {
      setLookupLoading(false);
    }
  }, [formValues.scientific_name, language, table]);

  // 計算下一個可用的 taxa_id（fauna_N / flora_N / fungi_N / algae_N）
  const generateNextTaxaId = useCallback(async (): Promise<string> => {
    const prefix = table === 'plant_species'
      ? 'flora_'
      : table === 'fungi_species'
        ? 'fungi_'
        : table === 'algae_species'
          ? 'algae_'
          : 'fauna_';
    let maxNum = 0;
    let offset = 0;
    const limit = 1000;

    while (true) {
      const { data: rows, error } = await supabase
        .from(table)
        .select('taxa_id')
        .range(offset, offset + limit - 1);

      if (error) throw error;
      if (!rows || rows.length === 0) break;

      rows.forEach((row: { taxa_id?: string | number | null }) => {
        const raw = String(row.taxa_id ?? '');
        const match = raw.match(new RegExp(`^${prefix}(\\d+)$`, 'i'));
        if (match) {
          const num = parseInt(match[1], 10);
          if (num > maxNum) maxNum = num;
        }
      });

      if (rows.length < limit) break;
      offset += limit;
    }

    return `${prefix}${maxNum + 1}`;
  }, [supabase, table]);

  // 7. 儲存變更 / 提交新增
  const handleSave = useCallback(async () => {
    if (isCreateMode) {
      const sciName = String(formValues.scientific_name || '').trim();
      if (!sciName) {
        setActiveTab('basic');
        alert(language === 'zh' ? '請先填寫學名（Scientific Name）。' : 'Please enter the Scientific Name first.');
        return;
      }
      if (saving) return;
    } else if ((!isDirty && !allowUnchangedSave) || saving) {
      return;
    }
    setSaving(true);
    setSaveError(null);

    const extractErrorMessage = (err: unknown): string => {
      if (!err) return '';
      if (err instanceof Error) return err.message;
      if (typeof err === 'object') {
        const pgErr = err as { code?: string; message?: string; details?: string; hint?: string };
        const parts = [
          pgErr.code ? `[${pgErr.code}]` : '',
          pgErr.message || '',
          pgErr.details || '',
          pgErr.hint ? `(${pgErr.hint})` : '',
        ].filter(Boolean);
        if (parts.length > 0) return parts.join(' ');
        try {
          const serialized = JSON.stringify(err);
          if (serialized && serialized !== '{}') return serialized;
        } catch {
          // ignore
        }
      }
      return String(err);
    };

    try {
      const affectedUpdates: Record<string, string> = {};

      // 如果有傳入 originalData (即在 SpeciesEditModal 草稿審核模式)，
      // 絕對不可直接更新 Supabase 的正本 species / plant_species 表！
      const isDirectDbDisabled = disableDirectDatabaseUpdate || !!originalData;

      if (isCreateMode) {
        // 整理新增 payload：排除唯讀虛擬中文欄位與空值
        const insertPayload: Record<string, unknown> = {};
        Object.entries(formValues).forEach(([key, value]) => {
          if (VIRTUAL_TAXONOMY_CHI_KEYS.has(key)) return;
          if (key === 'id' || key === 'created_at' || key === 'updated_at') return;
          if (key === 'oid' && (value === '' || value === null || value === undefined)) return;
          if (value === undefined || value === '') return;
          insertPayload[key] = value;
        });

        insertPayload.scientific_name = String(formValues.scientific_name || '').trim();
        if (table === 'fungi_species' && !insertPayload.taxa_group) {
          insertPayload.taxa_group = 'Macro fungi';
        }

        let createdRow: SpeciesEditorData = { ...insertPayload };

        if (!isDirectDbDisabled) {
          // 產生最新可用的 taxa_id
          const nextTaxaId = await generateNextTaxaId();
          insertPayload.taxa_id = nextTaxaId;

          let { data: insertedData, error } = await supabase
            .from(table)
            .insert(insertPayload)
            .select()
            .single();

          // 若 taxa_id 為資料庫 GENERATED ALWAYS 欄位 (428C9)，移除 taxa_id 後自動重試
          if (error && (error.code === '428C9' || String(error.message || '').toLowerCase().includes('generated'))) {
            const retryPayload = { ...insertPayload };
            delete retryPayload.taxa_id;
            const retryRes = await supabase
              .from(table)
              .insert(retryPayload)
              .select()
              .single();
            insertedData = retryRes.data;
            error = retryRes.error;
          }

          if (error) throw error;
          createdRow = (insertedData || insertPayload) as SpeciesEditorData;

          // 若有填寫相似物種，同步雙向更新
          const newList = String(insertPayload.similar_species || '').split(',').map(id => id.trim()).filter(Boolean);
          const currentTaxaId = String(createdRow.taxa_id ?? nextTaxaId);
          for (const targetId of newList) {
            const targetTable = targetId.startsWith('flora_')
              ? 'plant_species'
              : targetId.startsWith('fungi_')
                ? 'fungi_species'
                : targetId.startsWith('algae_')
                  ? 'algae_species'
                  : 'species';
            const { data: targetData } = await supabase
              .from(targetTable)
              .select('similar_species')
              .eq('taxa_id', targetId)
              .maybeSingle();

            const currentSim = (targetData?.similar_species || '').split(',').map((id: string) => id.trim()).filter(Boolean);
            if (!currentSim.includes(currentTaxaId)) {
              currentSim.push(currentTaxaId);
              const nextSimVal = currentSim.join(', ');
              await supabase
                .from(targetTable)
                .update({ similar_species: nextSimVal })
                .eq('taxa_id', targetId);

              affectedUpdates[targetId] = nextSimVal;
            }
          }
        }

        setOriginalValues({ ...createdRow });
        setFormValues({ ...createdRow });
        onSave(createdRow, affectedUpdates);
        return;
      }

      // 過濾出僅有修改的欄位以提升性能
      const updatedFields: SpeciesEditorData = {};
      Object.keys(formValues).forEach(key => {
        if (VIRTUAL_TAXONOMY_CHI_KEYS.has(key)) return;
        if (formValues[key] !== originalValues[key]) {
          updatedFields[key] = formValues[key];
        }
      });

      if (!isDirectDbDisabled) {
        const { error } = await supabase
          .from(table)
          .update(updatedFields)
          .eq('taxa_id', data.taxa_id ?? '');

        if (error) throw error;

        // 雙向同步相似物種邏輯 (Bidirectional similar species sync)
        if (Object.keys(updatedFields).includes('similar_species')) {
          const origList = String(originalValues.similar_species || '').split(',').map(id => id.trim()).filter(Boolean);
          const newList = String(formValues.similar_species || '').split(',').map(id => id.trim()).filter(Boolean);

          const added = newList.filter((id: string) => !origList.includes(id));
          const removed = origList.filter((id: string) => !newList.includes(id));
          const currentTaxaId = String(data.taxa_id ?? '');

          // 處理新增：把目前物種 A 加到被新增物種 B 的 similar_species 中
          for (const targetId of added) {
            const targetTable = targetId.startsWith('flora_')
              ? 'plant_species'
              : targetId.startsWith('fungi_')
                ? 'fungi_species'
                : targetId.startsWith('algae_')
                  ? 'algae_species'
                  : 'species';
            const { data: targetData } = await supabase
              .from(targetTable)
              .select('similar_species')
              .eq('taxa_id', targetId)
              .maybeSingle();

            const currentSim = (targetData?.similar_species || '').split(',').map((id: string) => id.trim()).filter(Boolean);
            if (!currentSim.includes(currentTaxaId)) {
              currentSim.push(currentTaxaId);
              const nextSimVal = currentSim.join(', ');
              await supabase
                .from(targetTable)
                .update({ similar_species: nextSimVal })
                .eq('taxa_id', targetId);

              affectedUpdates[targetId] = nextSimVal;
            }
          }

          // 處理移除：把目前物種 A 從被移除物種 C 的 similar_species 中刪除
          for (const targetId of removed) {
            const targetTable = targetId.startsWith('flora_')
              ? 'plant_species'
              : targetId.startsWith('fungi_')
                ? 'fungi_species'
                : targetId.startsWith('algae_')
                  ? 'algae_species'
                  : 'species';
            const { data: targetData } = await supabase
              .from(targetTable)
              .select('similar_species')
              .eq('taxa_id', targetId)
              .maybeSingle();

            if (targetData) {
              const currentSim = (targetData.similar_species || '').split(',').map((id: string) => id.trim()).filter(Boolean);
              if (currentSim.includes(currentTaxaId)) {
                const updatedSim = currentSim.filter((id: string) => id !== currentTaxaId);
                const nextSimVal = updatedSim.join(', ');
                await supabase
                  .from(targetTable)
                  .update({ similar_species: nextSimVal })
                  .eq('taxa_id', targetId);

                affectedUpdates[targetId] = nextSimVal;
              }
            }
          }
        }
      }

      const finalItem = { ...data, ...formValues };
      // 僅在非 Review 模式（沒有 originalData prop）時才重設 originalValues
      // 以免覆蓋掉 Curator/Admin 用於 Highlight 對比的正本基準
      if (!originalData) {
        setOriginalValues({ ...formValues });
      }
      onSave(finalItem, affectedUpdates);
    } catch (err) {
      const errMsg = extractErrorMessage(err);
      console.error('Error saving species detail:', errMsg || err);
      const displayMsg = language === 'zh'
        ? `儲存失敗${errMsg ? `：${errMsg}` : '，請重試。'}`
        : `Failed to save changes${errMsg ? `: ${errMsg}` : '.'}`;
      setSaveError(displayMsg);
      alert(displayMsg);
    } finally {
      setSaving(false);
    }
  }, [isCreateMode, isDirty, allowUnchangedSave, saving, formValues, originalValues, disableDirectDatabaseUpdate, originalData, supabase, table, data, onSave, language, generateNextTaxaId]);

  // 註冊保存觸發函式給外層元件
  useEffect(() => {
    if (onRegisterSave) {
      onRegisterSave(handleSave);
    }
  }, [onRegisterSave, handleSave]);

  if (!isCreateMode && !inputData) {
    return (
      <div className="h-full flex items-center justify-center text-slate-400 text-sm font-bold">
        {language === 'zh' ? '請從左側選擇一個物種進行編輯' : 'Select a species from the list to edit'}
      </div>
    );
  }

  const currentGroup = finalGroups.find(g => g.id === activeTab) || finalGroups[0];
  const commonName = language === 'zh'
    ? (formValues.common_name_chi || data.common_name_chi)
    : (formValues.common_name_eng || data.common_name_eng);
  const canSubmit = isCreateMode
    ? Boolean(String(formValues.scientific_name || '').trim()) && !saving
    : isDirty && !saving;
  const selectedGalleryImages = Array.isArray(formValues.gallery_images)
    ? formValues.gallery_images.filter((image: unknown): image is string => typeof image === 'string' && image.trim() !== '').slice(0, 10)
    : (formValues.profile_picture ? [String(formValues.profile_picture)] : []);

  // 通用欄位異動檢查：
  // 優先與正本發布數據 (publishedOriginal) 比對，確保草稿修改欄位 100% 亮起 Highlight。
  const checkIsDirty = (key: string) => {
    const v1 = formValues[key];
    const comparisonBase = publishedOriginal || originalValues;
    if (!comparisonBase) return false;
    const v2 = comparisonBase[key];
    if (v1 === undefined && v2 === undefined) return false;
    const s1 = v1 === null || v1 === undefined ? '' : String(v1).trim();
    const s2 = v2 === null || v2 === undefined ? '' : String(v2).trim();
    return s1 !== s2;
  };

  return (
    <div className="h-full flex flex-col min-h-0 bg-white rounded-3xl overflow-hidden relative border border-slate-100">
      
      {/* 1. Header Area (Optionally hidden when embedded in modals) */}
      {!hideHeader && (
        <div className="px-6 py-4 border-b border-slate-50 flex items-center justify-between flex-shrink-0 bg-slate-50/50">
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-100 rounded-md whitespace-nowrap">
                {isCreateMode
                  ? (formValues.taxa_id ? String(formValues.taxa_id) : (language === 'zh' ? '自動分配 ID' : 'Auto ID'))
                  : data.taxa_id}
              </span>
              <h3 className="text-md font-black text-slate-800 truncate">
                {commonName || String(formValues.scientific_name || '') || (language === 'zh' ? '新增物種資料' : 'New Species Entry')}
              </h3>
            </div>
            <span className="text-[11px] text-slate-400 font-serif italic truncate mt-1">
              {String(formValues.scientific_name || data.scientific_name || '') || (language === 'zh' ? '請輸入學名並點擊自動填寫，或手動填寫各欄位' : 'Enter scientific name to auto-fill, or fill fields manually')}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {/* Reset Button */}
            {isDirty && (
              <button
                onClick={handleReset}
                disabled={saving}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-slate-500 text-xs font-bold hover:bg-slate-100 hover:border-slate-300 transition-all hover:scale-[1.02] active:scale-95 disabled:opacity-50 cursor-pointer"
                title="Reset changes"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{language === 'zh' ? '重設' : 'Reset'}</span>
              </button>
            )}

            {/* Save / Submit Button */}
            <button
              onClick={handleSave}
              disabled={!canSubmit}
              className={`flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
                canSubmit 
                  ? 'bg-emerald-600 border-emerald-500 text-white shadow-md shadow-emerald-100 hover:bg-emerald-700 hover:shadow-lg hover:shadow-emerald-200 hover:scale-[1.02] active:scale-95' 
                  : 'bg-slate-100 border-slate-100 text-slate-400 cursor-not-allowed'
              }`}
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>
                {saveButtonLabel || (
                  isCreateMode
                    ? (language === 'zh' ? '提交新增物種' : 'Submit New Species')
                    : (language === 'zh' ? '儲存變更' : 'Save Changes')
                )}
              </span>
            </button>

            {/* Close Button */}
            <button 
              onClick={onCancel}
              className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-all hover:scale-105 active:scale-95 border border-transparent hover:border-slate-100 cursor-pointer"
              title="Close Editor"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* 1.5 Auto-fill Bar for Create Mode (iNaturalist + COL + IUCN) */}
      {isCreateMode && (
        <div className="px-6 py-3.5 border-b border-emerald-100/70 bg-gradient-to-r from-emerald-50/70 via-teal-50/40 to-white flex-shrink-0 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="flex items-center gap-2 shrink-0">
              <div className="p-1.5 rounded-xl bg-emerald-600 text-white shadow-sm">
                <Wand2 className="w-3.5 h-3.5" />
              </div>
              <div className="flex flex-col">
                <span className="text-xs font-black text-emerald-900 leading-tight">
                  {language === 'zh' ? '學名自動填寫' : 'Auto-fill by Scientific Name'}
                </span>
                <span className="text-[10px] font-semibold text-emerald-700/75 leading-tight">
                  iNaturalist · COL · IUCN · eBird
                </span>
              </div>
            </div>

            <div className="flex-1 flex items-center gap-2">
              <input
                type="text"
                value={String(formValues.scientific_name || '')}
                onChange={(e) => handleFieldChange('scientific_name', e.target.value, 'text')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleAutoFillByScientificName();
                  }
                }}
                placeholder={language === 'zh' ? '輸入學名，例如：Amolops hongkongensis' : 'Enter scientific name, e.g. Amolops hongkongensis'}
                className="flex-1 min-w-0 bg-white border border-emerald-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 rounded-xl px-3.5 py-2 text-xs font-bold italic text-slate-800 placeholder:not-italic placeholder:font-medium placeholder:text-slate-400 outline-none shadow-2xs"
              />
              <button
                type="button"
                onClick={() => void handleAutoFillByScientificName()}
                disabled={lookupLoading || !String(formValues.scientific_name || '').trim()}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm shadow-emerald-200 transition-all hover:scale-[1.02] active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100 shrink-0 cursor-pointer"
              >
                {lookupLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{language === 'zh' ? '查詢中...' : 'Syncing...'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{language === 'zh' ? '自動填寫' : 'Auto-fill'}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {lookupStatus && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs flex flex-col gap-1.5 border ${
                lookupStatus.type === 'success'
                  ? 'bg-emerald-50/90 border-emerald-200 text-emerald-900'
                  : lookupStatus.type === 'warning'
                    ? 'bg-amber-50/90 border-amber-200 text-amber-900'
                    : 'bg-rose-50/90 border-rose-200 text-rose-800'
              }`}
            >
              <div className="flex items-center gap-2 font-bold">
                {lookupStatus.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className={`w-4 h-4 shrink-0 ${lookupStatus.type === 'warning' ? 'text-amber-600' : 'text-rose-600'}`} />
                )}
                <span>{lookupStatus.message}</span>
              </div>

              {lookupStatus.meta && (
                <div className="flex flex-wrap items-center gap-2 pl-6 text-[11px] font-semibold">
                  <span className={`px-2 py-0.5 rounded-md border ${lookupStatus.meta.inatFound ? 'bg-white border-emerald-200 text-emerald-700' : 'bg-white/70 border-slate-200 text-slate-500'}`}>
                    iNat: {lookupStatus.meta.inatFound ? `#${formValues.inat_id}` : (language === 'zh' ? '未找到' : 'Not found')}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md border ${lookupStatus.meta.colFound ? 'bg-white border-emerald-200 text-emerald-700' : 'bg-white/70 border-slate-200 text-slate-500'}`}
                    title={lookupStatus.meta.colDatasetVersion
                      ? `Catalogue of Life ${lookupStatus.meta.colDatasetAlias || ''} (${lookupStatus.meta.colDatasetVersion}, key: ${lookupStatus.meta.colDatasetKey || ''})`.trim()
                      : undefined}
                  >
                    COL{lookupStatus.meta.colDatasetAlias ? ` (${lookupStatus.meta.colDatasetAlias})` : ''}: {lookupStatus.meta.colFound ? String(formValues.col_usage_id || '') : (lookupStatus.meta.colRemark || (language === 'zh' ? '未找到' : 'Not found'))}
                  </span>
                  <span className={`px-2 py-0.5 rounded-md border ${lookupStatus.meta.iucnLabel ? 'bg-white border-emerald-200 text-emerald-700' : 'bg-white/70 border-slate-200 text-slate-500'}`}>
                    IUCN: {lookupStatus.meta.iucnLabel
                      ? `${lookupStatus.meta.iucnCode ? `${lookupStatus.meta.iucnCode} - ` : ''}${lookupStatus.meta.iucnLabel}${lookupStatus.meta.iucnYear ? ` (${lookupStatus.meta.iucnYear})` : ''}`
                      : (lookupStatus.meta.iucnRemark || (language === 'zh' ? '無評估紀錄' : 'Not evaluated'))}
                  </span>
                  {lookupStatus.meta.isAves && (
                    <span className={`px-2 py-0.5 rounded-md border ${lookupStatus.meta.ebirdFound ? 'bg-white border-emerald-200 text-emerald-700' : 'bg-white/70 border-slate-200 text-slate-500'}`}>
                      eBird: {lookupStatus.meta.ebirdFound
                        ? lookupStatus.meta.ebirdSpeciesCode
                        : (lookupStatus.meta.ebirdRemark || (language === 'zh' ? '未找到' : 'Not found'))}
                    </span>
                  )}
                  {lookupStatus.meta.nameWasRevised && (
                    <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-700">
                      {language === 'zh'
                        ? `學名已修訂：${lookupStatus.meta.originalName} → ${lookupStatus.meta.resolvedName}`
                        : `Revised: ${lookupStatus.meta.originalName} → ${lookupStatus.meta.resolvedName}`}
                    </span>
                  )}
                </div>
              )}

              {lookupStatus.meta?.existingSpecies && (
                <div className="pl-6 text-[11px] font-black text-amber-800">
                  {language === 'zh'
                    ? `⚠️ 注意：資料庫中已存在相同物種（${lookupStatus.meta.existingSpecies.taxa_id} - ${lookupStatus.meta.existingSpecies.scientific_name}${lookupStatus.meta.existingSpecies.common_name_chi ? ` / ${lookupStatus.meta.existingSpecies.common_name_chi}` : ''}），請確認是否重複新增！`
                    : `⚠️ Warning: A matching species already exists (${lookupStatus.meta.existingSpecies.taxa_id} - ${lookupStatus.meta.existingSpecies.scientific_name}). Please check before submitting!`}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Save Error Banner */}
      {saveError && (
        <div className="mx-6 mt-3 px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center justify-between gap-2 flex-shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="break-all">{saveError}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveError(null)}
            className="p-1 text-rose-400 hover:text-rose-600 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2. Body Area (Split into Left Tabs and Right Fields Scroll) */}
      <div className="flex-1 flex min-h-0">
        
        {/* Left Tabs Column */}
        <div className="w-1/4 min-w-[150px] border-r border-slate-50 py-4 flex flex-col gap-1.5 bg-slate-50/20">
          {finalGroups.map(group => {
            const hasGroupDirty = group.fields.some(f => checkIsDirty(f.key)) || (group.id === additionalTab?.id && !!additionalTab.dirty);
            return (
              <button
                key={group.id}
                onClick={() => setActiveTab(group.id)}
                className={`w-[calc(100%-16px)] mx-2 px-3 py-2.5 rounded-xl font-bold text-xs flex items-center justify-between gap-2 transition-all text-left outline-none relative cursor-pointer ${
                  activeTab === group.id
                    ? 'bg-white text-emerald-700 shadow-sm border border-slate-100'
                    : 'text-slate-500 hover:bg-slate-100/60 hover:text-slate-700 border border-transparent active:scale-[0.98]'
                }`}
              >
                {activeTab === group.id && (
                  <motion.div 
                    layoutId="active-editor-tab-indicator"
                    className="absolute left-[-2px] top-2.5 bottom-2.5 w-0.5 bg-emerald-500 rounded-full"
                    transition={{ type: "spring", stiffness: 300, damping: 30 }}
                  />
                )}
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={activeTab === group.id ? 'text-emerald-600' : 'text-slate-400 transition-colors group-hover:text-slate-600'}>
                    {group.icon}
                  </span>
                  <span className="truncate">
                    {language === 'zh' ? group.nameChi : group.nameEng}
                  </span>
                </div>

                {hasGroupDirty && (
                  <span 
                    className="w-2 h-2 rounded-full bg-emerald-500 shadow-sm shadow-emerald-400 animate-pulse shrink-0" 
                    title={language === 'zh' ? '包含修訂欄位' : 'Contains modified fields'}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Right Fields Scroll Column */}
        <div className="flex-1 overflow-y-auto p-6 custom-scrollbar bg-white">
          {additionalTab?.id === currentGroup.id ? additionalTab.content : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
            
            {currentGroup.fields.map(field => {
              let val = formValues[field.key] ?? '';
              
              // 動態計算分類學中文翻譯 (門、綱、目、科、屬、非正式群組、植物類別)
              const taxonomyChiKeys = ['phylum_chi', 'class_chi', 'order_chi', 'family_chi', 'genus_chi', 'informal_group_chi', 'category_chi'];
              if (taxonomyChiKeys.includes(field.key)) {
                const rank = field.key.replace('_chi', '');
                const engKey = rank === 'informal_group' ? 'informal_group_eng' : `${rank}_eng`;
                const engVal = formValues[engKey];
                if (engVal) {
                  const taxaType = table === 'plant_species'
                    ? 'flora'
                    : table === 'fungi_species'
                      ? 'fungi'
                      : table === 'algae_species'
                        ? 'algae'
                        : 'fauna';
                  val = getTaxonomyChi(rank, taxaType, String(engVal)) || '';
                }
              }

              const currentTaxaGroup = String(formValues.taxa_group || data?.taxa_group || '').trim().toUpperCase();
              const currentClassEng = String(formValues.class_eng || data?.class_eng || '').trim().toUpperCase();
              const isBirdOnlyFieldDisabled =
                (field.key === 'ebird_species_code' || field.key === 'hkbws_cat') &&
                currentTaxaGroup !== 'BIRD' &&
                currentClassEng !== 'AVES';
              const isReadOnly = field.readOnly || isBirdOnlyFieldDisabled;
              const isTextarea = field.type === 'textarea';
              const isSelect = field.type === 'select';
              const isMonths = field.type === 'months';
              const label = language === 'zh' ? field.labelChi : field.labelEng;
              const isFieldDirty = checkIsDirty(field.key);
              const isBilingualField = field.key.endsWith('_chi') || field.key.endsWith('_eng');
              const useFullWidth = isMonths || (isTextarea && !isBilingualField) || field.key === 'similar_species' || field.key === 'reference_codes' || field.key === 'gallery_images';

              return (
                <div 
                  key={field.key} 
                  className={`flex flex-col gap-1.5 p-2.5 rounded-2xl transition-all ${
                    isFieldDirty 
                      ? 'bg-emerald-50/30 border border-emerald-300/70 shadow-sm ring-1 ring-emerald-500/20' 
                      : 'border border-transparent'
                  } ${useFullWidth ? 'md:col-span-2' : ''}`}
                >
                  <label className="text-[10px] font-black uppercase tracking-wider flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5">
                      {isReadOnly && <Lock className="w-3 h-3 text-slate-300" />}
                      <span className={isFieldDirty ? 'text-emerald-700 font-black' : 'text-slate-400'}>{label}</span>
                      {profile?.role === 'admin' && (
                        <span className="text-[8px] font-mono opacity-50 lowercase">({field.key})</span>
                      )}
                    </div>

                    {isFieldDirty && (
                      <span 
                        className="px-1.5 py-0.5 bg-emerald-100 text-emerald-800 text-[8px] font-black rounded-md uppercase tracking-wider ring-1 ring-emerald-200" 
                        title={language === 'zh' ? '已修改' : 'Modified'} 
                      >
                        {language === 'zh' ? '已修訂' : 'MODIFIED'}
                      </span>
                    )}
                  </label>

                  {isReadOnly ? (
                    <div 
                      className={`border rounded-xl px-4 py-2.5 text-xs font-semibold select-none flex items-center justify-between cursor-not-allowed group/readonly ${
                        isFieldDirty ? 'bg-emerald-100/50 border-emerald-300 text-emerald-900 font-bold' : 'bg-slate-50/80 border-slate-100 text-slate-400'
                      }`}
                      title={isBirdOnlyFieldDisabled ? 'Bird only' : (language === 'zh' ? '此為系統唯讀欄位' : 'This field is read-only')}
                    >
                      <span className="font-mono opacity-80">
                        {val !== null && val !== undefined ? String(val) : ''}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {isBirdOnlyFieldDisabled && (
                          <span className="text-[10px] text-amber-600 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded font-sans font-bold">
                            Bird only
                          </span>
                        )}
                        <Lock className="w-3.5 h-3.5 text-slate-300 group-hover/readonly:text-slate-400 transition-colors" />
                      </div>
                    </div>
                  ) : (field.key === 'life_mode_eng' || field.key === 'life_mode_chi') && table === 'fungi_species' ? (
                    (() => {
                      const resolveChiForEng = (eng: string) => {
                        const mapped = getTaxonomyChi('life_mode', 'fungi', eng);
                        return mapped && mapped !== eng
                          ? mapped
                          : (FUNGI_LIFE_MODE_FALLBACK_CHI[eng] ?? eng);
                      };
                      const selectedEngModes = parseFungiLifeModes(formValues.life_mode_eng);
                      const isChiField = field.key === 'life_mode_chi';
                      const options = FUNGI_LIFE_MODE_OPTIONS.map((eng) => {
                        const chi = resolveChiForEng(eng);
                        return isChiField
                          ? { value: eng, label: chi }
                          : { value: eng, label: eng };
                      });
                      return (
                        <CustomMultiSelect
                          selectedValues={selectedEngModes}
                          onChange={(nextEngModes) => {
                            handleFieldChange('life_mode_eng', nextEngModes.join(', '), 'select');
                          }}
                          options={options}
                          separator={isChiField ? '、' : ', '}
                          isFieldDirty={isFieldDirty}
                          language={language}
                        />
                      );
                    })()
                  ) : isMonths ? (
                    (() => {
                      const rawMonths = Array.isArray(val) ? val : [];
                      const selectedMonths = Array.from(
                        new Set(
                          rawMonths
                            .map((m) => Number(m))
                            .filter((m) => Number.isInteger(m) && m >= 1 && m <= 12)
                        )
                      ).sort((a, b) => a - b);
                      const updateMonths = (nextMonths: number[]) => {
                        const normalized = Array.from(
                          new Set(nextMonths.filter((m) => Number.isInteger(m) && m >= 1 && m <= 12))
                        ).sort((a, b) => a - b);
                        setFormValues(prev => ({
                          ...prev,
                          [field.key]: normalized.length > 0 ? normalized : null,
                        }));
                      };
                      const toggleMonth = (month: number) => {
                        if (selectedMonths.includes(month)) {
                          updateMonths(selectedMonths.filter((m) => m !== month));
                        } else {
                          updateMonths([...selectedMonths, month]);
                        }
                      };
                      return (
                        <div className="space-y-2">
                          <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((month) => {
                              const active = selectedMonths.includes(month);
                              return (
                                <button
                                  key={month}
                                  type="button"
                                  onClick={() => toggleMonth(month)}
                                  className={`py-2 rounded-xl text-xs font-black tabular-nums border transition-all cursor-pointer ${
                                    active
                                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                      : 'bg-slate-50/70 text-slate-500 border-slate-200/80 hover:bg-white hover:border-emerald-300 hover:text-emerald-700'
                                  }`}
                                >
                                  {language === 'zh' ? `${month}月` : month}
                                </button>
                              );
                            })}
                          </div>
                          <div className="flex items-center justify-between text-[10px] font-bold text-slate-400">
                            <span>
                              {selectedMonths.length > 0
                                ? (language === 'zh'
                                  ? `已選：${selectedMonths.map((m) => `${m}月`).join('、')}`
                                  : `Selected: ${selectedMonths.join(', ')}`)
                                : (language === 'zh' ? '尚未選擇月份' : 'No months selected')}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => updateMonths([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])}
                                className="text-emerald-600 hover:underline cursor-pointer"
                              >
                                {language === 'zh' ? '全年' : 'All'}
                              </button>
                              {selectedMonths.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => updateMonths([])}
                                  className="text-slate-400 hover:text-rose-500 hover:underline cursor-pointer"
                                >
                                  {language === 'zh' ? '清除' : 'Clear'}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })()
                  ) : isSelect ? (
                    <CustomSelect
                      value={String(val ?? '')}
                      onChange={(newVal) => handleFieldChange(field.key, newVal, field.type)}
                      options={field.options || []}
                      isFieldDirty={isFieldDirty}
                      language={language}
                    />
                  ) : isTextarea ? (
                    <div className="relative">
                      <textarea
                        value={String(val)}
                        onChange={(e) => handleFieldChange(field.key, e.target.value, field.type)}
                        rows={5}
                        className={`w-full focus:bg-white border rounded-xl px-4 py-3 text-xs font-semibold resize-y transition-[border-color,box-shadow] focus:outline-none focus:ring-1 custom-scrollbar leading-relaxed ${
                          isFieldDirty 
                            ? 'border-emerald-400 font-bold bg-white text-emerald-950 focus:border-emerald-500 focus:ring-emerald-500/20 shadow-xs' 
                            : 'bg-slate-50/50 hover:bg-slate-50 border-slate-100 hover:border-slate-200 focus:border-emerald-400 focus:ring-emerald-400'
                        }`}
                        placeholder={language === 'zh' ? `請輸入 ${label}...` : `Enter ${label}...`}
                      />
                      <div className="absolute right-2.5 bottom-2.5 pointer-events-none text-slate-400 opacity-60">
                        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" xmlns="http://www.w3.org/2000/svg">
                          <path d="M8 2L2 8M8 5L5 8M8 8H8.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                        </svg>
                      </div>
                    </div>
                  ) : field.key === 'gallery_images' ? (
                    <SpeciesGalleryPicker
                      value={selectedGalleryImages}
                      credits={formValues.gallery_image_credits ?? {}}
                      metadata={formValues.gallery_image_metadata ?? {}}
                      photos={galleryPhotos}
                      taxaId={effectiveTaxaId ?? ''}
                      supabase={supabase}
                      isLoading={isLoadingGalleryPhotos}
                      hasMore={hasMoreGalleryPhotos}
                      dataScope={galleryPhotoScope}
                      hasHkPhotos={hasHkGalleryPhotos}
                      hasInatId={!!effectiveInatId}
                      onLoadMore={loadMoreGalleryPhotos}
                      onScopeChange={setGalleryPhotoScope}
                      onChange={handleGalleryImagesChange}
                      language={language}
                    />
                  ) : field.key === 'similar_species' ? (
                    <SimilarSpeciesPicker
                      value={String(val)}
                      onChange={(newVal) => handleFieldChange(field.key, newVal, field.type)}
                      table={table}
                      supabase={supabase}
                      language={language}
                    />
                  ) : field.key === 'reference_codes' ? (
                    <ReferencePicker
                      value={String(val)}
                      onChange={(newVal) => handleFieldChange(field.key, newVal, field.type)}
                      supabase={supabase}
                      language={language}
                    />
                  ) : (
                    <div className="flex gap-2 w-full items-center">
                      <input
                        type={field.type === 'number' ? 'number' : 'text'}
                        value={String(val)}
                        onChange={(e) => handleFieldChange(field.key, e.target.value, field.type)}
                        className={`flex-1 min-w-0 focus:bg-white border rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors duration-200 focus:outline-none focus:ring-1 ${
                          isFieldDirty 
                            ? 'border-emerald-400 font-bold bg-white text-emerald-950 focus:border-emerald-500 focus:ring-emerald-500/20 shadow-xs' 
                            : 'bg-slate-50/50 hover:bg-slate-50 border-slate-100 hover:border-slate-200 focus:border-emerald-400 focus:ring-emerald-400'
                        }`}
                        placeholder={language === 'zh' ? `請輸入 ${label}...` : `Enter ${label}...`}
                      />
                      {(field.key === 'col_usage_id' || field.key === 'inat_id' || field.key === 'ebird_species_code') && (
                        <a
                          href={
                            val 
                              ? (field.key === 'col_usage_id'
                                  ? `https://www.catalogueoflife.org/data/taxon/${val}`
                                  : field.key === 'ebird_species_code'
                                  ? `https://ebird.org/species/${val}`
                                  : `https://www.inaturalist.org/taxa/${val}`)
                              : undefined
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`flex items-center justify-center p-2.5 rounded-xl border transition-all shrink-0 select-none ${
                            val 
                              ? 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-emerald-50 hover:text-emerald-600 hover:border-emerald-200 hover:scale-[1.02] active:scale-95 cursor-pointer' 
                              : 'bg-slate-50/50 border-slate-100 text-slate-300 cursor-not-allowed'
                          }`}
                          onClick={(e) => {
                            if (!val) e.preventDefault();
                          }}
                          title={val ? (language === 'zh' ? '開啟外部連結' : 'Open external link') : (language === 'zh' ? '請先輸入 Code / ID' : 'Please enter Code / ID first')}
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      )}
                    </div>
                  )}
                  {/* 8. 當欄位被修改 (isFieldDirty) 時，下方顯示標準 Publish Data 參考卡片（新增模式不顯示） */}
                  {!isCreateMode && isFieldDirty && (() => {
                    const pubVal = publishedOriginal ? publishedOriginal[field.key] : originalValues[field.key];
                    const pubDisplayVal = pubVal === null || pubVal === undefined || String(pubVal).trim() === ''
                      ? (language === 'zh' ? '（原本為空 / 未設定）' : '(Empty / Not set originally)')
                      : String(pubVal);

                    return (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="mt-1.5 p-3 bg-amber-50/70 border border-amber-200/80 rounded-xl text-xs space-y-1 shadow-2xs"
                      >
                        <div className="flex items-center gap-1.5 font-bold text-amber-900">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                          <span>{language === 'zh' ? 'Publish Data (發布正本參考)：' : 'Publish Data (Current Version):'}</span>
                        </div>
                        <div className="text-amber-950 font-medium whitespace-pre-wrap break-words leading-relaxed pl-2.5 font-sans selection:bg-amber-200">
                          {pubDisplayVal}
                        </div>
                      </motion.div>
                    );
                  })()}
                </div>
              );
            })}

          </div>
          )}
        </div>

      </div>
    </div>
  );
}

// Scoped style overrides for clean single gray resizer handle
if (typeof document !== 'undefined') {
  const styleId = 'species-detail-editor-custom-styles';
  if (!document.getElementById(styleId)) {
    const styleEl = document.createElement('style');
    styleEl.id = styleId;
    styleEl.innerHTML = `
      textarea::-webkit-resizer {
        display: none !important;
        background: transparent !important;
      }
    `;
    document.head.appendChild(styleEl);
  }
}
