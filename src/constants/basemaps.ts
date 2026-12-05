import type { StyleSpecification } from 'maplibre-gl';

export type BasemapCategory = 'vector' | 'raster' | 'satellite';

export const BASEMAP_CATEGORIES: {
  id: BasemapCategory;
  name: { zh: string; en: string };
}[] = [
  { id: 'vector', name: { zh: '向量底圖', en: 'Vector Tile Map' } },
  { id: 'raster', name: { zh: '柵格底圖', en: 'Raster Tile Map' } },
  { id: 'satellite', name: { zh: '衛星地圖', en: 'Satellite Map' } },
];

type Basemap = {
  id: string;
  category: BasemapCategory;
  name: { zh: string; en: string };
  preview?: string;
  previewStyleUrl?: string;
  attributionText: string;
  style?: StyleSpecification;
  styleUrl?: string;
};

const CARTO_API_KEY = process.env.NEXT_PUBLIC_CARTO_API_KEY || '';
const CARTO_KEY_PARAM = CARTO_API_KEY ? `?key=${CARTO_API_KEY}` : '';
const ARCGIS_VECTOR_STYLE_URL = '/api/map/arcgis-vector';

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

function createRasterStyle(
  sources: { id: string; tiles: string[]; attribution?: string }[],
): StyleSpecification {
  return {
    version: 8,
    sources: sources.reduce<NonNullable<StyleSpecification['sources']>>((result, source) => ({
      ...result,
      [source.id]: {
        type: 'raster',
        tiles: source.tiles,
        tileSize: 256,
        attribution: source.attribution || '',
      },
    }), {}),
    layers: sources.map((source) => ({
      id: source.id,
      type: 'raster',
      source: source.id,
      minzoom: 0,
      maxzoom: 20,
    })),
  };
}

export const BASEMAPS: Basemap[] = [
  {
    id: 'openmaptiles-bright',
    category: 'vector',
    name: { zh: 'OpenMapTiles', en: 'OpenMapTiles' },
    previewStyleUrl: '/api/map/osm-bright',
    attributionText: '© OpenMapTiles | © OpenStreetMap | © MapTiler',
    style: createRasterStyle([{ id: 'openmaptiles-bright-preview', tiles: [MAP_SOURCES.osm], attribution: '&copy; OpenStreetMap' }]),
    styleUrl: '/api/map/osm-bright',
  },
  {
    id: 'arcgis-vector',
    category: 'vector',
    name: { zh: 'Esri 向量', en: 'Esri Vector' },
    previewStyleUrl: ARCGIS_VECTOR_STYLE_URL,
    attributionText: '© Esri, TomTom, Garmin, FAO, NOAA, USGS, OpenStreetMap contributors, and the GIS User Community | MapLibre',
    styleUrl: ARCGIS_VECTOR_STYLE_URL,
  },
  {
    id: 'landsd-vector',
    category: 'vector',
    name: { zh: 'LandsD 向量', en: 'LandsD Vector' },
    preview: `https://a.basemaps.cartocdn.com/light_all/13/6694/3574.png${CARTO_KEY_PARAM}`,
    previewStyleUrl: '/api/map/landsd-vector',
    attributionText: '© Lands Department (HKSAR) | MapLibre',
    styleUrl: '/api/map/landsd-vector',
  },
  {
    id: 'carto-light',
    category: 'raster',
    name: { zh: 'Carto 亮色', en: 'Carto Light' },
    preview: `https://a.basemaps.cartocdn.com/light_all/13/6694/3574.png${CARTO_KEY_PARAM}`,
    attributionText: '© CARTO | MapLibre',
    style: createRasterStyle([{ id: 'carto-light', tiles: [MAP_SOURCES.cartoLight], attribution: '&copy; CARTO' }]),
  },
  {
    id: 'carto-dark',
    category: 'raster',
    name: { zh: 'Carto 深色', en: 'Carto Dark' },
    preview: `https://a.basemaps.cartocdn.com/dark_all/13/6694/3574.png${CARTO_KEY_PARAM}`,
    attributionText: '© CARTO | MapLibre',
    style: createRasterStyle([{ id: 'carto-dark', tiles: [MAP_SOURCES.cartoDark], attribution: '&copy; CARTO' }]),
  },
  {
    id: 'osm',
    category: 'raster',
    name: { zh: 'OpenStreetMap', en: 'OpenStreetMap' },
    preview: 'https://tile.openstreetmap.org/13/6694/3574.png',
    attributionText: '© OpenStreetMap | MapLibre',
    style: createRasterStyle([{ id: 'osm', tiles: [MAP_SOURCES.osm], attribution: '&copy; OSM' }]),
  },
  {
    id: 'google-streets',
    category: 'raster',
    name: { zh: 'Google 街道', en: 'Google Streets' },
    preview: 'https://mt1.google.com/vt/lyrs=m&x=6694&y=3574&z=13',
    attributionText: '© Google Maps | MapLibre',
    style: createRasterStyle([{ id: 'google-streets', tiles: [MAP_SOURCES.googleStreets], attribution: '&copy; Google' }]),
  },
  {
    id: 'google-terrain',
    category: 'raster',
    name: { zh: 'Google 地形', en: 'Google Terrain' },
    preview: 'https://mt1.google.com/vt/lyrs=p&x=6694&y=3574&z=13',
    attributionText: '© Google Maps | MapLibre',
    style: createRasterStyle([{ id: 'google-terrain', tiles: [MAP_SOURCES.googleTerrain], attribution: '&copy; Google' }]),
  },
  {
    id: 'hk-vector',
    category: 'raster',
    name: { zh: 'LandsD 地形圖', en: 'LandsD Topo' },
    preview: `https://a.basemaps.cartocdn.com/light_all/13/6694/3574.png${CARTO_KEY_PARAM}`,
    previewStyleUrl: '/api/map/landsd-vector?basemap=hk-vector',
    attributionText: '© Lands Department (HKSAR) | MapLibre',
    styleUrl: '/api/map/landsd-vector?basemap=hk-vector',
  },
  {
    id: 'esri-sat',
    category: 'satellite',
    name: { zh: 'Esri 衛星圖', en: 'Esri Satellite' },
    preview: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/13/3574/6694',
    attributionText: '© Esri | MapLibre',
    style: createRasterStyle([{ id: 'esri-sat', tiles: [MAP_SOURCES.esri], attribution: '&copy; Esri' }]),
  },
  {
    id: 'google-sat',
    category: 'satellite',
    name: { zh: 'Google 衛星', en: 'Google Satellite' },
    preview: 'https://mt1.google.com/vt/lyrs=s&x=6694&y=3574&z=13',
    attributionText: '© Google Maps | MapLibre',
    style: createRasterStyle([{ id: 'google-sat', tiles: [MAP_SOURCES.googleSatellite], attribution: '&copy; Google' }]),
  },
  {
    id: 'google-hybrid',
    category: 'satellite',
    name: { zh: 'Google 混合', en: 'Google Hybrid' },
    preview: 'https://mt1.google.com/vt/lyrs=y&x=6694&y=3574&z=13',
    attributionText: '© Google Maps | MapLibre',
    style: createRasterStyle([{ id: 'google-hybrid', tiles: [MAP_SOURCES.googleHybrid], attribution: '&copy; Google' }]),
  },
  {
    id: 'hk-imagery',
    category: 'satellite',
    name: { zh: 'LandsD 影像圖', en: 'LandsD Imagery' },
    preview: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/13/3574/6694',
    previewStyleUrl: '/api/map/landsd-vector?basemap=hk-imagery',
    attributionText: '© Lands Department (HKSAR) | MapLibre',
    styleUrl: '/api/map/landsd-vector?basemap=hk-imagery',
  },
];
