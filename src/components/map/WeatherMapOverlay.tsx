'use client';

import { useEffect, useMemo, useState } from 'react';
import { Layer, Marker, Popup, Source, useMap } from 'react-map-gl/maplibre';
import { AnimatePresence, motion, useDragControls, useReducedMotion } from 'framer-motion';
import {
  ArrowDownRight,
  ArrowUpRight,
  CloudRain,
  Compass,
  Droplets,
  Minus,
  Pause,
  Play,
  Radar,
  Settings2,
  Thermometer,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import {
  formatWindDirection,
  getWindForceLabel,
  getWindSpeedColor,
} from '@/constants/hko-stations';
import InteractiveTempChart from '@/components/map/InteractiveTempChart';
import InteractiveTideChart from '@/components/map/InteractiveTideChart';
import InteractiveWindChart from '@/components/map/InteractiveWindChart';
import type {
  RadarRange,
  SelectedWeatherFeature,
  WeatherLayerVisibility,
  WeatherNowcastResponse,
  WeatherOverviewResponse,
  WeatherRadarResponse,
  WeatherRainfallMapResponse,
  WeatherTempHistoryResponse,
  WeatherThunderstormResponse,
  WeatherTideResponse,
  WeatherWindHistoryResponse,
  WindStationReading,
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
  isMobileViewport: boolean;
  overview: WeatherOverviewResponse | null;
  nowcast: WeatherNowcastResponse | null;
  nowcastStepIndex: number;
  radarData: WeatherRadarResponse | null;
  radarFrameIndex: number;
  radarOpacity: number;
  thunderstormData: WeatherThunderstormResponse | null;
  showLightning: boolean;
  showThunderstormWarningArea: boolean;
  rainfallMap: WeatherRainfallMapResponse | null;
  tideData: WeatherTideResponse | null;
  isTideLoading: boolean;
  tempHistory: WeatherTempHistoryResponse | null;
  isTempHistoryLoading: boolean;
  windHistory: WeatherWindHistoryResponse | null;
  isWindHistoryLoading: boolean;
  layers: WeatherLayerVisibility;
  selectedFeature: SelectedWeatherFeature | null;
  onSelectFeature: (feature: SelectedWeatherFeature) => void;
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
  const estHeight = layerType === 'tide' ? 400 : (layerType === 'temperature' || layerType === 'wind') ? 320 : 160;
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
    initialY: isTop ? -14 : 14,
    arrowClass,
  };
}

/**
 * 羅盤式風向風速 Marker（致敬香港天文台 AWSGIS：圓形刻度錶盤＋中心風速數字＋紅色風向來源箭頭＋高地站綠三角）
 */
function WindCompassMarker({
  station,
  language,
  isSelected,
  onClick,
}: {
  station: WindStationReading;
  language: 'zh' | 'en';
  isSelected: boolean;
  onClick: () => void;
}) {
  const speedColor = getWindSpeedColor(station.windSpeed);
  const showArrow = station.windDirection !== null && station.windSpeed > 0;
  const dirDeg = station.windDirection ?? 0;

  return (
    <Marker
      longitude={station.lon}
      latitude={station.lat}
      anchor="center"
      onClick={(event) => {
        event.originalEvent.stopPropagation();
        onClick();
      }}
    >
      <button
        type="button"
        aria-label={`${language === 'zh' ? station.placeTc : station.placeEn}: ${Math.round(station.windSpeed)} km/h`}
        title={`${language === 'zh' ? station.placeTc : station.placeEn} · ${Math.round(station.windSpeed)} km/h`}
        className={`group relative flex h-12 w-12 cursor-pointer items-center justify-center transition-transform duration-150 focus-visible:outline-none ${
          isSelected ? 'z-20 scale-115' : 'hover:z-10 hover:scale-110'
        }`}
      >
        <svg viewBox="0 0 56 56" className="h-12 w-12 overflow-visible drop-shadow-[0_2px_4px_rgba(15,23,42,0.22)]">
          {/* 外圈羅盤環 */}
          <circle
            cx="28"
            cy="28"
            r="16.5"
            fill="rgba(255,255,255,0.95)"
            stroke={isSelected ? '#059669' : '#93C5FD'}
            strokeWidth={isSelected ? '2.6' : '2.4'}
          />
          {/* 8 方位羅盤刻度 */}
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <line
              key={deg}
              x1="28"
              y1="11.5"
              x2="28"
              y2={deg % 90 === 0 ? '14.5' : '13.5'}
              stroke="#64748B"
              strokeWidth={deg % 90 === 0 ? '1.3' : '0.9'}
              strokeOpacity="0.6"
              transform={`rotate(${deg} 28 28)`}
            />
          ))}

          {/* 紅色風向箭頭：0°（北風）位於頂部指向圓心（往南吹）；90°（東風）位於右側指向圓心（往西吹） */}
          {showArrow && (
            <g transform={`rotate(${dirDeg} 28 28)`}>
              <polygon
                points="28,15.5 23.2,4.5 28,7.4 32.8,4.5"
                fill="#EF4444"
                stroke="#FFFFFF"
                strokeWidth="1"
                strokeLinejoin="round"
              />
            </g>
          )}

          {/* 中心風速數值 (km/h) */}
          <text
            x="28"
            y="28.5"
            textAnchor="middle"
            dominantBaseline="central"
            fill={speedColor}
            className="text-[12px] font-black tabular-nums"
          >
            {Math.round(station.windSpeed)}
          </text>
        </svg>
      </button>
    </Marker>
  );
}

export function WeatherMapLayers({
  language,
  isMobileViewport,
  overview,
  nowcast,
  nowcastStepIndex,
  radarData,
  radarFrameIndex,
  radarOpacity,
  thunderstormData,
  showLightning,
  showThunderstormWarningArea,
  rainfallMap,
  tideData,
  isTideLoading,
  tempHistory,
  isTempHistoryLoading,
  windHistory,
  isWindHistoryLoading,
  layers,
  selectedFeature,
  onSelectFeature,
  onClosePopup,
  onSelectTideStationFromMap,
}: WeatherMapLayersProps) {
  const { current: mapInstance } = useMap();
  const prefersReducedMotion = useReducedMotion();
  // 行動版時溫度、風向風速與潮汐改由底部抽屜顯示，僅雨量站或桌面版使用地圖 Popup
  const popupSelectedFeature =
    isMobileViewport && (
      selectedFeature?.layerType === 'temperature'
      || selectedFeature?.layerType === 'wind'
      || selectedFeature?.layerType === 'tide'
    )
      ? null
      : selectedFeature;
  const [renderedFeature, setRenderedFeature] = useState<SelectedWeatherFeature | null>(popupSelectedFeature);
  const [isPopupVisible, setIsPopupVisible] = useState(false);
  const [popupAnchor, setPopupAnchor] = useState<SmartPopupAnchor>('bottom');
  const [hoveredRainStation, setHoveredRainStation] = useState<{
    stationKey: string;
    nameTc: string;
    nameEn: string;
    coordinates: [number, number];
  } | null>(null);

  const selectedFeatureKey = popupSelectedFeature
    ? (popupSelectedFeature.stationKey || `${popupSelectedFeature.layerType}-${popupSelectedFeature.code}`)
    : null;
  const renderedFeatureKey = renderedFeature
    ? (renderedFeature.stationKey || `${renderedFeature.layerType}-${renderedFeature.code}`)
    : null;

  // 在 render 期間同步追蹤選取站點變化（避免於 effect 內同步 setState 造成級聯重繪）：
  // 1) 開啟或切換站點時，先以 closed 狀態掛載 <Popup>，再於雙重 rAF 後切換為 open 播放進場動畫；
  // 2) 關閉時先設為 closed 播放退場動畫，動畫結束後由 onAnimationComplete 卸載 <Popup>。
  if (popupSelectedFeature && popupSelectedFeature !== renderedFeature) {
    setRenderedFeature(popupSelectedFeature);
    if (selectedFeatureKey !== renderedFeatureKey && isPopupVisible) {
      setIsPopupVisible(false);
    }
  } else if (!popupSelectedFeature && isPopupVisible) {
    setIsPopupVisible(false);
  }

  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    let closeTimer: ReturnType<typeof setTimeout> | null = null;

    if (popupSelectedFeature && !isPopupVisible) {
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setIsPopupVisible(true);
        });
      });
    } else if (!popupSelectedFeature && renderedFeature) {
      closeTimer = setTimeout(() => {
        setRenderedFeature(null);
      }, prefersReducedMotion ? 160 : 240);
    }

    return () => {
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      if (closeTimer) clearTimeout(closeTimer);
    };
  }, [popupSelectedFeature, isPopupVisible, renderedFeature, prefersReducedMotion]);

  const popupFeature = renderedFeature;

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

  // 滑鼠 hover 在雨量站 marker 上時自動顯示站名標籤
  useEffect(() => {
    if (!mapInstance || !layers.rainfall || isMobileViewport) {
      return;
    }
    const map = mapInstance.getMap();
    const handleMouseMove = (event: { point: { x: number; y: number } }) => {
      const existingLayers = (['weather-rain-circle', 'weather-rain-label'] as const).filter((id) =>
        Boolean(map.getLayer(id)),
      );
      if (existingLayers.length === 0) {
        setHoveredRainStation(null);
        return;
      }
      const hits = map.queryRenderedFeatures([event.point.x, event.point.y], {
        layers: [...existingLayers],
      });
      const hit = hits[0];
      if (!hit || hit.geometry.type !== 'Point') {
        setHoveredRainStation((prev) => (prev ? null : prev));
        return;
      }
      const props = (hit.properties ?? {}) as Record<string, unknown>;
      const coords = hit.geometry.coordinates as [number, number];
      const stationKey = String(props.stationKey ?? props.code ?? `${coords[0]},${coords[1]}`);
      const nameTc = String(props.nameTc ?? props.nameEn ?? '');
      const nameEn = String(props.nameEn ?? props.nameTc ?? '');
      if (!nameTc && !nameEn) {
        setHoveredRainStation((prev) => (prev ? null : prev));
        return;
      }
      setHoveredRainStation((prev) => {
        if (prev && prev.stationKey === stationKey) return prev;
        return { stationKey, nameTc, nameEn, coordinates: [coords[0], coords[1]] };
      });
    };
    const handleMouseOut = () => {
      setHoveredRainStation(null);
    };

    map.on('mousemove', handleMouseMove);
    map.on('mouseout', handleMouseOut);
    return () => {
      map.off('mousemove', handleMouseMove);
      map.off('mouseout', handleMouseOut);
      setHoveredRainStation(null);
    };
  }, [mapInstance, layers.rainfall, isMobileViewport]);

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

      {/* 0.5 香港天文台雷暴警告生效區域（黃色半透明覆蓋多邊形） */}
      {layers.thunderstorm
        && showThunderstormWarningArea
        && thunderstormData?.warning.inForce
        && thunderstormData.warningGeojson.features.length > 0 && (
          <Source
            id="hko-weather-thunderstorm-areas"
            type="geojson"
            data={thunderstormData.warningGeojson as unknown as GeoJSON.FeatureCollection}
          >
            <Layer
              id="weather-tstorm-area-fill"
              type="fill"
              paint={{
                'fill-color': '#ffff00',
                'fill-opacity': 0.44,
              }}
            />
            <Layer
              id="weather-tstorm-area-outline"
              type="line"
              paint={{
                'line-color': '#eab308',
                'line-width': 1,
                'line-opacity': 0.45,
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

      {/* 2. 自動氣象站過去一小時雨量：先疊加天文台 AWSGIS 過去 1 小時累計雨量分佈圖，再疊加各站點讀數 */}
      {layers.rainfall && rainfallMap && (
        <Source
          id="hko-weather-rainfall-map"
          type="image"
          url={rainfallMap.imageUrl}
          coordinates={rainfallMap.coordinates}
        >
          <Layer
            id="weather-rainfall-map-raster"
            type="raster"
            paint={{
              'raster-opacity': 0.72,
              'raster-fade-duration': 0,
            }}
          />
        </Source>
      )}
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
                6.5,
                13,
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

      {/* 4.2 雲對地閃電點位（過去 30 分鐘，6 個 5 分鐘官方時段色階，最新紅色置頂） */}
      {layers.thunderstorm
        && showLightning
        && thunderstormData
        && thunderstormData.lightning.geojson.features.length > 0 && (
          <Source
            id="hko-weather-lightning-c2g"
            type="geojson"
            data={thunderstormData.lightning.geojson as unknown as GeoJSON.FeatureCollection}
          >
            <Layer
              id="weather-lightning-circle"
              type="circle"
              layout={{
                'circle-sort-key': ['get', 'bucketIndex'],
              }}
              paint={{
                'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 3.5, 9, 4.5, 11, 5.5, 14, 7],
                'circle-color': ['get', 'color'],
                'circle-opacity': 0.96,
                'circle-stroke-width': 1.2,
                'circle-stroke-color': '#0f172a',
                'circle-stroke-opacity': 0.82,
              }}
            />
          </Source>
        )}

      {/* 4.5 分區風向風速羅盤 Marker（AWSGIS 30 站） */}
      {layers.wind && overview && overview.wind.stations.map((st) => (
        <WindCompassMarker
          key={st.stationKey}
          station={st}
          language={language}
          isSelected={selectedFeature?.layerType === 'wind' && selectedFeature.code === st.code}
          onClick={() => {
            onSelectFeature({
              layerType: 'wind',
              stationKey: st.stationKey,
              code: st.code,
              nameTc: st.placeTc,
              nameEn: st.placeEn,
              value: st.windSpeed,
              unit: 'km/h',
              label: `${Math.round(st.windSpeed)}`,
              color: getWindSpeedColor(st.windSpeed),
              quality: 'official',
              coordQuality: 'verified',
              extra: st.district,
              obsTime: st.obsTime ?? overview.wind.obsTime,
              windSpeed: st.windSpeed,
              windDirection: st.windDirection,
              windGust: st.windGust,
              highland: st.highland,
              coordinates: [st.lon, st.lat],
            });
          }}
        />
      ))}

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
          style={{ zIndex: 100 }}
        >
          {(() => {
              const activeFeature = popupFeature;
              const isTidePopup = activeFeature.layerType === 'tide';
              const isTempPopup = activeFeature.layerType === 'temperature';
              const isWindPopup = activeFeature.layerType === 'wind';
              const matchingTideData =
                isTidePopup && tideData && tideData.stationCode === activeFeature.code
                  ? tideData
                  : null;
              const matchingTempHistory =
                isTempPopup && tempHistory && tempHistory.stationCode === activeFeature.code
                  ? tempHistory
                  : null;
              const matchingWindHistory =
                isWindPopup && windHistory && windHistory.stationCode === activeFeature.code
                  ? windHistory
                  : null;
              const liveObs = matchingTideData?.latestObservation;
              const displayTideHeight = liveObs?.height ?? activeFeature.value;
              const fetchedMs = matchingTideData ? Date.parse(matchingTideData.fetchedAt) : Number.NaN;
              const upcomingExtremes = matchingTideData && Number.isFinite(fetchedMs)
                ? matchingTideData.extremes
                    .filter((ev) => ev.timestampMs >= fetchedMs - 30 * 60 * 1000)
                    .slice(0, 2)
                : [];

              const displayTemp = matchingTempHistory?.latest.temp ?? activeFeature.value;
              const displayMaxTemp = matchingTempHistory?.latest.maxTemp ?? activeFeature.maxTemp ?? null;
              const displayMinTemp = matchingTempHistory?.latest.minTemp ?? activeFeature.minTemp ?? null;
              const displayTempDiff = matchingTempHistory?.latest.tempDiff24h ?? activeFeature.tempDiff24h ?? null;
              const displayRh = matchingTempHistory?.latest.rh ?? activeFeature.rh ?? null;
              const displayWind = matchingTempHistory?.latest.windSpeed ?? activeFeature.windSpeed ?? null;
              const displayTempObsTime = matchingTempHistory?.obsTime ?? activeFeature.obsTime;

              const displayWindSpeed = matchingWindHistory?.latest.windSpeed ?? activeFeature.windSpeed ?? activeFeature.value;
              const displayWindDir = matchingWindHistory?.latest.windDirection ?? activeFeature.windDirection ?? null;
              const displayWindGust = matchingWindHistory?.latest.windGust ?? activeFeature.windGust ?? null;
              const displayWindObsTime = matchingWindHistory?.obsTime ?? activeFeature.obsTime;

              return (
                <motion.div
                  key={activeFeature.stationKey || `${activeFeature.layerType}-${activeFeature.code}`}
                  initial="closed"
                  animate={isPopupVisible ? 'open' : 'closed'}
                  variants={{
                    closed: prefersReducedMotion
                      ? {
                          opacity: 0,
                          transition: { duration: 0.12, ease: 'easeIn' },
                        }
                      : {
                          opacity: 0,
                          y: anchorMeta.initialY,
                          scale: 0.9,
                          transition: { duration: 0.18, ease: [0.4, 0, 1, 1] },
                        },
                    open: prefersReducedMotion
                      ? {
                          opacity: 1,
                          transition: { duration: 0.14, ease: 'easeOut' },
                        }
                      : {
                          opacity: 1,
                          y: 0,
                          scale: 1,
                          transition: { duration: 0.24, ease: [0.16, 1, 0.3, 1] },
                        },
                  }}
                  onAnimationComplete={(definition) => {
                    if (definition === 'closed' && !popupSelectedFeature) {
                      setRenderedFeature(null);
                    }
                  }}
                  style={{ transformOrigin: anchorMeta.transformOrigin }}
                  className={`relative will-change-transform rounded-2xl border border-slate-200/90 bg-white/95 p-3 text-slate-800 shadow-[0_14px_36px_rgba(15,23,42,0.18)] backdrop-blur-xl ${
                    isPopupVisible ? 'pointer-events-auto' : 'pointer-events-none'
                  } ${
                    isTidePopup || isTempPopup || isWindPopup
                      ? 'w-[min(336px,calc(100vw-24px))]'
                      : 'min-w-[205px] max-w-[260px]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                        style={{ backgroundColor: activeFeature.color }}
                      >
                        {isTempPopup && <Thermometer className="h-3.5 w-3.5" />}
                        {isWindPopup && <Wind className="h-3.5 w-3.5" />}
                        {activeFeature.layerType === 'rainfall' && <CloudRain className="h-3.5 w-3.5" />}
                        {isTidePopup && <Waves className="h-3.5 w-3.5" />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-black text-slate-900">
                            {language === 'zh' ? activeFeature.nameTc : activeFeature.nameEn}
                          </p>
                          {isWindPopup && activeFeature.highland && (
                            <span className="rounded bg-emerald-50 px-1 py-0.2 text-[8.5px] font-black text-emerald-700">
                              ≥500m
                            </span>
                          )}
                        </div>
                        {activeFeature.layerType === 'rainfall' && (
                          <p className="truncate text-[10px] font-medium text-slate-400">
                            {language === 'zh' ? '過去 1 小時雨量' : 'Past 1h Rainfall'}
                          </p>
                        )}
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
                  {activeFeature.layerType === 'rainfall' && (
                    <div className="mt-2.5 flex items-baseline justify-between rounded-xl bg-slate-50 px-2.5 py-2">
                      <span className="text-xl font-black tabular-nums text-slate-900">
                        {activeFeature.value !== null
                          ? `${activeFeature.value} ${activeFeature.unit}`
                          : (language === 'zh' ? '暫無數據' : 'N/A')}
                      </span>
                      {activeFeature.obsTime && (
                        <span className="text-[10px] font-semibold tabular-nums text-slate-400">
                          {formatObsTime(activeFeature.obsTime)} HKT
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

                      <div className="rounded-xl border border-slate-100 bg-white p-2">
                        {matchingTempHistory ? (
                          <motion.div
                            key={`desktop-temp-chart-${matchingTempHistory.stationCode}`}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ duration: 0.2, ease: 'easeOut' }}
                          >
                            <InteractiveTempChart
                              tempHistory={matchingTempHistory}
                              language={language}
                            />
                          </motion.div>
                        ) : (
                          <EmptyChartFrame
                            kind="temperature"
                            language={language}
                            label={
                              isTempHistoryLoading
                                ? (language === 'zh' ? '載入過去 24 小時氣溫曲線…' : 'Loading 24h temperature chart…')
                                : (language === 'zh' ? '準備氣溫曲線…' : 'Preparing temperature chart…')
                            }
                          />
                        )}
                      </div>
                    </div>
                  )}

                  {/* 分區風向風速站點：十分鐘平均風速＋最高陣風＋風向羅盤＋24 小時風速曲線 */}
                  {isWindPopup && (
                    <div className="mt-2.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-gradient-to-r from-sky-50 to-slate-50 px-3 py-2 ring-1 ring-sky-200/70">
                        <div>
                          <div className="flex items-baseline gap-1.5">
                            <span
                              className="text-2xl font-black tabular-nums"
                              style={{ color: getWindSpeedColor(displayWindSpeed) }}
                            >
                              {displayWindSpeed !== null ? `${Math.round(displayWindSpeed)}` : '--'}
                            </span>
                            <span className="text-xs font-bold text-slate-500">km/h</span>
                            <span className="rounded bg-sky-100 px-1.5 py-0.2 text-[9.5px] font-black text-sky-800">
                              {getWindForceLabel(displayWindSpeed, language)}
                            </span>
                          </div>
                          <p className="mt-0.5 flex items-center gap-2 text-[10px] font-semibold text-slate-500">
                            <span className="inline-flex items-center gap-0.5">
                              <Compass className="h-3 w-3 text-red-500" />
                              {formatWindDirection(displayWindDir, language)}
                            </span>
                            {displayWindGust !== null && (
                              <span className="tabular-nums text-slate-600">
                                {language === 'zh' ? `陣風 ${Math.round(displayWindGust)}` : `Gust ${Math.round(displayWindGust)}`}
                              </span>
                            )}
                          </p>
                        </div>
                        {displayWindObsTime && (
                          <span className="shrink-0 self-start text-[10px] font-bold tabular-nums text-slate-500">
                            {formatObsTime(displayWindObsTime)} HKT
                          </span>
                        )}
                      </div>

                      <div className="rounded-xl border border-slate-100 bg-white p-2">
                        {matchingWindHistory ? (
                          <motion.div
                            key={`desktop-wind-chart-${matchingWindHistory.stationCode}`}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ duration: 0.2, ease: 'easeOut' }}
                          >
                            <InteractiveWindChart windHistory={matchingWindHistory} language={language} />
                          </motion.div>
                        ) : (
                          <EmptyChartFrame
                            kind="wind"
                            language={language}
                            label={
                              isWindHistoryLoading
                                ? (language === 'zh' ? '載入過去 24 小時風速曲線…' : 'Loading 24h wind chart…')
                                : (language === 'zh' ? '準備風速曲線…' : 'Preparing wind chart…')
                            }
                          />
                        )}
                      </div>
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
                      <div className="rounded-xl border border-slate-100 bg-white p-2">
                        {matchingTideData ? (
                          <motion.div
                            key={`desktop-tide-chart-${matchingTideData.stationCode}`}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ duration: 0.2, ease: 'easeOut' }}
                          >
                            <InteractiveTideChart
                              tideData={matchingTideData}
                              language={language}
                              compact
                            />
                          </motion.div>
                        ) : (
                          <EmptyChartFrame
                            kind="tide"
                            language={language}
                            label={
                              isTideLoading
                                ? (language === 'zh' ? '載入實時潮汐曲線…' : 'Loading live tide chart…')
                                : (language === 'zh' ? '準備潮汐曲線…' : 'Preparing tide chart…')
                            }
                          />
                        )}
                      </div>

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
                            onSelectTideStationFromMap(activeFeature.code);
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

                  {!isTidePopup && !isTempPopup && !isWindPopup && activeFeature.extra && (
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
                      {activeFeature.extra}
                    </p>
                  )}

                  {activeFeature.coordQuality === 'approx' && (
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
        </Popup>
      )}

      {/* 滑鼠 hover 在雨量站 marker 上時自動顯示站名標籤 */}
      {layers.rainfall
        && hoveredRainStation
        && !(popupFeature?.layerType === 'rainfall' && popupFeature.stationKey === hoveredRainStation.stationKey) && (
          <Popup
            longitude={hoveredRainStation.coordinates[0]}
            latitude={hoveredRainStation.coordinates[1]}
            anchor="bottom"
            offset={16}
            maxWidth="none"
            closeButton={false}
            closeOnClick={false}
            className="weather-station-popup pointer-events-none"
            style={{ zIndex: 95 }}
          >
            <div className="pointer-events-none whitespace-nowrap rounded-lg bg-slate-900/90 px-2 py-1 text-[11px] font-bold text-white shadow-md backdrop-blur-sm">
              {language === 'zh' ? hoveredRainStation.nameTc : hoveredRainStation.nameEn}
            </div>
          </Popup>
        )}
    </>
  );
}

interface WeatherTimelineFloatingDockProps {
  language: 'zh' | 'en';
  isMobileViewport: boolean;
  showRadar: boolean;
  showNowcast: boolean;
  radarData: WeatherRadarResponse | null;
  radarRange: RadarRange;
  radarHours: number;
  radarFrameIndex: number;
  isRadarPlaying: boolean;
  isRadarLoading: boolean;
  radarLoadedCount?: number;
  radarTotalCount?: number;
  isRadarFramesReady?: boolean;
  onRadarRangeChange: (range: RadarRange) => void;
  onRadarHoursChange: (hours: number) => void;
  onRadarFrameChange: (index: number) => void;
  onToggleRadarPlay: () => void;
  onCloseRadarLayer: () => void;
  nowcast: WeatherNowcastResponse | null;
  nowcastStepIndex: number;
  isNowcastPlaying: boolean;
  onNowcastStepChange: (index: number) => void;
  onToggleNowcastPlay: () => void;
  onCloseNowcastLayer: () => void;
}

/**
 * 地圖底部精簡浮動時間軸控制條（支援天氣雷達回波 & 降雨臨近預報）
 * - 單一開啟時呈現極簡緊湊控制條
 * - 兩者同時開啟時自動整合為單一分頁式控制條，避免雙卡堆疊遮蔽地圖
 */
export function WeatherTimelineFloatingDock({
  language,
  isMobileViewport,
  showRadar,
  showNowcast,
  radarData,
  radarRange,
  radarHours,
  radarFrameIndex,
  isRadarPlaying,
  isRadarLoading,
  radarLoadedCount = 0,
  radarTotalCount = 0,
  isRadarFramesReady = false,
  onRadarRangeChange,
  onRadarHoursChange,
  onRadarFrameChange,
  onToggleRadarPlay,
  onCloseRadarLayer,
  nowcast,
  nowcastStepIndex,
  isNowcastPlaying,
  onNowcastStepChange,
  onToggleNowcastPlay,
  onCloseNowcastLayer,
}: WeatherTimelineFloatingDockProps) {
  const prefersReducedMotion = useReducedMotion();
  const [preferredTab, setPreferredTab] = useState<'radar' | 'nowcast'>('radar');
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

  const bothActive = showRadar && showNowcast;
  const isVisible = showRadar || showNowcast;
  const activeMode: 'radar' | 'nowcast' = bothActive
    ? preferredTab
    : showRadar
      ? 'radar'
      : 'nowcast';

  const dataHours = radarData?.hours ?? 2;
  const isRadarRangeMismatch = Boolean(radarData && (radarData.range !== radarRange || dataHours !== radarHours));
  const radarFrames = !isRadarRangeMismatch && radarData ? radarData.frames : [];
  const currentRadarFrame = radarFrames[radarFrameIndex] ?? radarFrames.at(-1);
  const nowcastSteps = nowcast?.timeSteps ?? [];
  const currentNowcastStep = nowcastSteps[nowcastStepIndex];
  const isRadarPreloading = showRadar && (isRadarLoading || isRadarRangeMismatch || !isRadarFramesReady);
  const radarProgressPct = radarTotalCount > 0
    ? Math.min(100, Math.round((radarLoadedCount / radarTotalCount) * 100))
    : 0;

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          key="weather-timeline-dock"
          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
          animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.96 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className={`pointer-events-auto fixed left-1/2 z-30 w-[min(21.5rem,calc(100vw-1.5rem))] -translate-x-1/2 rounded-2xl border border-slate-200/90 bg-white/95 px-2.5 py-2 shadow-lg shadow-slate-900/15 backdrop-blur-xl ${
            isMobileViewport ? 'bottom-14' : 'bottom-4'
          }`}
        >
          {/* 頂部精簡控制列：單一模式顯示標題＋時間；雙開模式顯示分頁切換列 */}
          <div className="flex items-center justify-between gap-1.5">
            {bothActive ? (
              <div className="flex min-w-0 flex-1 items-center gap-1 rounded-xl bg-slate-100/90 p-0.5">
                <button
                  type="button"
                  onClick={() => setPreferredTab('radar')}
                  className={`flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-bold transition ${
                    activeMode === 'radar'
                      ? 'bg-white text-emerald-700 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Radar className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{language === 'zh' ? '雷達' : 'Radar'}</span>
                  {currentRadarFrame?.label && (
                    <span className="shrink-0 text-[9.5px] font-semibold tabular-nums opacity-80">
                      {currentRadarFrame.label}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setPreferredTab('nowcast')}
                  className={`flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-bold transition ${
                    activeMode === 'nowcast'
                      ? 'bg-white text-sky-700 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <CloudRain className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{language === 'zh' ? '臨近預報' : 'Nowcast'}</span>
                  {currentNowcastStep?.label && (
                    <span className="shrink-0 text-[9.5px] font-semibold tabular-nums opacity-80">
                      {currentNowcastStep.label}
                    </span>
                  )}
                </button>
              </div>
            ) : activeMode === 'radar' ? (
              <div className="flex min-w-0 items-center gap-1.5">
                <Radar className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                <span className="truncate text-[11.5px] font-extrabold text-slate-800">
                  {language === 'zh' ? '雷達回波' : 'Radar'}
                </span>
                {currentRadarFrame?.label && (
                  <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-emerald-700">
                    {currentRadarFrame.label} HKT
                  </span>
                )}
              </div>
            ) : (
              <div className="flex min-w-0 items-center gap-1.5">
                <CloudRain className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden="true" />
                <span className="truncate text-[11.5px] font-extrabold text-slate-800">
                  {language === 'zh' ? '降雨臨近預報' : 'Rain Nowcast'}
                </span>
                {currentNowcastStep?.label && (
                  <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-sky-700">
                    {currentNowcastStep.label} HKT
                  </span>
                )}
              </div>
            )}

            <div className="flex shrink-0 items-center gap-1">
              {/* 雷達範圍快捷切換與設定鈕（僅於雷達分頁顯示） */}
              {activeMode === 'radar' && (
                <>
                  <div className="flex rounded-lg bg-slate-100 p-0.5 text-[9.5px] font-bold">
                    {(['064', '128', '256'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => onRadarRangeChange(r)}
                        className={`cursor-pointer rounded-md px-1.5 py-0.5 transition ${
                          radarRange === r
                            ? 'bg-white text-emerald-700 shadow-2xs'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {Number(r)}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    aria-expanded={isRadarSettingsOpen}
                    aria-label={language === 'zh' ? '雷達時間範圍設定' : 'Radar time range settings'}
                    title={language === 'zh' ? '設定回溯時數（1–60 小時）' : 'Configure lookback hours (1–60h)'}
                    onClick={() => setIsRadarSettingsOpen((open) => !open)}
                    className={`flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg transition ${
                      isRadarSettingsOpen
                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                        : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                    }`}
                  >
                    <Settings2 className={`h-3.5 w-3.5 transition-transform duration-200 ${isRadarSettingsOpen ? 'rotate-90' : ''}`} />
                  </button>
                </>
              )}

              <button
                type="button"
                aria-label={
                  activeMode === 'radar'
                    ? (language === 'zh' ? '關閉雷達圖層' : 'Hide radar layer')
                    : (language === 'zh' ? '關閉降雨臨近預報圖層' : 'Hide nowcast layer')
                }
                title={
                  activeMode === 'radar'
                    ? (language === 'zh' ? '關閉雷達圖層' : 'Hide radar layer')
                    : (language === 'zh' ? '關閉降雨臨近預報圖層' : 'Hide nowcast layer')
                }
                onClick={activeMode === 'radar' ? onCloseRadarLayer : onCloseNowcastLayer}
                className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* 雷達時間範圍設定列（點擊設定鈕展開，含過場動畫） */}
          <AnimatePresence initial={false}>
            {activeMode === 'radar' && isRadarSettingsOpen && (
              <motion.div
                key="radar-dock-settings"
                initial={prefersReducedMotion ? { opacity: 0 } : { height: 0, opacity: 0, y: -4 }}
                animate={prefersReducedMotion ? { opacity: 1 } : { height: 'auto', opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { height: 0, opacity: 0, y: -4 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <div className="mt-1.5 rounded-xl border border-emerald-100 bg-emerald-50/50 px-2.5 py-2">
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

          {/* 底部精簡播放列：播放鈕 + 首尾時間與滑桿同一行（載入同一 scale 全部影格時顯示進度條） */}
          {activeMode === 'radar' ? (
            isRadarPreloading ? (
              <div className="mt-1.5 space-y-1">
                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-emerald-700">
                  <span className="truncate">
                    {radarTotalCount > 0 && !isRadarRangeMismatch
                      ? (language === 'zh'
                        ? `載入 ${Number(radarRange)} km 雷達影像中…`
                        : `Loading ${Number(radarRange)} km radar frames…`)
                      : (language === 'zh'
                        ? `取得 ${Number(radarRange)} km 雷達清單中…`
                        : `Fetching ${Number(radarRange)} km radar list…`)}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {radarTotalCount > 0 && !isRadarRangeMismatch
                      ? `${radarLoadedCount}/${radarTotalCount} (${radarProgressPct}%)`
                      : '…'}
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={language === 'zh' ? '雷達影像載入進度' : 'Radar loading progress'}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={radarTotalCount > 0 && !isRadarRangeMismatch ? radarProgressPct : undefined}
                  className="h-1.5 w-full overflow-hidden rounded-full bg-emerald-100"
                >
                  {radarTotalCount > 0 && !isRadarRangeMismatch ? (
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-[width] duration-150 ease-out"
                      style={{ width: `${radarProgressPct}%` }}
                    />
                  ) : (
                    <div className="h-full w-1/3 animate-pulse rounded-full bg-emerald-500/80" />
                  )}
                </div>
              </div>
            ) : radarFrames.length > 0 ? (
              <div className="mt-1.5 flex items-center gap-2">
                <button
                  type="button"
                  disabled={!isRadarFramesReady}
                  aria-label={isRadarPlaying
                    ? (language === 'zh' ? '暫停播放' : 'Pause')
                    : (language === 'zh' ? '播放雷達動畫' : 'Play radar animation')}
                  onClick={onToggleRadarPlay}
                  className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-emerald-600 text-white shadow-2xs transition hover:bg-emerald-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isRadarPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3 translate-x-[0.5px]" />}
                </button>
                <span className="shrink-0 text-[9.5px] font-semibold tabular-nums text-slate-400">
                  {radarFrames[0]?.label}
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, radarFrames.length - 1)}
                  value={Math.min(radarFrameIndex, Math.max(0, radarFrames.length - 1))}
                  onChange={(event) => onRadarFrameChange(Number(event.target.value))}
                  aria-label={language === 'zh' ? '雷達時間步' : 'Radar time step'}
                  className="h-1.5 min-w-0 flex-1 cursor-pointer accent-emerald-600"
                />
                <span className="shrink-0 text-[9.5px] font-semibold tabular-nums text-slate-400">
                  {radarFrames.at(-1)?.label}
                </span>
              </div>
            ) : (
              <p className="mt-1.5 text-[10px] font-medium text-slate-400">
                {isRadarLoading
                  ? (language === 'zh' ? '載入雷達影像中…' : 'Loading radar frames…')
                  : (language === 'zh' ? '暫無可用雷達影像' : 'No radar frames available')}
              </p>
            )
          ) : nowcastSteps.length > 0 ? (
            <div className="mt-1.5 flex items-center gap-2">
              <button
                type="button"
                aria-label={isNowcastPlaying
                  ? (language === 'zh' ? '暫停播放' : 'Pause')
                  : (language === 'zh' ? '播放動畫' : 'Play')}
                onClick={onToggleNowcastPlay}
                className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-sky-600 text-white shadow-2xs transition hover:bg-sky-700 active:scale-95"
              >
                {isNowcastPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3 translate-x-[0.5px]" />}
              </button>
              <span className="shrink-0 text-[9.5px] font-semibold tabular-nums text-slate-400">
                {nowcastSteps[0]?.label}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(0, nowcastSteps.length - 1)}
                value={Math.min(nowcastStepIndex, Math.max(0, nowcastSteps.length - 1))}
                onChange={(event) => onNowcastStepChange(Number(event.target.value))}
                aria-label={language === 'zh' ? '降雨臨近預報時間步' : 'Nowcast time step'}
                className="h-1.5 min-w-0 flex-1 cursor-pointer accent-sky-600"
              />
              <span className="shrink-0 text-[9.5px] font-semibold tabular-nums text-slate-400">
                {nowcastSteps.at(-1)?.label}
              </span>
            </div>
          ) : (
            <p className="mt-1.5 text-[10px] font-medium text-slate-400">
              {language === 'zh' ? '未來 2 小時暫無顯著降雨回波' : 'No significant rain forecast'}
            </p>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface WeatherStationMobileDrawerProps {
  language: 'zh' | 'en';
  selectedFeature: SelectedWeatherFeature | null;
  tideData: WeatherTideResponse | null;
  isTideLoading: boolean;
  tempHistory: WeatherTempHistoryResponse | null;
  isTempHistoryLoading: boolean;
  windHistory: WeatherWindHistoryResponse | null;
  isWindHistoryLoading: boolean;
  onClose: () => void;
  onSelectTideStationFromMap?: (stationCode: string) => void;
}

/**
 * 抽屜滑出期間或資料載入中的輕量空圖表框架
 * 使用與真實圖表完全相同的 DOM 結構與 SVG viewBox（296x122 / 296x132），確保在任何手機寬度下與更新後圖表 1:1 等高零跳動
 */
function EmptyChartFrame({
  kind,
  language,
  label,
}: {
  kind: 'temperature' | 'wind' | 'tide';
  language: 'zh' | 'en';
  label: string;
}) {
  const isTide = kind === 'tide';
  const width = 296;
  const height = isTide ? 132 : 122;
  const padLeft = isTide ? 26 : 28;
  const padRight = isTide ? 8 : 10;
  const padTop = isTide ? 12 : 14;
  const padBottom = 22;
  const midY = (padTop + (height - padBottom)) / 2;

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs">
      <div className={isTide ? 'space-y-2' : 'space-y-1.5'}>
        {/* 頂部狀態列：與真實圖表高度完全對齊 */}
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[10px] font-semibold text-slate-400">
            {label}
          </span>
          {isTide ? (
            <div className="flex shrink-0 rounded-lg bg-slate-100 p-0.5 text-[9.5px] font-bold opacity-50">
              <span className="rounded-md bg-white px-1.5 py-0.5 text-sky-700">24H</span>
              <span className="rounded-md px-1.5 py-0.5 text-slate-500">48H</span>
            </div>
          ) : (
            <span className="shrink-0 text-[9.5px] font-bold tabular-nums text-slate-300">
              --°–--°
            </span>
          )}
        </div>

        {/* 與真實圖表相同 viewBox 的空白 SVG 格線 */}
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full overflow-visible" aria-hidden="true">
          {[padTop, midY, height - padBottom].map((y) => (
            <line
              key={y}
              x1={padLeft}
              y1={y}
              x2={width - padRight}
              y2={y}
              stroke="#F1F5F9"
              strokeWidth="1"
            />
          ))}
        </svg>

        {/* 潮汐底部圖例列：與 InteractiveTideChart 高度完全對齊 */}
        {isTide && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[9.5px] font-semibold text-slate-400">
            <span className="flex items-center gap-1">
              <span className="h-0.5 w-3 rounded-full bg-sky-600/50" />
              {language === 'zh' ? '實時潮位' : 'Recorded'}
            </span>
            <span className="flex items-center gap-1">
              <span className="h-0.5 w-3 rounded-full bg-emerald-500/50" />
              {language === 'zh' ? '預測水位' : 'Predicted'}
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2.5 rounded-xs bg-emerald-500/15 ring-1 ring-emerald-400/30" />
              {language === 'zh' ? '可能範圍' : 'Range'}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-3 border-t border-dashed border-slate-300" />
              {language === 'zh' ? '天文潮汐' : 'Astro'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * 行動版底部抽屜（沿用專案既有圓角抽屜＋下滑關閉手勢 UX）
 * 專用於手機模式顯示「分區實時氣溫」與「實時潮汐」互動圖表
 */
export function WeatherStationMobileDrawer({
  language,
  selectedFeature,
  tideData,
  isTideLoading,
  tempHistory,
  isTempHistoryLoading,
  windHistory,
  isWindHistoryLoading,
  onClose,
  onSelectTideStationFromMap,
}: WeatherStationMobileDrawerProps) {
  const dragControls = useDragControls();
  const isDrawerFeature =
    selectedFeature !== null
    && (
      selectedFeature.layerType === 'temperature'
      || selectedFeature.layerType === 'wind'
      || selectedFeature.layerType === 'tide'
    );

  // 追蹤抽屜是否已完成滑出進場動畫，動畫完成後再淡入渲染完整圖表以避免掉幀
  const [enteredKey, setEnteredKey] = useState<string | null>(null);
  const currentFeatureKey = isDrawerFeature && selectedFeature
    ? (selectedFeature.stationKey || `${selectedFeature.layerType}-${selectedFeature.code}`)
    : null;
  const isDrawerEntered = currentFeatureKey !== null && enteredKey === currentFeatureKey;

  const isTide = selectedFeature?.layerType === 'tide';
  const isTemp = selectedFeature?.layerType === 'temperature';
  const isWind = selectedFeature?.layerType === 'wind';

  const matchingTideData =
    isTide && selectedFeature && tideData && tideData.stationCode === selectedFeature.code
      ? tideData
      : null;
  const matchingTempHistory =
    isTemp && selectedFeature && tempHistory && tempHistory.stationCode === selectedFeature.code
      ? tempHistory
      : null;
  const matchingWindHistory =
    isWind && selectedFeature && windHistory && windHistory.stationCode === selectedFeature.code
      ? windHistory
      : null;

  const liveObs = matchingTideData?.latestObservation;
  const displayTideHeight = liveObs?.height ?? selectedFeature?.value ?? null;
  const fetchedMs = matchingTideData ? Date.parse(matchingTideData.fetchedAt) : Number.NaN;
  const upcomingExtremes = matchingTideData && Number.isFinite(fetchedMs)
    ? matchingTideData.extremes
        .filter((ev) => ev.timestampMs >= fetchedMs - 30 * 60 * 1000)
        .slice(0, 2)
    : [];

  const displayTemp = matchingTempHistory?.latest.temp ?? selectedFeature?.value ?? null;
  const displayMaxTemp = matchingTempHistory?.latest.maxTemp ?? selectedFeature?.maxTemp ?? null;
  const displayMinTemp = matchingTempHistory?.latest.minTemp ?? selectedFeature?.minTemp ?? null;
  const displayTempDiff = matchingTempHistory?.latest.tempDiff24h ?? selectedFeature?.tempDiff24h ?? null;
  const displayRh = matchingTempHistory?.latest.rh ?? selectedFeature?.rh ?? null;
  const displayWind = matchingTempHistory?.latest.windSpeed ?? selectedFeature?.windSpeed ?? null;
  const displayTempObsTime = matchingTempHistory?.obsTime ?? selectedFeature?.obsTime ?? null;

  const displayWindSpeed = matchingWindHistory?.latest.windSpeed ?? selectedFeature?.windSpeed ?? selectedFeature?.value ?? null;
  const displayWindDir = matchingWindHistory?.latest.windDirection ?? selectedFeature?.windDirection ?? null;
  const displayWindGust = matchingWindHistory?.latest.windGust ?? selectedFeature?.windGust ?? null;
  const displayWindObsTime = matchingWindHistory?.obsTime ?? selectedFeature?.obsTime ?? null;

  const isTempChartReady = isDrawerEntered && matchingTempHistory !== null;
  const isWindChartReady = isDrawerEntered && matchingWindHistory !== null;
  const isTideChartReady = isDrawerEntered && matchingTideData !== null;

  return (
    <AnimatePresence
      onExitComplete={() => {
        setEnteredKey(null);
      }}
    >
      {isDrawerFeature && selectedFeature && (
        <motion.aside
          key="weather-station-mobile-drawer"
          aria-label={language === 'zh' ? selectedFeature.nameTc : selectedFeature.nameEn}
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', damping: 28, stiffness: 260 }}
          onAnimationComplete={() => {
            if (currentFeatureKey) {
              setEnteredKey(currentFeatureKey);
            }
          }}
          drag="y"
          dragControls={dragControls}
          dragListener={false}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragMomentum={false}
          dragElastic={{ top: 0.05, bottom: 0.8 }}
          onDragEnd={(_, info) => {
            if (info.offset.y > 75 || info.velocity.y > 240) {
              onClose();
            }
          }}
          className="pointer-events-auto fixed inset-x-0 bottom-0 z-[105] flex max-h-[min(calc(78dvh_+_3rem),calc(100dvh_-_1.5rem))] flex-col rounded-t-[2rem] border-t border-slate-200/80 bg-white pb-12 shadow-2xl shadow-slate-950/25 will-change-transform min-[1101px]:hidden"
        >
          {/* 可拖曳頂部標題列 */}
          <header
            onPointerDown={(event) => {
              if (event.target instanceof Element && event.target.closest('button, a')) return;
              event.stopPropagation();
              dragControls.start(event);
            }}
            className={`flex shrink-0 touch-none cursor-grab select-none flex-col rounded-t-[2rem] px-4 pb-3.5 pt-2 text-white active:cursor-grabbing ${
              isTide
                ? 'bg-gradient-to-r from-sky-700 via-blue-700 to-cyan-700'
                : isWind
                  ? 'bg-gradient-to-r from-slate-700 via-sky-700 to-blue-800'
                  : 'bg-gradient-to-r from-emerald-700 via-teal-700 to-emerald-800'
            }`}
          >
            <div aria-hidden="true" className="mx-auto mb-2.5 h-1.5 w-12 shrink-0 rounded-full bg-white/40" />
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-white/18 backdrop-blur-sm">
                  {isTide
                    ? <Waves className="h-5 w-5 text-white" />
                    : isWind
                      ? <Wind className="h-5 w-5 text-white" />
                      : <Thermometer className="h-5 w-5 text-white" />}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="truncate text-base font-black tracking-tight">
                      {language === 'zh' ? selectedFeature.nameTc : selectedFeature.nameEn}
                    </h2>
                    {isWind && selectedFeature.highland && (
                      <span className="rounded-md bg-emerald-400/30 px-1.5 py-0.5 text-[9.5px] font-black">
                        ≥500m
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label={language === 'zh' ? '關閉' : 'Close'}
                onClick={onClose}
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* 抽屜主內容區 */}
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3.5 sidebar-scrollbar">
            {isTemp && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 px-3.5 py-2.5 ring-1 ring-slate-200/70">
                  <div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-black tabular-nums text-slate-900">
                        {displayTemp !== null ? `${displayTemp.toFixed(1)} °C` : '--'}
                      </span>
                      {displayTempDiff !== null && (
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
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
                      <p className="mt-0.5 text-[11px] font-semibold tabular-nums text-slate-500">
                        {language === 'zh'
                          ? `今日範圍 ${displayMinTemp.toFixed(1)}° – ${displayMaxTemp.toFixed(1)}°C`
                          : `Today ${displayMinTemp.toFixed(1)}° – ${displayMaxTemp.toFixed(1)}°C`}
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    {displayTempObsTime && (
                      <span className="block text-[11px] font-bold tabular-nums text-slate-500">
                        {formatObsTime(displayTempObsTime)} HKT
                      </span>
                    )}
                    <div className="mt-1 flex items-center justify-end gap-2.5 text-[11px] font-bold tabular-nums text-slate-600">
                      {displayRh !== null && (
                        <span className="inline-flex items-center gap-0.5 text-sky-600">
                          <Droplets className="h-3.5 w-3.5" />
                          {Math.round(displayRh)}%
                        </span>
                      )}
                      {displayWind !== null && (
                        <span className="inline-flex items-center gap-0.5 text-teal-600">
                          <Wind className="h-3.5 w-3.5" />
                          {Math.round(displayWind)} km/h
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <AnimatePresence mode="wait" initial={false}>
                  {isTempChartReady && matchingTempHistory ? (
                    <motion.div
                      key={`temp-chart-${matchingTempHistory.stationCode}`}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.24, ease: 'easeOut' }}
                      className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs"
                    >
                      <InteractiveTempChart tempHistory={matchingTempHistory} language={language} />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="temp-chart-empty"
                      initial={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.14 }}
                    >
                      <EmptyChartFrame
                        kind="temperature"
                        language={language}
                        label={isTempHistoryLoading || !isDrawerEntered
                          ? (language === 'zh' ? '準備過去 24 小時氣溫走勢…' : 'Preparing 24h temperature chart…')
                          : (language === 'zh' ? '暫無過去 24 小時氣溫紀錄' : 'No 24h temperature history')}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {isWind && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 rounded-2xl bg-gradient-to-r from-sky-50 to-slate-50 px-3.5 py-2.5 ring-1 ring-sky-200/70">
                  <div>
                    <div className="flex items-baseline gap-2">
                      <span
                        className="text-3xl font-black tabular-nums"
                        style={{ color: getWindSpeedColor(displayWindSpeed) }}
                      >
                        {displayWindSpeed !== null ? `${Math.round(displayWindSpeed)}` : '--'}
                      </span>
                      <span className="text-xs font-bold text-slate-500">km/h</span>
                      <span className="rounded-md bg-sky-100 px-1.5 py-0.5 text-[10px] font-black text-sky-800">
                        {getWindForceLabel(displayWindSpeed, language)}
                      </span>
                    </div>
                    <p className="mt-0.5 flex items-center gap-2.5 text-[11px] font-semibold text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Compass className="h-3.5 w-3.5 text-red-500" />
                        {formatWindDirection(displayWindDir, language)}
                      </span>
                      {displayWindGust !== null && (
                        <span className="tabular-nums text-slate-600">
                          {language === 'zh' ? `最高陣風 ${Math.round(displayWindGust)} km/h` : `Gust ${Math.round(displayWindGust)} km/h`}
                        </span>
                      )}
                    </p>
                  </div>
                  {displayWindObsTime && (
                    <span className="shrink-0 self-start text-[11px] font-bold tabular-nums text-slate-500">
                      {formatObsTime(displayWindObsTime)} HKT
                    </span>
                  )}
                </div>

                <AnimatePresence mode="wait" initial={false}>
                  {isWindChartReady && matchingWindHistory ? (
                    <motion.div
                      key={`wind-chart-${matchingWindHistory.stationCode}`}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.24, ease: 'easeOut' }}
                      className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs"
                    >
                      <InteractiveWindChart windHistory={matchingWindHistory} language={language} />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="wind-chart-empty"
                      initial={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.14 }}
                    >
                      <EmptyChartFrame
                        kind="wind"
                        language={language}
                        label={isWindHistoryLoading || !isDrawerEntered
                          ? (language === 'zh' ? '準備過去 24 小時風速走勢…' : 'Preparing 24h wind chart…')
                          : (language === 'zh' ? '暫無過去 24 小時風速紀錄' : 'No 24h wind history')}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {isTide && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 rounded-2xl bg-gradient-to-r from-sky-50 to-cyan-50/70 px-3.5 py-2.5 ring-1 ring-sky-200/70">
                  <div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-black tabular-nums text-sky-950">
                        {displayTideHeight !== null
                          ? `${displayTideHeight.toFixed(2)} m`
                          : (language === 'zh' ? '維護中' : 'Maint.')}
                      </span>
                      {liveObs && liveObs.surge !== null && Math.abs(liveObs.surge) >= 0.05 && (
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                            liveObs.surge > 0
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {liveObs.surge > 0 ? `+${liveObs.surge.toFixed(2)}m` : `${liveObs.surge.toFixed(2)}m`}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] font-medium text-sky-700/80">
                      {liveObs?.obsTime
                        ? `${liveObs.obsTime.slice(11, 16)} HKT · ${language === 'zh' ? '海圖基準面以上' : 'Above CD'}`
                        : (language === 'zh' ? '海圖基準面以上' : 'Above Chart Datum')}
                    </p>
                  </div>

                  {liveObs && !liveObs.maintenance && (
                    <span
                      className={`inline-flex items-center gap-0.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                        liveObs.trend === 'rising'
                          ? 'bg-sky-600 text-white'
                          : liveObs.trend === 'falling'
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {liveObs.trend === 'rising' ? (
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      ) : liveObs.trend === 'falling' ? (
                        <ArrowDownRight className="h-3.5 w-3.5" />
                      ) : (
                        <Minus className="h-3.5 w-3.5" />
                      )}
                      {liveObs.trend === 'rising'
                        ? (language === 'zh' ? '漲潮' : 'Rising')
                        : liveObs.trend === 'falling'
                          ? (language === 'zh' ? '退潮' : 'Falling')
                          : (language === 'zh' ? '平潮' : 'Steady')}
                    </span>
                  )}
                </div>

                <AnimatePresence mode="wait" initial={false}>
                  {isTideChartReady && matchingTideData ? (
                    <motion.div
                      key={`tide-chart-${matchingTideData.stationCode}`}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.24, ease: 'easeOut' }}
                      className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs"
                    >
                      <InteractiveTideChart tideData={matchingTideData} language={language} compact />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="tide-chart-empty"
                      initial={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.14 }}
                    >
                      <EmptyChartFrame
                        kind="tide"
                        language={language}
                        label={isTideLoading || !isDrawerEntered
                          ? (language === 'zh' ? '準備實時與預測潮汐曲線…' : 'Preparing live tide chart…')
                          : (language === 'zh' ? '暫無潮汐時間序列數據' : 'No tide series available')}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* 高／低潮預告區：保持固定佔位高度，避免圖表淡入時抽屜高度跳動 */}
                <div className="grid grid-cols-2 gap-2">
                  {isTideChartReady && upcomingExtremes.length > 0 ? (
                    upcomingExtremes.map((ev) => (
                      <motion.div
                        key={`${ev.type}-${ev.timestampMs}`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.2 }}
                        className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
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
                      </motion.div>
                    ))
                  ) : (
                    <>
                      <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-300">
                        <span className="font-bold">{language === 'zh' ? '高潮' : 'High'} --:--</span>
                        <span className="font-black tabular-nums">--m</span>
                      </div>
                      <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-300">
                        <span className="font-bold">{language === 'zh' ? '低潮' : 'Low'} --:--</span>
                        <span className="font-black tabular-nums">--m</span>
                      </div>
                    </>
                  )}
                </div>

                {onSelectTideStationFromMap && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTideStationFromMap(selectedFeature.code);
                      onClose();
                    }}
                    className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-sky-700"
                  >
                    <Waves className="h-4 w-4" />
                    <span>{language === 'zh' ? '在側欄檢視完整潮汐資料' : 'Open full tide panel'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-full -mt-px h-32 bg-white"
          />
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

