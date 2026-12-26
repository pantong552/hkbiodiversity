'use client';

import React, { useMemo } from 'react';
import { Calendar } from 'lucide-react';

interface FlightPeriodCardProps {
  months: number[];
  language: 'zh' | 'en';
}

const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
const MONTH_LABELS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/**
 * 將已排序的月份數字合併成連續區間文字
 * 例如：[3,4,5,6,7,8,9,10,11] -> "3月 – 11月" / "Mar – Nov"
 *       [3,4,5,9,10] -> "3–5月、9–10月" / "Mar–May, Sep–Oct"
 */
function formatMonthRanges(sortedMonths: number[], language: 'zh' | 'en'): string {
  if (sortedMonths.length === 0) return '';
  if (sortedMonths.length === 12) {
    return language === 'zh' ? '全年 (1–12月)' : 'Year-round (Jan–Dec)';
  }

  const ranges: Array<[number, number]> = [];
  let start = sortedMonths[0];
  let end = sortedMonths[0];

  for (let i = 1; i < sortedMonths.length; i += 1) {
    const m = sortedMonths[i];
    if (m === end + 1) {
      end = m;
    } else {
      ranges.push([start, end]);
      start = m;
      end = m;
    }
  }
  ranges.push([start, end]);

  if (language === 'zh') {
    return ranges
      .map(([s, e]) => (s === e ? `${s}月` : `${s}月 – ${e}月`))
      .join('、');
  }

  return ranges
    .map(([s, e]) => (s === e ? MONTH_LABELS_EN[s - 1] : `${MONTH_LABELS_EN[s - 1]} – ${MONTH_LABELS_EN[e - 1]}`))
    .join(', ');
}

export default function FlightPeriodCard({ months, language }: FlightPeriodCardProps) {
  const normalizedMonths = useMemo(
    () =>
      Array.from(
        new Set(
          months
            .map((m) => Number(m))
            .filter((m) => Number.isInteger(m) && m >= 1 && m <= 12)
        )
      ).sort((a, b) => a - b),
    [months]
  );

  if (normalizedMonths.length === 0) return null;

  const activeSet = new Set(normalizedMonths);
  const currentMonth = new Date().getMonth() + 1;
  const isActiveNow = activeSet.has(currentMonth);
  const rangeSummary = formatMonthRanges(normalizedMonths, language);

  return (
    <section
      aria-label={language === 'zh' ? '飛行期' : 'Flight Period'}
      className="rounded-[2rem] sm:rounded-[2.5rem] border border-slate-100 bg-white p-5 sm:p-8 shadow-sm"
    >
      {/* 標題列與摘要膠囊 */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-100/50 bg-emerald-50 text-emerald-600">
            <Calendar className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </div>
          <h2 className="text-xl font-black text-slate-800 sm:text-2xl">
            {language === 'zh' ? '飛行期' : 'Flight Period'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-full border border-emerald-200/80 bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-800 tabular-nums">
            {rangeSummary}
          </span>
          {isActiveNow && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-700 shadow-2xs">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              {language === 'zh' ? '本月活躍' : 'Active now'}
            </span>
          )}
        </div>
      </div>

      {/* 1–12 月視覺化時間軸（桌面 12 欄橫排 / 行動端 6×2 網格） */}
      <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-3.5 sm:p-5">
        {/* 桌面版連續進度條軌道（直觀呈現活躍區間連續性） */}
        <div
          aria-hidden="true"
          className="mb-3 hidden sm:grid grid-cols-12 items-center"
        >
          {ALL_MONTHS.map((month) => {
            const isActive = activeSet.has(month);
            const prevActive = activeSet.has(month - 1);
            const nextActive = activeSet.has(month + 1);
            const roundLeft = isActive && !prevActive ? 'rounded-l-full' : '';
            const roundRight = isActive && !nextActive ? 'rounded-r-full' : '';
            return (
              <div key={`bar-${month}`} className="flex h-2.5 items-center">
                <div
                  className={`h-full w-full transition-colors ${
                    isActive
                      ? `bg-gradient-to-r from-emerald-500 to-emerald-500 ${roundLeft} ${roundRight}`
                      : 'bg-slate-200/70 first:rounded-l-full last:rounded-r-full'
                  }`}
                />
              </div>
            );
          })}
        </div>

        {/* 12 個月份格 */}
        <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5 sm:gap-2">
          {ALL_MONTHS.map((month) => {
            const isActive = activeSet.has(month);
            const isCurrent = month === currentMonth;
            const monthLabel = language === 'zh' ? `${month}月` : MONTH_LABELS_EN[month - 1];

            return (
              <div
                key={month}
                title={
                  language === 'zh'
                    ? `${month}月：${isActive ? '飛行活躍期' : '非活躍期'}${isCurrent ? '（本月）' : ''}`
                    : `${MONTH_LABELS_EN[month - 1]}: ${isActive ? 'Active flight period' : 'Inactive'}${isCurrent ? ' (Current month)' : ''}`
                }
                className={`relative flex flex-col items-center justify-center rounded-xl py-2.5 sm:py-3 text-center transition-all select-none ${
                  isActive
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'border border-slate-200/70 bg-white text-slate-400'
                } ${
                  isCurrent
                    ? 'ring-2 ring-emerald-500 ring-offset-2 ring-offset-slate-50'
                    : ''
                }`}
              >
                <span className={`text-xs font-black tabular-nums leading-none ${isActive ? 'text-white' : 'text-slate-400'}`}>
                  {monthLabel}
                </span>
                <span
                  aria-hidden="true"
                  className={`mt-1.5 h-1.5 w-1.5 rounded-full ${
                    isActive ? 'bg-emerald-200' : 'bg-slate-200'
                  }`}
                />
                {isCurrent && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1 flex h-2.5 w-2.5 items-center justify-center rounded-full bg-amber-400 ring-2 ring-white"
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* 底部圖例與月份統計 */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/60 pt-3 text-[11px] font-semibold text-slate-500">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" aria-hidden="true" />
              {language === 'zh' ? '飛行活躍期' : 'Active'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm border border-slate-200 bg-white" aria-hidden="true" />
              {language === 'zh' ? '非活躍期' : 'Inactive'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400 ring-1 ring-amber-500/40" aria-hidden="true" />
              {language === 'zh' ? `本月 (${currentMonth}月)` : `Now (${MONTH_LABELS_EN[currentMonth - 1]})`}
            </span>
          </div>
          <span className="font-bold text-slate-400 tabular-nums">
            {language === 'zh'
              ? `全年共 ${normalizedMonths.length} 個月`
              : `${normalizedMonths.length} / 12 months`}
          </span>
        </div>
      </div>
    </section>
  );
}
