'use client';

import type { TaxaType } from '@/components/search/TaxaGroupSwitcher';

interface PaginationWildlifeProps {
  taxaType: TaxaType;
}

/**
 * Database 分頁區左右兩側的生態微動態裝飾，依目前生物區系（taxaType）自動切換：
 * - fauna（動物）：左側蝴蝶飛舞、蝸牛緩行與細草；右側小鳥滑翔、蜻蜓懸停與蘆草
 * - flora（植物）：左側洋紫荊葉枝條與飄落葉片；右側搖曳蕨葉與隨風飄散的蒲公英種子
 * - fungi（真菌）：左側林下群生傘菌與上升孢子；右側層孔菌／修長菇群與飄散孢子
 * - algae（藻類）：左側隨流搖曳的昆布／馬尾藻與氣泡；右側分枝紅藻／珊瑚藻與上升氣泡
 */
export default function PaginationWildlife({ taxaType }: PaginationWildlifeProps) {
  if (taxaType === 'flora') {
    return (
      <>
        {/* Flora 左側：搖曳洋紫荊枝葉 + 隨風飄落葉片 */}
        <div
          aria-hidden="true"
          className="hidden md:block pointer-events-none select-none absolute left-2 lg:left-6 bottom-0 w-44 lg:w-56 h-20 overflow-visible text-emerald-700/45"
        >
          {/* 飄落小葉 */}
          <svg
            viewBox="0 0 28 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="flora-leaf absolute left-10 top-1 w-6 h-5 text-emerald-600/55"
          >
            <path d="M4 18 C 6 7, 16 3, 24 6 C 21 15, 13 20, 4 18 Z" fill="currentColor" fillOpacity="0.65" />
            <path d="M4 18 C 11 13, 17 10, 23 6.5" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
          </svg>
          <svg
            viewBox="0 0 28 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="flora-leaf absolute left-20 top-0 w-4 h-4 text-emerald-600/45"
            style={{ animationDelay: '-3.6s' }}
          >
            <path d="M4 18 C 6 7, 16 3, 24 6 C 21 15, 13 20, 4 18 Z" fill="currentColor" fillOpacity="0.55" />
          </svg>

          {/* 搖曳植物枝葉（洋紫荊雙裂葉意象） */}
          <svg
            viewBox="0 0 88 54"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="absolute left-0 bottom-0 w-24 h-14 text-emerald-700/45"
          >
            <g className="wildlife-grass">
              <path d="M22 54 C 24 38, 28 26, 36 16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              {/* 雙裂心形葉 */}
              <path
                d="M36 16 C 26 14, 22 6, 28 2 C 33 -1, 39 3, 41 9 C 44 4, 51 2, 55 7 C 59 12, 53 20, 36 16 Z"
                fill="currentColor"
                fillOpacity="0.32"
                stroke="currentColor"
                strokeWidth="1.2"
              />
              {/* 旁枝小葉 */}
              <path d="M28 36 C 38 30, 48 28, 56 32 C 48 39, 38 41, 28 36 Z" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.1" />
            </g>
            <g className="wildlife-grass" style={{ animationDelay: '-2.2s' }}>
              <path d="M12 54 Q 10 34, 4 20" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
              <path d="M10 36 C 4 30, 2 24, 6 20 C 12 24, 14 30, 10 36 Z" fill="currentColor" fillOpacity="0.24" />
            </g>
          </svg>
        </div>

        {/* Flora 右側：搖曳蕨類葉 + 隨風飄散的蒲公英種子 */}
        <div
          aria-hidden="true"
          className="hidden md:block pointer-events-none select-none absolute right-2 lg:right-6 bottom-0 w-44 lg:w-56 h-20 overflow-visible text-emerald-700/45"
        >
          {/* 隨風飄散的蒲公英綿絮 */}
          <svg
            viewBox="0 0 28 28"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="flora-seed absolute right-14 top-2 w-6 h-6 text-emerald-600/55"
          >
            <path d="M14 10 L 14 23" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
            <ellipse cx="14" cy="23.5" rx="1.4" ry="2.2" fill="currentColor" fillOpacity="0.7" />
            <path d="M14 10 L 7 5 M14 10 L 10 3 M14 10 L 14 2 M14 10 L 18 3 M14 10 L 21 5" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round" />
          </svg>
          <svg
            viewBox="0 0 28 28"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="flora-seed absolute right-24 top-4 w-5 h-5 text-emerald-600/45"
            style={{ animationDelay: '-4.2s' }}
          >
            <path d="M14 10 L 14 23" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
            <ellipse cx="14" cy="23.5" rx="1.3" ry="2" fill="currentColor" fillOpacity="0.65" />
            <path d="M14 10 L 8 6 M14 10 L 11 4 M14 10 L 14 3 M14 10 L 17 4 M14 10 L 20 6" stroke="currentColor" strokeWidth="0.85" strokeLinecap="round" />
          </svg>

          {/* 右側搖曳蕨葉 */}
          <svg
            viewBox="0 0 84 54"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="absolute right-0 bottom-0 w-24 h-14 text-emerald-700/45"
          >
            <g className="wildlife-grass" style={{ animationDelay: '-1.1s' }}>
              <path d="M62 54 C 58 34, 48 20, 32 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <path d="M55 40 C 46 37, 38 38, 34 42 C 42 44, 50 43, 55 40 Z" fill="currentColor" fillOpacity="0.34" />
              <path d="M49 30 C 40 27, 33 28, 29 31 C 36 33, 44 32, 49 30 Z" fill="currentColor" fillOpacity="0.34" />
              <path d="M42 20 C 35 18, 29 19, 26 21 C 32 23, 38 22, 42 20 Z" fill="currentColor" fillOpacity="0.34" />
              <path d="M56 38 C 63 32, 70 30, 74 32 C 68 38, 62 40, 56 38 Z" fill="currentColor" fillOpacity="0.3" />
              <path d="M50 28 C 56 22, 62 20, 66 22 C 61 27, 55 29, 50 28 Z" fill="currentColor" fillOpacity="0.3" />
              <path d="M43 18 C 48 13, 53 12, 56 13 C 52 17, 47 19, 43 18 Z" fill="currentColor" fillOpacity="0.3" />
            </g>
          </svg>
        </div>
      </>
    );
  }

  if (taxaType === 'fungi') {
    return (
      <>
        {/* Fungi 左側：林下群生蘑菇 + 緩緩升起的孢子微粒 */}
        <div
          aria-hidden="true"
          className="hidden md:block pointer-events-none select-none absolute left-2 lg:left-6 bottom-0 w-44 lg:w-56 h-20 overflow-visible text-emerald-700/45"
        >
          {/* 上升飄散孢子 */}
          <svg
            viewBox="0 0 110 56"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="absolute left-4 bottom-4 w-28 h-14 text-emerald-600/55"
          >
            <circle className="fungi-spore" cx="22" cy="42" r="1.8" fill="currentColor" />
            <circle className="fungi-spore" style={{ animationDelay: '-1.4s' }} cx="38" cy="44" r="1.4" fill="currentColor" />
            <circle className="fungi-spore" style={{ animationDelay: '-2.9s' }} cx="54" cy="40" r="2" fill="currentColor" />
            <circle className="fungi-spore" style={{ animationDelay: '-4.3s' }} cx="68" cy="45" r="1.5" fill="currentColor" />
            <circle className="fungi-spore" style={{ animationDelay: '-5.4s' }} cx="30" cy="46" r="1.2" fill="currentColor" />
          </svg>

          {/* 群生傘菌 */}
          <svg
            viewBox="0 0 88 52"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="absolute left-1 bottom-0 w-24 h-14 text-emerald-700/50"
          >
            {/* 主大菇 */}
            <g className="fungi-cap">
              <path d="M26 52 L 27 29 L 33 29 L 34 52 Z" fill="currentColor" fillOpacity="0.32" stroke="currentColor" strokeWidth="1.2" />
              <path
                d="M12 29 C 12 15, 48 15, 48 29 C 39 31, 21 31, 12 29 Z"
                fill="currentColor"
                fillOpacity="0.45"
                stroke="currentColor"
                strokeWidth="1.3"
              />
              <circle cx="23" cy="22" r="1.6" fill="white" fillOpacity="0.65" />
              <circle cx="34" cy="20" r="2" fill="white" fillOpacity="0.6" />
              <circle cx="40" cy="24" r="1.3" fill="white" fillOpacity="0.6" />
            </g>
            {/* 旁側小菇 */}
            <g className="fungi-cap" style={{ animationDelay: '-2.4s' }}>
              <path d="M53 52 L 54 37 L 58 37 L 59 52 Z" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="1.1" />
              <path
                d="M44 37 C 44 27, 68 27, 68 37 C 61 38.5, 51 38.5, 44 37 Z"
                fill="currentColor"
                fillOpacity="0.4"
                stroke="currentColor"
                strokeWidth="1.2"
              />
            </g>
          </svg>
        </div>

        {/* Fungi 右側：修長小傘菌群 + 飄散孢子 */}
        <div
          aria-hidden="true"
          className="hidden md:block pointer-events-none select-none absolute right-2 lg:right-6 bottom-0 w-44 lg:w-56 h-20 overflow-visible text-emerald-700/45"
        >
          {/* 上升飄散孢子 */}
          <svg
            viewBox="0 0 110 56"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="absolute right-4 bottom-4 w-28 h-14 text-emerald-600/55"
          >
            <circle className="fungi-spore" style={{ animationDelay: '-0.8s' }} cx="84" cy="42" r="1.7" fill="currentColor" />
            <circle className="fungi-spore" style={{ animationDelay: '-2.2s' }} cx="68" cy="44" r="1.5" fill="currentColor" />
            <circle className="fungi-spore" style={{ animationDelay: '-3.7s' }} cx="52" cy="41" r="1.9" fill="currentColor" />
            <circle className="fungi-spore" style={{ animationDelay: '-5.1s' }} cx="76" cy="46" r="1.2" fill="currentColor" />
          </svg>

          {/* 修長菌群 */}
          <svg
            viewBox="0 0 88 52"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="absolute right-1 bottom-0 w-24 h-14 text-emerald-700/50"
          >
            <g className="fungi-cap" style={{ animationDelay: '-1.5s' }}>
              <path d="M58 52 Q 56 36, 54 22" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              <path
                d="M41 23 C 43 12, 65 12, 67 23 C 60 25, 48 25, 41 23 Z"
                fill="currentColor"
                fillOpacity="0.45"
                stroke="currentColor"
                strokeWidth="1.25"
              />
            </g>
            <g className="fungi-cap" style={{ animationDelay: '-3.2s' }}>
              <path d="M35 52 Q 36 40, 38 30" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <path
                d="M28 31 C 30 22, 46 22, 48 31 C 43 32.5, 33 32.5, 28 31 Z"
                fill="currentColor"
                fillOpacity="0.38"
                stroke="currentColor"
                strokeWidth="1.15"
              />
            </g>
            <g className="fungi-cap" style={{ animationDelay: '-0.5s' }}>
              <path d="M72 52 Q 73 43, 74 36" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              <path
                d="M66 37 C 67 30, 81 30, 82 37 C 78 38, 70 38, 66 37 Z"
                fill="currentColor"
                fillOpacity="0.36"
                stroke="currentColor"
                strokeWidth="1.1"
              />
            </g>
          </svg>
        </div>
      </>
    );
  }

  if (taxaType === 'algae') {
    return (
      <>
        {/* Algae 左側：潮間帶褐藻／海帶隨波搖曳 + 上升氧氣氣泡 */}
        <div
          aria-hidden="true"
          className="hidden md:block pointer-events-none select-none absolute left-2 lg:left-6 bottom-0 w-44 lg:w-56 h-20 overflow-visible text-emerald-700/45"
        >
          {/* 水中上升氣泡 */}
          <svg
            viewBox="0 0 110 60"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="absolute left-6 bottom-3 w-28 h-16 text-emerald-600/55"
          >
            <circle className="algae-bubble" cx="24" cy="48" r="2.6" stroke="currentColor" strokeWidth="1.1" fill="currentColor" fillOpacity="0.18" />
            <circle className="algae-bubble" style={{ animationDelay: '-1.6s' }} cx="44" cy="50" r="1.9" stroke="currentColor" strokeWidth="1" fill="currentColor" fillOpacity="0.18" />
            <circle className="algae-bubble" style={{ animationDelay: '-3.2s' }} cx="64" cy="46" r="2.2" stroke="currentColor" strokeWidth="1" fill="currentColor" fillOpacity="0.16" />
            <circle className="algae-bubble" style={{ animationDelay: '-4.6s' }} cx="34" cy="52" r="1.5" fill="currentColor" fillOpacity="0.45" />
          </svg>

          {/* 隨海流擺動的長葉海藻（馬尾藻／昆布意象） */}
          <svg
            viewBox="0 0 88 58"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="absolute left-0 bottom-0 w-24 h-14 text-emerald-700/45"
          >
            <g className="algae-wave">
              <path
                d="M22 58 C 16 44, 28 32, 20 18 C 16 11, 20 5, 25 4 C 30 9, 28 17, 30 26 C 32 37, 26 46, 26 58 Z"
                fill="currentColor"
                fillOpacity="0.38"
              />
              {/* 氣囊點綴 */}
              <circle cx="31" cy="24" r="2.2" fill="currentColor" fillOpacity="0.55" />
              <circle cx="17" cy="34" r="1.9" fill="currentColor" fillOpacity="0.5" />
            </g>
            <g className="algae-wave" style={{ animationDelay: '-1.9s' }}>
              <path
                d="M42 58 C 38 46, 48 36, 43 22 C 41 16, 45 11, 49 12 C 52 18, 49 26, 51 35 C 52 44, 46 50, 46 58 Z"
                fill="currentColor"
                fillOpacity="0.3"
              />
              <circle cx="52" cy="31" r="1.8" fill="currentColor" fillOpacity="0.48" />
            </g>
          </svg>
        </div>

        {/* Algae 右側：分枝紅藻／珊瑚藻隨波擺動 + 上升氣泡 */}
        <div
          aria-hidden="true"
          className="hidden md:block pointer-events-none select-none absolute right-2 lg:right-6 bottom-0 w-44 lg:w-56 h-20 overflow-visible text-emerald-700/45"
        >
          {/* 水中上升氣泡 */}
          <svg
            viewBox="0 0 110 60"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="absolute right-6 bottom-3 w-28 h-16 text-emerald-600/55"
          >
            <circle className="algae-bubble" style={{ animationDelay: '-0.9s' }} cx="82" cy="48" r="2.5" stroke="currentColor" strokeWidth="1.1" fill="currentColor" fillOpacity="0.18" />
            <circle className="algae-bubble" style={{ animationDelay: '-2.5s' }} cx="62" cy="50" r="1.8" stroke="currentColor" strokeWidth="1" fill="currentColor" fillOpacity="0.18" />
            <circle className="algae-bubble" style={{ animationDelay: '-4.1s' }} cx="46" cy="47" r="2.1" stroke="currentColor" strokeWidth="1" fill="currentColor" fillOpacity="0.15" />
          </svg>

          {/* 分枝藻類（紅藻／綠藻枝狀意象） */}
          <svg
            viewBox="0 0 88 58"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="absolute right-0 bottom-0 w-24 h-14 text-emerald-700/45"
          >
            <g className="algae-wave" style={{ animationDelay: '-0.7s' }}>
              <path d="M56 58 C 54 44, 58 32, 52 16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M55 40 C 46 34, 41 26, 38 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              <path d="M55 34 C 63 28, 69 22, 72 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              <path d="M46 30 C 44 24, 45 18, 47 13" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              <path d="M62 26 C 65 21, 69 18, 74 17" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </g>
            <g className="algae-wave" style={{ animationDelay: '-2.6s' }}>
              <path d="M32 58 C 30 48, 34 38, 28 28" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              <path d="M31 44 C 25 39, 22 34, 20 28" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              <path d="M31 40 C 37 36, 40 31, 42 26" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </g>
          </svg>
        </div>
      </>
    );
  }

  // 預設：fauna（動物）
  return (
    <>
      {/* 左側生態微景觀：蝴蝶飛舞 + 小蝸牛緩行 + 微風草叢 */}
      <div
        aria-hidden="true"
        className="hidden md:block pointer-events-none select-none absolute left-2 lg:left-6 bottom-0 w-44 lg:w-56 h-20 overflow-visible text-emerald-700/45"
      >
        {/* 橫向側面飛舞的蝴蝶 */}
        <svg
          viewBox="0 0 40 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="wildlife-butterfly absolute left-8 top-1 w-8 h-7 text-emerald-600/60"
        >
          {/* 遠側翅膀（略淡且微錯開角度，與近側翅膀一同上下大幅拍動） */}
          <g className="wildlife-wing-back">
            <path
              d="M21 19 C 18 10, 17 2, 25 3 C 30 4, 29 12, 23 18 Z"
              fill="currentColor"
              fillOpacity="0.42"
            />
            <path
              d="M20 19 C 15 15, 11 10, 14 7 C 17 5, 19 11, 21 18 Z"
              fill="currentColor"
              fillOpacity="0.32"
            />
          </g>

          {/* 近側前翅與後翅（以胸背關節 20,19 為軸自然上下拍動） */}
          <g className="wildlife-wing">
            {/* 前翅 */}
            <path
              d="M20 19 C 14 10, 10 2, 18 2 C 24 2, 26 11, 21 18 Z"
              fill="currentColor"
              fillOpacity="0.72"
            />
            {/* 後翅 */}
            <path
              d="M19 19 C 11 16, 6 12, 9 8 C 12 6, 16 12, 19 18 Z"
              fill="currentColor"
              fillOpacity="0.54"
            />
          </g>

          {/* 側面蝶身（頭緊貼翅膀前緣，腹部向後下方延伸） */}
          <path
            d="M13.5 21.2 C 16.5 20.4, 19.5 19.5, 21.8 18.6"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
          <circle cx="22.4" cy="18.3" r="1.15" fill="currentColor" />
          {/* 向前伸出的雙觸角 */}
          <path d="M23 17.6 C 25 15.8, 26.5 15, 27.8 15.3" stroke="currentColor" strokeWidth="0.85" strokeLinecap="round" />
          <path d="M23.2 18.1 C 25.4 17.1, 27 16.9, 28.2 17.5" stroke="currentColor" strokeWidth="0.8" strokeLinecap="round" />
        </svg>

        {/* 左側搖曳細草 */}
        <svg
          viewBox="0 0 60 44"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="absolute left-0 bottom-0 w-14 h-10 text-emerald-700/35"
        >
          <path className="wildlife-grass" d="M12 44 Q 10 24, 4 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path className="wildlife-grass" style={{ animationDelay: '-1.8s' }} d="M20 44 Q 22 22, 28 6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          <path className="wildlife-grass" style={{ animationDelay: '-3.1s' }} d="M28 44 Q 32 28, 42 16" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>

        {/* 緩步前行的陸棲小蝸牛 */}
        <svg
          viewBox="0 0 44 26"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="wildlife-snail absolute left-14 bottom-0.5 w-9 h-5 text-emerald-700/50"
        >
          {/* 蝸牛身體 */}
          <path
            d="M4 22 C 10 22, 28 22, 36 21 C 39 20.5, 40 19, 38 17.5 C 36 16.5, 33 17.5, 30 18.5 C 24 19, 12 18.5, 6 20.5 C 4 21, 3 22, 4 22 Z"
            fill="currentColor"
            fillOpacity="0.65"
          />
          {/* 螺旋殼 */}
          <circle cx="19" cy="13.5" r="7.2" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.4" />
          <path
            d="M19 13.5 C 19 11.5, 21.5 11.2, 22 13 C 22.6 15.2, 20.2 17.2, 17.8 16.5 C 15.2 15.8, 14.5 12.6, 16.2 10.4"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          {/* 觸角 */}
          <path d="M36 17.5 L 40.5 12.5" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
          <path d="M37.5 18.2 L 42 15" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
          <circle cx="40.8" cy="12.2" r="0.9" fill="currentColor" />
        </svg>
      </div>

      {/* 右側生態微景觀：展翅滑翔小鳥 + 懸停蜻蜓 + 水岸草影 */}
      <div
        aria-hidden="true"
        className="hidden md:block pointer-events-none select-none absolute right-2 lg:right-6 bottom-0 w-44 lg:w-56 h-20 overflow-visible text-emerald-700/45"
      >
        {/* 滑翔振翅小鳥 */}
        <svg
          viewBox="0 0 46 30"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="wildlife-bird absolute right-14 top-0 w-10 h-6 text-emerald-700/50"
        >
          {/* 鳥身與尾羽 */}
          <path
            d="M10 17 C 16 14, 24 14, 30 16 C 33 17, 36 18, 40 16 L 35 19.5 C 29 21, 20 20.5, 13 18.5 L 8 18 Z"
            fill="currentColor"
            fillOpacity="0.72"
          />
          {/* 振翅翅膀 */}
          <g className="wildlife-bird-wing">
            <path
              d="M21 15.5 C 22 9, 28 4, 34 3 C 31 8, 28 12, 25 16 Z"
              fill="currentColor"
              fillOpacity="0.62"
            />
            <path
              d="M18 16 C 17 11, 21 7, 25 6 C 24 10, 22 13, 20 16 Z"
              fill="currentColor"
              fillOpacity="0.42"
            />
          </g>
        </svg>

        {/* 懸停微震的蜻蜓 */}
        <svg
          viewBox="0 0 44 28"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="wildlife-dragonfly absolute right-4 bottom-5 w-9 h-6 text-emerald-600/55"
        >
          {/* 細長腹部與頭胸 */}
          <path d="M8 16 L 34 15.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="9" cy="16" r="2" fill="currentColor" fillOpacity="0.8" />
          <ellipse cx="14.5" cy="15.8" rx="3" ry="1.8" fill="currentColor" fillOpacity="0.75" />
          {/* 兩對輕震透明翅 */}
          <g className="wildlife-dragonfly-wing">
            <ellipse cx="18" cy="10.5" rx="7.5" ry="2.2" transform="rotate(-18 18 10.5)" fill="currentColor" fillOpacity="0.42" />
            <ellipse cx="21" cy="12" rx="6.5" ry="1.9" transform="rotate(-8 21 12)" fill="currentColor" fillOpacity="0.34" />
          </g>
        </svg>

        {/* 右側水岸蘆草 */}
        <svg
          viewBox="0 0 56 44"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="absolute right-0 bottom-0 w-14 h-10 text-emerald-700/35"
        >
          <path className="wildlife-grass" style={{ animationDelay: '-0.9s' }} d="M44 44 Q 46 24, 52 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path className="wildlife-grass" style={{ animationDelay: '-2.4s' }} d="M35 44 Q 33 22, 26 8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          <path className="wildlife-grass" style={{ animationDelay: '-3.7s' }} d="M26 44 Q 22 30, 14 20" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
        </svg>
      </div>
    </>
  );
}
