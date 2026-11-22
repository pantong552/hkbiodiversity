import type { FeatureCollection } from 'geojson';
import { NextResponse } from 'next/server';
import { PROTECTED_AREA_LAYERS } from '@/constants/protected-areas';

export const runtime = 'nodejs';
export const maxDuration = 60;

const BGIS_MAP_SERVER_URL = 'https://bih.gov.hk/arcgis/rest/services/bgis/MapServer';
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

export async function GET(request: Request) {
  const url = new URL(request.url);
  const layerId = url.searchParams.get('layer');
  const layer = PROTECTED_AREA_LAYERS.find(({ id }) => id === layerId);
  if (!layer) {
    return NextResponse.json({ error: 'Invalid protected-area layer' }, { status: 400 });
  }

  const params = new URLSearchParams({
    where: '1=1',
    outFields: '*',
    outSR: '4326',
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

    return new Response(JSON.stringify(collection), {
      headers: {
        'Content-Type': 'application/geo+json; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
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
