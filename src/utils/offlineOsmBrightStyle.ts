import type { StyleSpecification } from 'maplibre-gl';
import osmBrightStyle from '../../public/map-styles/osm-bright/style.json';
import { HK_PMTILES_URL } from '@/utils/offlineBasemapStore';

const HK_PMTILES_BOUNDS: [number, number, number, number] = [113.7, 22.1, 114.6, 22.65];

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function localizedName(language: 'zh' | 'en'): unknown[] {
  return language === 'zh'
    ? ['coalesce', ['get', 'name:zh-Hant'], ['get', 'name:zh'], ['get', 'name:en'], ['get', 'name']]
    : ['coalesce', ['get', 'name:en'], ['get', 'name']];
}

function containsNameField(value: unknown): boolean {
  if (typeof value === 'string') return /\{name(?::[^}]+)?\}/.test(value);
  if (!Array.isArray(value)) {
    return isRecord(value) && Object.values(value).some(containsNameField);
  }
  if (value[0] === 'get' && typeof value[1] === 'string' && value[1].startsWith('name')) return true;
  return value.some(containsNameField);
}

function localizeTextField(value: unknown, language: 'zh' | 'en'): unknown {
  if (typeof value === 'string') {
    const localizedValue = value.replace(
      /(\{name(?::[^}]+)?\})(?:\s*\{name(?::[^}]+)?\})+/g,
      '$1',
    );
    const parts = localizedValue.split(/(\{[^}]+\})/g).filter(Boolean).map((part) => {
      if (/^\{name(?::[^}]+)?\}$/.test(part)) return localizedName(language);
      const property = /^\{([^}]+)\}$/.exec(part)?.[1];
      return property ? ['get', property] : part;
    });
    return parts.length === 1 ? parts[0] : ['concat', ...parts];
  }

  if (Array.isArray(value)) {
    if (value[0] === 'coalesce' && containsNameField(value)) {
      return localizedName(language);
    }
    if (value[0] === 'get' && typeof value[1] === 'string' && value[1].startsWith('name')) {
      return localizedName(language);
    }
    return value.map((part) => localizeTextField(part, language));
  }

  if (isRecord(value) && Array.isArray(value.stops) && value.stops.every(
    (stop) => Array.isArray(stop) && stop.length === 2 && typeof stop[0] === 'number',
  )) {
    const [first, ...rest] = value.stops as [number, unknown][];
    return [
      'step',
      ['zoom'],
      localizeTextField(first[1], language),
      ...rest.flatMap(([zoom, label]) => [zoom, localizeTextField(label, language)]),
    ];
  }

  return value;
}

/**
 * 直接在前端組出離線 OSM Bright StyleSpecification，
 * 完全不依賴網路或 Cache API 內的 /api/map/osm-bright 回應。
 */
export function buildOfflineOsmBrightStyle(
  origin: string,
  language: 'zh' | 'en',
): StyleSpecification {
  const style = structuredClone(osmBrightStyle) as unknown as JsonRecord;
  const sources = (isRecord(style.sources) ? style.sources : {}) as JsonRecord;
  const rawOpenMapTiles = isRecord(sources.openmaptiles)
    ? Object.fromEntries(
        Object.entries(sources.openmaptiles).filter(([key]) => key !== 'url' && key !== 'tiles'),
      )
    : {};

  const styleAttribution = '<a href="https://openmaptiles.org/styles/osm-bright/" target="_blank" rel="noopener">OSM Bright style</a> © MapTiler';
  const dataAttribution = '© OpenMapTiles © OpenStreetMap contributors';

  sources.openmaptiles = {
    ...rawOpenMapTiles,
    type: 'vector',
    url: `pmtiles://${HK_PMTILES_URL}`,
    minzoom: 0,
    maxzoom: 15,
    bounds: HK_PMTILES_BOUNDS,
    attribution: `${dataAttribution} | ${styleAttribution}`,
  };
  style.sources = sources;

  if (Array.isArray(style.layers)) {
    for (const layer of style.layers) {
      if (
        isRecord(layer)
        && layer.source === 'openmaptiles'
        && isRecord(layer.layout)
        && containsNameField(layer.layout['text-field'])
      ) {
        layer.layout['text-field'] = localizeTextField(layer.layout['text-field'], language);
      }
    }
  }

  style.glyphs = `${origin}/api/map/fonts/{fontstack}/{range}.pbf`;
  style.sprite = `${origin}/map-styles/osm-bright/sprite`;

  return style as unknown as StyleSpecification;
}
