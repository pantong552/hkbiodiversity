'use client';

import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface SpeciesSectionIconProps {
  icon: LucideIcon;
  variant?: 'default' | 'dark';
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * 物種頁面卡片標題專用圖示（博物誌葉形錯位印章風格）
 * 以不對稱葉形切角 + 雙層純色錯位襯底，取代制式淺綠圓角方塊。
 */
export default function SpeciesSectionIcon({
  icon: Icon,
  variant = 'default',
  size = 'md',
  className = '',
}: SpeciesSectionIconProps) {
  const sizeClass =
    size === 'sm'
      ? 'w-8 h-8 sm:w-9 sm:h-9'
      : 'w-8 h-8 sm:w-10 sm:h-10';

  const iconSizeClass =
    size === 'sm'
      ? 'w-4 h-4'
      : 'w-4 h-4 sm:w-[18px] sm:h-[18px]';

  const shapeClass =
    'rounded-tl-[13px] rounded-br-[13px] rounded-tr-[4px] rounded-bl-[4px] sm:rounded-tl-[15px] sm:rounded-br-[15px] sm:rounded-tr-[5px] sm:rounded-bl-[5px]';

  const backLayerClass =
    variant === 'dark'
      ? 'bg-emerald-400/25'
      : 'bg-emerald-200/90';

  const frontLayerClass =
    variant === 'dark'
      ? 'bg-emerald-600 text-white ring-1 ring-inset ring-white/20'
      : 'bg-emerald-700 text-white ring-1 ring-inset ring-white/15';

  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex shrink-0 mr-0.5 mb-0.5 select-none group/sec-icon ${sizeClass} ${className}`}
    >
      {/* 底層錯位標本紙片 */}
      <span
        className={`absolute inset-0 translate-x-[3px] translate-y-[3px] transition-transform duration-200 group-hover/sec-icon:translate-x-[4px] group-hover/sec-icon:translate-y-[4px] ${shapeClass} ${backLayerClass}`}
      />
      {/* 上層純色葉形主印章 */}
      <span
        className={`relative flex h-full w-full items-center justify-center shadow-xs transition-transform duration-200 group-hover/sec-icon:-translate-x-[0.5px] group-hover/sec-icon:-translate-y-[0.5px] ${shapeClass} ${frontLayerClass}`}
      >
        <Icon className={iconSizeClass} strokeWidth={2.2} />
      </span>
    </span>
  );
}
