'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

interface OfflineManifestResponse {
  buildId: string;
  routes: string[];
  coreAssets: string[];
}

function collectCurrentPageStaticUrls(): string[] {
  const urls = new Set<string>();
  const origin = window.location.origin;

  const pushIfSameOriginStatic = (rawUrl: string | null | undefined) => {
    if (!rawUrl) return;
    try {
      const parsed = new URL(rawUrl, origin);
      if (parsed.origin !== origin) return;
      if (parsed.pathname.startsWith('/_next/static/')) {
        urls.add(`${parsed.pathname}${parsed.search}`);
      }
    } catch {
      // 忽略非法 URL
    }
  };

  document.querySelectorAll('script[src]').forEach((el) => {
    pushIfSameOriginStatic(el.getAttribute('src'));
  });
  document.querySelectorAll('link[href]').forEach((el) => {
    const rel = (el.getAttribute('rel') || '').toLowerCase();
    if (rel.includes('stylesheet') || rel.includes('preload') || rel.includes('modulepreload')) {
      pushIfSameOriginStatic(el.getAttribute('href'));
    }
  });

  if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
    const resources = performance.getEntriesByType('resource');
    for (const entry of resources) {
      pushIfSameOriginStatic(entry.name);
    }
  }

  return Array.from(urls);
}

async function syncOfflineAppShell() {
  if (typeof navigator === 'undefined' || !navigator.onLine) return;
  if (!('serviceWorker' in navigator)) return;

  try {
    const registration = await navigator.serviceWorker.ready;
    const worker = registration.active || navigator.serviceWorker.controller;
    if (!worker) return;

    const res = await fetch('/api/offline-manifest', { cache: 'no-store' });
    if (!res.ok) return;

    const manifest = (await res.json()) as OfflineManifestResponse;
    const pageAssets = collectCurrentPageStaticUrls();
    const mergedUrls = Array.from(new Set([...(manifest.coreAssets || []), ...pageAssets]));

    worker.postMessage({
      type: 'SYNC_APP_SHELL',
      buildId: manifest.buildId,
      routes: manifest.routes || ['/gis', '/'],
      urls: mergedUrls,
      pruneUnused: window.location.pathname === '/gis',
    });
  } catch {
    // 離線或網路異常時靜默忽略
  }
}

export default function PwaRegistration() {
  const pathname = usePathname();

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    // 開發環境避免 Service Worker 快取舊版 /_next/static chunks 導致 HMR 失效與 Hydration Mismatch
    if (process.env.NODE_ENV !== 'production') {
      void (async () => {
        try {
          const registrations = await navigator.serviceWorker.getRegistrations();
          await Promise.all(registrations.map((reg) => reg.unregister()));
          if ('caches' in window) {
            const keys = await caches.keys();
            await Promise.all(
              keys
                .filter((key) => key.startsWith('hkbc-'))
                .map((key) => caches.delete(key)),
            );
          }
        } catch {
          // 忽略清理異常
        }
      })();
      return;
    }

    let cancelled = false;
    const registerAndSync = async () => {
      try {
        await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        if (!cancelled) {
          // 稍候頁面主要資源載入完成再收集靜態 chunk 清單
          window.setTimeout(() => {
            if (!cancelled) void syncOfflineAppShell();
          }, 1200);
        }
      } catch {
        // Service worker registration is optional for normal site usage.
      }
    };

    void registerAndSync();

    const handleOnline = () => {
      void syncOfflineAppShell();
    };
    window.addEventListener('online', handleOnline);

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  // 使用者進入 /gis 時再同步一次，確保 /gis 專屬的 JS/CSS chunks 完整下載
  useEffect(() => {
    if (pathname === '/gis' && typeof navigator !== 'undefined' && navigator.onLine) {
      const timer = window.setTimeout(() => {
        void syncOfflineAppShell();
      }, 1500);
      return () => window.clearTimeout(timer);
    }
  }, [pathname]);

  return null;
}
