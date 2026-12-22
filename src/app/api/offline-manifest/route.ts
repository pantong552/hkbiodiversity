import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

function readBuildId(): string {
  try {
    const buildIdPath = path.join(process.cwd(), '.next', 'BUILD_ID');
    if (fs.existsSync(buildIdPath)) {
      const value = fs.readFileSync(buildIdPath, 'utf8').trim();
      if (value) return value;
    }
  } catch {
    // 忽略讀取失敗，退回環境變數或開發標記
  }
  return process.env.VERCEL_DEPLOYMENT_ID || process.env.NEXT_PUBLIC_BUILD_ID || 'dev';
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
