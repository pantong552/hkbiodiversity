'use client';

import { useEffect, useMemo, useState } from 'react';
import { Layer, Popup, Source, useMap } from 'react-map-gl/maplibre';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowDownRight,
  ArrowUpRight,
  CloudRain,
  Droplets,
  LoaderCircle,
  Minus,
  Pause,
  Play,
  Radar,
  Thermometer,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import InteractiveTempChart from '@/components/map/InteractiveTempChart';
import InteractiveTideChart from '@/components/map/InteractiveTideChart';
import type {
  RadarRange,
  SelectedWeatherFeature,
  WeatherLayerVisibility,
  WeatherNowcastResponse,
  WeatherOverviewResponse,
  WeatherRadarResponse,
  WeatherTempHistoryResponse,
  WeatherTideResponse,
} from '@/types/weather';

export const WEATHER_INTERACTIVE_LAYER_IDS = [
  'weather-temp-circle',
  'weather-temp-label',
  'weather-rain-circle',
  'weather-rain-label',
  'weather-tide-circle',
  'weather-tide-label',
] as const;

interface WeatherMapLayersProps {
  language: 'zh' | 'en';
  overview: WeatherOverviewResponse | null;
  nowcast: WeatherNowcastResponse | null;
  nowcastStepIndex: number;
  radarData: WeatherRadarResponse | null;
  radarFrameIndex: number;
  radarOpacity: number;
  tideData: WeatherTideResponse | null;
  isTideLoading: boolean;
  tempHistory: WeatherTempHistoryResponse | null;
  isTempHistoryLoading: boolean;
  layers: WeatherLayerVisibility;
  selectedFeature: SelectedWeatherFeature | null;
  onClosePopup: () => void;
  onSelectTideStationFromMap?: (stationCode: string) => void;
}

function formatObsTime(isoOrText: string | null | undefined): string {
  if (!isoOrText) return '';
  const date = new Date(isoOrText);
  if (!Number.isNaN(date.getTime())) {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Hong_Kong',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  }
  const match = isoOrText.match(/(\d{2}:\d{2})/);
  return match ? match[1] : isoOrText;
}

type SmartPopupAnchor = 'bottom' | 'bottom-left' | 'bottom-right' | 'top' | 'top-left' | 'top-right';

function computeSmartAnchor(
  point: { x: number; y: number },
  canvasW: number,
  canvasH: number,
  layerType: SelectedWeatherFeature['layerType'],
): SmartPopupAnchor {
  const estWidth = layerType === 'rainfall' ? 240 : Math.min(340, Math.max(240, canvasW - 24));
  const estHeight = layerType === 'tide' ? 400 : layerType === 'temperature' ? 320 : 160;
  const margin = 16;

  const spaceAbove = point.y;
  const spaceBelow = canvasH - point.y;
  // 上方空間不足且下方空間較大時，自動翻轉到站點下方展開
  const vertical: 'top' | 'bottom' =
    spaceAbove < estHeight + margin && spaceBelow > spaceAbove ? 'top' : 'bottom';

  const halfW = estWidth / 2;
  if (point.x < halfW + margin) return `${vertical}-left`;
  if (canvasW - point.x < halfW + margin) return `${vertical}-right`;
  return vertical;
}

function getAnchorVisualMeta(anchor: SmartPopupAnchor): {
  transformOrigin: string;
  initialY: number;
  arrowClass: string;
} {
  const isTop = anchor.startsWith('top');
  const isLeft = anchor.endsWith('left');
  const isRight = anchor.endsWith('right');

  const originY = isTop ? 'top' : 'bottom';
  const originX = isLeft ? 'left' : isRight ? 'right' : 'center';

  const posXClass = isLeft
    ? 'left-5'
    : isRight
      ? 'right-5'
      : 'left-1/2 -translate-x-1/2';

  const arrowClass = isTop
    ? `-top-1.5 ${posXClass} border-l border-t`
    : `-bottom-1.5 ${posXClass} border-b border-r`;

  return {
    transformOrigin: `${originY} ${originX}`,
    initialY: isTop ? -10 : 10,
    arrowClass,
  };
}

export function WeatherMapLayers({
  language,
  overview,
  nowcast,
  nowcastStepIndex,
  radarData,
  radarFrameIndex,
  radarOpacity,
  tideData,
  isTideLoading,
  tempHistory,
  isTempHistoryLoading,
  layers,
  selectedFeature,
  onClosePopup,
  onSelectTideStationFromMap,
}: WeatherMapLayersProps) {
  const { current: mapInstance } = useMap();
  const prefersReducedMotion = useReducedMotion();
  const [renderedFeature, setRenderedFeature] = useState<SelectedWeatherFeature | null>(selectedFeature);
  if (selectedFeature && selectedFeature !== renderedFeature) {
    setRenderedFeature(selectedFeature);
  }
  const popupFeature = selectedFeature ?? renderedFeature;
  const [popupAnchor, setPopupAnchor] = useState<SmartPopupAnchor>('bottom');

  // 根據站點在畫布上的像素位置即時計算最佳展開方向，自動避開上／下／左／右邊緣
  useEffect(() => {
    if (!popupFeature || !mapInstance) return;
    const map = mapInstance.getMap();
    const updateAnchor = () => {
      const container = map.getContainer();
      const canvasW = container.clientWidth || window.innerWidth;
      const canvasH = container.clientHeight || window.innerHeight;
      const pt = map.project(popupFeature.coordinates);
      setPopupAnchor(computeSmartAnchor(pt, canvasW, canvasH, popupFeature.layerType));
    };
    updateAnchor();
    map.on('move', updateAnchor);
    map.on('resize', updateAnchor);
    return () => {
      map.off('move', updateAnchor);
      map.off('resize', updateAnchor);
    };
  }, [mapInstance, popupFeature]);

  const anchorMeta = getAnchorVisualMeta(popupAnchor);

  const nowcastFilter = useMemo(
    () => ['==', ['get', 'timeStep'], nowcastStepIndex] as ['==', ['get', string], number],
    [nowcastStepIndex],
  );
  const activeRadarFrame = radarData?.frames[radarFrameIndex] ?? radarData?.frames.at(-1) ?? null;

  return (
    <>
      {/* 0. 香港天文台 GIS 透明雷達回波疊加（64km / 128km / 256km，每 6 分鐘一張） */}
      {layers.radar && radarData && activeRadarFrame && (
        <Source
          id="hko-weather-radar"
          type="image"
          url={activeRadarFrame.imageUrl}
          coordinates={radarData.coordinates}
        >
          <Layer
            id="weather-radar-raster"
            type="raster"
            paint={{
              'raster-opacity': radarOpacity,
              'raster-fade-duration': 0,
            }}
          />
        </Source>
      )}

      {/* 1. ARWF 未來兩小時降雨臨近預報 Polygon（C 層，切換 filter 零閃爍） */}
      {layers.nowcast && nowcast && nowcast.geojson.features.length > 0 && (
        <Source
          id="hko-weather-nowcast"
          type="geojson"
          data={nowcast.geojson as unknown as GeoJSON.FeatureCollection}
        >
          <Layer
            id="weather-nowcast-fill"
            type="fill"
            filter={nowcastFilter}
            paint={{
              'fill-color': ['get', 'color'],
              'fill-opacity': ['get', 'opacity'],
            }}
          />
          <Layer
            id="weather-nowcast-outline"
            type="line"
            filter={nowcastFilter}
            paint={{
              'line-color': ['get', 'color'],
              'line-width': 1.2,
              'line-opacity': 0.72,
            }}
          />
        </Source>
      )}

      {/* 2. 自動氣象站過去一小時雨量（臨時數據） */}
      {layers.rainfall && overview && overview.geojson.rainfall.features.length > 0 && (
        <Source
          id="hko-weather-rainfall"
          type="geojson"
          data={overview.geojson.rainfall as unknown as GeoJSON.FeatureCollection}
        >
          <Layer
            id="weather-rain-circle"
            type="circle"
            paint={{
              'circle-radius': [
                'case',
                ['==', ['get', 'value'], null],
                6,
                ['<=', ['get', 'value'], 0],
                7,
                ['<', ['get', 'value'], 5],
                11,
                ['<', ['get', 'value'], 15],
                14,
                ['<', ['get', 'value'], 30],
                17,
                20,
              ],
              'circle-color': ['get', 'color'],
              'circle-opacity': [
                'case',
                ['==', ['get', 'value'], null],
                0.55,
                ['<=', ['get', 'value'], 0],
                0.65,
                0.88,
              ],
              'circle-stroke-width': 2,
              'circle-stroke-color': '#FFFFFF',
            }}
          />
          <Layer
            id="weather-rain-label"
            type="symbol"
            layout={{
              'text-field': ['get', 'label'],
              'text-size': 10,
              'text-font': ['Noto Sans Regular'],
              'text-allow-overlap': false,
              'text-ignore-placement': false,
            }}
            paint={{
              'text-color': '#0F172A',
              'text-halo-color': '#FFFFFF',
              'text-halo-width': 1.5,
            }}
          />
        </Source>
      )}

      {/* 3. 分區實時氣溫站點 */}
      {layers.temperature && overview && overview.geojson.temperature.features.length > 0 && (
        <Source
          id="hko-weather-temperature"
          type="geojson"
          data={overview.geojson.temperature as unknown as GeoJSON.FeatureCollection}
        >
          <Layer
            id="weather-temp-circle"
            type="circle"
            paint={{
              'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 13, 12, 16, 15, 18],
              'circle-color': ['get', 'color'],
              'circle-opacity': 0.94,
              'circle-stroke-width': 2.2,
              'circle-stroke-color': '#FFFFFF',
            }}
          />
          <Layer
            id="weather-temp-label"
            type="symbol"
            layout={{
              'text-field': ['get', 'label'],
              'text-size': ['interpolate', ['linear'], ['zoom'], 9, 10.5, 12, 11.5],
              'text-font': ['Noto Sans Bold'],
              'text-allow-overlap': true,
            }}
            paint={{
              'text-color': '#FFFFFF',
              'text-halo-color': 'rgba(15,23,42,0.45)',
              'text-halo-width': 0.8,
            }}
          />
        </Source>
      )}

      {/* 4. 沿岸潮汐監測站 */}
      {layers.tideStations && overview && overview.geojson.tideStations.features.length > 0 && (
        <Source
          id="hko-weather-tides"
          type="geojson"
          data={overview.geojson.tideStations as unknown as GeoJSON.FeatureCollection}
        >
          <Layer
            id="weather-tide-circle"
            type="circle"
            paint={{
              'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 9, 12, 12],
              'circle-color': ['get', 'color'],
              'circle-stroke-width': 2.2,
              'circle-stroke-color': '#FFFFFF',
            }}
          />
          <Layer
            id="weather-tide-label"
            type="symbol"
            layout={{
              'text-field': ['get', 'label'],
              'text-size': 10.5,
              'text-offset': [0, 1.35],
              'text-anchor': 'top',
              'text-font': ['Noto Sans Bold'],
              'text-allow-overlap': false,
            }}
            paint={{
              'text-color': '#0369A1',
              'text-halo-color': '#FFFFFF',
              'text-halo-width': 1.6,
            }}
          />
        </Source>
      )}

      {/* 點擊天氣站點後的互動 Popup（自動避邊、無多餘底框，附進退場過渡動畫） */}
      {popupFeature && (
        <Popup
          longitude={popupFeature.coordinates[0]}
          latitude={popupFeature.coordinates[1]}
          anchor={popupAnchor}
          offset={16}
          maxWidth="none"
          padding={{ top: 16, right: 16, bottom: 16, left: 16 }}
          closeButton={false}
          closeOnClick={false}
          onClose={onClosePopup}
          className="weather-station-popup"
        >
          <AnimatePresence
            mode="wait"
            onExitComplete={() => {
              if (!selectedFeature) setRenderedFeature(null);
            }}
          >
            {selectedFeature && (() => {
              const isTidePopup = selectedFeature.layerType === 'tide';
              const isTempPopup = selectedFeature.layerType === 'temperature';
              const matchingTideData =
                isTidePopup && tideData && tideData.stationCode === selectedFeature.code
                  ? tideData
                  : null;
              const matchingTempHistory =
                isTempPopup && tempHistory && tempHistory.stationCode === selectedFeature.code
                  ? tempHistory
                  : null;
              const liveObs = matchingTideData?.latestObservation;
              const displayTideHeight = liveObs?.height ?? selectedFeature.value;
              const fetchedMs = matchingTideData ? Date.parse(matchingTideData.fetchedAt) : Number.NaN;
              const upcomingExtremes = matchingTideData && Number.isFinite(fetchedMs)
                ? matchingTideData.extremes
                    .filter((ev) => ev.timestampMs >= fetchedMs - 30 * 60 * 1000)
                    .slice(0, 2)
                : [];

              const displayTemp = matchingTempHistory?.latest.temp ?? selectedFeature.value;
              const displayMaxTemp = matchingTempHistory?.latest.maxTemp ?? selectedFeature.maxTemp ?? null;
              const displayMinTemp = matchingTempHistory?.latest.minTemp ?? selectedFeature.minTemp ?? null;
              const displayTempDiff = matchingTempHistory?.latest.tempDiff24h ?? selectedFeature.tempDiff24h ?? null;
              const displayRh = matchingTempHistory?.latest.rh ?? selectedFeature.rh ?? null;
              const displayWind = matchingTempHistory?.latest.windSpeed ?? selectedFeature.windSpeed ?? null;
              const displayTempObsTime = matchingTempHistory?.obsTime ?? selectedFeature.obsTime;

              return (
                <motion.div
                  key={selectedFeature.stationKey || `${selectedFeature.layerType}-${selectedFeature.code}`}
                  initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: anchorMeta.initialY, scale: 0.92 }}
                  animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: anchorMeta.initialY * 0.8, scale: 0.92 }}
                  transition={{ duration: prefersReducedMotion ? 0.1 : 0.18, ease: [0.22, 1, 0.36, 1] }}
                  style={{ transformOrigin: anchorMeta.transformOrigin }}
                  className={`relative rounded-2xl border border-slate-200/90 bg-white/95 p-3 text-slate-800 shadow-[0_14px_36px_rgba(15,23,42,0.18)] backdrop-blur-xl ${
                    isTidePopup || isTempPopup
                      ? 'w-[min(336px,calc(100vw-24px))]'
                      : 'min-w-[205px] max-w-[260px]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                        style={{ backgroundColor: selectedFeature.color }}
                      >
                        {isTempPopup && <Thermometer className="h-3.5 w-3.5" />}
                        {selectedFeature.layerType === 'rainfall' && <CloudRain className="h-3.5 w-3.5" />}
                        {isTidePopup && <Waves className="h-3.5 w-3.5" />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-xs font-black text-slate-900">
                            {language === 'zh' ? selectedFeature.nameTc : selectedFeature.nameEn}
                          </p>
                          {(isTidePopup || isTempPopup) && selectedFeature.code && (
                            <span className={`rounded px-1.5 py-0.2 text-[9px] font-black ${
                              isTidePopup ? 'bg-sky-50 text-sky-700' : 'bg-emerald-50 text-emerald-700'
                            }`}>
                              {selectedFeature.code}
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[10px] font-medium text-slate-400">
                          {isTempPopup
                            ? (language === 'zh' ? '自動氣象站實時氣溫（AWSGIS）' : 'AWS Real-time Temperature')
                            : selectedFeature.layerType === 'rainfall'
                              ? (language === 'zh' ? '過去 1 小時雨量（臨時）' : 'Past 1h Rainfall (Provisional)')
                              : (language === 'zh' ? '實時及預測潮汐監測站' : 'Real-time & Predicted Tide')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={language === 'zh' ? '關閉' : 'Close'}
                      onClick={onClosePopup}
                      className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* 雨量站點數值區塊 */}
                  {selectedFeature.layerType === 'rainfall' && (
                    <div className="mt-2.5 flex items-baseline justify-between rounded-xl bg-slate-50 px-2.5 py-2">
                      <span className="text-xl font-black tabular-nums text-slate-900">
                        {selectedFeature.value !== null
                          ? `${selectedFeature.value} ${selectedFeature.unit}`
                          : (language === 'zh' ? '暫無數據' : 'N/A')}
                      </span>
                      {selectedFeature.obsTime && (
                        <span className="text-[10px] font-semibold tabular-nums text-slate-400">
                          {formatObsTime(selectedFeature.obsTime)} HKT
                        </span>
                      )}
                    </div>
                  )}

                  {/* 分區實時氣溫站點：0.1°C 即時讀數 + 指標 + 24 小時互動氣溫曲線 */}
                  {isTempPopup && (
                    <div className="mt-2.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200/70">
                        <div>
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-2xl font-black tabular-nums text-slate-900">
                              {displayTemp !== null ? `${displayTemp.toFixed(1)} °C` : '--'}
                            </span>
                            {displayTempDiff !== null && (
                              <span
                                className={`rounded px-1.5 py-0.2 text-[9.5px] font-black tabular-nums ${
                                  displayTempDiff > 0
                                    ? 'bg-orange-100 text-orange-700'
                                    : displayTempDiff < 0
                                      ? 'bg-sky-100 text-sky-700'
                                      : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                {displayTempDiff > 0 ? `+${displayTempDiff.toFixed(1)}°` : `${displayTempDiff.toFixed(1)}°`} 24h
                              </span>
                            )}
                          </div>
                          {displayMaxTemp !== null && displayMinTemp !== null && (
                            <p className="mt-0.5 text-[10px] font-semibold tabular-nums text-slate-500">
                              {language === 'zh'
                                ? `今日 ${displayMinTemp.toFixed(1)}° – ${displayMaxTemp.toFixed(1)}°C`
                                : `Today ${displayMinTemp.toFixed(1)}° – ${displayMaxTemp.toFixed(1)}°C`}
                            </p>
                          )}
                        </div>
                        <div className="text-right">
                          {displayTempObsTime && (
                            <span className="block text-[10px] font-bold tabular-nums text-slate-500">
                              {formatObsTime(displayTempObsTime)} HKT
                            </span>
                          )}
                          <div className="mt-1 flex items-center justify-end gap-2 text-[10px] font-bold tabular-nums text-slate-500">
                            {displayRh !== null && (
                              <span className="inline-flex items-center gap-0.5 text-sky-600">
                                <Droplets className="h-3 w-3" />
                                {Math.round(displayRh)}%
                              </span>
                            )}
                            {displayWind !== null && (
                              <span className="inline-flex items-center gap-0.5 text-teal-600">
                                <Wind className="h-3 w-3" />
                                {Math.round(displayWind)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {matchingTempHistory ? (
                        <div className="rounded-xl border border-slate-100 bg-white p-2">
                          <InteractiveTempChart
                            tempHistory={matchingTempHistory}
                            language={language}
                          />
                        </div>
                      ) : isTempHistoryLoading ? (
                        <div className="flex h-[136px] items-center justify-center gap-2 rounded-xl border border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-400">
                          <LoaderCircle className="h-4 w-4 animate-spin text-emerald-600" />
                          <span>{language === 'zh' ? '載入過去 24 小時氣溫曲線…' : 'Loading 24h temperature chart…'}</span>
                        </div>
                      ) : null}
                    </div>
                  )}

                  {/* 潮汐站點：實時水位摘要 + 內嵌可互動潮汐曲線圖 */}
                  {isTidePopup && (
                    <div className="mt-2.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-gradient-to-r from-sky-50 to-cyan-50/70 px-3 py-2 ring-1 ring-sky-200/60">
                        <div>
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-xl font-black tabular-nums text-sky-950">
                              {displayTideHeight !== null
                                ? `${displayTideHeight.toFixed(2)} m`
                                : (language === 'zh' ? '維護中' : 'Maint.')}
                            </span>
                            {liveObs && liveObs.surge !== null && Math.abs(liveObs.surge) >= 0.05 && (
                              <span
                                className={`rounded px-1 py-0.2 text-[9.5px] font-black tabular-nums ${
                                  liveObs.surge > 0
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {liveObs.surge > 0 ? `+${liveObs.surge.toFixed(2)}m` : `${liveObs.surge.toFixed(2)}m`}
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] font-medium text-sky-700/80">
                            {liveObs?.obsTime
                              ? `${liveObs.obsTime.slice(11, 16)} HKT · ${language === 'zh' ? '海圖基準面以上' : 'Above CD'}`
                              : (language === 'zh' ? '海圖基準面以上' : 'Above Chart Datum')}
                          </p>
                        </div>

                        {liveObs && !liveObs.maintenance && (
                          <span
                            className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              liveObs.trend === 'rising'
                                ? 'bg-sky-600 text-white'
                                : liveObs.trend === 'falling'
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {liveObs.trend === 'rising' ? (
                              <ArrowUpRight className="h-3 w-3" />
                            ) : liveObs.trend === 'falling' ? (
                              <ArrowDownRight className="h-3 w-3" />
                            ) : (
                              <Minus className="h-3 w-3" />
                            )}
                            {liveObs.trend === 'rising'
                              ? (language === 'zh' ? '漲潮' : 'Rising')
                              : liveObs.trend === 'falling'
                                ? (language === 'zh' ? '退潮' : 'Falling')
                                : (language === 'zh' ? '平潮' : 'Steady')}
                          </span>
                        )}
                      </div>

                      {/* 互動式實時與預測潮汐曲線圖 */}
                      {matchingTideData ? (
                        <div className="rounded-xl border border-slate-100 bg-white p-2">
                          <InteractiveTideChart
                            tideData={matchingTideData}
                            language={language}
                            compact
                          />
                        </div>
                      ) : isTideLoading ? (
                        <div className="flex h-[152px] items-center justify-center gap-2 rounded-xl border border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-400">
                          <LoaderCircle className="h-4 w-4 animate-spin text-sky-600" />
                          <span>{language === 'zh' ? '載入實時潮汐曲線…' : 'Loading live tide chart…'}</span>
                        </div>
                      ) : null}

                      {/* 接下來的高／低潮預告 */}
                      {upcomingExtremes.length > 0 && (
                        <div className="grid grid-cols-2 gap-1.5">
                          {upcomingExtremes.map((ev) => (
                            <div
                              key={`${ev.type}-${ev.timestampMs}`}
                              className="flex items-center justify-between rounded-lg bg-slate-50 px-2 py-1 text-[10px]"
                            >
                              <span className={`font-bold ${ev.type === 'high' ? 'text-sky-700' : 'text-slate-500'}`}>
                                {ev.type === 'high'
                                  ? (language === 'zh' ? '高潮' : 'High')
                                  : (language === 'zh' ? '低潮' : 'Low')}{' '}
                                {ev.time}
                              </span>
                              <span className="font-black tabular-nums text-slate-800">
                                {ev.height.toFixed(2)}m
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {onSelectTideStationFromMap && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectTideStationFromMap(selectedFeature.code);
                            onClosePopup();
                          }}
                          className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-sky-700"
                        >
                          <Waves className="h-3.5 w-3.5" />
                          <span>{language === 'zh' ? '在側欄檢視完整潮汐資料' : 'Open full tide panel'}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {!isTidePopup && !isTempPopup && selectedFeature.extra && (
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
                      {selectedFeature.extra}
                    </p>
                  )}

                  {selectedFeature.coordQuality === 'approx' && (
                    <p className="mt-1.5 text-[10px] text-amber-700">
                      {language === 'zh' ? '＊ 站點位置為分區近似座標' : '* Approximate district coordinates'}
                    </p>
                  )}

                  {/* 跟隨方向與動畫一起進退場的指標箭頭 */}
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute h-3 w-3 rotate-45 border-slate-200/90 bg-white/95 ${anchorMeta.arrowClass}`}
                  />
                </motion.div>
              );
            })()}
          </AnimatePresence>
        </Popup>
      )}
    </>
  );
}

interface WeatherNowcastFloatingBarProps {
  language: 'zh' | 'en';
  nowcast: WeatherNowcastResponse | null;
  stepIndex: number;
  isPlaying: boolean;
  isMobileViewport: boolean;
  onStepChange: (index: number) => void;
  onTogglePlay: () => void;
  onCloseLayer: () => void;
}

/**
 * 地圖底部的浮動降雨臨近預報時間軸控制條
 * 特別針對行動裝置收合側欄後單手操作優化
 */
export function WeatherNowcastFloatingBar({
  language,
  nowcast,
  stepIndex,
  isPlaying,
  isMobileViewport,
  onStepChange,
  onTogglePlay,
  onCloseLayer,
}: WeatherNowcastFloatingBarProps) {
  if (!nowcast) return null;
  const steps = nowcast.timeSteps;
  const currentStep = steps[stepIndex];

  return (
    <div
      className={`pointer-events-auto fixed left-1/2 z-30 w-[min(23rem,calc(100vw-1.5rem))] -translate-x-1/2 rounded-2xl border border-slate-200/90 bg-white/95 px-3 py-2.5 shadow-xl shadow-slate-900/15 backdrop-blur-xl ${
        isMobileViewport ? 'bottom-14' : 'bottom-4'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600 ring-1 ring-sky-200/70">
            <CloudRain className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-slate-800">
              {language === 'zh' ? '降雨臨近預報' : 'Rainfall Nowcast'}
            </p>
            <p className="text-[10px] font-medium text-slate-400">
              {steps.length === 0
                ? (language === 'zh' ? '未來 2 小時暫無顯著降雨回波' : 'No significant rain forecast')
                : `${currentStep?.label ?? '--:--'} HKT · ${language === 'zh' ? '分級示意' : 'Level index'}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label={language === 'zh' ? '關閉降雨臨近預報圖層' : 'Hide nowcast layer'}
          onClick={onCloseLayer}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {steps.length > 0 && (
        <div className="mt-2 flex items-center gap-2.5">
          <button
            type="button"
            aria-label={isPlaying
              ? (language === 'zh' ? '暫停播放' : 'Pause')
              : (language === 'zh' ? '播放動畫' : 'Play')}
            onClick={onTogglePlay}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs transition hover:bg-emerald-700 active:scale-95"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 translate-x-[0.5px]" />}
          </button>
          <div className="min-w-0 flex-1">
            <input
              type="range"
              min={0}
              max={Math.max(0, steps.length - 1)}
              value={stepIndex}
              onChange={(event) => onStepChange(Number(event.target.value))}
              aria-label={language === 'zh' ? '降雨臨近預報時間步' : 'Nowcast time step'}
              className="h-1.5 w-full cursor-pointer accent-emerald-600"
            />
            <div className="mt-0.5 flex justify-between text-[10px] font-semibold tabular-nums text-slate-400">
              <span>{steps[0]?.label}</span>
              <span className="text-emerald-700">{currentStep?.label} HKT</span>
              <span>{steps.at(-1)?.label}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface WeatherRadarFloatingBarProps {
  language: 'zh' | 'en';
  radarData: WeatherRadarResponse | null;
  radarRange: RadarRange;
  frameIndex: number;
  isPlaying: boolean;
  isLoading: boolean;
  isMobileViewport: boolean;
  hasNowcastBarBelow?: boolean;
  onRangeChange: (range: RadarRange) => void;
  onFrameChange: (index: number) => void;
  onTogglePlay: () => void;
  onCloseLayer: () => void;
}

/**
 * 地圖底部的浮動天氣雷達時間軸與範圍切換控制條
 */
export function WeatherRadarFloatingBar({
  language,
  radarData,
  radarRange,
  frameIndex,
  isPlaying,
  isLoading,
  isMobileViewport,
  hasNowcastBarBelow = false,
  onRangeChange,
  onFrameChange,
  onTogglePlay,
  onCloseLayer,
}: WeatherRadarFloatingBarProps) {
  const frames = radarData?.frames ?? [];
  const currentFrame = frames[frameIndex] ?? frames.at(-1);

  return (
    <div
      className={`pointer-events-auto fixed left-1/2 z-30 w-[min(23rem,calc(100vw-1.5rem))] -translate-x-1/2 rounded-2xl border border-slate-200/90 bg-white/95 px-3 py-2.5 shadow-xl shadow-slate-900/15 backdrop-blur-xl ${
        hasNowcastBarBelow
          ? (isMobileViewport ? 'bottom-[8.75rem]' : 'bottom-[6.5rem]')
          : (isMobileViewport ? 'bottom-14' : 'bottom-4')
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70">
            <Radar className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-slate-800">
              {language === 'zh' ? '天氣雷達回波' : 'Weather Radar'}
            </p>
            <p className="text-[10px] font-medium text-slate-400">
              {isLoading && frames.length === 0
                ? (language === 'zh' ? '載入雷達影像中…' : 'Loading radar frames…')
                : frames.length === 0
                  ? (language === 'zh' ? '暫無可用雷達影像' : 'No radar frames available')
                  : `${currentFrame?.label ?? '--:--'} HKT · ${Number(radarRange)} km`}
            </p>
          </div>
        </div>

        {/* 範圍快捷切換（64 / 128 / 256 km） */}
        <div className="flex items-center gap-1">
          <div className="flex rounded-lg bg-slate-100 p-0.5 text-[10px] font-bold">
            {(['064', '128', '256'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onRangeChange(r)}
                className={`cursor-pointer rounded-md px-1.5 py-0.5 transition ${
                  radarRange === r
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {Number(r)}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label={language === 'zh' ? '關閉雷達圖層' : 'Hide radar layer'}
            onClick={onCloseLayer}
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {frames.length > 0 && (
        <div className="mt-2 flex items-center gap-2.5">
          <button
            type="button"
            aria-label={isPlaying
              ? (language === 'zh' ? '暫停播放' : 'Pause')
              : (language === 'zh' ? '播放雷達動畫' : 'Play radar animation')}
            onClick={onTogglePlay}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs transition hover:bg-emerald-700 active:scale-95"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 translate-x-[0.5px]" />}
          </button>
          <div className="min-w-0 flex-1">
            <input
              type="range"
              min={0}
              max={Math.max(0, frames.length - 1)}
              value={Math.min(frameIndex, Math.max(0, frames.length - 1))}
              onChange={(event) => onFrameChange(Number(event.target.value))}
              aria-label={language === 'zh' ? '雷達時間步' : 'Radar time step'}
              className="h-1.5 w-full cursor-pointer accent-emerald-600"
            />
            <div className="mt-0.5 flex justify-between text-[10px] font-semibold tabular-nums text-slate-400">
              <span>{frames[0]?.label}</span>
              <span className="text-emerald-700">{currentFrame?.label} HKT</span>
              <span>{frames.at(-1)?.label}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

