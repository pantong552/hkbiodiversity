'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ClockAlert, LoaderCircle, Lock, RefreshCw, ShieldAlert, WifiOff } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

interface GisAccessGateProps {
  children: React.ReactNode;
}

const LEASE_RECHECK_INTERVAL_MS = 60 * 1000;

/**
 * GIS 全頁授權閘門：
 * - 在線：必須登入且帳號狀態為 active。
 * - 離線：必須持有未超過 1 天（24 小時）且未偵測到系統時間異常的有效離線授權憑證。
 * - 一旦未授權或已過期，完全阻止掛載 MapPageClient（同時鎖住地圖、新追蹤、檢視本機軌跡與匯出 GPX）。
 */
export default function GisAccessGate({ children }: GisAccessGateProps) {
  const {
    isLoading,
    isAuthorized,
    offlineLeaseStatus,
    offlineLeaseExpiresAt,
    revalidateOfflineLease,
    openAuthReminder,
  } = useAuth();

  const [checking, setChecking] = useState(false);

  // 定時重新檢查離線授權是否已滿 1 天，避免畫面停留在 /gis 跨日仍持續操作
  useEffect(() => {
    const timer = window.setInterval(() => {
      void revalidateOfflineLease();
    }, LEASE_RECHECK_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void revalidateOfflineLease();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [revalidateOfflineLease]);

  const handleRecheck = async () => {
    setChecking(true);
    try {
      await revalidateOfflineLease();
    } finally {
      setChecking(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[calc(100vh-64px)] w-full flex flex-col items-center justify-center bg-slate-950 text-slate-100 px-6">
        <LoaderCircle className="w-8 h-8 animate-spin text-emerald-400 mb-3" />
        <p className="text-sm font-medium text-slate-300">正在驗證 GIS 授權狀態…</p>
      </div>
    );
  }

  if (!isAuthorized) {
    const isExpired = offlineLeaseStatus === 'expired';
    const isTampered = offlineLeaseStatus === 'tampered';
    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;

    const expiredAtText = offlineLeaseExpiresAt
      ? new Date(offlineLeaseExpiresAt).toLocaleString('zh-Hant', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : null;

    let icon = <Lock className="w-7 h-7 text-emerald-400" />;
    let title = '請先登入以使用 GIS 功能';
    let description = '進入地圖、路線追蹤、檢視本機軌跡與匯出 GPX 前，請先登入您的 HKBC 帳號。';

    if (isTampered) {
      icon = <ShieldAlert className="w-7 h-7 text-rose-400" />;
      title = '偵測到系統時間異常';
      description = '為確保離線授權有效性，請將裝置日期與時間恢復為自動設定，並連線重新驗證帳號。';
    } else if (isExpired) {
      icon = <ClockAlert className="w-7 h-7 text-amber-400" />;
      title = '離線授權已過期';
      description = `離線使用期限（1 天）已屆滿${expiredAtText ? `（到期時間：${expiredAtText}）` : ''}。為保護資料安全，目前已鎖定 GIS 地圖、新追蹤、本機軌跡檢視與 GPX 匯出，請重新連線驗證帳號。`;
    } else if (isOffline) {
      icon = <WifiOff className="w-7 h-7 text-sky-400" />;
      title = '目前無有效離線授權';
      description = '您目前處於離線狀態且本機沒有有效的離線授權憑證，請在有網路時開啟並登入一次以啟用 1 天離線使用。';
    }

    return (
      <div className="min-h-[calc(100vh-64px)] w-full flex items-center justify-center bg-slate-950 text-slate-100 px-6 py-12">
        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-slate-900/90 p-7 text-center shadow-2xl backdrop-blur-xl">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/5 ring-1 ring-white/10">
            {icon}
          </div>
          <h1 className="text-xl font-bold tracking-tight text-white mb-2">{title}</h1>
          <p className="text-sm leading-relaxed text-slate-300 mb-6">{description}</p>

          <div className="flex flex-col gap-2.5">
            {!isOffline && !isExpired && !isTampered && (
              <button
                type="button"
                onClick={() => openAuthReminder('GIS 地圖與軌跡追蹤')}
                className="w-full rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-400 cursor-pointer"
              >
                前往登入
              </button>
            )}

            <button
              type="button"
              onClick={handleRecheck}
              disabled={checking}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
              {checking ? '重新驗證中…' : '重新連線驗證'}
            </button>

            <Link
              href="/"
              className="w-full rounded-xl border border-white/15 px-4 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-white/5"
            >
              返回首頁
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
