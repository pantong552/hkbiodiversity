'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSun,
  Droplets,
  Eye,
  Flame,
  Layers,
  LoaderCircle,
  MapPin,
  Minus,
  Moon,
  Navigation,
  Pause,
  Play,
  Radar,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  Waves,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import {
  getHkoWarningIconPath,
  getHkoWeatherIconInfo,
  getRainfallColor,
  getTemperatureColor,
  getUvLevelMeta,
  HKO_TIDE_STATIONS,
  NOWCAST_LEVEL_STOPS,
  TEMPERATURE_COLOR_STOPS,
  WIND_SPEED_COLOR_STOPS,
  type WeatherIconCategory,
} from '@/constants/hko-stations';
import CustomDropdown from '@/components/ui/CustomDropdown';
import InteractiveTideChart from '@/components/map/InteractiveTideChart';
import type {
  RadarRange,
  SelectedWeatherFeature,
  SunMoonTimes,
  WeatherLayerId,
  WeatherLayerVisibility,
  WeatherNowcastResponse,
  WeatherOverviewResponse,
  WeatherRadarResponse,
  WeatherRainfallMapResponse,
  WeatherThunderstormResponse,
  WeatherTideResponse,
} from '@/types/weather';

export type WeatherPanelTab = 'overview' | 'layers' | 'forecast' | 'tides';

interface WeatherSidebarPanelProps {
  isOpen: boolean;
  language: 'zh' | 'en';
  activeTab: WeatherPanelTab;
  onTabChange: (tab: WeatherPanelTab) => void;
  overview: WeatherOverviewResponse | null;
  isOverviewLoading: boolean;
  overviewError: string | null;
  nowcast: WeatherNowcastResponse | null;
  isNowcastLoading: boolean;
  nowcastStepIndex: number;
  isNowcastPlaying: boolean;
  onNowcastStepChange: (index: number) => void;
  onToggleNowcastPlay: () => void;
  radarRange: RadarRange;
  radarHours: number;
  radarOpacity: number;
  radarData: WeatherRadarResponse | null;
  isRadarLoading: boolean;
  radarFrameIndex: number;
  isRadarPlaying: boolean;
  onRadarRangeChange: (range: RadarRange) => void;
  onRadarHoursChange: (hours: number) => void;
  onRadarOpacityChange: (opacity: number) => void;
  onRadarFrameChange: (index: number) => void;
  onToggleRadarPlay: () => void;
  thunderstormData: WeatherThunderstormResponse | null;
  isThunderstormLoading: boolean;
  showLightning: boolean;
  onToggleShowLightning: () => void;
  showThunderstormWarningArea: boolean;
  onToggleShowThunderstormWarningArea: () => void;
  onFocusLightningBounds?: (bounds: [number, number, number, number]) => void;
  rainfallMap: WeatherRainfallMapResponse | null;
  selectedTideStation: string;
  onSelectTideStation: (code: string) => void;
  tideData: WeatherTideResponse | null;
  isTideLoading: boolean;
  layers: WeatherLayerVisibility;
  onToggleLayer: (layerId: WeatherLayerId) => void;
  onSetLayerVisible: (layerId: WeatherLayerId, visible: boolean) => void;
  onRefresh: () => void;
  onFocusStation: (feature: SelectedWeatherFeature) => void;
  onClose: () => void;
}

function WeatherGlyph({
  category,
  className = 'h-5 w-5',
}: {
  category: WeatherIconCategory;
  className?: string;
}) {
  switch (category) {
    case 'sunny':
    case 'hot':
      return <Sun className={className} aria-hidden="true" />;
    case 'partly-cloudy':
      return <CloudSun className={className} aria-hidden="true" />;
    case 'cloudy':
      return <Cloud className={className} aria-hidden="true" />;
    case 'rain':
      return <CloudDrizzle className={className} aria-hidden="true" />;
    case 'heavy-rain':
      return <CloudRain className={className} aria-hidden="true" />;
    case 'thunder':
      return <CloudLightning className={className} aria-hidden="true" />;
    case 'windy':
      return <Wind className={className} aria-hidden="true" />;
    case 'fog':
      return <CloudFog className={className} aria-hidden="true" />;
    case 'cold':
      return <Thermometer className={className} aria-hidden="true" />;
    case 'night-clear':
      return <Moon className={className} aria-hidden="true" />;
    case 'night-cloudy':
      return <CloudMoon className={className} aria-hidden="true" />;
    default:
      return <CloudSun className={className} aria-hidden="true" />;
  }
}

function getHeroGradient(category: WeatherIconCategory): string {
  switch (category) {
    case 'sunny':
    case 'hot':
      return 'from-sky-500 via-blue-600 to-indigo-700';
    case 'partly-cloudy':
      return 'from-sky-600 via-cyan-600 to-teal-700';
    case 'cloudy':
    case 'fog':
      return 'from-slate-600 via-slate-700 to-slate-800';
    case 'rain':
    case 'heavy-rain':
      return 'from-blue-700 via-indigo-800 to-slate-900';
    case 'thunder':
      return 'from-indigo-800 via-purple-900 to-slate-950';
    case 'night-clear':
    case 'night-cloudy':
      return 'from-slate-800 via-indigo-950 to-slate-950';
    default:
      return 'from-emerald-600 via-teal-700 to-sky-800';
  }
}

function formatHktTime(iso: string | null | undefined): string {
  if (!iso) return '--:--';
  const date = new Date(iso);
  if (!Number.isNaN(date.getTime())) {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Hong_Kong',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  }
  const match = iso.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : iso;
}

function formatForecastDate(yyyymmdd: string, language: 'zh' | 'en'): string {
  if (yyyymmdd.length !== 8) return yyyymmdd;
  const month = Number.parseInt(yyyymmdd.slice(4, 6), 10);
  const day = Number.parseInt(yyyymmdd.slice(6, 8), 10);
  return language === 'zh' ? `${month}/${day}` : `${month}/${day}`;
}

function parseMinutesOfDay(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const match = hhmm.match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  return Number.parseInt(match[1], 10) * 60 + Number.parseInt(match[2], 10);
}

function getCurrentHongKongMinutes(): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hong_Kong',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const h = Number.parseInt(parts.find((p) => p.type === 'hour')?.value ?? '12', 10);
  const m = Number.parseInt(parts.find((p) => p.type === 'minute')?.value ?? '0', 10);
  return h * 60 + m;
}

/**
 * 計算月亮是否在地平線上及其軌跡進度（0 = 月出、1 = 月落），支援跨午夜情況
 */
function computeMoonPosition(
  nowMin: number,
  moonriseMin: number | null,
  moonsetMin: number | null,
): { isUp: boolean; progress: number } | null {
  if (moonriseMin === null || moonsetMin === null) return null;
  if (moonriseMin < moonsetMin) {
    if (nowMin >= moonriseMin && nowMin <= moonsetMin) {
      return {
        isUp: true,
        progress: (nowMin - moonriseMin) / Math.max(1, moonsetMin - moonriseMin),
      };
    }
    // 地平線以下：計算夜間未升起／已落下的進度
    const darkSpan = Math.max(1, 1440 - (moonsetMin - moonriseMin));
    const elapsed = nowMin > moonsetMin ? nowMin - moonsetMin : 1440 - moonsetMin + nowMin;
    return { isUp: false, progress: Math.max(0, Math.min(1, elapsed / darkSpan)) };
  }
  // 跨午夜（例如 19:30 月出，翌日 06:15 月落）
  const upSpan = Math.max(1, 1440 - moonriseMin + moonsetMin);
  if (nowMin >= moonriseMin) {
    return { isUp: true, progress: (nowMin - moonriseMin) / upSpan };
  }
  if (nowMin <= moonsetMin) {
    return { isUp: true, progress: (1440 - moonriseMin + nowMin) / upSpan };
  }
  const darkSpan = Math.max(1, moonriseMin - moonsetMin);
  return { isUp: false, progress: (nowMin - moonsetMin) / darkSpan };
}

/**
 * 日照與月相雙軌即時天球視覺化元件
 */
function SunArcCard({
  sunMoon,
  language,
}: {
  sunMoon: SunMoonTimes;
  language: 'zh' | 'en';
}) {
  const [nowMin, setNowMin] = useState<number>(() => getCurrentHongKongMinutes());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMin(getCurrentHongKongMinutes());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const sunriseMin = parseMinutesOfDay(sunMoon.sunrise) ?? 360;
  const sunsetMin = parseMinutesOfDay(sunMoon.sunset) ?? 1080;
  const isSunUp = nowMin >= sunriseMin && nowMin <= sunsetMin;
  const sunProgress = isSunUp
    ? Math.max(0, Math.min(1, (nowMin - sunriseMin) / Math.max(1, sunsetMin - sunriseMin)))
    : nowMin < sunriseMin
      ? 0
      : 1;

  const moonriseMin = parseMinutesOfDay(sunMoon.moonrise);
  const moonsetMin = parseMinutesOfDay(sunMoon.moonset);
  const moonState = computeMoonPosition(nowMin, moonriseMin, moonsetMin);

  // 同心雙軌幾何參數（viewBox: 240 x 108，地平線 y = 84）
  const cx = 120;
  const cy = 84;
  const rSun = 64; // 外軌：太陽（頂點 y = 20，上方留足空間不裁切）
  const rMoon = 42; // 內軌：月亮（頂點 y = 42）

  const sunAngle = Math.PI * (1 - sunProgress);
  const sunX = cx + rSun * Math.cos(sunAngle);
  const sunY = isSunUp ? cy - rSun * Math.sin(sunAngle) : cy + 12;

  const moonProgress = moonState?.progress ?? 0;
  const moonAngle = Math.PI * (1 - moonProgress);
  const moonX = moonState?.isUp
    ? cx + rMoon * Math.cos(moonAngle)
    : cx - rMoon * Math.cos(moonAngle);
  const moonY = moonState?.isUp ? cy - rMoon * Math.sin(moonAngle) : cy + 12;

  const nowHourStr = `${String(Math.floor(nowMin / 60)).padStart(2, '0')}:${String(nowMin % 60).padStart(2, '0')}`;

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-slate-700">
          {language === 'zh' ? '日照與月相時刻' : 'Sun & Moon'}
        </span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-slate-500">
          {nowHourStr} HKT
        </span>
      </div>

      <div className="mt-1 flex justify-center">
        <svg viewBox="0 0 240 106" className="h-[104px] w-full max-w-[250px]" aria-hidden="true">
          <defs>
            <linearGradient id="sun-arc-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#F59E0B" />
              <stop offset="50%" stopColor="#FBBF24" />
              <stop offset="100%" stopColor="#F97316" />
            </linearGradient>
            <linearGradient id="moon-arc-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#6366F1" />
              <stop offset="100%" stopColor="#38BDF8" />
            </linearGradient>
          </defs>

          {/* 地平線與東／西標示 */}
          <line x1="20" y1={cy} x2="220" y2={cy} stroke="#E2E8F0" strokeWidth="1.4" strokeDasharray="3 3" />
          <text x="20" y={cy - 4} className="fill-slate-400 text-[8.5px] font-bold">
            {language === 'zh' ? '東' : 'E'}
          </text>
          <text x="220" y={cy - 4} textAnchor="end" className="fill-slate-400 text-[8.5px] font-bold">
            {language === 'zh' ? '西' : 'W'}
          </text>

          {/* 太陽軌跡底弧（外軌） */}
          <path
            d={`M ${cx - rSun} ${cy} A ${rSun} ${rSun} 0 0 1 ${cx + rSun} ${cy}`}
            fill="none"
            stroke="#F1F5F9"
            strokeWidth="2.6"
            strokeLinecap="round"
          />

          {/* 月亮軌跡底弧（內軌） */}
          {moonState && (
            <path
              d={`M ${cx - rMoon} ${cy} A ${rMoon} ${rMoon} 0 0 1 ${cx + rMoon} ${cy}`}
              fill="none"
              stroke="#EEF2FF"
              strokeWidth="2"
              strokeDasharray="2.5 2.5"
              strokeLinecap="round"
            />
          )}

          {/* 太陽已過弧線 */}
          {isSunUp && sunProgress > 0.01 && (
            <path
              d={`M ${cx - rSun} ${cy} A ${rSun} ${rSun} 0 0 1 ${sunX.toFixed(1)} ${sunY.toFixed(1)}`}
              fill="none"
              stroke="url(#sun-arc-grad)"
              strokeWidth="3"
              strokeLinecap="round"
            />
          )}

          {/* 月亮已過弧線 */}
          {moonState?.isUp && moonProgress > 0.01 && (
            <path
              d={`M ${cx - rMoon} ${cy} A ${rMoon} ${rMoon} 0 0 1 ${moonX.toFixed(1)} ${moonY.toFixed(1)}`}
              fill="none"
              stroke="url(#moon-arc-grad)"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          )}

          {/* 太陽即時位置節點 */}
          <g opacity={isSunUp ? 1 : 0.45}>
            <circle cx={sunX} cy={sunY} r={isSunUp ? 10.5 : 7} fill="#FEF3C7" />
            {isSunUp && (
              <g stroke="#F59E0B" strokeWidth="1.2" strokeLinecap="round">
                <line x1={sunX} y1={sunY - 8.5} x2={sunX} y2={sunY - 6.8} />
                <line x1={sunX} y1={sunY + 6.8} x2={sunX} y2={sunY + 8.5} />
                <line x1={sunX - 8.5} y1={sunY} x2={sunX - 6.8} y2={sunY} />
                <line x1={sunX + 6.8} y1={sunY} x2={sunX + 8.5} y2={sunY} />
              </g>
            )}
            <circle
              cx={sunX}
              cy={sunY}
              r={isSunUp ? 5 : 3.8}
              fill="#F59E0B"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
          </g>

          {/* 月亮即時位置節點（精緻彎月圖示） */}
          {moonState && (
            <g transform={`translate(${moonX.toFixed(1)}, ${moonY.toFixed(1)})`} opacity={moonState.isUp ? 1 : 0.45}>
              <circle cx="0" cy="0" r={moonState.isUp ? 9 : 6.5} fill="#E0E7FF" />
              <circle cx="0" cy="0" r="5" fill="#4F46E5" stroke="#FFFFFF" strokeWidth="1.2" />
              <circle cx="2.2" cy="-1.2" r="3.4" fill="#E0E7FF" />
            </g>
          )}
        </svg>
      </div>

      {/* 即時空中狀態小提示 */}
      <div className="mb-1.5 flex items-center justify-center gap-3 text-[9.5px] font-semibold text-slate-500">
        <span className="flex items-center gap-1">
          <span className={`h-2 w-2 rounded-full ${isSunUp ? 'bg-amber-500' : 'bg-amber-300/60'}`} />
          {language === 'zh'
            ? (isSunUp ? '太陽在空中' : '太陽在地平線下')
            : (isSunUp ? 'Sun above horizon' : 'Sun below horizon')}
        </span>
        {moonState && (
          <span className="flex items-center gap-1">
            <span className={`h-2 w-2 rounded-full ${moonState.isUp ? 'bg-indigo-500' : 'bg-indigo-300/60'}`} />
            {language === 'zh'
              ? (moonState.isUp ? '月亮在空中' : '月亮在地平線下')
              : (moonState.isUp ? 'Moon above horizon' : 'Moon below horizon')}
          </span>
        )}
      </div>

      <div className="mt-1 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2 text-[11px]">
        <div className="flex items-center justify-between rounded-xl bg-amber-50/70 px-2.5 py-1.5">
          <span className="flex items-center gap-1 font-semibold text-amber-800">
            <Sunrise className="h-3.5 w-3.5 text-amber-500" />
            {language === 'zh' ? '日出' : 'Rise'}
          </span>
          <span className="font-bold tabular-nums text-slate-800">{sunMoon.sunrise ?? '--:--'}</span>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-orange-50/70 px-2.5 py-1.5">
          <span className="flex items-center gap-1 font-semibold text-orange-800">
            <Sunset className="h-3.5 w-3.5 text-orange-500" />
            {language === 'zh' ? '日落' : 'Set'}
          </span>
          <span className="font-bold tabular-nums text-slate-800">{sunMoon.sunset ?? '--:--'}</span>
        </div>
        {(sunMoon.moonrise || sunMoon.moonset) && (
          <>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-2.5 py-1 text-[10px]">
              <span className="flex items-center gap-1 font-semibold text-slate-500">
                <Moon className="h-3 w-3 text-indigo-400" />
                {language === 'zh' ? '月出' : 'Moonrise'}
              </span>
              <span className="font-bold tabular-nums text-slate-700">{sunMoon.moonrise ?? '--:--'}</span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-2.5 py-1 text-[10px]">
              <span className="flex items-center gap-1 font-semibold text-slate-500">
                <Moon className="h-3 w-3 text-slate-400" />
                {language === 'zh' ? '月落' : 'Moonset'}
              </span>
              <span className="font-bold tabular-nums text-slate-700">{sunMoon.moonset ?? '--:--'}</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * 九天最高／最低溫互動趨勢圖（純 SVG）
 */
function NineDayTempChart({
  forecasts,
  selectedIndex,
  onSelectIndex,
  language,
}: {
  forecasts: NonNullable<WeatherOverviewResponse['nineDay']>['forecasts'];
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  language: 'zh' | 'en';
}) {
  const validDays = forecasts.filter((d) => d.maxTemp !== null && d.minTemp !== null);
  if (validDays.length < 2) return null;

  const allTemps = validDays.flatMap((d) => [d.minTemp!, d.maxTemp!]);
  const minVal = Math.min(...allTemps) - 2;
  const maxVal = Math.max(...allTemps) + 2;
  const range = Math.max(4, maxVal - minVal);

  const width = 288;
  const height = 112;
  const padX = 16;
  const padTop = 18;
  const padBottom = 20;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const getX = (i: number) => padX + (i / Math.max(1, forecasts.length - 1)) * plotW;
  const getY = (val: number) => padTop + (1 - (val - minVal) / range) * plotH;

  const maxPoints = forecasts.map((d, i) => ({
    x: getX(i),
    y: getY(d.maxTemp ?? minVal),
    val: d.maxTemp,
  }));
  const minPoints = forecasts.map((d, i) => ({
    x: getX(i),
    y: getY(d.minTemp ?? minVal),
    val: d.minTemp,
  }));

  const maxPath = maxPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const minPath = minPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${maxPath} ${[...minPoints]
    .reverse()
    .map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ')} Z`;

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-[11px] font-bold text-slate-700">
          {language === 'zh' ? '九天氣溫趨勢 (°C)' : '9-Day Temperature Trend (°C)'}
        </span>
        <div className="flex items-center gap-2.5 text-[10px] font-semibold">
          <span className="flex items-center gap-1 text-orange-600">
            <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
            {language === 'zh' ? '最高' : 'Max'}
          </span>
          <span className="flex items-center gap-1 text-sky-600">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
            {language === 'zh' ? '最低' : 'Min'}
          </span>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full overflow-visible">
        <defs>
          <linearGradient id="temp-band-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F97316" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0.12" />
          </linearGradient>
        </defs>

        {/* 範圍填色 */}
        <path d={areaPath} fill="url(#temp-band-grad)" />

        {/* 最高溫線 / 最低溫線 */}
        <path d={maxPath} fill="none" stroke="#F97316" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d={minPath} fill="none" stroke="#0EA5E9" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />

        {/* 選中日期的垂直導引線 */}
        {forecasts[selectedIndex] && (
          <line
            x1={getX(selectedIndex)}
            y1={padTop - 4}
            x2={getX(selectedIndex)}
            y2={height - padBottom + 2}
            stroke="#10B981"
            strokeWidth="1.2"
            strokeDasharray="2 2"
          />
        )}

        {/* 資料點與可點擊觸控區 */}
        {forecasts.map((day, idx) => {
          const isSelected = idx === selectedIndex;
          const x = getX(idx);
          const yMax = maxPoints[idx].y;
          const yMin = minPoints[idx].y;
          return (
            <g key={day.forecastDate || idx} className="cursor-pointer" onClick={() => onSelectIndex(idx)}>
              <rect x={x - 14} y={0} width={28} height={height} fill="transparent" />
              <circle
                cx={x}
                cy={yMax}
                r={isSelected ? 4.2 : 2.6}
                fill="#F97316"
                stroke="#FFFFFF"
                strokeWidth="1.4"
              />
              <circle
                cx={x}
                cy={yMin}
                r={isSelected ? 4.2 : 2.6}
                fill="#0EA5E9"
                stroke="#FFFFFF"
                strokeWidth="1.4"
              />
              {isSelected && day.maxTemp !== null && (
                <text x={x} y={yMax - 7} textAnchor="middle" className="fill-orange-600 text-[9px] font-black">
                  {day.maxTemp}°
                </text>
              )}
              {isSelected && day.minTemp !== null && (
                <text x={x} y={yMin + 12} textAnchor="middle" className="fill-sky-600 text-[9px] font-black">
                  {day.minTemp}°
                </text>
              )}
              <text
                x={x}
                y={height - 4}
                textAnchor="middle"
                className={`text-[8.5px] font-bold ${isSelected ? 'fill-emerald-700' : 'fill-slate-400'}`}
              >
                {formatForecastDate(day.forecastDate, language)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function WeatherSidebarPanel({
  isOpen,
  language,
  activeTab,
  onTabChange,
  overview,
  isOverviewLoading,
  overviewError,
  nowcast,
  isNowcastLoading,
  nowcastStepIndex,
  isNowcastPlaying,
  onNowcastStepChange,
  onToggleNowcastPlay,
  radarRange,
  radarHours,
  radarOpacity,
  radarData,
  isRadarLoading,
  radarFrameIndex,
  isRadarPlaying,
  onRadarRangeChange,
  onRadarHoursChange,
  onRadarOpacityChange,
  onRadarFrameChange,
  onToggleRadarPlay,
  thunderstormData,
  isThunderstormLoading,
  showLightning,
  onToggleShowLightning,
  showThunderstormWarningArea,
  onToggleShowThunderstormWarningArea,
  onFocusLightningBounds,
  rainfallMap,
  selectedTideStation,
  onSelectTideStation,
  tideData,
  isTideLoading,
  layers,
  onToggleLayer,
  onSetLayerVisible,
  onRefresh,
  onFocusStation,
  onClose,
}: WeatherSidebarPanelProps) {
  const [expandedWarningCode, setExpandedWarningCode] = useState<string | null>(null);
  const [stationSearch, setStationSearch] = useState('');
  const [stationSort, setStationSort] = useState<'temp-desc' | 'temp-asc' | 'rain-desc'>('temp-desc');
  const [selectedForecastIdx, setSelectedForecastIdx] = useState(0);
  const [isRadarSettingsOpen, setIsRadarSettingsOpen] = useState(false);
  const [draftRadarHours, setDraftRadarHours] = useState(radarHours);

  useEffect(() => {
    setDraftRadarHours(radarHours);
  }, [radarHours]);

  // 僅於滑桿拉動完結／鍵盤放開／失焦時才套用並觸發 API 取得清單，避免拖曳過程重複請求
  const commitRadarHours = (nextHours: number) => {
    const clamped = Math.max(1, Math.min(60, Math.round(nextHours)));
    setDraftRadarHours(clamped);
    if (clamped !== radarHours) {
      onRadarHoursChange(clamped);
    }
  };

  const primaryIconInfo = getHkoWeatherIconInfo(overview?.current.icons[0]);
  const heroGradient = getHeroGradient(primaryIconInfo.category);

  const activeLayerCount = Object.values(layers).filter(Boolean).length;
  const activeWarningsCount = (overview?.warnings.length ?? 0) + (overview?.hsww ? 1 : 0);

  // 將所有生效天氣警告與工作暑熱警告整合成統一清單，供 5 欄 Grid 與共用 Detail Area 使用
  const activeWarningItems = useMemo(() => {
    if (!overview) return [];
    const items = overview.warnings.map((w) => ({
      id: w.code,
      name: `${w.name}${w.type ? ` (${w.type})` : ''}`,
      shortLabel: w.name.replace(/警告$/u, '').replace(/\s*Warning$/i, ''),
      issueTime: w.issueTime ?? null,
      iconPath: getHkoWarningIconPath(w.code, w.subtype, w.type, w.name),
      isHsww: false,
      severity: w.severity as 'extreme' | 'severe' | 'warning' | 'info' | 'advisory' | 'hsww',
      contents: w.contents ?? [],
    }));
    if (overview.hsww) {
      items.push({
        id: 'HSWW',
        name: language === 'zh'
          ? `工作暑熱警告 (${overview.hsww.warningLevel})`
          : `Heat Stress at Work Warning (${overview.hsww.warningLevel})`,
        shortLabel: language === 'zh' ? '工作暑熱' : 'Heat Stress',
        issueTime: overview.hsww.effectiveTime ?? overview.hsww.issueTime ?? null,
        iconPath: null,
        isHsww: true,
        severity: 'hsww',
        contents: overview.hsww.desc ? [overview.hsww.desc] : [],
      });
    }
    return items;
  }, [language, overview]);

  const selectedWarning = useMemo(
    () => (expandedWarningCode ? activeWarningItems.find((item) => item.id === expandedWarningCode) ?? null : null),
    [activeWarningItems, expandedWarningCode],
  );

  const temperatureStations = overview?.current.temperatureStations;
  const hourlyRainStations = overview?.hourlyRainfall.stations;

  // 篩選並排序氣象站列表
  const filteredTempStations = useMemo(() => {
    if (!temperatureStations) return [];
    const q = stationSearch.trim().toLowerCase();
    const list = temperatureStations.filter((st) => {
      if (!q) return true;
      return (
        st.placeTc.toLowerCase().includes(q)
        || st.placeEn.toLowerCase().includes(q)
        || (st.district?.toLowerCase().includes(q) ?? false)
      );
    });
    return [...list].sort((a, b) => (stationSort === 'temp-asc' ? a.value - b.value : b.value - a.value));
  }, [temperatureStations, stationSearch, stationSort]);

  const filteredRainStations = useMemo(() => {
    if (!hourlyRainStations) return [];
    const q = stationSearch.trim().toLowerCase();
    const list = hourlyRainStations.filter((st) => {
      if (!q) return true;
      return st.nameTc.toLowerCase().includes(q) || st.nameEn.toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  }, [hourlyRainStations, stationSearch]);

  const tabs: { id: WeatherPanelTab; zh: string; en: string; badge?: number }[] = [
    { id: 'overview', zh: '概況', en: 'Now', badge: activeWarningsCount > 0 ? activeWarningsCount : undefined },
    { id: 'layers', zh: '圖層', en: 'Layers', badge: activeLayerCount > 0 ? activeLayerCount : undefined },
    { id: 'forecast', zh: '九天', en: '9-Day' },
    { id: 'tides', zh: '潮汐', en: 'Tides' },
  ];

  const currentNowcastStep = nowcast?.timeSteps[nowcastStepIndex];
  const currentRadarFrame = radarData?.frames[radarFrameIndex] ?? radarData?.frames.at(-1);

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="weather-sidebar-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: 'easeInOut' }}
            className="fixed top-0 bottom-12 left-0 right-0 z-[100] bg-slate-900/35 backdrop-blur-sm min-[1101px]:hidden"
            onClick={onClose}
          />
        )}
      </AnimatePresence>

      <aside
        aria-label={language === 'zh' ? '香港即時天氣與氣象圖層' : 'Hong Kong Weather & GIS Layers'}
        aria-hidden={!isOpen}
        inert={!isOpen}
        className={`fixed top-0 bottom-12 left-0 min-[1101px]:inset-y-0 min-[1101px]:left-14 min-[1101px]:h-dvh z-[101] min-[1101px]:z-20 flex w-[340px] max-w-[calc(100vw-24px)] min-[1101px]:max-w-[calc(100vw-56px)] flex-col border-r border-slate-200 bg-white transition-transform duration-300 ease-in-out ${
          isOpen ? 'translate-x-0 shadow-2xl min-[1101px]:shadow-none' : '-translate-x-full pointer-events-none'
        }`}
      >
        {/* 頂部標題列 */}
        <header className="shrink-0 border-b border-slate-100 px-5 pb-3 pt-5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2
                  className={
                    language === 'zh'
                      ? 'text-xl font-black tracking-[0.06em] text-slate-900'
                      : 'text-sm font-black uppercase tracking-[0.12em] text-slate-900'
                  }
                >
                  {language === 'zh' ? (
                    <>
                      <span>即時</span>
                      <span className="text-emerald-700">天氣</span>
                    </>
                  ) : (
                    <>
                      <span>HK</span> <span className="text-emerald-700">WEATHER</span>
                    </>
                  )}
                </h2>
                {overview?.stale && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200">
                    {language === 'zh' ? '快取資料' : 'Stale'}
                  </span>
                )}
              </div>
              <span
                className="mt-1.5 block h-0.5 w-16 rounded-full bg-gradient-to-r from-emerald-600 via-sky-400/70 to-transparent"
                aria-hidden="true"
              />
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                aria-label={language === 'zh' ? '重新整理天氣資料' : 'Refresh weather data'}
                title={language === 'zh' ? '重新整理' : 'Refresh'}
                disabled={isOverviewLoading}
                onClick={onRefresh}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-emerald-700 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${isOverviewLoading ? 'animate-spin text-emerald-600' : ''}`} />
              </button>
              <button
                type="button"
                aria-label={language === 'zh' ? '關閉天氣面板' : 'Close weather panel'}
                onClick={onClose}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* 分段分頁控制列 */}
          <div
            role="tablist"
            aria-label={language === 'zh' ? '天氣資訊分頁' : 'Weather sections'}
            className="mt-3 grid grid-cols-4 gap-1 rounded-xl bg-slate-100/90 p-1"
          >
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onTabChange(tab.id)}
                  className={`relative flex cursor-pointer items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-bold transition ${
                    isActive
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <span>{tab[language]}</span>
                  {tab.badge !== undefined && (
                    <span
                      className={`flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-black leading-none tabular-nums ${
                        tab.id === 'overview'
                          ? 'bg-amber-500 text-white'
                          : 'bg-sky-600 text-white'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </header>

        {/* 主捲動內容區 */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3.5 sidebar-scrollbar">
          {/* 初始載入骨架 */}
          {!overview && isOverviewLoading && (
            <div className="space-y-3" role="status">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <LoaderCircle className="h-4 w-4 animate-spin text-emerald-600" />
                {language === 'zh' ? '正在載入香港天文台實時資料…' : 'Loading Hong Kong Observatory data…'}
              </div>
              <div className="h-36 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />
            </div>
          )}

          {/* 錯誤狀態 */}
          {!overview && overviewError && !isOverviewLoading && (
            <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-center">
              <AlertTriangle className="mx-auto h-6 w-6 text-rose-500" />
              <p className="mt-2 text-xs font-bold text-rose-800">
                {language === 'zh' ? '無法連接香港天文台資料服務' : 'Unable to reach HKO weather service'}
              </p>
              <p className="mt-1 text-[11px] text-rose-600">{overviewError}</p>
              <button
                type="button"
                onClick={onRefresh}
                className="mt-3 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
              >
                {language === 'zh' ? '重新嘗試' : 'Try again'}
              </button>
            </div>
          )}

          {/* ==================== 分頁 1：實時概況 ==================== */}
          {overview && activeTab === 'overview' && (
            <div className="space-y-3">
              {/* 生效警告與工作暑熱警告：依數量自適應填滿寬度（1–4 個滿欄排列減少空白，5 個以上每 row 5 個），共用同一個 Detail Area */}
              {activeWarningItems.length > 0 ? (
                <div className="space-y-1.5">
                  {(() => {
                    const count = activeWarningItems.length;
                    const isHorizontalBar = count <= 2;
                    const gridColsClass =
                      count === 1
                        ? 'grid-cols-1'
                        : count === 2
                          ? 'grid-cols-2'
                          : count === 3
                            ? 'grid-cols-3'
                            : count === 4
                              ? 'grid-cols-4'
                              : 'grid-cols-5';
                    return (
                      <div
                        className={`grid ${gridColsClass} gap-1.5`}
                        aria-label={language === 'zh' ? '生效天氣警告' : 'Active weather warnings'}
                      >
                        {activeWarningItems.map((item) => {
                          const isSelected = selectedWarning?.id === item.id;
                          const cardTone =
                            item.severity === 'extreme'
                              ? (isSelected
                                ? 'border-purple-400 bg-purple-100/90 text-purple-950 ring-2 ring-purple-300/70 shadow-xs'
                                : 'border-purple-200 bg-purple-50/80 text-purple-950 hover:border-purple-300 hover:bg-purple-100/70')
                              : item.severity === 'severe'
                                ? (isSelected
                                  ? 'border-red-400 bg-red-100/90 text-red-950 ring-2 ring-red-300/70 shadow-xs'
                                  : 'border-red-200 bg-red-50/80 text-red-950 hover:border-red-300 hover:bg-red-100/70')
                                : item.severity === 'hsww'
                                  ? (isSelected
                                    ? 'border-orange-400 bg-orange-100/90 text-orange-950 ring-2 ring-orange-300/70 shadow-xs'
                                    : 'border-orange-200 bg-orange-50/80 text-orange-950 hover:border-orange-300 hover:bg-orange-100/70')
                                  : item.severity === 'warning'
                                    ? (isSelected
                                      ? 'border-amber-400 bg-amber-100/90 text-amber-950 ring-2 ring-amber-300/70 shadow-xs'
                                      : 'border-amber-200 bg-amber-50/80 text-amber-950 hover:border-amber-300 hover:bg-amber-100/70')
                                    : (isSelected
                                      ? 'border-sky-400 bg-sky-100/90 text-sky-950 ring-2 ring-sky-300/70 shadow-xs'
                                      : 'border-sky-200 bg-sky-50/80 text-sky-950 hover:border-sky-300 hover:bg-sky-100/70');

                          return (
                            <button
                              key={item.id}
                              type="button"
                              aria-expanded={isSelected}
                              aria-label={item.name}
                              title={item.name}
                              onClick={() => setExpandedWarningCode(isSelected ? null : item.id)}
                              className={
                                isHorizontalBar
                                  ? `flex min-w-0 cursor-pointer items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left transition ${cardTone}`
                                  : `flex min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1.5 text-center transition ${cardTone}`
                              }
                            >
                              {isHorizontalBar ? (
                                <>
                                  <div className="flex min-w-0 items-center gap-2">
                                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/95 p-0.5 shadow-2xs ring-1 ring-black/5">
                                      {item.iconPath ? (
                                        <Image
                                          src={item.iconPath}
                                          alt={item.name}
                                          width={24}
                                          height={24}
                                          unoptimized
                                          className="h-6 w-6 object-contain"
                                        />
                                      ) : item.isHsww ? (
                                        <Flame className="h-4 w-4 text-orange-600" aria-hidden="true" />
                                      ) : (
                                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                                      )}
                                    </span>
                                    <span className="truncate text-[11px] font-black">{count === 1 ? item.name : item.shortLabel}</span>
                                  </div>
                                  {count === 1 && item.issueTime && (
                                    <span className="shrink-0 text-[10px] font-semibold tabular-nums opacity-75">
                                      {formatHktTime(item.issueTime)} HKT
                                    </span>
                                  )}
                                </>
                              ) : (
                                <>
                                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/95 p-0.5 shadow-2xs ring-1 ring-black/5">
                                    {item.iconPath ? (
                                      <Image
                                        src={item.iconPath}
                                        alt={item.name}
                                        width={28}
                                        height={28}
                                        unoptimized
                                        className="h-7 w-7 object-contain"
                                      />
                                    ) : item.isHsww ? (
                                      <Flame className="h-4.5 w-4.5 text-orange-600" aria-hidden="true" />
                                    ) : (
                                      <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                                    )}
                                  </span>
                                  <span className="w-full truncate text-[9.5px] font-bold leading-tight">
                                    {item.shortLabel}
                                  </span>
                                </>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}

                  {/* 所有天氣警告共用的 Detail Area */}
                  <AnimatePresence initial={false}>
                    {selectedWarning && (() => {
                      const detailTone =
                        selectedWarning.severity === 'extreme'
                          ? 'border-purple-300 bg-purple-50 text-purple-950'
                          : selectedWarning.severity === 'severe'
                            ? 'border-red-300 bg-red-50 text-red-950'
                            : selectedWarning.severity === 'hsww'
                              ? 'border-orange-300 bg-orange-50 text-orange-950'
                              : selectedWarning.severity === 'warning'
                                ? 'border-amber-300 bg-amber-50 text-amber-950'
                                : 'border-sky-200 bg-sky-50 text-sky-950';
                      return (
                        <motion.div
                          key="shared-warning-detail"
                          initial={{ height: 0, opacity: 0, y: -4 }}
                          animate={{ height: 'auto', opacity: 1, y: 0 }}
                          exit={{ height: 0, opacity: 0, y: -4 }}
                          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                          className="overflow-hidden"
                        >
                          <div className={`overflow-hidden rounded-xl border ${detailTone}`}>
                            <div className="flex items-start justify-between gap-2 px-3 py-2">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/95 p-0.5 shadow-2xs ring-1 ring-black/5">
                                  {selectedWarning.iconPath ? (
                                    <Image
                                      src={selectedWarning.iconPath}
                                      alt={selectedWarning.name}
                                      width={24}
                                      height={24}
                                      unoptimized
                                      className="h-6 w-6 object-contain"
                                    />
                                  ) : selectedWarning.isHsww ? (
                                    <Flame className="h-4 w-4 text-orange-600" aria-hidden="true" />
                                  ) : (
                                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                                  )}
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-black">{selectedWarning.name}</p>
                                  {selectedWarning.issueTime && (
                                    <p className="text-[10px] opacity-75">
                                      {language === 'zh' ? '生效時間：' : 'Issued: '}
                                      {formatHktTime(selectedWarning.issueTime)} HKT
                                    </p>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                aria-label={language === 'zh' ? '收合警告詳情' : 'Close warning details'}
                                onClick={() => setExpandedWarningCode(null)}
                                className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg text-current/60 transition hover:bg-black/5 hover:text-current"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <motion.div
                              key={selectedWarning.id}
                              initial={{ opacity: 0, y: 2 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.16, ease: 'easeOut' }}
                              className="border-t border-black/10 bg-white/65 px-3 py-2 text-[11px] leading-relaxed"
                            >
                              {selectedWarning.contents.length > 0 ? (
                                selectedWarning.contents.map((line, i) => (
                                  <p key={i} className={i > 0 ? 'mt-1.5' : ''}>{line}</p>
                                ))
                              ) : (
                                <p className="opacity-75">
                                  {language === 'zh' ? '目前沒有額外詳情。' : 'No additional details available.'}
                                </p>
                              )}
                            </motion.div>
                          </div>
                        </motion.div>
                      );
                    })()}
                  </AnimatePresence>
                </div>
              ) : (
                <div className="flex items-center justify-between rounded-xl border border-emerald-200/70 bg-emerald-50/60 px-3 py-1.5 text-[11px] font-semibold text-emerald-800">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                    {language === 'zh' ? '目前沒有生效天氣警告' : 'No active weather warnings'}
                  </span>
                  <span className="text-[10px] font-bold tabular-nums text-emerald-700/80">
                    {formatHktTime(overview.current.updateTime)} HKT
                  </span>
                </div>
              )}

              {/* 特別天氣提示 */}
              {overview.swt.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
                  <p className="mb-1 flex items-center gap-1 font-bold text-amber-800">
                    <Sparkles className="h-3.5 w-3.5" />
                    {language === 'zh' ? '特別天氣提示' : 'Special Weather Tips'}
                  </p>
                  {overview.swt.map((tip, idx) => (
                    <p key={idx} className={idx > 0 ? 'mt-1' : ''}>{tip.desc}</p>
                  ))}
                </div>
              )}

              {/* 實時天氣英雄卡片 */}
              <div className={`relative overflow-hidden rounded-2xl bg-gradient-to-br ${heroGradient} p-4 text-white shadow-md`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold text-white/80">
                      {language === 'zh' ? '香港天文台總部' : 'Hong Kong Observatory'}
                    </p>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <span className="text-4xl font-black tracking-tight tabular-nums">
                        {overview.current.hkoTemperature !== null ? `${overview.current.hkoTemperature}°` : '--'}
                      </span>
                      <span className="text-xs font-bold text-white/85">
                        {primaryIconInfo[language]}
                      </span>
                    </div>
                    {overview.current.minTemperature !== null && overview.current.maxTemperature !== null && (
                      <p className="mt-1 text-[11px] font-medium text-white/80 tabular-nums">
                        {language === 'zh'
                          ? `全港分區 ${overview.current.minTemperature}° – ${overview.current.maxTemperature}°C`
                          : `HK Range ${overview.current.minTemperature}° – ${overview.current.maxTemperature}°C`}
                      </p>
                    )}
                  </div>
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-md">
                    <WeatherGlyph category={primaryIconInfo.category} className="h-7 w-7 text-white" />
                  </div>
                </div>

                {/* 關鍵實況指標三格 */}
                <div className="mt-3.5 grid grid-cols-3 gap-1.5">
                  <div className="rounded-xl bg-white/12 px-2.5 py-2 backdrop-blur-sm">
                    <span className="flex items-center gap-1 text-[10px] font-medium text-white/75">
                      <Droplets className="h-3 w-3" />
                      {language === 'zh' ? '濕度' : 'Humidity'}
                    </span>
                    <p className="mt-0.5 text-sm font-black tabular-nums">
                      {overview.current.humidity !== null ? `${overview.current.humidity}%` : '--'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/12 px-2.5 py-2 backdrop-blur-sm">
                    <span className="flex items-center gap-1 text-[10px] font-medium text-white/75">
                      <Sun className="h-3 w-3" />
                      {language === 'zh' ? '紫外線' : 'UV Index'}
                    </span>
                    {overview.current.uvIndex ? (
                      <p className="mt-0.5 flex items-center gap-1 text-sm font-black tabular-nums">
                        <span>{overview.current.uvIndex.value}</span>
                        <span
                          className="rounded px-1 py-0.2 text-[9px] font-bold text-white"
                          style={{ backgroundColor: getUvLevelMeta(overview.current.uvIndex.value).color }}
                        >
                          {overview.current.uvIndex.desc || getUvLevelMeta(overview.current.uvIndex.value)[language]}
                        </span>
                      </p>
                    ) : (
                      <p className="mt-0.5 text-[11px] font-semibold text-white/70">
                        {language === 'zh' ? '夜間無數據' : 'Night / N/A'}
                      </p>
                    )}
                  </div>
                  <div className="rounded-xl bg-white/12 px-2.5 py-2 backdrop-blur-sm">
                    <span className="flex items-center gap-1 text-[10px] font-medium text-white/75">
                      <CloudRain className="h-3 w-3" />
                      {language === 'zh' ? '1小時雨量' : '1h Rain'}
                    </span>
                    <p className="mt-0.5 text-sm font-black tabular-nums">
                      {overview.hourlyRainfall.maxRainfall > 0
                        ? `${overview.hourlyRainfall.maxRainfall} mm`
                        : overview.current.maxDistrictRainfall > 0
                          ? `${overview.current.maxDistrictRainfall} mm`
                          : '0 mm'}
                    </p>
                  </div>
                </div>
              </div>

              {/* 快速地圖圖層啟用條 */}
              <div className="grid grid-cols-5 gap-1">
                <button
                  type="button"
                  onClick={() => onToggleLayer('temperature')}
                  className={`flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border py-1.5 text-[10px] font-bold transition ${
                    layers.temperature
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300'
                  }`}
                >
                  <Thermometer className="h-3.5 w-3.5 shrink-0" />
                  <span>{language === 'zh' ? '氣溫' : 'Temp'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleLayer('wind')}
                  className={`flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border py-1.5 text-[10px] font-bold transition ${
                    layers.wind
                      ? 'border-blue-300 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300'
                  }`}
                >
                  <Wind className="h-3.5 w-3.5 shrink-0" />
                  <span>{language === 'zh' ? '風速' : 'Wind'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleLayer('radar')}
                  className={`flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border py-1.5 text-[10px] font-bold transition ${
                    layers.radar
                      ? 'border-teal-300 bg-teal-50 text-teal-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-teal-300'
                  }`}
                >
                  <Radar className="h-3.5 w-3.5 shrink-0" />
                  <span>{language === 'zh' ? '雷達' : 'Radar'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleLayer('rainfall')}
                  className={`flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border py-1.5 text-[10px] font-bold transition ${
                    layers.rainfall
                      ? 'border-sky-300 bg-sky-50 text-sky-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-sky-300'
                  }`}
                >
                  <CloudRain className="h-3.5 w-3.5 shrink-0" />
                  <span>{language === 'zh' ? '雨量' : 'Rain'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleLayer('nowcast')}
                  className={`flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border py-1.5 text-[10px] font-bold transition ${
                    layers.nowcast
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5 shrink-0" />
                  <span>{language === 'zh' ? '預報' : 'Now'}</span>
                </button>
              </div>

              {/* 本港地區天氣預報（flw） */}
              {overview.localForecast && (overview.localForecast.forecastDesc || overview.localForecast.generalSituation) && (
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-black text-slate-800">
                      {overview.localForecast.forecastPeriod || (language === 'zh' ? '本港地區天氣預報' : 'Local Forecast')}
                    </h3>
                    {overview.localForecast.updateTime && (
                      <span className="text-[10px] font-semibold tabular-nums text-slate-400">
                        {formatHktTime(overview.localForecast.updateTime)}
                      </span>
                    )}
                  </div>
                  {overview.localForecast.forecastDesc && (
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                      {overview.localForecast.forecastDesc}
                    </p>
                  )}
                  {overview.localForecast.outlook && (
                    <p className="mt-1.5 border-t border-slate-200/70 pt-1.5 text-[11px] leading-relaxed text-slate-500">
                      <span className="font-bold text-slate-700">
                        {language === 'zh' ? '展望：' : 'Outlook: '}
                      </span>
                      {overview.localForecast.outlook}
                    </p>
                  )}
                </div>
              )}

              {/* 日照與月相 */}
              {overview.sunMoon && <SunArcCard sunMoon={overview.sunMoon} language={language} />}

              {/* 能見度與閃電摘要 */}
              {(overview.visibility.length > 0 || overview.lightning.totalCount > 0) && (
                <div className="grid grid-cols-2 gap-2">
                  {overview.visibility.length > 0 && (
                    <div className="rounded-2xl border border-slate-200/80 bg-white p-2.5 shadow-xs">
                      <span className="flex items-center gap-1 text-[10px] font-bold text-slate-500">
                        <Eye className="h-3 w-3 text-sky-600" />
                        {language === 'zh' ? '十分鐘能見度' : 'Visibility'}
                      </span>
                      <div className="mt-1 space-y-0.5">
                        {overview.visibility.slice(0, 3).map((v) => (
                          <div key={v.stationName} className="flex items-center justify-between gap-1 text-[11px]">
                            <span className="truncate text-slate-600">{v.stationName}</span>
                            <span className="shrink-0 font-bold tabular-nums text-slate-900">{v.visibilityText}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-2.5 shadow-xs">
                    <span className="flex items-center gap-1 text-[10px] font-bold text-slate-500">
                      <Zap className="h-3 w-3 text-amber-500" />
                      {language === 'zh' ? '1小時閃電次數' : '1h Lightning'}
                    </span>
                    <p className="mt-1 text-lg font-black tabular-nums text-slate-900">
                      {overview.lightning.totalCount}
                      <span className="ml-1 text-[10px] font-semibold text-slate-400">
                        {language === 'zh' ? '次' : 'strikes'}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-400">
                      {overview.lightning.totalCount === 0
                        ? (language === 'zh' ? '境內暫無錄得閃電' : 'No strikes recorded')
                        : (language === 'zh' ? '雲對地＋雲間分區統計' : 'Regional C2G + C2C')}
                    </p>
                  </div>
                </div>
              )}

              {/* 分區氣象站即時列表（點擊可飛往地圖站點） */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-black text-slate-800">
                    {language === 'zh' ? '分區氣象站實況' : 'Regional Stations'}
                  </h3>
                  <div className="flex rounded-lg bg-slate-100 p-0.5 text-[10px] font-bold">
                    {([
                      { id: 'temp-desc', zh: '高溫', en: 'Hot' },
                      { id: 'temp-asc', zh: '低溫', en: 'Cool' },
                      { id: 'rain-desc', zh: '雨量', en: 'Rain' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStationSort(opt.id)}
                        className={`cursor-pointer rounded-md px-2 py-0.5 transition ${
                          stationSort === opt.id
                            ? 'bg-white text-emerald-700 shadow-xs'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {opt[language]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-2 flex items-center rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 focus-within:border-emerald-500 focus-within:bg-white">
                  <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <input
                    type="text"
                    value={stationSearch}
                    onChange={(event) => setStationSearch(event.target.value)}
                    placeholder={language === 'zh' ? '搜尋氣象站或地區…' : 'Search station or district…'}
                    className="w-full bg-transparent py-1.5 pl-2 text-xs font-medium text-slate-800 outline-none placeholder:text-slate-400"
                  />
                  {stationSearch && (
                    <button
                      type="button"
                      onClick={() => setStationSearch('')}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <ul className="mt-2 max-h-60 divide-y divide-slate-100 overflow-y-auto pr-0.5 sidebar-scrollbar">
                  {stationSort === 'rain-desc' ? (
                    filteredRainStations.slice(0, 30).map((st) => {
                      const canLocate = st.lon !== null && st.lat !== null;
                      return (
                        <li key={st.stationKey}>
                          <button
                            type="button"
                            disabled={!canLocate}
                            onClick={() => {
                              if (!canLocate) return;
                              onSetLayerVisible('rainfall', true);
                              onFocusStation({
                                layerType: 'rainfall',
                                stationKey: st.stationKey,
                                code: st.stationId,
                                nameTc: st.nameTc,
                                nameEn: st.nameEn,
                                value: st.value,
                                unit: 'mm',
                                label: st.value === null ? '—' : `${st.value}`,
                                color: getRainfallColor(st.value),
                                quality: 'provisional',
                                coordQuality: st.coordQuality,
                                obsTime: overview.hourlyRainfall.obsTime,
                                coordinates: [st.lon!, st.lat!],
                              });
                            }}
                            className="flex w-full cursor-pointer items-center justify-between gap-2 py-1.5 text-left transition hover:bg-slate-50 disabled:cursor-default disabled:opacity-65"
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: getRainfallColor(st.value) }}
                              />
                              <span className="truncate text-xs font-semibold text-slate-700">
                                {language === 'zh' ? st.nameTc : st.nameEn}
                              </span>
                            </span>
                            <span className="flex shrink-0 items-center gap-1 text-xs font-black tabular-nums text-slate-900">
                              {st.value !== null ? `${st.value} mm` : (language === 'zh' ? '維護中' : 'M')}
                              {canLocate && <MapPin className="h-3 w-3 text-slate-400" />}
                            </span>
                          </button>
                        </li>
                      );
                    })
                  ) : (
                    filteredTempStations.map((st) => {
                      const canLocate = st.lon !== null && st.lat !== null;
                      return (
                        <li key={st.stationKey}>
                          <button
                            type="button"
                            disabled={!canLocate}
                            onClick={() => {
                              if (!canLocate) return;
                              onSetLayerVisible('temperature', true);
                              onFocusStation({
                                layerType: 'temperature',
                                stationKey: st.stationKey,
                                code: st.code,
                                nameTc: st.placeTc,
                                nameEn: st.placeEn,
                                value: st.value,
                                unit: '°C',
                                label: `${st.value.toFixed(1)}°`,
                                color: getTemperatureColor(st.value),
                                quality: 'official',
                                coordQuality: st.coordQuality,
                                extra: st.district,
                                obsTime: st.obsTime ?? overview.current.updateTime,
                                maxTemp: st.maxTemp ?? null,
                                minTemp: st.minTemp ?? null,
                                tempDiff24h: st.tempDiff24h ?? null,
                                rh: st.rh ?? null,
                                windSpeed: st.windSpeed ?? null,
                                windGust: st.windGust ?? null,
                                pressure: st.pressure ?? null,
                                coordinates: [st.lon!, st.lat!],
                              });
                            }}
                            className="flex w-full cursor-pointer items-center justify-between gap-2 py-1.5 text-left transition hover:bg-slate-50 disabled:cursor-default disabled:opacity-65"
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: getTemperatureColor(st.value) }}
                              />
                              <span className="truncate text-xs font-semibold text-slate-700">
                                {language === 'zh' ? st.placeTc : st.placeEn}
                              </span>
                            </span>
                            <span className="flex shrink-0 items-center gap-1 text-xs font-black tabular-nums text-slate-900">
                              {st.value.toFixed(1)}°C
                              {canLocate && <MapPin className="h-3 w-3 text-slate-400" />}
                            </span>
                          </button>
                        </li>
                      );
                    })
                  )}
                </ul>
              </div>
            </div>
          )}

          {/* ==================== 分頁 2：GIS 氣象圖層控制台 ==================== */}
          {overview && activeTab === 'layers' && (
            <div className="space-y-3">
              {/* 圖層 1：分區實時氣溫 */}
              <div className={`rounded-2xl border p-3 transition ${layers.temperature ? 'border-emerald-300 bg-emerald-50/35' : 'border-slate-200 bg-white'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                      <Thermometer className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-black text-slate-900">
                        {language === 'zh' ? '分區實時氣溫' : 'Regional Temperature'}
                      </p>
                      <p className="text-[10px] font-medium text-slate-500">
                        {overview.geojson.temperature.features.length}{' '}
                        {language === 'zh' ? '個氣象站' : 'stations'} · {formatHktTime(overview.current.updateTime)} HKT
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={layers.temperature}
                    onClick={() => onToggleLayer('temperature')}
                    className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition ${layers.temperature ? 'bg-emerald-600' : 'bg-slate-300'}`}
                  >
                    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${layers.temperature ? 'left-[18px]' : 'left-0.5'}`} />
                  </button>
                </div>
                <AnimatePresence initial={false}>
                  {layers.temperature && (
                    <motion.div
                      key="layer-temp-details"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="pt-2.5">
                        <div className="flex items-center gap-0.5">
                          {TEMPERATURE_COLOR_STOPS.map((stop) => (
                            <div key={stop.label} className="flex-1">
                              <div className="h-1.5 rounded-full" style={{ backgroundColor: stop.color }} />
                            </div>
                          ))}
                        </div>
                        <div className="mt-1 flex justify-between text-[9px] font-semibold tabular-nums text-slate-400">
                          <span>≤12°C</span>
                          <span>20°C</span>
                          <span>28°C</span>
                          <span>≥32°C</span>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* 圖層 1.2：分區實時風向風速（AWSGIS 30 站羅盤標記） */}
              <div className={`rounded-2xl border p-3 transition ${layers.wind ? 'border-blue-300 bg-blue-50/35' : 'border-slate-200 bg-white'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                      <Wind className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-black text-slate-900">
                        {language === 'zh' ? '分區風向風速' : 'Regional Wind'}
                      </p>
                      <p className="text-[10px] font-medium text-slate-500">
                        {overview.wind.stations.length}{' '}
                        {language === 'zh' ? '個測風站' : 'stations'}
                        {overview.wind.maxWindSpeed > 0
                          ? ` · ${language === 'zh' ? '最高' : 'Max'} ${Math.round(overview.wind.maxWindSpeed)} km/h`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={layers.wind}
                    onClick={() => onToggleLayer('wind')}
                    className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition ${layers.wind ? 'bg-emerald-600' : 'bg-slate-300'}`}
                  >
                    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${layers.wind ? 'left-[18px]' : 'left-0.5'}`} />
                  </button>
                </div>
                <AnimatePresence initial={false}>
                  {layers.wind && (
                    <motion.div
                      key="layer-wind-details"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="pt-2.5">
                        <div className="flex items-center gap-0.5">
                          {WIND_SPEED_COLOR_STOPS.map((stop) => (
                            <div key={stop.label} className="flex-1">
                              <div className="h-1.5 rounded-full" style={{ backgroundColor: stop.color }} />
                            </div>
                          ))}
                        </div>
                        <div className="mt-1 flex justify-between text-[9px] font-semibold tabular-nums text-slate-400">
                          <span>&lt;20</span>
                          <span>41 (強風)</span>
                          <span>63 (烈風)</span>
                          <span>≥118 km/h</span>
                        </div>
                        <p className="mt-1.5 text-[9.5px] leading-snug text-slate-400">
                          {language === 'zh'
                            ? '＊ 紅色箭頭指向風吹去的方向（由來風方位指入圓心）。'
                            : '* Red arrow indicates wind direction (pointing from origin toward center).'}
                        </p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* 圖層 1.5：香港天文台天氣雷達回波（64 / 128 / 256 km，每 6 分鐘更新） */}
              <div className={`rounded-2xl border p-3 transition ${layers.radar ? 'border-teal-300 bg-teal-50/35' : 'border-slate-200 bg-white'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                      <Radar className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-black text-slate-900">
                        {language === 'zh' ? '天氣雷達回波' : 'Weather Radar Echo'}
                      </p>
                      <p className="text-[10px] font-medium text-slate-500">
                        {isRadarLoading && !(radarData?.frames.length)
                          ? (language === 'zh' ? '探測最新雷達影像中…' : 'Probing radar frames…')
                          : radarData && radarData.frames.length > 0
                            ? `${radarData.frames.length} ${language === 'zh' ? '幀' : 'frames'} · ${radarData.hours ?? radarHours}h · ${Number(radarRange)} km · ${currentRadarFrame?.label ?? '--:--'} HKT`
                            : (language === 'zh' ? '暫無可用雷達影像' : 'No radar frames available')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={layers.radar}
                    onClick={() => onToggleLayer('radar')}
                    className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition ${layers.radar ? 'bg-emerald-600' : 'bg-slate-300'}`}
                  >
                    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${layers.radar ? 'left-[18px]' : 'left-0.5'}`} />
                  </button>
                </div>

                <AnimatePresence initial={false}>
                  {layers.radar && (
                    <motion.div
                      key="layer-radar-details"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="pt-2.5">
                        {/* 範圍選擇（64 km / 128 km / 256 km）與時數設定鈕 */}
                        <div className="flex items-center gap-1.5">
                          <div className="grid flex-1 grid-cols-3 gap-1 rounded-xl bg-slate-100 p-0.5 text-[10.5px] font-bold">
                            {([
                              { id: '064', label: '64 km' },
                              { id: '128', label: '128 km' },
                              { id: '256', label: '256 km' },
                            ] as const).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => onRadarRangeChange(opt.id)}
                                className={`cursor-pointer rounded-lg py-1 transition ${
                                  radarRange === opt.id
                                    ? 'bg-white text-emerald-700 shadow-xs'
                                    : 'text-slate-500 hover:text-slate-800'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            aria-expanded={isRadarSettingsOpen}
                            aria-label={language === 'zh' ? '雷達時間範圍設定' : 'Radar time range settings'}
                            title={language === 'zh' ? '設定回溯時數（1–60 小時）' : 'Configure lookback hours (1–60h)'}
                            onClick={() => setIsRadarSettingsOpen((open) => !open)}
                            className={`flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-xl transition ${
                              isRadarSettingsOpen
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'bg-slate-100 text-slate-500 hover:bg-slate-200/80 hover:text-slate-800'
                            }`}
                          >
                            <Settings2 className={`h-3.5 w-3.5 transition-transform duration-200 ${isRadarSettingsOpen ? 'rotate-90' : ''}`} />
                          </button>
                        </div>

                        {/* 可展開的回溯時間範圍設定（1–60 小時滑桿） */}
                        <AnimatePresence initial={false}>
                          {isRadarSettingsOpen && (
                            <motion.div
                              key="sidebar-radar-settings"
                              initial={{ height: 0, opacity: 0, y: -4 }}
                              animate={{ height: 'auto', opacity: 1, y: 0 }}
                              exit={{ height: 0, opacity: 0, y: -4 }}
                              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                              className="overflow-hidden"
                            >
                              <div className="mt-2 rounded-xl border border-teal-200/80 bg-white/95 px-2.5 py-2 shadow-2xs">
                                <div className="flex items-center justify-between gap-2 text-[10px] font-bold">
                                  <span className="text-slate-600">
                                    {language === 'zh' ? '回溯時間範圍' : 'Lookback Window'}
                                  </span>
                                  <span className="tabular-nums text-emerald-700">
                                    {draftRadarHours} {language === 'zh' ? '小時' : 'h'} · {draftRadarHours * 10} {language === 'zh' ? '段' : 'frames'}
                                  </span>
                                </div>
                                <div className="mt-1.5 flex items-center gap-2">
                                  <span className="shrink-0 text-[9px] font-semibold tabular-nums text-slate-400">1h</span>
                                  <input
                                    type="range"
                                    min={1}
                                    max={60}
                                    step={1}
                                    value={draftRadarHours}
                                    onChange={(event) => setDraftRadarHours(Number(event.target.value))}
                                    onPointerUp={(event) => commitRadarHours(Number((event.target as HTMLInputElement).value))}
                                    onPointerCancel={(event) => commitRadarHours(Number((event.target as HTMLInputElement).value))}
                                    onMouseUp={(event) => commitRadarHours(Number((event.target as HTMLInputElement).value))}
                                    onTouchEnd={(event) => commitRadarHours(Number((event.target as HTMLInputElement).value))}
                                    onKeyUp={(event) => commitRadarHours(Number((event.target as HTMLInputElement).value))}
                                    onBlur={(event) => commitRadarHours(Number((event.target as HTMLInputElement).value))}
                                    aria-label={language === 'zh' ? '選擇雷達回溯時數（1 至 60 小時）' : 'Select radar lookback hours (1 to 60 hours)'}
                                    className="h-1.5 min-w-0 flex-1 cursor-pointer accent-emerald-600"
                                  />
                                  <span className="shrink-0 text-[9px] font-semibold tabular-nums text-slate-400">60h</span>
                                </div>
                                {draftRadarHours > 48 && (
                                  <p className="mt-1 text-[9px] leading-snug text-amber-700/90">
                                    {language === 'zh'
                                      ? '＊ 天文台保留上限約 48 小時，實際段數以伺服器現存檔案為準。'
                                      : '* HKO typically retains ~48h; actual frames depend on availability.'}
                                  </p>
                                )}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        {/* 內嵌時間軸播放器與透明度控制 */}
                        {radarData && radarData.frames.length > 0 && (
                          <div className="mt-2 space-y-2 rounded-xl bg-white/90 p-2 ring-1 ring-slate-200/80">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                aria-label={isRadarPlaying
                                  ? (language === 'zh' ? '暫停雷達動畫' : 'Pause radar')
                                  : (language === 'zh' ? '播放雷達動畫' : 'Play radar')}
                                onClick={onToggleRadarPlay}
                                className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                              >
                                {isRadarPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 translate-x-[0.5px]" />}
                              </button>
                              <div className="min-w-0 flex-1">
                                <input
                                  type="range"
                                  min={0}
                                  max={Math.max(0, radarData.frames.length - 1)}
                                  value={Math.min(radarFrameIndex, Math.max(0, radarData.frames.length - 1))}
                                  onChange={(e) => onRadarFrameChange(Number(e.target.value))}
                                  className="h-1.5 w-full cursor-pointer accent-emerald-600"
                                />
                                <div className="flex justify-between text-[9px] font-bold tabular-nums text-slate-400">
                                  <span>{radarData.frames[0]?.label}</span>
                                  <span className="text-emerald-700">{currentRadarFrame?.label} HKT</span>
                                  <span>{radarData.frames.at(-1)?.label}</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 border-t border-slate-100 pt-1.5 text-[10px] font-semibold text-slate-500">
                              <span className="shrink-0">{language === 'zh' ? '透明度' : 'Opacity'}</span>
                              <input
                                type="range"
                                min={20}
                                max={100}
                                value={Math.round(radarOpacity * 100)}
                                onChange={(e) => onRadarOpacityChange(Number(e.target.value) / 100)}
                                className="h-1 flex-1 cursor-pointer accent-teal-600"
                              />
                              <span className="w-7 shrink-0 text-right tabular-nums text-slate-600">
                                {Math.round(radarOpacity * 100)}%
                              </span>
                            </div>
                          </div>
                        )}

                        {/* 雷達降雨率色階圖例 */}
                        <div className="mt-2.5 flex items-center gap-0.5">
                          {['#01C7F7', '#0093FF', '#0055FF', '#00D800', '#FFFF00', '#FF9900', '#FF0000', '#C800C8'].map((c) => (
                            <div key={c} className="h-1.5 flex-1 rounded-full" style={{ backgroundColor: c }} />
                          ))}
                        </div>
                        <div className="mt-1 flex justify-between text-[9px] font-semibold tabular-nums text-slate-400">
                          <span>0.5</span>
                          <span>5</span>
                          <span>20</span>
                          <span>50</span>
                          <span>100+ mm/h</span>
                        </div>
                        <p className="mt-1 text-[9.5px] leading-snug text-slate-400">
                          {language === 'zh'
                            ? '＊ 每 6 分鐘更新，為 GIS 透明回波示意疊加，請勿作精確定量雨量分析。'
                            : '* Updated every 6 min. Visual GIS overlay only.'}
                        </p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* 圖層 2：未來兩小時降雨臨近預報（ARWF C 層） */}
              <div className={`rounded-2xl border p-3 transition ${layers.nowcast ? 'border-sky-300 bg-sky-50/35' : 'border-slate-200 bg-white'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                      <CloudRain className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-black text-slate-900">
                        {language === 'zh' ? '降雨臨近預報（未來 2 小時）' : '2-Hour Rainfall Nowcast'}
                      </p>
                      {(isNowcastLoading || nowcast?.metadata.stale || (nowcast && nowcast.timeSteps.length === 0)) && (
                        <p className="text-[10px] font-medium text-slate-500">
                          {isNowcastLoading
                            ? (language === 'zh' ? '載入預報格網中…' : 'Loading nowcast…')
                            : nowcast?.metadata.stale
                              ? (language === 'zh' ? '來源暫不可用／快取模式' : 'Source unavailable / stale')
                              : (language === 'zh' ? '未來 2 小時暫無顯著雨區' : 'No significant rain area')}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={layers.nowcast}
                    onClick={() => onToggleLayer('nowcast')}
                    className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition ${layers.nowcast ? 'bg-emerald-600' : 'bg-slate-300'}`}
                  >
                    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${layers.nowcast ? 'left-[18px]' : 'left-0.5'}`} />
                  </button>
                </div>

                <AnimatePresence initial={false}>
                  {layers.nowcast && (
                    <motion.div
                      key="layer-nowcast-details"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="pt-2.5">
                        {/* 內嵌時間軸播放器 */}
                        {nowcast && nowcast.timeSteps.length > 0 && (
                          <div className="mb-2 rounded-xl bg-white/90 p-2 ring-1 ring-slate-200/80">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={onToggleNowcastPlay}
                                className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                              >
                                {isNowcastPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 translate-x-[0.5px]" />}
                              </button>
                              <div className="min-w-0 flex-1">
                                <input
                                  type="range"
                                  min={0}
                                  max={Math.max(0, nowcast.timeSteps.length - 1)}
                                  value={nowcastStepIndex}
                                  onChange={(e) => onNowcastStepChange(Number(e.target.value))}
                                  className="h-1.5 w-full cursor-pointer accent-emerald-600"
                                />
                                <div className="flex justify-between text-[9px] font-bold tabular-nums text-slate-400">
                                  <span>{nowcast.timeSteps[0]?.label}</span>
                                  <span className="text-emerald-700">{currentNowcastStep?.label} HKT</span>
                                  <span>{nowcast.timeSteps[nowcast.timeSteps.length - 1]?.label}</span>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap gap-1.5">
                          {NOWCAST_LEVEL_STOPS.map((stop) => (
                            <span key={stop.level} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-600">
                              <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: stop.color }} />
                              {stop[language]}
                            </span>
                          ))}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* 圖層 2.5：雷暴資訊（雲對地閃電 + 雷暴警告區域） */}
              <div className={`rounded-2xl border p-3 transition ${layers.thunderstorm ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200 bg-white'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100/80 text-amber-600">
                      <Zap className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-xs font-black text-slate-900">
                          {language === 'zh' ? '雷暴資訊' : 'Thunderstorm & Lightning'}
                        </p>
                        {thunderstormData?.warning.inForce && (
                          <span className="rounded bg-amber-400/90 px-1.5 py-0.2 text-[9px] font-black text-amber-950">
                            {language === 'zh' ? '警告生效' : 'In Force'}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[10px] font-medium text-slate-500">
                        {isThunderstormLoading && !thunderstormData
                          ? (language === 'zh' ? '載入雷暴與閃電資料…' : 'Loading thunderstorm data…')
                          : thunderstormData
                            ? `${
                                thunderstormData.warning.inForce
                                  ? (language === 'zh'
                                      ? `雷暴警告 ${thunderstormData.warning.activeAreaIds.length} 區`
                                      : `Warning (${thunderstormData.warning.activeAreaIds.length} areas)`)
                                  : (language === 'zh' ? '無生效雷暴區域' : 'No warning area')
                              } · ${thunderstormData.lightning.totalCount} ${language === 'zh' ? '次閃電' : 'strikes'}`
                            : (language === 'zh' ? '雲對地閃電及雷暴警告區域' : 'C2G lightning & warning area')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={layers.thunderstorm}
                    onClick={() => onToggleLayer('thunderstorm')}
                    className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition ${layers.thunderstorm ? 'bg-emerald-600' : 'bg-slate-300'}`}
                  >
                    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${layers.thunderstorm ? 'left-[18px]' : 'left-0.5'}`} />
                  </button>
                </div>

                <AnimatePresence initial={false}>
                  {layers.thunderstorm && (
                    <motion.div
                      key="layer-thunderstorm-details"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="space-y-2 pt-2.5">
                        {/* 子項目開關：雷暴警告區域 & 雲對地閃電 */}
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={onToggleShowThunderstormWarningArea}
                            className={`flex cursor-pointer items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 text-[10.5px] font-bold transition ${
                              showThunderstormWarningArea
                                ? 'border-yellow-400 bg-yellow-100/80 text-amber-950 shadow-2xs'
                                : 'border-slate-200 bg-white/80 text-slate-400 hover:text-slate-600'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span className="h-2.5 w-2.5 shrink-0 rounded-xs border border-yellow-500 bg-yellow-300/80" />
                              <span className="truncate">{language === 'zh' ? '雷暴警告區域' : 'Warning Area'}</span>
                            </span>
                            <span className="shrink-0 text-[9.5px] font-black tabular-nums opacity-75">
                              {thunderstormData?.warning.inForce
                                ? `${thunderstormData.warning.activeAreaIds.length}`
                                : '0'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={onToggleShowLightning}
                            className={`flex cursor-pointer items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 text-[10.5px] font-bold transition ${
                              showLightning
                                ? 'border-red-300 bg-red-50/90 text-red-900 shadow-2xs'
                                : 'border-slate-200 bg-white/80 text-slate-400 hover:text-slate-600'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-800/40 bg-red-500" />
                              <span className="truncate">{language === 'zh' ? '雲對地閃電' : 'C2G Lightning'}</span>
                            </span>
                            <span className="shrink-0 text-[9.5px] font-black tabular-nums opacity-75">
                              {thunderstormData?.lightning.totalCount ?? 0}
                            </span>
                          </button>
                        </div>

                        {/* 雷暴警告生效區域說明 */}
                        {thunderstormData?.warning.inForce && (
                          <div className="rounded-xl border border-yellow-300/90 bg-yellow-50/90 px-2.5 py-1.5 text-[10px] leading-relaxed text-amber-950">
                            <p className="font-bold">
                              {language === 'zh' ? '生效區域：' : 'Active Areas: '}
                              {thunderstormData.warning.activeAreaNames.join(language === 'zh' ? '、' : ', ')}
                            </p>
                            {thunderstormData.warning.gustForecast && (
                              <p className="mt-0.5 text-[9.5px] text-amber-900/90">
                                {thunderstormData.warning.gustForecast}
                              </p>
                            )}
                          </div>
                        )}

                        {/* 雲對地閃電 6 時段官方色階圖例（最新至最舊） */}
                        {thunderstormData && thunderstormData.lightning.buckets.length > 0 ? (
                          <div className="rounded-xl border border-slate-200/80 bg-white/90 p-2">
                            <div className="mb-1.5 flex items-center justify-between gap-1 text-[9.5px] font-bold text-slate-500">
                              <span>
                                {language === 'zh' ? '雲對地閃電探測時間（HKT）' : 'C2G Lightning Time (HKT)'}
                              </span>
                              {thunderstormData.lightning.detectDate && (
                                <span className="tabular-nums text-slate-400">
                                  {thunderstormData.lightning.detectDate}
                                </span>
                              )}
                            </div>
                            {thunderstormData.lightning.totalCount > 0 && (
                              <div className="mb-1.5 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1 text-[9.5px] font-semibold text-slate-600">
                                <span className="leading-snug">
                                  {thunderstormData.lightning.hkCount > 0
                                    ? (language === 'zh'
                                        ? `香港境內 ${thunderstormData.lightning.hkCount} 次 · 鄰近 ${thunderstormData.lightning.totalCount - thunderstormData.lightning.hkCount} 次`
                                        : `HK ${thunderstormData.lightning.hkCount} · Nearby ${thunderstormData.lightning.totalCount - thunderstormData.lightning.hkCount}`)
                                    : (language === 'zh'
                                        ? `目前閃電位於珠三角鄰近地區（香港境內 0 次）`
                                        : `Strikes detected outside HK (${thunderstormData.lightning.totalCount} nearby)`)}
                                </span>
                                {thunderstormData.lightning.bounds && onFocusLightningBounds && (
                                  <button
                                    type="button"
                                    aria-label={language === 'zh' ? '定位至閃電區域' : 'Locate lightning area'}
                                    title={language === 'zh' ? '定位至閃電區域' : 'Locate lightning area'}
                                    onClick={() => onFocusLightningBounds(thunderstormData.lightning.bounds!)}
                                    className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md bg-white text-emerald-700 ring-1 ring-emerald-200 transition hover:bg-emerald-50"
                                  >
                                    <Navigation className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            )}
                            <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                              {thunderstormData.lightning.buckets.map((bucket) => (
                                <div
                                  key={bucket.index}
                                  className="flex items-center justify-between gap-1 text-[10px] tabular-nums"
                                >
                                  <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                                    <span
                                      className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-900/40"
                                      style={{ backgroundColor: bucket.color }}
                                    />
                                    <span>{bucket.timeRange}</span>
                                  </span>
                                  <span className="text-[9.5px] font-bold text-slate-400">
                                    {bucket.count}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <p className="text-[10px] text-slate-400">
                            {language === 'zh'
                              ? '過去 30 分鐘內未錄得雲對地閃電'
                              : 'No cloud-to-ground lightning detected in the past 30 mins'}
                          </p>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* 圖層 3：自動氣象站過去一小時雨量（臨時數據） */}
              <div className={`rounded-2xl border p-3 transition ${layers.rainfall ? 'border-blue-300 bg-blue-50/35' : 'border-slate-200 bg-white'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                      <Droplets className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-black text-slate-900">
                        {language === 'zh' ? '過去 1 小時雨量站' : 'Past 1h Rainfall Stations'}
                      </p>
                      <p className="text-[10px] font-medium text-slate-500">
                        {overview.geojson.rainfall.features.length}{' '}
                        {language === 'zh' ? '個雨量站' : 'gauges'} · {overview.hourlyRainfall.rainingCount}{' '}
                        {language === 'zh' ? '站錄得降雨' : 'raining'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={layers.rainfall}
                    onClick={() => onToggleLayer('rainfall')}
                    className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition ${layers.rainfall ? 'bg-emerald-600' : 'bg-slate-300'}`}
                  >
                    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${layers.rainfall ? 'left-[18px]' : 'left-0.5'}`} />
                  </button>
                </div>
                <AnimatePresence initial={false}>
                  {layers.rainfall && (
                    <motion.div
                      key="layer-rainfall-details"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="pt-2.5">
                        <div className="mb-1 flex items-center justify-between text-[9.5px] font-semibold text-slate-500">
                          <span>{language === 'zh' ? '過去一小時累計雨量分佈（mm）' : 'Past 1h Accumulated Rainfall (mm)'}</span>
                          {rainfallMap?.obsLabel && (
                            <span className="tabular-nums text-slate-400">{rainfallMap.obsLabel} HKT</span>
                          )}
                        </div>
                        <div className="flex items-center gap-0.5">
                          {[
                            { label: '0', color: '#E2E8F0' },
                            { label: '0.5', color: '#A5F3FC' },
                            { label: '2', color: '#22D3EE' },
                            { label: '5', color: '#22C55E' },
                            { label: '10', color: '#84CC16' },
                            { label: '20', color: '#FACC15' },
                            { label: '30', color: '#F97316' },
                            { label: '40', color: '#EF4444' },
                            { label: '>40', color: '#9333EA' },
                          ].map((stop) => (
                            <div key={stop.label} className="flex-1">
                              <div className="h-1.5 rounded-full" style={{ backgroundColor: stop.color }} />
                            </div>
                          ))}
                        </div>
                        <div className="mt-1 flex justify-between text-[9px] font-semibold tabular-nums text-slate-400">
                          <span>0</span>
                          <span>0.5</span>
                          <span>2</span>
                          <span>5</span>
                          <span>10</span>
                          <span>20</span>
                          <span>30</span>
                          <span>40</span>
                          <span>&gt;40</span>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* 圖層 4：沿岸潮汐監測站 */}
              <div className={`rounded-2xl border p-3 transition ${layers.tideStations ? 'border-cyan-300 bg-cyan-50/35' : 'border-slate-200 bg-white'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-cyan-600">
                      <Waves className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-black text-slate-900">
                        {language === 'zh' ? '沿岸潮汐監測站' : 'Coastal Tide Stations'}
                      </p>
                      <p className="text-[10px] font-medium text-slate-500">
                        {HKO_TIDE_STATIONS.length} {language === 'zh' ? '個官方潮汐站（點擊查看曲線）' : 'official tide gauges'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={layers.tideStations}
                    onClick={() => onToggleLayer('tideStations')}
                    className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition ${layers.tideStations ? 'bg-emerald-600' : 'bg-slate-300'}`}
                  >
                    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${layers.tideStations ? 'left-[18px]' : 'left-0.5'}`} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ==================== 分頁 3：九天天氣預報 ==================== */}
          {overview && activeTab === 'forecast' && (
            <div className="space-y-3">
              {overview.nineDay ? (
                <>
                  {overview.nineDay.generalSituation && (
                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3 text-xs leading-relaxed text-slate-700">
                      <p className="mb-1 flex items-center gap-1.5 text-[11px] font-black text-slate-900">
                        <CalendarDays className="h-3.5 w-3.5 text-emerald-600" />
                        {language === 'zh' ? '天氣概況' : 'General Situation'}
                      </p>
                      {overview.nineDay.generalSituation}
                    </div>
                  )}

                  {/* 九天氣溫趨勢圖 */}
                  <NineDayTempChart
                    forecasts={overview.nineDay.forecasts}
                    selectedIndex={selectedForecastIdx}
                    onSelectIndex={setSelectedForecastIdx}
                    language={language}
                  />

                  {/* 海溫與土壤溫度 */}
                  {overview.nineDay.seaTemp && (
                    <div className="flex items-center justify-between rounded-xl border border-sky-200/70 bg-sky-50/50 px-3 py-2 text-[11px]">
                      <span className="flex items-center gap-1.5 font-bold text-sky-900">
                        <Waves className="h-3.5 w-3.5 text-sky-600" />
                        {language === 'zh' ? '海面溫度' : 'Sea Temp'} ({overview.nineDay.seaTemp.place})
                      </span>
                      <span className="font-black tabular-nums text-sky-800">
                        {overview.nineDay.seaTemp.value}°C
                      </span>
                    </div>
                  )}

                  {/* 每日預報卡片 */}
                  <ul className="space-y-2">
                    {overview.nineDay.forecasts.map((day, index) => {
                      const iconInfo = getHkoWeatherIconInfo(day.forecastIcon);
                      const isSelected = index === selectedForecastIdx;
                      return (
                        <li
                          key={day.forecastDate || index}
                          onClick={() => setSelectedForecastIdx(index)}
                          className={`cursor-pointer rounded-2xl border p-3 transition ${
                            isSelected
                              ? 'border-emerald-400 bg-emerald-50/35 shadow-sm'
                              : 'border-slate-200/80 bg-white hover:border-emerald-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-sky-600">
                                <WeatherGlyph category={iconInfo.category} className="h-4.5 w-4.5" />
                              </span>
                              <div>
                                <p className="text-xs font-black text-slate-900">
                                  {formatForecastDate(day.forecastDate, language)}{' '}
                                  <span className="font-bold text-slate-500">{day.week}</span>
                                </p>
                                <div className="mt-0.5 flex items-center gap-2 text-[10px] font-semibold text-slate-500">
                                  {day.minRh !== null && day.maxRh !== null && (
                                    <span className="flex items-center gap-0.5 tabular-nums">
                                      <Droplets className="h-2.5 w-2.5 text-sky-500" />
                                      {day.minRh}–{day.maxRh}%
                                    </span>
                                  )}
                                  {day.psr && (
                                    <span className="rounded bg-sky-50 px-1.5 py-0.2 text-[9.5px] font-bold text-sky-700">
                                      {language === 'zh' ? `降雨概率：${day.psr}` : `PSR: ${day.psr}`}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="text-right tabular-nums">
                              <span className="text-sm font-black text-orange-600">
                                {day.maxTemp !== null ? `${day.maxTemp}°` : '--'}
                              </span>
                              <span className="mx-0.5 text-slate-300">/</span>
                              <span className="text-xs font-bold text-sky-600">
                                {day.minTemp !== null ? `${day.minTemp}°` : '--'}
                              </span>
                            </div>
                          </div>
                          <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
                            {day.forecastWeather}
                          </p>
                          {day.forecastWind && (
                            <p className="mt-1 flex items-start gap-1 text-[10.5px] text-slate-400">
                              <Wind className="mt-0.5 h-3 w-3 shrink-0" />
                              <span>{day.forecastWind}</span>
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                  {language === 'zh' ? '暫無九天天氣預報資料' : '9-day forecast unavailable'}
                </div>
              )}
            </div>
          )}

          {/* ==================== 分頁 4：實時及預測潮汐 ==================== */}
          {overview && activeTab === 'tides' && (
            <div className="space-y-3">
              {/* 潮汐站選擇器 + 地圖定位（自動打開互動圖表 Popup） */}
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                <p className="mb-1.5 block text-[11px] font-bold text-slate-600">
                  {language === 'zh'
                    ? `選擇香港實時潮汐站（共 ${HKO_TIDE_STATIONS.length} 站）`
                    : `Select HK Real-time Tide Station (${HKO_TIDE_STATIONS.length})`}
                </p>
                <div className="flex items-center gap-1.5">
                  <CustomDropdown
                    options={HKO_TIDE_STATIONS.map((station) => ({
                      value: station.code,
                      label: language === 'zh'
                        ? `${station.nameTc} (${station.code})`
                        : `${station.nameEn} (${station.code})`,
                    }))}
                    value={selectedTideStation}
                    onChange={onSelectTideStation}
                    appearance="map"
                    className="min-w-0 flex-1"
                    ariaLabel={language === 'zh' ? '選擇香港實時潮汐站' : 'Select Hong Kong tide station'}
                  />
                  <button
                    type="button"
                    title={language === 'zh' ? '在地圖顯示此潮汐站互動圖表' : 'Show interactive chart on map'}
                    onClick={() => {
                      const st = HKO_TIDE_STATIONS.find((s) => s.code === selectedTideStation);
                      if (!st) return;
                      const live = tideData?.allStations.find((item) => item.code === st.code);
                      onSetLayerVisible('tideStations', true);
                      onFocusStation({
                        layerType: 'tide',
                        stationKey: st.stationKey,
                        code: st.code,
                        nameTc: st.nameTc,
                        nameEn: st.nameEn,
                        value: live?.height ?? null,
                        unit: 'm',
                        label: live?.height !== null && live?.height !== undefined
                          ? `${live.height.toFixed(2)}m`
                          : (language === 'zh' ? st.nameTc : st.code),
                        color: live?.maintenance ? '#94A3B8' : '#0284C7',
                        quality: 'official',
                        coordQuality: st.coordQuality,
                        extra: st.district,
                        obsTime: live?.obsTime ?? null,
                        coordinates: [st.lon, st.lat],
                      });
                    }}
                    className="flex h-[42px] w-[42px] shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-sky-600 transition hover:border-sky-300 hover:bg-sky-50"
                  >
                    <Navigation className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {isTideLoading && !tideData && (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-100 py-8 text-xs font-semibold text-slate-500">
                  <LoaderCircle className="h-4 w-4 animate-spin text-sky-600" />
                  {language === 'zh' ? '載入實時及預測潮汐資料…' : 'Loading real-time & predicted tides…'}
                </div>
              )}

              {!isTideLoading && tideData?.unavailableReason && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center text-xs font-medium text-amber-800">
                  {tideData.unavailableReason}
                </div>
              )}

              {tideData && !tideData.unavailableReason && (
                <>
                  {/* 實時潮汐英雄卡片 */}
                  <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-sky-600 via-blue-700 to-cyan-800 p-3.5 text-white shadow-md">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[10.5px] font-semibold text-white/80">
                          {language === 'zh'
                            ? `${tideData.stationNameTc} · 最新實時觀測`
                            : `${tideData.stationNameEn} · Latest Observed`}
                        </p>
                        <div className="mt-1 flex items-baseline gap-2">
                          <span className="text-3xl font-black tracking-tight tabular-nums">
                            {tideData.latestObservation.height !== null
                              ? `${tideData.latestObservation.height.toFixed(2)} m`
                              : (language === 'zh' ? '維護中' : 'Maint.')}
                          </span>
                          {!tideData.latestObservation.maintenance && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-white/18 px-2 py-0.5 text-[10px] font-bold backdrop-blur-sm">
                              {tideData.latestObservation.trend === 'rising' ? (
                                <ArrowUpRight className="h-3 w-3" />
                              ) : tideData.latestObservation.trend === 'falling' ? (
                                <ArrowDownRight className="h-3 w-3" />
                              ) : (
                                <Minus className="h-3 w-3" />
                              )}
                              {tideData.latestObservation.trend === 'rising'
                                ? (language === 'zh' ? '漲潮' : 'Rising')
                                : tideData.latestObservation.trend === 'falling'
                                  ? (language === 'zh' ? '退潮' : 'Falling')
                                  : (language === 'zh' ? '平潮' : 'Steady')}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm">
                        <Waves className="h-5 w-5 text-white" />
                      </span>
                    </div>

                    <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-[10px]">
                      <div className="rounded-xl bg-white/12 px-2 py-1.5 backdrop-blur-sm">
                        <span className="block text-white/70">{language === 'zh' ? '觀測時間' : 'Observed'}</span>
                        <span className="mt-0.5 block font-black tabular-nums">
                          {tideData.latestObservation.obsTime
                            ? `${tideData.latestObservation.obsTime.slice(11, 16)} HKT`
                            : '--:--'}
                        </span>
                      </div>
                      <div className="rounded-xl bg-white/12 px-2 py-1.5 backdrop-blur-sm">
                        <span className="block text-white/70">{language === 'zh' ? '天文潮汐' : 'Astro'}</span>
                        <span className="mt-0.5 block font-black tabular-nums">
                          {tideData.latestObservation.astroAtObs !== null
                            ? `${tideData.latestObservation.astroAtObs.toFixed(2)} m`
                            : '--'}
                        </span>
                      </div>
                      <div className="rounded-xl bg-white/12 px-2 py-1.5 backdrop-blur-sm">
                        <span className="block text-white/70">{language === 'zh' ? '實測偏差' : 'Surge'}</span>
                        <span className="mt-0.5 block font-black tabular-nums">
                          {tideData.latestObservation.surge !== null
                            ? `${tideData.latestObservation.surge >= 0 ? '+' : ''}${tideData.latestObservation.surge.toFixed(2)} m`
                            : '--'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 互動式實時與預測潮汐曲線圖 */}
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs">
                    <InteractiveTideChart tideData={tideData} language={language} />
                  </div>

                  {/* 高／低潮極值表（實測＋預測） */}
                  {tideData.extremes.length > 0 && (
                    <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs">
                      <h3 className="mb-2 text-xs font-black text-slate-800">
                        {language === 'zh' ? '漲退潮極值時刻' : 'High & Low Tide Extremes'}
                      </h3>
                      <div className="grid grid-cols-2 gap-1.5">
                        {tideData.extremes.slice(-6).map((ev, idx) => (
                          <div
                            key={`${ev.timestampMs}-${idx}`}
                            className={`rounded-xl border px-2.5 py-2 ${
                              ev.type === 'high'
                                ? 'border-sky-200 bg-sky-50/55'
                                : 'border-slate-200 bg-slate-50/70'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span
                                className={`text-[10px] font-black ${
                                  ev.type === 'high' ? 'text-sky-700' : 'text-slate-500'
                                }`}
                              >
                                {ev.type === 'high'
                                  ? (language === 'zh' ? '高潮' : 'High')
                                  : (language === 'zh' ? '低潮' : 'Low')}
                              </span>
                              <span
                                className={`rounded px-1 py-0.2 text-[8.5px] font-bold ${
                                  ev.source === 'observed'
                                    ? 'bg-sky-100 text-sky-700'
                                    : 'bg-emerald-100 text-emerald-700'
                                }`}
                              >
                                {ev.source === 'observed'
                                  ? (language === 'zh' ? '實測' : 'Obs')
                                  : (language === 'zh' ? '預測' : 'Pred')}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs font-black tabular-nums text-slate-900">
                              {ev.dateStr} {ev.time}
                            </p>
                            <p className="text-[11px] font-bold tabular-nums text-sky-700">
                              {ev.height.toFixed(2)} m
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 全港 15 站最新實時水位速覽 */}
                  {tideData.allStations.length > 0 && (
                    <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs">
                      <div className="mb-2 flex items-center justify-between">
                        <h3 className="text-xs font-black text-slate-800">
                          {language === 'zh' ? '全港實時水位速覽' : 'All Stations Live'}
                        </h3>
                        <span className="text-[10px] font-medium text-slate-400">
                          {language === 'zh' ? '點擊定位檢視圖表' : 'Tap to locate'}
                        </span>
                      </div>
                      <ul className="max-h-52 divide-y divide-slate-100 overflow-y-auto pr-0.5 sidebar-scrollbar">
                        {tideData.allStations.map((item) => {
                          const isSelected = item.code === selectedTideStation;
                          return (
                            <li key={item.code}>
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectTideStation(item.code);
                                  const st = HKO_TIDE_STATIONS.find((s) => s.code === item.code);
                                  if (!st) return;
                                  onSetLayerVisible('tideStations', true);
                                  onFocusStation({
                                    layerType: 'tide',
                                    stationKey: st.stationKey,
                                    code: st.code,
                                    nameTc: st.nameTc,
                                    nameEn: st.nameEn,
                                    value: item.height,
                                    unit: 'm',
                                    label: item.height !== null ? `${item.height.toFixed(2)}m` : st.nameTc,
                                    color: item.maintenance ? '#94A3B8' : '#0284C7',
                                    quality: 'official',
                                    coordQuality: st.coordQuality,
                                    extra: st.district,
                                    obsTime: item.obsTime,
                                    coordinates: [st.lon, st.lat],
                                  });
                                }}
                                className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-1.5 py-1.5 text-left transition ${
                                  isSelected ? 'bg-sky-50/80' : 'hover:bg-slate-50'
                                }`}
                              >
                                <span className="flex min-w-0 items-center gap-1.5">
                                  <span
                                    className={`h-2 w-2 shrink-0 rounded-full ${
                                      item.maintenance ? 'bg-slate-300' : 'bg-sky-500'
                                    }`}
                                  />
                                  <span className={`truncate text-xs font-semibold ${isSelected ? 'text-sky-800' : 'text-slate-700'}`}>
                                    {language === 'zh' ? item.nameTc : item.nameEn}
                                  </span>
                                  <span className="text-[9.5px] font-bold text-slate-400">{item.code}</span>
                                </span>
                                <span className="flex shrink-0 items-center gap-1 text-xs font-black tabular-nums text-slate-900">
                                  {item.height !== null
                                    ? `${item.height.toFixed(2)} m`
                                    : (language === 'zh' ? '維護中' : 'Maint.')}
                                  <MapPin className="h-3 w-3 text-slate-400" />
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* 底部 Attribution 列（遵循指南 §1.1 & §9.4） */}
        <footer className="shrink-0 border-t border-slate-100 bg-slate-50/80 px-4 py-2 text-[10px] leading-snug text-slate-500">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-semibold">
              {language === 'zh' ? '資料來源：香港天文台 (HKO)' : 'Source: Hong Kong Observatory'}
            </span>
            {overview?.fetchedAt && (
              <span className="shrink-0 tabular-nums text-slate-400">
                {language === 'zh' ? '已檢查 ' : 'Checked '}
                {formatHktTime(overview.fetchedAt)} HKT
              </span>
            )}
          </div>
        </footer>
      </aside>
    </>
  );
}
