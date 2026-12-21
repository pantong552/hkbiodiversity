import { NextResponse } from 'next/server';

const HKO_RADAR_BASE = 'https://www.hko.gov.hk/wxinfo/radars';
const VALID_RANGE_SET = new Set(['064', '128', '256']);
const VALID_FILE_PATTERN = /^\d{14}_rad_(064|128|256)\.png$/;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const range = searchParams.get('range') || '';
  const file = searchParams.get('file') || '';

  if (!VALID_RANGE_SET.has(range) || !VALID_FILE_PATTERN.test(file) || !file.endsWith(`_rad_${range}.png`)) {
    return NextResponse.json({ error: 'Invalid radar image parameters' }, { status: 400 });
  }

  const upstreamUrl = `${HKO_RADAR_BASE}/R4_GIS_rad_${range}/${file}`;
  try {
    const response = await fetch(upstreamUrl, {
      headers: {
        'User-Agent': 'HKBiodiversityMap/1.0 (+https://hkbiodiversity.org)',
      },
      signal: AbortSignal.timeout(8000),
      cache: 'force-cache',
    });

    if (!response.ok) {
      return NextResponse.json({ error: 'Radar image not found' }, { status: response.status });
    }

    const buffer = await response.arrayBuffer();
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=3600, immutable',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Failed to proxy radar image' }, { status: 502 });
  }
}
