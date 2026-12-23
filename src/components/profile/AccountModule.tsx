'use client';

import Image from 'next/image';
import { useState, useEffect } from 'react';
import { User, Heart, Calendar, Clock, X, Settings, ShieldCheck, FileEdit, Send, Clock3, LogOut, Cloud, CloudOff, AlertTriangle, LoaderCircle, Globe } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useSpeciesPanel } from '@/context/SpeciesPanelContext';
import { createClient } from '@/utils/supabase/client';
import UsernameForm from './UsernameForm';
import BookmarksSection from './BookmarksSection';
import CuratorDraftsSection from './CuratorDraftsSection';
import CuratorApplicationModal from './CuratorApplicationModal';

const MAP_WAYPOINTS_STORAGE_KEY = 'hk-biodiversity-map-waypoints-v1';

type TabType = 'profile' | 'bookmarks' | 'drafts';

export default function AccountModule() {
  const { user, profile, isLoading, signOut, refreshProfile } = useAuth();
  const { t, language, setLanguage } = useLanguage();
  const { isAccountOpen, setIsAccountOpen, openSpeciesIds } = useSpeciesPanel();
  const [supabase] = useState(() => createClient());
  const [activeTab, setActiveTab] = useState<TabType>('profile');
  const [isCuratorApplicationOpen, setIsCuratorApplicationOpen] = useState(false);
  const [syncConfirmMode, setSyncConfirmMode] = useState<'enable' | 'disable' | null>(null);
  const [isUpdatingCloudSync, setIsUpdatingCloudSync] = useState(false);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);

  const isCloudSyncEnabled = Boolean(profile?.map_cloud_sync_enabled);

  const handleConfirmCloudSyncToggle = async () => {
    if (!user || !syncConfirmMode || isUpdatingCloudSync) return;
    setIsUpdatingCloudSync(true);
    setCloudSyncError(null);

    try {
      if (syncConfirmMode === 'enable') {
        const { error } = await supabase
          .from('profiles')
          .update({
            map_cloud_sync_enabled: true,
            updated_at: new Date().toISOString(),
          })
          .eq('id', user.id);
        if (error) throw error;
      } else {
        // 停用雲端同步時，先刪除 Supabase 中該使用者的所有已同步 Waypoints 與 Tracks
        const [{ error: wpDeleteError }, { error: trackDeleteError }] = await Promise.all([
          supabase.from('user_waypoints').delete().eq('user_id', user.id),
          supabase.from('user_tracks').delete().eq('user_id', user.id),
        ]);
        if (wpDeleteError) throw wpDeleteError;
        if (trackDeleteError) throw trackDeleteError;

        const { error: profileError } = await supabase
          .from('profiles')
          .update({
            map_cloud_sync_enabled: false,
            updated_at: new Date().toISOString(),
          })
          .eq('id', user.id);
        if (profileError) throw profileError;

        // 清除本地快取，保留當前 session 記憶體狀態，但下次開啟 webapp 時不會再還原
        try {
          window.localStorage.removeItem(MAP_WAYPOINTS_STORAGE_KEY);
        } catch {
          // 忽略 localStorage 清除失敗
        }
      }

      await refreshProfile();
      setSyncConfirmMode(null);
    } catch (error) {
      console.error('Failed to update map cloud sync setting:', error);
      setCloudSyncError(
        language === 'zh'
          ? '更新雲端同步設定失敗，請稍後再試。'
          : 'Failed to update cloud sync setting. Please try again.',
      );
    } finally {
      setIsUpdatingCloudSync(false);
    }
  };

  const handleLogout = async () => {
    await signOut();
    setIsAccountOpen(false);
  };

  // 禁止背景捲動
  useEffect(() => {
    if (isAccountOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isAccountOpen]);

  const formatDate = (dateStr: string | undefined) => {
    if (!dateStr) return '—';
    const date = new Date(dateStr);
    return date.toLocaleDateString(language === 'zh' ? 'zh-TW' : 'en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const formatDateTime = (dateStr: string | undefined) => {
    if (!dateStr) return '—';
    const date = new Date(dateStr);
    return date.toLocaleString(language === 'zh' ? 'zh-TW' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const tabs: { id: TabType; label: string; icon: React.ReactNode }[] = [
    { id: 'profile', label: t('account.tab_profile'), icon: <User className="w-4 h-4" /> },
    { id: 'bookmarks', label: t('account.tab_bookmarks'), icon: <Heart className="w-4 h-4" /> },
  ];

  if (profile?.role === 'curator' || profile?.role === 'admin') {
    tabs.push({
      id: 'drafts',
      label: language === 'zh' ? '修訂草稿' : 'My Drafts',
      icon: <FileEdit className="w-4 h-4 text-amber-500" />
    });
  }

  return (
    <>
      <AnimatePresence>
      {isAccountOpen && (
        <>
          {/* 背景遮罩 */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsAccountOpen(false)}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-md z-[140] cursor-pointer"
          />

          {/* 側邊面板 */}
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className="fixed right-0 top-0 bottom-0 w-full sm:w-[540px] bg-slate-50 z-[141] shadow-2xl flex flex-col border-l border-slate-200"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3.5 bg-white border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 bg-emerald-50 rounded-lg flex items-center justify-center border border-emerald-100">
                  <Settings className="w-4 h-4 text-emerald-600" />
                </div>
                <h2 className="text-lg font-black text-slate-900 tracking-tight">
                  {t('account.title')}
                </h2>
              </div>
              <button
                onClick={() => setIsAccountOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 custom-scrollbar">
              {isLoading ? (
                <div className="h-full flex items-center justify-center">
                  <div className="flex flex-col items-center gap-4">
                    <div className="w-10 h-10 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin" />
                  </div>
                </div>
              ) : !user ? (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-6">
                  <div className="w-20 h-20 bg-slate-100 rounded-3xl flex items-center justify-center border border-slate-200">
                    <User className="w-10 h-10 text-slate-300" />
                  </div>
                  <p className="text-lg font-bold text-slate-500">{t('account.not_logged_in')}</p>
                </div>
              ) : (
                <>
                  {/* 使用者資訊卡 */}
                  <div className="relative overflow-hidden bg-gradient-to-br from-emerald-600 via-emerald-700 to-emerald-900 rounded-2xl p-4 text-white shadow-lg shadow-emerald-100">
                    <div className="absolute top-0 right-0 w-36 h-36 bg-white/5 rounded-full -translate-y-1/2 translate-x-1/2" />
                    <div className="relative flex items-center gap-3.5">
                      <div className="relative flex-shrink-0">
                        {user.user_metadata?.avatar_url ? (
                          <Image
                            src={user.user_metadata.avatar_url}
                            alt="Avatar"
                            width={48}
                            height={48}
                            unoptimized
                            className="w-12 h-12 rounded-xl border-2 border-white/30 shadow-md object-cover"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center border border-white/30">
                            <User className="w-6 h-6 text-white/80" />
                          </div>
                        )}
                        <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-green-400 rounded-full border-2 border-emerald-700 shadow" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-base font-black truncate leading-tight">
                          {user.user_metadata?.full_name || profile?.username || 'Member'}
                        </h3>
                        <p className="text-emerald-200 text-xs truncate mt-0.5">
                          {user.email}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Tabs */}
                  <div className="flex p-1 bg-slate-200/50 rounded-xl border border-slate-200/30">
                    {tabs.map((tab) => (
                      <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={`
                          flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-black
                          transition-all duration-300 cursor-pointer
                          ${
                            activeTab === tab.id
                              ? 'bg-white text-emerald-700 shadow-sm ring-1 ring-slate-100'
                              : 'text-slate-400 hover:text-slate-600'
                          }
                        `}
                      >
                        {tab.icon}
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {/* Tab Content */}
                  <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5">
                    {activeTab === 'profile' ? (
                      <div className="space-y-5">
                        <div>
                          <div className="flex items-center gap-2 mb-2.5">
                            <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full" />
                            <h3 className="text-xs font-black uppercase tracking-widest text-slate-400">
                              {t('account.profile_info')}
                            </h3>
                          </div>
                          <div className="space-y-2">
                            <UsernameForm section="username" />
                            <div className="flex items-center gap-3 px-3.5 py-2.5 bg-slate-50/60 rounded-xl border border-slate-100">
                              <ShieldCheck className={`w-4 h-4 shrink-0 ${
                                profile?.role === 'admin' ? 'text-red-500' : 
                                profile?.role === 'curator' ? 'text-amber-500' : 'text-slate-400'
                              }`} />
                              <div className="flex-1 min-w-0">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter leading-none">{t('account.role')}</p>
                                <p className={`text-sm font-black leading-snug mt-0.5 ${
                                  profile?.role === 'admin' ? 'text-red-600' : 
                                  profile?.role === 'curator' ? 'text-amber-600' : 'text-slate-700'
                                }`}>
                                  {t(`account.role_${profile?.role || 'guest'}`)}
                                </p>
                              </div>
                              {profile?.role === 'guest' && (
                                <button
                                  type="button"
                                  onClick={() => setIsCuratorApplicationOpen(true)}
                                  className={`shrink-0 inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[10px] font-black transition-colors cursor-pointer focus:outline-none focus:ring-4 focus:ring-emerald-500/10 ${
                                    profile.curator_application_status === 'pending'
                                      ? 'border-amber-100 bg-amber-50 text-amber-700 hover:bg-amber-100'
                                      : profile.curator_application_status === 'rejected'
                                        ? 'border-rose-100 bg-rose-50 text-rose-600 hover:bg-rose-100'
                                        : 'border-emerald-100 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  }`}
                                >
                                  {profile.curator_application_status === 'pending' ? <Clock3 className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                                  {profile.curator_application_status === 'pending'
                                    ? (language === 'zh' ? '批核中' : 'Pending')
                                    : profile.curator_application_status === 'rejected'
                                      ? (language === 'zh' ? '已拒絕' : 'Rejected')
                                      : (language === 'zh' ? '申請策展人' : 'Apply Curator')}
                                </button>
                              )}
                            </div>
                            <div className="flex items-center gap-3 px-3.5 py-2.5 bg-slate-50/60 rounded-xl border border-slate-100">
                              <Calendar className="w-4 h-4 shrink-0 text-emerald-600" />
                              <div className="flex-1 min-w-0">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter leading-none">{t('account.member_since')}</p>
                                <p className="text-sm font-bold text-slate-700 truncate leading-snug mt-0.5">{formatDate(user.created_at)}</p>
                              </div>
                            </div>
                            <div className="flex items-center gap-3 px-3.5 py-2.5 bg-slate-50/60 rounded-xl border border-slate-100">
                              <Clock className="w-4 h-4 shrink-0 text-sky-600" />
                              <div className="flex-1 min-w-0">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter leading-none">{t('account.last_online')}</p>
                                <p className="text-sm font-bold text-slate-700 truncate leading-snug mt-0.5">{formatDateTime(profile?.last_online_at || user.last_sign_in_at)}</p>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* 偏好設定 */}
                        <div className="border-t border-slate-100 pt-4">
                          <div className="flex items-center gap-2 mb-2.5">
                            <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full" />
                            <h3 className="text-xs font-black uppercase tracking-widest text-slate-400">
                              {language === 'zh' ? '偏好設定' : 'PREFERENCES'}
                            </h3>
                          </div>
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-3 px-3.5 py-3 bg-slate-50/60 rounded-xl border border-slate-100">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-emerald-600">
                                  {isCloudSyncEnabled
                                    ? <Cloud className="h-4 w-4" aria-hidden="true" />
                                    : <CloudOff className="h-4 w-4" aria-hidden="true" />}
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-black text-slate-800 leading-tight">
                                    {language === 'zh' ? '地圖資料雲端同步' : 'Map Cloud Sync'}
                                  </p>
                                  <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                                    {isCloudSyncEnabled
                                      ? (language === 'zh'
                                        ? '標記點與路線軌跡會自動同步至雲端，支援跨裝置存取。'
                                        : 'Waypoints and tracks automatically sync across devices.')
                                      : (language === 'zh'
                                        ? '標記點與路線僅暫存於本次瀏覽階段，不會上傳至雲端。'
                                        : 'Waypoints and tracks stay in this session only and are not synced.')}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={isCloudSyncEnabled}
                                aria-label={language === 'zh' ? '切換地圖資料雲端同步' : 'Toggle map cloud sync'}
                                disabled={isUpdatingCloudSync}
                                onClick={() => {
                                  setCloudSyncError(null);
                                  setSyncConfirmMode(isCloudSyncEnabled ? 'disable' : 'enable');
                                }}
                                className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors disabled:cursor-wait disabled:opacity-60 ${
                                  isCloudSyncEnabled ? 'bg-emerald-600' : 'bg-slate-300'
                                }`}
                              >
                                <span
                                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all ${
                                    isCloudSyncEnabled ? 'left-[22px]' : 'left-0.5'
                                  }`}
                                />
                              </button>
                            </div>

                            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50/60 rounded-xl border border-slate-100">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-emerald-600">
                                  <Globe className="h-4 w-4" aria-hidden="true" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-black text-slate-800 leading-tight">
                                    {language === 'zh' ? '語言' : 'Language'}
                                  </p>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center rounded-full border border-slate-200 bg-white p-0.5">
                                <button
                                  type="button"
                                  aria-label="中文"
                                  aria-pressed={language === 'zh'}
                                  onClick={() => setLanguage('zh')}
                                  className={`cursor-pointer rounded-full px-2.5 py-1 text-xs font-bold transition ${
                                    language === 'zh' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'
                                  }`}
                                >
                                  中
                                </button>
                                <button
                                  type="button"
                                  aria-label="English"
                                  aria-pressed={language === 'en'}
                                  onClick={() => setLanguage('en')}
                                  className={`cursor-pointer rounded-full px-2.5 py-1 text-xs font-bold transition ${
                                    language === 'en' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'
                                  }`}
                                >
                                  英
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="border-t border-slate-100 pt-4">
                          <UsernameForm section="inat" />
                        </div>
                      </div>
                    ) : activeTab === 'bookmarks' ? (
                      <BookmarksSection />
                    ) : (
                      <CuratorDraftsSection />
                    )}
                  </div>
                </>
              )}
              
              {/* 底部預留空間 (防止被 Tab Bar 遮擋雖然它是 z-101，但為了捲動體驗) */}
              <div className={openSpeciesIds.length > 0 ? 'h-24' : 'h-4'} />
            </div>

            {/* Footer - 登出按鈕與 Web App 版本時間 */}
            <div className="px-4 py-3 bg-white border-t border-slate-100 space-y-2">
              {!isLoading && user && (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center justify-center gap-2 w-full py-2.5 text-xs text-red-600 font-bold bg-red-50/50 border border-red-100 rounded-xl hover:bg-red-50 hover:border-red-200 active:scale-[0.99] transition-all cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {t('auth.logout')}
                </button>
              )}
              <p className="text-center text-[11px] font-medium text-slate-400">
                {language === 'zh' ? '最後更新：' : 'Updated: '}
                {process.env.NEXT_PUBLIC_APP_BUILD_TIME
                  ? new Date(process.env.NEXT_PUBLIC_APP_BUILD_TIME).toLocaleString(
                      language === 'zh' ? 'zh-HK' : 'en-GB',
                      {
                        year: 'numeric',
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                        hour12: false,
                      },
                    )
                  : 'Dev'}
              </p>
            </div>
          </motion.div>
        </>
      )}
      </AnimatePresence>
      <CuratorApplicationModal
        isOpen={isCuratorApplicationOpen}
        onClose={() => setIsCuratorApplicationOpen(false)}
        profile={profile}
      />

      {/* 雲端同步啟用／停用確認彈窗 */}
      <AnimatePresence>
        {syncConfirmMode && (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="cloud-sync-confirm-title"
            className="fixed inset-0 z-[220] flex items-center justify-center p-4"
          >
            <motion.button
              type="button"
              aria-label={language === 'zh' ? '關閉' : 'Close'}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              disabled={isUpdatingCloudSync}
              onClick={() => !isUpdatingCloudSync && setSyncConfirmMode(null)}
              className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm cursor-pointer"
            />
            <motion.div
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 14, scale: 0.96 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="relative w-full max-w-sm rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl"
            >
              {/* 頂部置中圖示與標題 */}
              <div className="flex flex-col items-center text-center">
                <div className={`flex h-14 w-14 items-center justify-center rounded-2xl ring-4 ${
                  syncConfirmMode === 'enable'
                    ? 'bg-emerald-50 text-emerald-600 ring-emerald-50/70'
                    : 'bg-red-50 text-red-600 ring-red-50/70'
                }`}>
                  {syncConfirmMode === 'enable'
                    ? <Cloud className="h-7 w-7" aria-hidden="true" />
                    : <AlertTriangle className="h-7 w-7" aria-hidden="true" />}
                </div>
                <h3 id="cloud-sync-confirm-title" className="mt-4 text-lg font-black tracking-tight text-slate-900">
                  {syncConfirmMode === 'enable'
                    ? (language === 'zh' ? '啟用雲端同步' : 'Enable Cloud Sync')
                    : (language === 'zh' ? '停用雲端同步' : 'Disable Cloud Sync')}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  {syncConfirmMode === 'enable'
                    ? (language === 'zh'
                      ? '啟用後，所有標記點（Waypoints）與路線軌跡（Tracks）將自動同步至雲端，方便跨裝置存取。'
                      : 'All your map waypoints and tracks will automatically sync to the cloud for cross-device access.')
                    : (language === 'zh'
                      ? '此操作不會影響目前瀏覽階段的資料；但下次重新開啟網頁或快取清除後，所有未匯出備份的標記點與路線將會流失。'
                      : 'Your current session will remain intact, but all unbacked-up waypoints and tracks will be lost once you reopen the app or clear cache.')}
                </p>
              </div>

              {/* 全寬整齊的重點提醒框 */}
              <div className={`mt-4 rounded-2xl border px-4 py-3 text-xs leading-relaxed ${
                syncConfirmMode === 'enable'
                  ? 'border-amber-200/80 bg-amber-50/70 text-amber-800'
                  : 'border-red-200/80 bg-red-50/70 text-red-700'
              }`}>
                <p className="font-semibold">
                  {syncConfirmMode === 'enable'
                    ? (language === 'zh'
                      ? '提醒：雲端同步為免費附加功能，無法保證資料絕對不會遺失或中斷。重要紀錄建議定期使用「匯出 GPX」自行備份。'
                      : 'Reminder: Cloud sync is a free feature without guarantee against data loss. Please export important data as GPX regularly.')
                    : (language === 'zh'
                      ? '警告：確認停用後，你在雲端已同步的所有標記點與路線軌跡將立即永久刪除。'
                      : 'Warning: All synced waypoints and tracks stored in the cloud will be permanently deleted immediately.')}
                </p>
              </div>

              {cloudSyncError && (
                <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-center text-xs font-semibold text-red-700">
                  {cloudSyncError}
                </p>
              )}

              {/* 水平置中對稱按鈕列 */}
              <div className="mt-6 flex items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={isUpdatingCloudSync}
                  onClick={() => setSyncConfirmMode(null)}
                  className="inline-flex h-10 min-w-[112px] cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white px-5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  {language === 'zh' ? '取消' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={isUpdatingCloudSync}
                  onClick={handleConfirmCloudSyncToggle}
                  className={`inline-flex h-10 min-w-[112px] cursor-pointer items-center justify-center gap-1.5 rounded-xl px-5 text-xs font-bold text-white shadow-sm transition disabled:cursor-wait disabled:opacity-70 ${
                    syncConfirmMode === 'enable'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  {isUpdatingCloudSync && <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  <span>
                    {syncConfirmMode === 'enable'
                      ? (language === 'zh' ? '確認啟用' : 'Enable')
                      : (language === 'zh' ? '確認停用' : 'Disable')}
                  </span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
