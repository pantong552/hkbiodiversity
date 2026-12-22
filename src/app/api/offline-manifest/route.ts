import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

function readBuildId(): string {
  const buildTime = process.env.NEXT_PUBLIC_APP_BUILD_TIME?.trim();
  const vercelId = process.env.VERCEL_DEPLOYMENT_ID?.trim() || process.env.VERCEL_GIT_COMMIT_SHA?.trim();
  let nextBuildId = '';
  try {
    const buildIdPath = path.join(process.cwd(), '.next', 'BUILD_ID');
    if (fs.existsSync(buildIdPath)) {
      nextBuildId = fs.readFileSync(buildIdPath, 'utf8').trim();
    }
  } catch {
    // 忽略讀取失敗
  }
  return [nextBuildId, vercelId, buildTime].filter(Boolean).join('|') || 'dev';
}

/**
 * 提供目前伺服器的 Web 框架版本（buildId）與核心離線 App Shell 資源清單，
 * 供 Service Worker 在 APK / PWA 每次上線時自動檢查並下載新版框架。
 */
export async function GET() {
  const buildId = readBuildId();

  const routes = ['/gis', '/'];
  const coreAssets = [
    '/site.webmanifest',
    '/logo.svg',
    '/logo/favicon.ico',
    '/map-styles/osm-bright/style.json',
    '/map-styles/osm-bright/sprite.json',
    '/map-styles/osm-bright/sprite.png',
    '/map-styles/osm-bright/sprite@2x.json',
    '/map-styles/osm-bright/sprite@2x.png',
    '/api/map/osm-bright?language=zh&source=offline',
    '/api/map/osm-bright?language=en&source=offline',
  ];

  return NextResponse.json(
    {
      buildId,
      routes,
      coreAssets,
      generatedAt: Date.now(),
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, must-revalidate',
      },
    },
  );
}
