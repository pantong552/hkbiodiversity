'use client';

import Image from 'next/image';
import { motion } from 'framer-motion';
import { ArrowLeft, CloudSun, Compass, Home, MapPin, Route as RouteIcon, User } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useSpeciesPanel } from '@/context/SpeciesPanelContext';

export type MapSidebarPanelId = 'species' | 'waypoints' | 'tracks' | 'weather';

interface MapNavRailProps {
  activePanel: MapSidebarPanelId | null;
  language: 'zh' | 'en';
  waypointsCount: number;
  tracksCount: number;
  weatherAlertsCount?: number;
  weatherActiveLayersCount?: number;
  onTogglePanel: (panel: MapSidebarPanelId) => void;
  onRequestBackHome: () => void;
}

export default function MapNavRail({
  activePanel,
  language,
  waypointsCount,
  tracksCount,
  weatherAlertsCount = 0,
  weatherActiveLayersCount = 0,
  onTogglePanel,
  onRequestBackHome,
}: MapNavRailProps) {
  const { user } = useAuth();
  const { setIsAccountOpen } = useSpeciesPanel();

  const navItems: {
    id: MapSidebarPanelId;
    label: string;
    shortLabel: string;
    icon: typeof Compass;
    badge?: number;
    badgeTone?: 'default' | 'alert' | 'sky';
  }[] = [
    {
      id: 'species',
      label: language === 'zh' ? '物種探索' : 'Species Explorer',
      shortLabel: language === 'zh' ? '物種' : 'Species',
      icon: Compass,
    },
    {
      id: 'waypoints',
      label: language === 'zh' ? '標記點' : 'Waypoints',
      shortLabel: language === 'zh' ? '標記' : 'Waypoints',
      icon: MapPin,
      badge: waypointsCount > 0 ? waypointsCount : undefined,
    },
    {
      id: 'tracks',
      label: language === 'zh' ? '路線軌跡' : 'Tracks',
      shortLabel: language === 'zh' ? '軌跡' : 'Tracks',
      icon: RouteIcon,
      badge: tracksCount > 0 ? tracksCount : undefined,
    },
    {
      id: 'weather',
      label: language === 'zh' ? '即時天氣' : 'Weather',
      shortLabel: language === 'zh' ? '天氣' : 'Weather',
      icon: CloudSun,
      badge: weatherAlertsCount > 0
        ? weatherAlertsCount
        : weatherActiveLayersCount > 0
          ? weatherActiveLayersCount
          : undefined,
      badgeTone: weatherAlertsCount > 0
        ? 'alert'
        : weatherActiveLayersCount > 0
          ? 'sky'
          : 'default',
    },
  ];

  const userDisplayName = user?.user_metadata?.full_name
    || user?.email?.split('@')[0]
    || (language === 'zh' ? '我的帳戶' : 'Account');
  const userAvatarUrl = typeof user?.user_metadata?.avatar_url === 'string'
    ? user.user_metadata.avatar_url
    : null;
  const userInitial = userDisplayName.trim().charAt(0).toUpperCase();

  return (
    <>
      {/* 桌面版：左側垂直 Navigation Bar (>= 1101px) */}
      <nav
        aria-label={language === 'zh' ? '地圖主導覽列' : 'Map navigation'}
        className="fixed inset-y-0 left-0 z-[110] hidden h-dvh w-14 flex-col items-center border-r border-slate-200/90 bg-white/95 py-3 shadow-[2px_0_16px_rgba(15,23,42,0.06)] backdrop-blur-xl select-none min-[1101px]:flex"
      >
        {/* 返回首頁按鈕 */}
        <div className="group relative flex w-full justify-center">
          <button
            type="button"
            onClick={onRequestBackHome}
            aria-label={language === 'zh' ? '返回首頁' : 'Back to Home'}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-slate-600 transition-all duration-150 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <span
            role="tooltip"
            className="pointer-events-none absolute left-full top-1/2 z-[130] ml-2.5 -translate-y-1/2 whitespace-nowrap rounded-lg bg-slate-900/95 px-2.5 py-1.5 text-xs font-semibold text-white opacity-0 shadow-lg transition-all duration-150 group-hover:translate-x-0.5 group-hover:opacity-100"
          >
            {language === 'zh' ? '返回首頁' : 'Back to Home'}
          </span>
        </div>

        {/* 分隔線 */}
        <div className="my-2.5 h-px w-7 rounded-full bg-slate-200/90" aria-hidden="true" />

        {/* 面板切換按鈕組 */}
        <div className="flex w-full flex-col items-center gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activePanel === item.id;
            return (
              <div key={item.id} className="group relative flex w-full justify-center">
                {isActive && (
                  <motion.span
                    layoutId="map-nav-rail-indicator"
                    transition={{ type: 'spring', stiffness: 520, damping: 36 }}
                    aria-hidden="true"
                    className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-emerald-600"
                  />
                )}
                <button
                  type="button"
                  aria-label={item.label}
                  aria-pressed={isActive}
                  onClick={() => onTogglePanel(item.id)}
                  className={`relative flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-700 shadow-sm ring-1 ring-emerald-200/80'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-5 w-5" strokeWidth={isActive ? 2.25 : 1.9} aria-hidden="true" />
                  {item.badge !== undefined && (
                    <span
                      className={`absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-black leading-none tabular-nums shadow-sm ring-2 ring-white ${
                        item.badgeTone === 'alert'
                          ? 'bg-amber-500 text-white'
                          : item.badgeTone === 'sky'
                            ? 'bg-sky-600 text-white'
                            : isActive
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-800 text-white'
                      }`}
                    >
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </button>
                <span
                  role="tooltip"
                  className="pointer-events-none absolute left-full top-1/2 z-[130] ml-2.5 -translate-y-1/2 whitespace-nowrap rounded-lg bg-slate-900/95 px-2.5 py-1.5 text-xs font-semibold text-white opacity-0 shadow-lg transition-all duration-150 group-hover:translate-x-0.5 group-hover:opacity-100"
                >
                  {item.label}
                </span>
              </div>
            );
          })}
        </div>

        {/* 最底部：使用者帳戶按鈕 */}
        <div className="mt-auto flex w-full flex-col items-center pt-3">
          <div className="mb-3 h-px w-7 rounded-full bg-slate-200/90" aria-hidden="true" />
          <div className="group relative flex w-full justify-center">
            <button
              type="button"
              aria-label={language === 'zh' ? '帳戶設定' : 'Account settings'}
              onClick={() => setIsAccountOpen(true)}
              className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-50 text-slate-600 shadow-sm transition-all duration-150 hover:border-emerald-400 hover:ring-2 hover:ring-emerald-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              {userAvatarUrl ? (
                <Image
                  src={userAvatarUrl}
                  alt={userDisplayName}
                  width={40}
                  height={40}
                  unoptimized
                  className="h-full w-full object-cover"
                />
              ) : user ? (
                <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-emerald-500 to-teal-600 text-xs font-black text-white">
                  {userInitial || <User className="h-4 w-4" aria-hidden="true" />}
                </span>
              ) : (
                <User className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
            <span
              role="tooltip"
              className="pointer-events-none absolute left-full top-1/2 z-[130] ml-2.5 -translate-y-1/2 whitespace-nowrap rounded-lg bg-slate-900/95 px-2.5 py-1.5 text-xs font-semibold text-white opacity-0 shadow-lg transition-all duration-150 group-hover:translate-x-0.5 group-hover:opacity-100"
            >
              {userDisplayName}
            </span>
          </div>
        </div>
      </nav>

      {/* 行動版：底部橫向極簡 Icon Navigation Bar (<= 1100px) */}
      <nav
        aria-label={language === 'zh' ? '地圖主導覽列' : 'Map navigation'}
        className="fixed inset-x-0 bottom-0 z-[110] flex h-12 items-stretch border-t border-slate-200/90 bg-white/95 px-1 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(15,23,42,0.08)] backdrop-blur-xl select-none min-[1101px]:hidden"
      >
        {/* 返回首頁 */}
        <button
          type="button"
          onClick={onRequestBackHome}
          aria-label={language === 'zh' ? '返回首頁' : 'Back to Home'}
          className="flex flex-1 cursor-pointer items-center justify-center rounded-xl text-slate-500 transition-colors active:scale-95 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600"
        >
          <span className="flex h-9 w-12 items-center justify-center rounded-xl">
            <Home className="h-[22px] w-[22px]" strokeWidth={1.95} aria-hidden="true" />
          </span>
        </button>

        {/* 物種探索 / 標記點 / 路線軌跡 */}
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activePanel === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-label={item.label}
              aria-pressed={isActive}
              onClick={() => onTogglePanel(item.id)}
              className={`relative flex flex-1 items-center justify-center rounded-xl transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600 ${
                isActive ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="map-nav-mobile-indicator"
                  transition={{ type: 'spring', stiffness: 520, damping: 36 }}
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 h-[2.5px] w-8 -translate-x-1/2 rounded-b-full bg-emerald-600"
                />
              )}
              <span
                className={`relative flex h-9 w-12 items-center justify-center rounded-xl transition-colors ${
                  isActive ? 'bg-emerald-50 ring-1 ring-emerald-200/70' : ''
                }`}
              >
                <Icon className="h-[22px] w-[22px]" strokeWidth={isActive ? 2.25 : 1.95} aria-hidden="true" />
                {item.badge !== undefined && (
                  <span
                    className={`absolute right-1 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-black leading-none tabular-nums shadow-sm ring-2 ring-white ${
                      item.badgeTone === 'alert'
                        ? 'bg-amber-500 text-white'
                        : item.badgeTone === 'sky'
                          ? 'bg-sky-600 text-white'
                          : isActive
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-800 text-white'
                    }`}
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </span>
            </button>
          );
        })}

        {/* 使用者帳戶 */}
        <button
          type="button"
          aria-label={language === 'zh' ? '帳戶設定' : 'Account settings'}
          onClick={() => setIsAccountOpen(true)}
          className="flex flex-1 items-center justify-center rounded-xl text-slate-500 transition-colors active:scale-95 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600"
        >
          <span className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-50 shadow-xs">
            {userAvatarUrl ? (
              <Image
                src={userAvatarUrl}
                alt={userDisplayName}
                width={28}
                height={28}
                unoptimized
                className="h-full w-full object-cover"
              />
            ) : user ? (
              <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-emerald-500 to-teal-600 text-[11px] font-black text-white">
                {userInitial || <User className="h-4 w-4" aria-hidden="true" />}
              </span>
            ) : (
              <User className="h-4 w-4 text-slate-600" aria-hidden="true" />
            )}
          </span>
        </button>
      </nav>
    </>
  );
}
