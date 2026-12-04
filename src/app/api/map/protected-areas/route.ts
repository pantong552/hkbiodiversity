import type { FeatureCollection } from 'geojson';
import { NextResponse } from 'next/server';
import { PROTECTED_AREA_LAYERS } from '@/constants/protected-areas';

export const runtime = 'nodejs';
export const maxDuration = 60;

const BGIS_MAP_SERVER_URL = 'https://bih.gov.hk/arcgis/rest/services/bgis/MapServer';
const HONG_KONG_BOUNDS = { west: 113.5, south: 21.5, east: 115, north: 23 };
type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPolygonFeatureCollection(value: unknown): value is FeatureCollection {
  return isRecord(value)
    && value.type === 'FeatureCollection'
    && Array.isArray(value.features)
    && value.features.every((feature) => (
      isRecord(feature)
      && feature.type === 'Feature'
      && isRecord(feature.geometry)
      && (feature.geometry.type === 'Polygon' || feature.geometry.type === 'MultiPolygon')
    ));
}

function getProtectedAreaQuery(value: string | null) {
  if (!value) return null;
  const coordinates = value.split(',').map(Number);
  if (
    coordinates.length !== 4
    || !coordinates.every(Number.isFinite)
  ) return null;
  const [west, south, east, north] = coordinates;
  if (
    west < -180
    || west >= east
    || east > 180
    || south < -90
    || south >= north
    || north > 90
  ) return null;
  return { west, south, east, north };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const layerId = url.searchParams.get('layer');
  const layer = PROTECTED_AREA_LAYERS.find(({ id }) => id === layerId);
  if (!layer) {
    return NextResponse.json({ error: 'Invalid protected-area layer' }, { status: 400 });
  }
  const scope = url.searchParams.get('scope');
  if (scope !== 'all' && scope !== 'view') {
    return NextResponse.json({ error: 'Invalid protected-area query scope' }, { status: 400 });
  }
  const bbox = scope === 'all'
    ? HONG_KONG_BOUNDS
    : getProtectedAreaQuery(url.searchParams.get('bbox'));
  const toleranceMeters = Number(url.searchParams.get('tolerance'));
  if (
    !bbox
    || !Number.isFinite(toleranceMeters)
    || toleranceMeters < 1
    || toleranceMeters > 500
  ) {
    return NextResponse.json({ error: 'Invalid protected-area map view' }, { status: 400 });
  }

  const params = new URLSearchParams({
    where: '1=1',
    geometry: `${bbox.west},${bbox.south},${bbox.east},${bbox.north}`,
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: '*',
    outSR: '4326',
    maxAllowableOffset: String(toleranceMeters / 111320),
    returnGeometry: 'true',
    f: 'geojson',
  });

  try {
    const response = await fetch(
      `${BGIS_MAP_SERVER_URL}/${layer.arcgisLayerId}/query?${params}`,
      {
        headers: { Accept: 'application/geo+json, application/json' },
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(60000)]),
      },
    );
    if (response.status === 403 || response.status === 429 || response.status === 503) {
      console.warn(`BGIS temporarily rejected ${layer.id} (${response.status})`);
      return NextResponse.json(
        { error: `BGIS temporarily rejected ${layer.id}` },
        {
          status: response.status === 429 ? 429 : 503,
          headers: { 'Retry-After': response.headers.get('retry-after') ?? '2' },
        },
      );
    }
    if (!response.ok) {
      throw new Error(`BGIS request failed for ${layer.id} (${response.status})`);
    }

    const collection: unknown = await response.json();
    if (!isPolygonFeatureCollection(collection)) {
      throw new Error(`BGIS returned invalid polygon GeoJSON for ${layer.id}`);
    }

    let responseCollection = collection;
    if (layer.id === 'country-parks' || layer.id === 'special-areas') {
      if (!collection.features.every((feature) => (
        typeof feature.properties?.CP_En === 'string'
      ))) {
        throw new Error(`BGIS returned unclassified country park features for ${layer.id}`);
      }

      responseCollection = {
        ...collection,
        features: collection.features.filter((feature) => {
          const englishName = feature.properties?.CP_En;
          const isSpecialArea = typeof englishName === 'string'
            && englishName.toUpperCase().includes('SPECIAL AREA');
          return layer.id === 'special-areas' ? isSpecialArea : !isSpecialArea;
        }),
      };
    }

    return new Response(JSON.stringify(responseCollection), {
      headers: {
        'Content-Type': 'application/geo+json; charset=utf-8',
        'Cache-Control': 'public, max-age=1800, s-maxage=3600',
      },
    });
  } catch (error) {
    console.error('Failed to fetch protected-area GeoJSON from BGIS:', error);
    return NextResponse.json(
      { error: 'Unable to load protected-area data from BGIS' },
      { status: 502 },
    );
  }
}
