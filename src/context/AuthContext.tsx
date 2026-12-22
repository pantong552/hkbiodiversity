'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { createClient } from '@/utils/supabase/client';
import { User, Session, AuthChangeEvent } from '@supabase/supabase-js';
import { Profile } from '@/types/comments';
import { motion, AnimatePresence } from 'framer-motion';
import { ShieldAlert } from 'lucide-react';
import AuthReminderModal from '@/components/ui/AuthReminderModal';
import {
  checkOfflineLease,
  clearOfflineLease,
  requestOfflineLeaseFromServer,
  type OfflineLeasePayload,
  type OfflineLeaseStatus,
} from '@/utils/offlineLease';

interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  isLoading: boolean;
  isAuthorized: boolean;
  isOfflineAuthorized: boolean;
  offlineLeaseStatus: OfflineLeaseStatus;
  offlineLeaseExpiresAt: number | null;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  revalidateOfflineLease: () => Promise<OfflineLeaseStatus>;
  requireAuth: (onSuccess?: () => void, featureName?: string) => boolean;
  openAuthReminder: (featureName?: string) => void;
  closeAuthReminder: () => void;
}

function buildOfflineUser(lease: OfflineLeasePayload): User {
  return {
    id: lease.userId,
    email: lease.email ?? undefined,
    app_metadata: {},
    user_metadata: {
      full_name: lease.username ?? undefined,
      avatar_url: lease.avatarUrl ?? undefined,
    },
    aud: 'authenticated',
    created_at: new Date(lease.issuedAt).toISOString(),
  } as User;
}

function buildOfflineProfile(lease: OfflineLeasePayload): Profile {
  return {
    id: lease.userId,
    username: lease.username ?? lease.email?.split('@')[0] ?? 'User',
    avatar_url: lease.avatarUrl,
    role: lease.role as Profile['role'],
    status: 'active',
    map_cloud_sync_enabled: Boolean(lease.mapCloudSyncEnabled),
    updated_at: new Date(lease.issuedAt).toISOString(),
    last_online_at: new Date(lease.issuedAt).toISOString(),
  } as Profile;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showBlockedModal, setShowBlockedModal] = useState(false);
  const [offlineLeaseStatus, setOfflineLeaseStatus] = useState<OfflineLeaseStatus>('none');
  const [offlineLeaseExpiresAt, setOfflineLeaseExpiresAt] = useState<number | null>(null);
  const [isOfflineAuthorized, setIsOfflineAuthorized] = useState(false);

  // Auth Reminder Modal States
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [reminderFeatureName, setReminderFeatureName] = useState<string | undefined>(undefined);

  const [supabase] = useState(() => createClient());

  const fetchProfile = useCallback(async (userId: string, currentUser?: User | null) => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (error) throw error;

      if (!data && currentUser) {
        const { data: newProfile, error: upsertError } = await supabase
          .from('profiles')
          .upsert({
            id: currentUser.id,
            username: currentUser.user_metadata?.full_name || currentUser.email?.split('@')[0],
            avatar_url: currentUser.user_metadata?.avatar_url || null,
            role: 'guest',
            status: 'active',
            updated_at: new Date().toISOString(),
            last_online_at: new Date().toISOString()
          })
          .select()
          .single();
        
        if (!upsertError) return newProfile;
      }
      return data;
    } catch (err) {
      console.error('Error fetching profile:', err);
      return null;
    }
  }, [supabase]);

  const updateLastOnline = useCallback(async (userId: string) => {
    try {
      await supabase
        .from('profiles')
        .update({ last_online_at: new Date().toISOString() })
        .eq('id', userId);
    } catch (err) {
      console.error('Error updating last online:', err);
    }
  }, [supabase]);

  const signOut = useCallback(async () => {
    await clearOfflineLease();
    setOfflineLeaseStatus('none');
    setOfflineLeaseExpiresAt(null);
    setIsOfflineAuthorized(false);
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    setShowBlockedModal(false);
  }, [supabase]);

  const applyOfflineLeaseFallback = useCallback(async (fallbackUser?: User | null): Promise<OfflineLeaseStatus> => {
    const result = await checkOfflineLease();
    setOfflineLeaseStatus(result.status);
    setOfflineLeaseExpiresAt(result.lease?.expiresAt ?? null);

    if (result.status === 'valid' && result.lease) {
      setIsOfflineAuthorized(true);
      setUser((prev) => prev ?? fallbackUser ?? buildOfflineUser(result.lease!));
      setProfile((prev) => prev ?? buildOfflineProfile(result.lease!));
      return 'valid';
    }

    setIsOfflineAuthorized(false);
    return result.status;
  }, []);

  const syncOnlineLease = useCallback(async (accessToken?: string): Promise<OfflineLeaseStatus> => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return applyOfflineLeaseFallback();
    }
    let token = accessToken;
    if (!token) {
      const { data } = await supabase.auth.getSession();
      token = data.session?.access_token;
    }
    const res = await requestOfflineLeaseFromServer(token);
    if (res.ok && res.lease) {
      setOfflineLeaseStatus('valid');
      setOfflineLeaseExpiresAt(res.lease.expiresAt);
      setIsOfflineAuthorized(true);
      return 'valid';
    }
    if (res.revoked) {
      setOfflineLeaseStatus('none');
      setOfflineLeaseExpiresAt(null);
      setIsOfflineAuthorized(false);
      await supabase.auth.signOut();
      setUser(null);
      setProfile(null);
      setShowBlockedModal(true);
      return 'none';
    }
    return applyOfflineLeaseFallback();
  }, [applyOfflineLeaseFallback, supabase]);

  const revalidateOfflineLease = useCallback(async (): Promise<OfflineLeaseStatus> => {
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      return syncOnlineLease();
    }
    return applyOfflineLeaseFallback();
  }, [applyOfflineLeaseFallback, syncOnlineLease]);

  useEffect(() => {
    let mounted = true;
    let authEventTriggered = false;

    const safetyTimeout = setTimeout(() => {
      if (mounted && !authEventTriggered) {
        void applyOfflineLeaseFallback().finally(() => {
          if (mounted) setIsLoading(false);
        });
      }
    }, 3500);

    const handleSession = async (session: Session | null, event?: AuthChangeEvent) => {
      if (!mounted) return;
      authEventTriggered = true;
      clearTimeout(safetyTimeout);

      const currentUser = session?.user ?? null;
      const online = typeof navigator === 'undefined' || navigator.onLine;

      if (currentUser) {
        if (!online) {
          setUser(currentUser);
          await applyOfflineLeaseFallback(currentUser);
          if (mounted) setIsLoading(false);
          return;
        }

        setUser(currentUser);
        const profileData = await fetchProfile(currentUser.id, currentUser);

        if (profileData?.status === 'blocked') {
          await clearOfflineLease();
          setOfflineLeaseStatus('none');
          setOfflineLeaseExpiresAt(null);
          setIsOfflineAuthorized(false);
          await supabase.auth.signOut();
          if (mounted) {
            setUser(null);
            setProfile(null);
            setIsLoading(false);
            setShowBlockedModal(true);
          }
          return;
        }

        if (profileData) {
          if (mounted) setProfile(profileData);
          void updateLastOnline(currentUser.id);
          void syncOnlineLease(session?.access_token);
        } else {
          // 網路不穩或查詢失敗時，改用本機離線憑證判斷（超過 1 天即鎖定）
          await applyOfflineLeaseFallback(currentUser);
        }
      } else if (event === 'SIGNED_OUT') {
        // 僅在明確登出事件時清除離線憑證，避免離線冷啟動時誤清
        setProfile(null);
        setUser(null);
        setIsOfflineAuthorized(false);
        setOfflineLeaseStatus('none');
        setOfflineLeaseExpiresAt(null);
        if (online) {
          void clearOfflineLease();
        }
      } else {
        // 離線冷啟動或 Android WebView 短暫誤報 navigator.onLine 時，優先嘗試本機 1 天離線憑證
        const leaseStatus = await applyOfflineLeaseFallback(null);
        if (leaseStatus !== 'valid' && mounted) {
          setProfile(null);
          setUser(null);
        }
      }

      if (mounted) setIsLoading(false);
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event: AuthChangeEvent, session: Session | null) => {
      void handleSession(session, event);
    });

    const secondaryCheck = setTimeout(async () => {
      if (mounted && !authEventTriggered) {
        const { data: { session } } = await supabase.auth.getSession();
        if (session) {
          void handleSession(session);
        } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
          authEventTriggered = true;
          clearTimeout(safetyTimeout);
          await applyOfflineLeaseFallback(null);
          if (mounted) setIsLoading(false);
        }
      }
    }, 500);

    const handleFocus = async () => {
      if (!mounted) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await applyOfflineLeaseFallback();
        return;
      }
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData?.session) {
        void handleSession(sessionData.session);
      }
    };

    let onlineRetryTimer: number | null = null;
    const handleOnline = async () => {
      if (!mounted) return;
      if (onlineRetryTimer !== null) {
        window.clearTimeout(onlineRetryTimer);
      }
      // 飛航模式剛切回在線時裝置網路介面與 DNS 尚未完全就緒，稍候再刷新 session 與 profile
      onlineRetryTimer = window.setTimeout(async () => {
        onlineRetryTimer = null;
        if (!mounted || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
        const { data: sessionData } = await supabase.auth.getSession();
        let activeSession = sessionData?.session ?? null;
        if (!activeSession) {
          const refreshed = await supabase.auth.refreshSession().catch(() => null);
          activeSession = refreshed?.data?.session ?? null;
        }
        if (activeSession) {
          void handleSession(activeSession);
        }
      }, 800);
    };

    const handleOffline = () => {
      if (!mounted) return;
      void applyOfflineLeaseFallback();
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      mounted = false;
      clearTimeout(safetyTimeout);
      clearTimeout(secondaryCheck);
      if (onlineRetryTimer !== null) {
        window.clearTimeout(onlineRetryTimer);
      }
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      subscription.unsubscribe();
    };
  }, [applyOfflineLeaseFallback, fetchProfile, syncOnlineLease, updateLastOnline, supabase.auth]);

  // Capacitor APK：處理 Google OAuth Chrome Custom Tab 回調 Deep Link (org.hkbiodiversity.app://auth/callback)
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const handleNativeOAuthUrl = async (rawUrl: string) => {
      if (!rawUrl.startsWith('org.hkbiodiversity.app://auth/callback')) return;

      // 無論成功或失敗先關閉 Chrome Custom Tab，讓使用者回到 App
      void Browser.close().catch(() => {});

      try {
        const parsed = new URL(rawUrl);
        const code = parsed.searchParams.get('code');
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) {
            console.error('Native OAuth code exchange failed:', error);
          }
          return;
        }

        // 備援：處理 hash fragment 內直接帶回 token 的情況
        const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        if (accessToken && refreshToken) {
          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error) {
            console.error('Native OAuth setSession failed:', error);
          }
        }
      } catch (err) {
        console.error('Failed to handle native OAuth callback:', err);
      }
    };

    const listenerPromise = CapApp.addListener('appUrlOpen', ({ url }) => {
      void handleNativeOAuthUrl(url);
    });

    // 冷啟動情境：App 從關閉狀態被 Deep Link 喚醒時補處理
    void CapApp.getLaunchUrl().then((launch) => {
      if (launch?.url) {
        void handleNativeOAuthUrl(launch.url);
      }
    });

    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, [supabase.auth]);

  // Realtime 封鎖監聽
  const currentUserId = user?.id;
  useEffect(() => {
    if (!currentUserId) return;

    const channel = supabase
      .channel(`profile-status-${currentUserId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${currentUserId}`
        },
        (payload: { new: { status?: string } }) => {
          if (payload.new.status === 'blocked') {
            signOut();
            setShowBlockedModal(true);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUserId, signOut, supabase]);

  const refreshProfile = async () => {
    if (user) {
      const profileData = await fetchProfile(user.id, user);
      setProfile(profileData);
    }
  };

  const isOnline = typeof navigator === 'undefined' || navigator.onLine;
  const isAuthorized = Boolean(
    isOnline
      ? user && profile && profile.status === 'active'
      : isOfflineAuthorized && offlineLeaseStatus === 'valid' && user && profile?.status === 'active',
  );

  const openAuthReminder = (featureName?: string) => {
    setReminderFeatureName(featureName);
    setShowReminderModal(true);
  };

  const closeAuthReminder = () => {
    setShowReminderModal(false);
    setReminderFeatureName(undefined);
  };

  const requireAuth = (onSuccess?: () => void, featureName?: string): boolean => {
    if (isAuthorized) {
      onSuccess?.();
      return true;
    }
    openAuthReminder(featureName);
    return false;
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      profile, 
      isLoading, 
      isAuthorized,
      isOfflineAuthorized,
      offlineLeaseStatus,
      offlineLeaseExpiresAt,
      signOut, 
      refreshProfile,
      revalidateOfflineLease,
      requireAuth,
      openAuthReminder,
      closeAuthReminder
    }}>
      {children}

      {/* 權限/登入提醒 Modal */}
      <AuthReminderModal
        isOpen={showReminderModal}
        onClose={closeAuthReminder}
        featureName={reminderFeatureName}
        user={user}
        profile={profile}
      />
      
      {/* 全局封鎖提示 Modal */}
      <AnimatePresence>
        {showBlockedModal && (
          <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-xl"
              onClick={() => setShowBlockedModal(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 0 }}
              className="relative w-full max-w-[300px] bg-white/90 backdrop-blur-2xl rounded-[2rem] shadow-2xl border border-white overflow-hidden text-center p-6"
            >
              <div className="w-12 h-12 bg-red-50 rounded-2xl flex items-center justify-center mb-4 mx-auto">
                <ShieldAlert className="w-6 h-6 text-red-500" />
              </div>
              <h3 className="text-base font-black text-slate-900 tracking-tight mb-2">
                帳號已被封鎖
              </h3>
              <p className="text-[11px] text-slate-500 font-medium leading-relaxed px-2">
                您的帳號已被系統封鎖，無法登入或存取數據。如有疑問請聯絡管理員。
              </p>
              <button
                onClick={() => setShowBlockedModal(false)}
                className="w-full py-3 mt-4 text-xs font-black text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-all rounded-xl border border-slate-100"
              >
                我知道了
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
