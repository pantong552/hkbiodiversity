import { NextResponse } from 'next/server';
import arcgisVectorStyle from '../../../../../public/map-styles/arcgis-vector/root.json';

const ARCGIS_VECTOR_TILE_SERVER_URL = 'https://basemaps.arcgis.com/arcgis/rest/services/World_Basemap_v2/VectorTileServer';
const ARCGIS_ATTRIBUTION = '© Esri, TomTom, Garmin, FAO, NOAA, USGS, OpenStreetMap contributors, and the GIS User Community';
const ARCGIS_ENGLISH_STYLE_URL = `${ARCGIS_VECTOR_TILE_SERVER_URL}/resources/styles/root.json?language=en`;

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function getEnglishTextFields(): Promise<Map<string, string>> {
  const response = await fetch(ARCGIS_ENGLISH_STYLE_URL, { next: { revalidate: 86400 } });
  if (!response.ok) {
    throw new Error(`ArcGIS English style request failed: ${response.status}`);
  }

  const englishStyle: unknown = await response.json();
  if (!isRecord(englishStyle) || !Array.isArray(englishStyle.layers)) {
    throw new Error('ArcGIS English style does not contain a layer list');
  }

  const textFields = new Map<string, string>();
  for (const layer of englishStyle.layers) {
    if (
      isRecord(layer)
      && typeof layer.id === 'string'
      && isRecord(layer.layout)
      && typeof layer.layout['text-field'] === 'string'
    ) {
      textFields.set(layer.id, layer.layout['text-field']);
    }
  }

  return textFields;
}

export async function GET(request: Request) {
  const style: unknown = structuredClone(arcgisVectorStyle);
  if (
    !isRecord(style)
    || !isRecord(style.sources)
    || !Array.isArray(style.layers)
    || typeof style.glyphs !== 'string'
    || typeof style.sprite !== 'string'
  ) {
    console.error('ArcGIS root style is invalid');
    return NextResponse.json({ error: 'Invalid ArcGIS vector style' }, { status: 502 });
  }

  const source = style.sources.esri;
  if (!isRecord(source) || source.type !== 'vector' || typeof source.url !== 'string') {
    console.error('ArcGIS root style is missing its vector tile source');
    return NextResponse.json({ error: 'Invalid ArcGIS vector tile source' }, { status: 502 });
  }

  const language = new URL(request.url).searchParams.get('language') === 'zh' ? 'zh' : 'en';
  if (language === 'en') {
    let englishTextFields: Map<string, string>;
    try {
      englishTextFields = await getEnglishTextFields();
    } catch (error) {
      console.error('Failed to load ArcGIS English label fields:', error);
      return NextResponse.json({ error: 'Unable to load ArcGIS English label fields' }, { status: 502 });
    }

    for (const layer of style.layers) {
      if (!isRecord(layer) || typeof layer.id !== 'string' || !isRecord(layer.layout)) continue;
      const currentTextField = layer.layout['text-field'];
      if (typeof currentTextField !== 'string') continue;
      layer.layout['text-field'] = englishTextFields.get(layer.id)
        || currentTextField
          .replace(/\{_name_zh_t\}/g, '{_name}')
          .replace(/\{_name_local\}/g, '{_name_global}');
    }
  }

  // 確保最底層有不透明背景圖層，避免 MapLibre 3D 地形貼圖半透明而透視出相鄰瓦片的垂直裙邊（skirt）
  if (!style.layers.some((layer) => isRecord(layer) && layer.type === 'background')) {
    style.layers.unshift({
      id: 'arcgis-background',
      type: 'background',
      paint: {
        'background-color': '#f1f5f9',
      },
    });
  }

  // 將 Hillshade 置於水體與建築物圖層之前，讓地表與山林顯示陰影，同時保留水體、建物與道路在上方
  const hillshadeBeforeLayer = style.layers.find((layer) => (
    isRecord(layer)
    && typeof layer.id === 'string'
    && layer.id === 'Water line small scale'
  ));
  if (isRecord(hillshadeBeforeLayer) && typeof hillshadeBeforeLayer.id === 'string') {
    const existingMetadata = isRecord(style.metadata) ? style.metadata : {};
    style.metadata = {
      ...existingMetadata,
      hillshadeBeforeLayerId: hillshadeBeforeLayer.id,
    };
  }

  const sourceConfig = Object.fromEntries(
    Object.entries(source).filter(([key]) => key !== 'url'),
  );
  style.sources.esri = {
    ...sourceConfig,
    tiles: [`${ARCGIS_VECTOR_TILE_SERVER_URL}/tile/{z}/{y}/{x}.pbf`],
    attribution: ARCGIS_ATTRIBUTION,
  };

  return NextResponse.json(style, {
    headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=3600' },
  });
}
