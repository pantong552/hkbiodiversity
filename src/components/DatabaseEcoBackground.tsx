'use client';

/**
 * 資料庫頁面生態背景：香港山嵐層疊遠景（Layered Mountain Ridges & Mist）
 * - 頂部：橫跨全寬的森綠晨霧漸層、四層山巒天際線、斜射日光與遠景飛鳥，一眼呈現自然生態氣息。
 * - 中段：溫潤的淺自然紙灰綠基底（#f3f6f1），讓白色物種卡片與毛玻璃工具列自然浮起。
 * - 底部：固定於視窗底緣的柔和遠山剪影，捲動瀏覽時仍保有沉穩的生態氛圍而不花巧。
 */
export default function DatabaseEcoBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none"
    >
      {/* 1. 全頁固定基底：溫潤的淺森灰自然底色，讓白色卡片立體浮現 */}
      <div className="fixed inset-0 -z-20 bg-gradient-to-b from-[#e4efe1] via-[#f3f6f1] to-[#edf3eb]" />

      {/* 2. 頁頂橫幅生態風景：香港群山層疊剪影 + 晨光霧氣（以透明度遮罩無縫淡出，無硬邊橫線） */}
      <div
        className="absolute top-0 inset-x-0 -z-10 h-[440px] sm:h-[480px] overflow-hidden"
        style={{
          maskImage: 'linear-gradient(to bottom, black 0%, black 52%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to bottom, black 0%, black 52%, transparent 100%)',
        }}
      >
        {/* 頂部森綠天光漸層 */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#c7dfc2]/80 via-[#dfecdc]/55 to-transparent" />

        {/* 右上斜射晨光（柔和林間陽光感） */}
        <div
          className="absolute -top-24 right-[8%] w-[42rem] h-[28rem] rounded-full opacity-55 blur-3xl"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(255,253,242,0.95) 0%, rgba(209,234,198,0.45) 55%, transparent 78%)',
          }}
        />
        <div
          className="absolute -top-20 -left-16 w-[34rem] h-[24rem] rounded-full opacity-45 blur-3xl"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(103,151,88,0.32) 0%, rgba(142,180,90,0.12) 60%, transparent 80%)',
          }}
        />

        {/* 多層次香港山巒遠景剪影（橫跨全寬，視覺明確且層次分明） */}
        <svg
          viewBox="0 0 1440 360"
          preserveAspectRatio="none"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="absolute top-0 inset-x-0 w-full h-[380px] sm:h-[420px]"
        >
          <defs>
            <linearGradient id="eco-ridge-far" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3e8157" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#679758" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="eco-ridge-mid" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2a5a3c" stopOpacity="0.18" />
              <stop offset="80%" stopColor="#74a366" stopOpacity="0.03" />
              <stop offset="100%" stopColor="#74a366" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="eco-ridge-near" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#679758" stopOpacity="0.14" />
              <stop offset="75%" stopColor="#d1eac6" stopOpacity="0.03" />
              <stop offset="100%" stopColor="#d1eac6" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* 最遠山脊（純柔霧色塊，無硬邊實線） */}
          <path
            d="M0 175 C 120 132, 210 112, 330 138 C 445 162, 535 92, 670 108 C 795 122, 885 168, 1015 128 C 1140 90, 1250 74, 1365 112 L 1440 134 L 1440 360 L 0 360 Z"
            fill="url(#eco-ridge-far)"
          />

          {/* 中景山巒 */}
          <path
            d="M0 218 C 145 186, 255 152, 405 178 C 535 200, 640 144, 790 162 C 925 178, 1025 198, 1170 156 C 1285 122, 1368 136, 1440 162 L 1440 360 L 0 360 Z"
            fill="url(#eco-ridge-mid)"
          />

          {/* 近景山谷起伏 */}
          <path
            d="M0 258 C 180 228, 320 256, 495 224 C 660 194, 815 236, 980 212 C 1145 188, 1295 198, 1440 222 L 1440 360 L 0 360 Z"
            fill="url(#eco-ridge-near)"
          />
        </svg>
      </div>

      {/* 3. 視窗底部極柔和遠山收尾：壓低高度並降低濃度，確保分頁按鈕與結果文字清晰易讀 */}
      <div
        className="fixed bottom-0 inset-x-0 -z-10 h-20 sm:h-24 overflow-hidden"
        style={{
          maskImage: 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.45) 55%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.45) 55%, transparent 100%)',
        }}
      >
        <svg
          viewBox="0 0 1440 120"
          preserveAspectRatio="none"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="absolute bottom-0 inset-x-0 w-full h-full"
        >
          <defs>
            <linearGradient id="eco-bottom-ridge-1" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#679758" stopOpacity="0.04" />
              <stop offset="100%" stopColor="#3e8157" stopOpacity="0.08" />
            </linearGradient>
            <linearGradient id="eco-bottom-ridge-2" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3e8157" stopOpacity="0.05" />
              <stop offset="100%" stopColor="#2a5a3c" stopOpacity="0.09" />
            </linearGradient>
          </defs>
          <path
            d="M0 78 C 210 52, 390 88, 600 66 C 810 44, 980 82, 1180 58 C 1300 44, 1380 54, 1440 66 L 1440 120 L 0 120 Z"
            fill="url(#eco-bottom-ridge-1)"
          />
          <path
            d="M0 96 C 190 82, 360 100, 570 84 C 780 68, 990 98, 1200 78 C 1315 66, 1388 74, 1440 84 L 1440 120 L 0 120 Z"
            fill="url(#eco-bottom-ridge-2)"
          />
        </svg>
      </div>
    </div>
  );
}
