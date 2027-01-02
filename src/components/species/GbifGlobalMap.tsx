'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Map, { Source, Layer, type MapRef } from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Globe2, Loader2, AlertCircle, Info, ExternalLink } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useLanguage } from '@/context/LanguageContext';
import { useMobileCooperativeGestures } from '@/hooks/useMobileCooperativeGestures';

interface GbifGlobalMapProps {
  scientificName: string;
  kingdom?: string;
  onEmptyChange?: (isEmpty: boolean) => void;
}

const SPECIES_LEVEL_RANKS = new Set(['SPECIES', 'SUBSPECIES', 'VARIETY', 'FORM']);
// Catalogue of Life (COL) checklistKey，與新版 GBIF 網站預設使用的多分類名錄一致
const GBIF_COL_CHECKLIST_KEY = '7ddf754f-d193-4cc9-b351-99906754a03b';

interface GbifResolvedTaxon {
  taxonKey: string;
  matchedName: string;
  checklistKey: string | null;
}

function isSpeciesLevelQuery(name: string): boolean {
  const normalized = name.trim().replace(/\s+/g, ' ');
  const parts = normalized.split(' ');
  if (parts.length < 2) return false;
  const secondToken = parts[1].toLowerCase().replace(/\.$/, '');
  return secondToken !== 'sp' && secondToken !== 'spp';
}

const CARTO_API_KEY = process.env.NEXT_PUBLIC_CARTO_API_KEY || '';
const CARTO_KEY_PARAM = CARTO_API_KEY ? `?key=${CARTO_API_KEY}` : '';

const MAP_SOURCES = {
  osm: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  esri: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  cartoLight: `https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png${CARTO_KEY_PARAM}`,
  cartoDark: `https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png${CARTO_KEY_PARAM}`,
  googleStreets: 'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
  googleSatellite: 'https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
  googleHybrid: 'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
  googleTerrain: 'https://mt1.google.com/vt/lyrs=p&x={x}&y={y}&z={z}',
};

const createRasterStyle = (sources: { id: string; tiles: string[]; attribution?: string }[]) => ({
  version: 8 as const,
  sources: sources.reduce((acc, s) => ({
    ...acc,
    [s.id]: {
      type: 'raster',
      tiles: s.tiles,
      tileSize: 256,
      attribution: s.attribution || ''
    }
  }), {}),
  layers: sources.map(s => ({
    id: s.id,
    type: 'raster',
    source: s.id,
    minzoom: 0,
    maxzoom: 20
  }))
});

const BASEMAPS = [
  {
    id: 'carto-light',
    name: { zh: 'Carto 亮色', en: 'Carto Light' },
    preview: `https://a.basemaps.cartocdn.com/light_all/13/6694/3574.png${CARTO_KEY_PARAM}`,
    attributionText: '© CARTO | MapLibre',
    style: createRasterStyle([{ id: 'carto-light', tiles: [MAP_SOURCES.cartoLight] }])
  },
  {
    id: 'carto-dark',
    name: { zh: 'Carto 深色', en: 'Carto Dark' },
    preview: `https://a.basemaps.cartocdn.com/dark_all/13/6694/3574.png${CARTO_KEY_PARAM}`,
    attributionText: '© CARTO | MapLibre',
    style: createRasterStyle([{ id: 'carto-dark', tiles: [MAP_SOURCES.cartoDark] }])
  },
  {
    id: 'osm',
    name: { zh: 'OpenStreetMap', en: 'OpenStreetMap' },
    preview: 'https://tile.openstreetmap.org/13/6694/3574.png',
    attributionText: '© OpenStreetMap | MapLibre',
    style: createRasterStyle([{ id: 'osm', tiles: [MAP_SOURCES.osm] }])
  },
  {
    id: 'esri-sat',
    name: { zh: 'Esri 衛星圖', en: 'Esri Satellite' },
    preview: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/13/3574/6694',
    attributionText: '© Esri | MapLibre',
    style: createRasterStyle([{ id: 'esri-sat', tiles: [MAP_SOURCES.esri] }])
  },
  {
    id: 'google-streets',
    name: { zh: 'Google 街道', en: 'Google Streets' },
    preview: 'https://mt1.google.com/vt/lyrs=m&x=6694&y=3574&z=13',
    attributionText: '© Google Maps | MapLibre',
    style: createRasterStyle([{ id: 'google-streets', tiles: [MAP_SOURCES.googleStreets] }])
  },
  {
    id: 'google-sat',
    name: { zh: 'Google 衛星', en: 'Google Satellite' },
    preview: 'https://mt1.google.com/vt/lyrs=s&x=6694&y=3574&z=13',
    attributionText: '© Google Maps | MapLibre',
    style: createRasterStyle([{ id: 'google-sat', tiles: [MAP_SOURCES.googleSatellite] }])
  },
  {
    id: 'google-hybrid',
    name: { zh: 'Google 混合', en: 'Google Hybrid' },
    preview: 'https://mt1.google.com/vt/lyrs=y&x=6694&y=3574&z=13',
    attributionText: '© Google Maps | MapLibre',
    style: createRasterStyle([{ id: 'google-hybrid', tiles: [MAP_SOURCES.googleHybrid] }])
  },
  {
    id: 'google-terrain',
    name: { zh: 'Google 地形', en: 'Google Terrain' },
    preview: 'https://mt1.google.com/vt/lyrs=p&x=6694&y=3574&z=13',
    attributionText: '© Google Maps | MapLibre',
    style: createRasterStyle([{ id: 'google-terrain', tiles: [MAP_SOURCES.googleTerrain] }])
  },
];

export default function GbifGlobalMap({ scientificName, kingdom, onEmptyChange }: GbifGlobalMapProps) {
  const { language } = useLanguage();
  const mapRef = useRef<MapRef | null>(null);
  const attributionRef = useRef<HTMLDivElement>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [showAttribution, setShowAttribution] = useState(false);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth < 1024;
    }
    return false;
  });
  const [resolvedTaxon, setResolvedTaxon] = useState<GbifResolvedTaxon | null>(null);
  const { mapLocale, syncCooperativeGestures, showGestureHint, gestureHintText } = useMobileCooperativeGestures(
    mapRef,
    isMobile,
    language,
    mapLoaded
  );

  // 實時監聽 window resize 事件以動態切換 isMobile
  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 1024);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // 點擊外部隱藏版權資訊 (Mobile 模式)
  useEffect(() => {
    if (!isMobile) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (attributionRef.current && !attributionRef.current.contains(event.target as Node)) {
        setShowAttribution(false);
      }
    };
    if (showAttribution) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showAttribution, isMobile]);

  const currentStyle = BASEMAPS[0].style;
  const currentAttribution = BASEMAPS[0].attributionText;

  // 優先使用 GBIF v2 + Catalogue of Life (COL) 嚴格配對，若無結果再 fallback 至舊版 GBIF Backbone，嚴禁退回上層分類階級
  useEffect(() => {
    let isMounted = true;
    if (!scientificName) return;

    async function matchGbifV2Col(name: string, kingdomName?: string): Promise<GbifResolvedTaxon | null> {
      const params = new URLSearchParams({
        scientificName: name,
        checklistKey: GBIF_COL_CHECKLIST_KEY,
        strict: 'true',
      });
      if (kingdomName) {
        params.set('kingdom', kingdomName);
      }

      const res = await fetch(`https://api.gbif.org/v2/species/match?${params.toString()}`);
      if (!res.ok) return null;
      const data = await res.json();

      const matchType = data.diagnostics?.matchType;
      const isInvalidMatchType =
        !matchType || matchType === 'NONE' || matchType === 'HIGHERRANK';
      if (isInvalidMatchType) return null;

      const targetUsage = data.acceptedUsage || data.usage;
      const resolvedKey = targetUsage?.key ? String(targetUsage.key) : null;
      const resolvedRank = targetUsage?.rank ? String(targetUsage.rank).toUpperCase() : '';

      const requiresSpeciesRank = isSpeciesLevelQuery(name);
      if (!resolvedKey || (requiresSpeciesRank && !SPECIES_LEVEL_RANKS.has(resolvedRank))) {
        return null;
      }

      return {
        taxonKey: resolvedKey,
        matchedName: targetUsage.name || targetUsage.canonicalName || name,
        checklistKey: GBIF_COL_CHECKLIST_KEY,
      };
    }

    async function matchGbifV1Backbone(name: string, kingdomName?: string): Promise<GbifResolvedTaxon | null> {
      const params = new URLSearchParams({
        name,
        strict: 'true',
      });
      if (kingdomName) {
        params.set('kingdom', kingdomName);
      }

      const res = await fetch(`https://api.gbif.org/v1/species/match?${params.toString()}`);
      if (!res.ok) return null;
      const data = await res.json();

      const resolvedKey =
        data.status === 'SYNONYM' && data.acceptedUsageKey
          ? String(data.acceptedUsageKey)
          : data.usageKey
            ? String(data.usageKey)
            : null;

      const isInvalidMatchType =
        !data.matchType || data.matchType === 'NONE' || data.matchType === 'HIGHERRANK';

      const requiresSpeciesRank = isSpeciesLevelQuery(name);
      const isInvalidRank =
        requiresSpeciesRank &&
        (!data.rank || !SPECIES_LEVEL_RANKS.has(String(data.rank).toUpperCase()));

      if (!resolvedKey || isInvalidMatchType || isInvalidRank) {
        return null;
      }

      return {
        taxonKey: resolvedKey,
        matchedName: data.scientificName || data.canonicalName || name,
        checklistKey: null,
      };
    }

    async function fetchGbifData() {
      try {
        setLoading(true);
        setError(null);
        setResolvedTaxon(null);

        const trimmedName = scientificName.trim();
        const trimmedKingdom = kingdom?.trim() || undefined;

        let matched = await matchGbifV2Col(trimmedName, trimmedKingdom);
        if (!matched) {
          matched = await matchGbifV1Backbone(trimmedName, trimmedKingdom);
        }

        if (!matched) {
          if (isMounted) {
            setError(
              language === 'zh'
                ? 'GBIF 資料庫暫無此物種的獨立全球分布數據'
                : 'No species-level GBIF distribution data available'
            );
            setLoading(false);
          }
          return;
        }

        if (isMounted) {
          setResolvedTaxon(matched);
          setLoading(false);
        }
      } catch {
        if (isMounted) {
          setError(language === 'zh' ? '無法載入 GBIF 地圖數據' : 'Failed to load GBIF map');
          setLoading(false);
        }
      }
    }

    fetchGbifData();

    return () => {
      isMounted = false;
    };
  }, [scientificName, kingdom, language]);

  const taxonKey = resolvedTaxon?.taxonKey ?? null;
  const matchedName = resolvedTaxon?.matchedName ?? null;
  const checklistKey = resolvedTaxon?.checklistKey ?? null;

  const tileUrl = taxonKey
    ? `https://api.gbif.org/v2/map/occurrence/density/{z}/{x}/{y}@2x.png?srs=EPSG:3857${
        checklistKey ? `&checklistKey=${encodeURIComponent(checklistKey)}` : ''
      }&taxonKey=${encodeURIComponent(taxonKey)}&style=purpleWhite.poly&bin=square&squareSize=128`
    : null;
  const gbifTiles = useMemo(() => (tileUrl ? [tileUrl] : null), [tileUrl]);

  const rawGbifUrl = taxonKey
    ? checklistKey
      ? `https://www.gbif.org/occurrence/search?taxonKey=${encodeURIComponent(taxonKey)}&view=map`
      : `https://www.gbif.org/occurrence/search?taxon_key=${encodeURIComponent(taxonKey)}&view=map`
    : null;

  const speciesGbifUrl = taxonKey
    ? checklistKey
      ? `https://www.gbif.org/occurrence/search?taxonKey=${encodeURIComponent(taxonKey)}&view=map`
      : `https://www.gbif.org/species/${encodeURIComponent(taxonKey)}`
    : 'https://www.gbif.org';

  const isGbifEmpty = !loading && Boolean(error);

  useEffect(() => {
    onEmptyChange?.(isGbifEmpty);
  }, [isGbifEmpty, onEmptyChange]);

  if (isGbifEmpty) {
    return null;
  }

  return (
    <div id="gbif-map-container" className="rounded-[2rem] sm:rounded-[2.5rem] shadow-sm relative w-full h-[420px] sm:h-[550px] overflow-hidden bg-slate-100 border border-slate-200 group">
      <style jsx global>{`
        .maplibregl-ctrl-top-right { margin-top: 12px; margin-right: 12px; }
        .maplibregl-ctrl-bottom-right { margin-bottom: 12px; margin-right: 12px; }
        .maplibregl-ctrl-group { border-radius: 12px !important; border: none !important; box-shadow: 0 4px 12px rgba(0,0,0,0.1) !important; }
        #gbif-map-container .maplibregl-cooperative-gesture-screen { display: none !important; }
      `}</style>

      {/* 左上角標題 Badge */}
      <div className="absolute top-4 left-4 z-30 flex items-center gap-2 bg-white/95 backdrop-blur-md border border-slate-200/80 shadow-lg rounded-2xl px-3 py-1.5 text-xs font-bold text-slate-800">
        <Globe2 className="w-4 h-4 text-emerald-600" />
        <span>{language === 'zh' ? 'GBIF 全球分布地圖' : 'GBIF Global Distribution Map'}</span>
      </div>

      {/* 地圖 View */}
      <Map
        ref={mapRef}
        style={{
          position: 'absolute',
          top: -1,
          left: -1,
          width: 'calc(100% + 2px)',
          height: 'calc(100% + 2px)'
        }}
        initialViewState={{
          longitude: 15,
          latitude: 20,
          zoom: isMobile ? 0 : 0.6
        }}
        maxZoom={7}
        dragRotate={false}
        touchPitch={false}
        mapStyle={currentStyle as unknown as import('maplibre-gl').StyleSpecification}
        cooperativeGestures={isMobile}
        locale={mapLocale}
        attributionControl={false}
        onLoad={(e) => {
          setMapLoaded(true);
          syncCooperativeGestures(e.target);
        }}
      >
        {gbifTiles && (
          <Source
            id={`gbif-raster-${taxonKey}`}
            type="raster"
            tiles={gbifTiles}
            tileSize={256}
            minzoom={0}
            maxzoom={7}
          >
            <Layer
              id="gbif-green-layer"
              type="raster"
              paint={{
                'raster-opacity': 0.85,
                'raster-resampling': 'nearest'
              }}
            />
          </Source>
        )}
      </Map>

      {/* Mobile 單指觸控防閃爍輕量提示膠囊 */}
      <AnimatePresence>
        {showGestureHint && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.18 }}
            className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 z-30 flex justify-center px-4"
          >
            <div className="rounded-full bg-slate-900/80 px-4 py-2 text-xs font-bold text-white shadow-lg">
              {gestureHintText}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 左下角 Attribution Info 按鈕 (與 SpeciesMap.tsx 同款) */}
      <div
        ref={attributionRef}
        className={`absolute ${isMobile ? 'bottom-4 left-4' : 'bottom-6 left-6'} z-40`}
        onMouseEnter={() => !isMobile && setShowAttribution(true)}
        onMouseLeave={() => !isMobile && setShowAttribution(false)}
      >
        <div className="relative flex flex-col items-start">
          <AnimatePresence>
            {showAttribution && (
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.9 }}
                className="mb-2 p-3 bg-slate-900/90 backdrop-blur-md border border-white/10 text-white text-[10px] rounded-2xl shadow-2xl flex flex-col gap-2 whitespace-nowrap min-w-[220px]"
              >
                {/* GBIF Occurrence Data Attribution */}
                <div className="flex items-center justify-between gap-3 pb-1.5 border-b border-white/10">
                  <span className="text-emerald-400 font-bold">&copy; GBIF Occurrence Data</span>
                  <a
                    href={speciesGbifUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold text-[9px] transition-all shadow-xs"
                  >
                    <ExternalLink className="w-2.5 h-2.5" />
                    <span>GBIF.org</span>
                  </a>
                </div>

                {matchedName && taxonKey && (
                  <div className="text-slate-200 text-[9px] font-mono">
                    {matchedName} (#{taxonKey})
                  </div>
                )}

                {/* Basemap Credit */}
                <div className="text-slate-300 text-[9px] opacity-80 font-mono">
                  {currentAttribution}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <button
            onClick={() => isMobile && setShowAttribution(!showAttribution)}
            className={`${isMobile ? 'w-7 h-7' : 'w-8 h-8'} bg-white/90 backdrop-blur-md border border-slate-200 rounded-full flex items-center justify-center text-slate-500 shadow-lg hover:bg-white transition-colors active:scale-95 cursor-pointer`}
            title={language === 'zh' ? '數據來源與條款聲明' : 'Data Credit & Terms'}
          >
            <Info className={`${isMobile ? 'w-4 h-4' : 'w-5 h-5'}`} />
          </button>
        </div>
      </div>

      {/* 右下角 GBIF 原始數據來源連結按鈕 */}
      {rawGbifUrl && !loading && !error && (
        <div className={`absolute ${isMobile ? 'bottom-4 right-4' : 'bottom-6 right-6'} z-40`}>
          <a
            href={rawGbifUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={
              matchedName && taxonKey
                ? `GBIF Raw Data: ${matchedName} (taxonKey=${taxonKey})`
                : language === 'zh'
                  ? '查看 GBIF 原始數據'
                  : 'View Raw GBIF Data'
            }
            className="inline-flex items-center gap-1.5 bg-white/95 hover:bg-emerald-50 backdrop-blur-md border border-slate-200/90 hover:border-emerald-300 text-slate-700 hover:text-emerald-700 shadow-lg rounded-2xl px-3 py-1.5 text-[11px] sm:text-xs font-bold transition-all active:scale-95"
          >
            <span>{language === 'zh' ? 'GBIF 原始數據' : 'Raw GBIF Data'}</span>
            <ExternalLink className="w-3.5 h-3.5 text-emerald-600" />
          </a>
        </div>
      )}

      {/* Loading Overlay */}
      {loading && (
        <div className="absolute inset-0 z-40 bg-slate-900/30 backdrop-blur-xs flex flex-col items-center justify-center p-4">
          <div className="bg-white/95 backdrop-blur-xl border border-slate-200 shadow-xl rounded-2xl px-5 py-4 flex items-center gap-3">
            <Loader2 className="w-5 h-5 text-emerald-600 animate-spin" />
            <span className="text-xs font-bold text-slate-700">
              {language === 'zh' ? '正在載入 GBIF 全球數據...' : 'Loading GBIF distribution data...'}
            </span>
          </div>
        </div>
      )}

      {/* Error state */}
      {error && !loading && (
        <div className="absolute inset-0 z-40 bg-slate-50 flex flex-col items-center justify-center p-4 text-center">
          <AlertCircle className="w-8 h-8 text-amber-500 mb-2" />
          <p className="text-xs font-bold text-slate-600">{error}</p>
        </div>
      )}
    </div>
  );
}
