'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  RadarRange,
  SelectedWeatherFeature,
  WeatherLayerId,
  WeatherLayerVisibility,
  WeatherNowcastResponse,
  WeatherOverviewResponse,
  WeatherRadarResponse,
  WeatherRainfallMapResponse,
  WeatherTempHistoryResponse,
  WeatherThunderstormResponse,
  WeatherTideResponse,
  WeatherWindHistoryResponse,
} from '@/types/weather';

const OVERVIEW_POLL_MS = 5 * 60 * 1000; // 5 分鐘
const NOWCAST_POLL_MS = 6 * 60 * 1000; // 6 分鐘（跟隨雷達掃描節奏）
const RADAR_POLL_MS = 6 * 60 * 1000; // 6 分鐘
const THUNDERSTORM_POLL_MS = 2 * 60 * 1000; // 2 分鐘（閃電每 5 分鐘更新、雷暴警告即時變動）
const NOWCAST_PLAY_INTERVAL_MS = 900;
const RADAR_PLAY_INTERVAL_MS = 700;

export function useHongKongWeather({
  language,
  isWeatherPanelOpen,
}: {
  language: 'zh' | 'en';
  isWeatherPanelOpen: boolean;
}) {
  const [overview, setOverview] = useState<WeatherOverviewResponse | null>(null);
  const [isOverviewLoading, setIsOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [nowcast, setNowcast] = useState<WeatherNowcastResponse | null>(null);
  const [isNowcastLoading, setIsNowcastLoading] = useState(false);
  const [nowcastStepIndex, setNowcastStepIndex] = useState(0);
  const [isNowcastPlaying, setIsNowcastPlaying] = useState(false);

  const [radarRange, setRadarRange] = useState<RadarRange>('064');
  const [radarOpacity, setRadarOpacity] = useState(0.75);
  const [radarData, setRadarData] = useState<WeatherRadarResponse | null>(null);
  const [isRadarLoading, setIsRadarLoading] = useState(false);
  const [radarFrameIndex, setRadarFrameIndex] = useState(0);
  const [isRadarPlaying, setIsRadarPlaying] = useState(false);

  const [selectedTideStation, setSelectedTideStation] = useState<string>('QUB');
  const [tideData, setTideData] = useState<WeatherTideResponse | null>(null);
  const [isTideLoading, setIsTideLoading] = useState(false);

  const [tempHistory, setTempHistory] = useState<WeatherTempHistoryResponse | null>(null);
  const [isTempHistoryLoading, setIsTempHistoryLoading] = useState(false);

  const [windHistory, setWindHistory] = useState<WeatherWindHistoryResponse | null>(null);
  const [isWindHistoryLoading, setIsWindHistoryLoading] = useState(false);

  const [thunderstormData, setThunderstormData] = useState<WeatherThunderstormResponse | null>(null);
  const [isThunderstormLoading, setIsThunderstormLoading] = useState(false);
  const [showLightning, setShowLightning] = useState(true);
  const [showThunderstormWarningArea, setShowThunderstormWarningArea] = useState(true);

  const [rainfallMap, setRainfallMap] = useState<WeatherRainfallMapResponse | null>(null);

  const [layers, setLayers] = useState<WeatherLayerVisibility>({
    temperature: false,
    wind: false,
    rainfall: false,
    nowcast: false,
    radar: false,
    thunderstorm: false,
    tideStations: false,
  });

  const [selectedFeature, setSelectedFeature] = useState<SelectedWeatherFeature | null>(null);

  const overviewRetryCountRef = useRef(0);
  const pendingRadarAutoPlayRef = useRef(false);
  const prevRadarLayerEnabledRef = useRef(false);
  const pendingNowcastAutoPlayRef = useRef(false);
  const prevNowcastLayerEnabledRef = useRef(false);
  const hasAnyActiveLayer = useMemo(
    () => Object.values(layers).some(Boolean),
    [layers],
  );

  // 抓取天氣總覽（含分區氣溫、雨量、預報、警告、地震、日月）
  const fetchOverview = useCallback(
    async (forceRefresh = false) => {
      setIsOverviewLoading(true);
      try {
        const params = new URLSearchParams({ lang: language });
        if (forceRefresh) {
          params.set('refresh', '1');
          params.set('_t', String(Date.now()));
        }
        const response = await fetch(`/api/weather/overview?${params.toString()}`, {
          cache: forceRefresh ? 'no-store' : 'default',
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = (await response.json()) as WeatherOverviewResponse;
        setOverview(data);
        setOverviewError(null);
        overviewRetryCountRef.current = 0;
      } catch (err) {
        overviewRetryCountRef.current += 1;
        setOverviewError(
          err instanceof Error ? err.message : 'Unable to fetch weather data',
        );
      } finally {
        setIsOverviewLoading(false);
      }
    },
    [language],
  );

  // 抓取 C 層降雨臨近預報 GeoJSON
  const fetchNowcast = useCallback(async (forceRefresh = false) => {
    setIsNowcastLoading(true);
    try {
      const params = new URLSearchParams();
      if (forceRefresh) {
        params.set('refresh', '1');
        params.set('_t', String(Date.now()));
      }
      const url = params.toString() ? `/api/weather/nowcast?${params}` : '/api/weather/nowcast';
      const response = await fetch(url, {
        cache: forceRefresh ? 'no-store' : 'default',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as WeatherNowcastResponse;
      setNowcast(data);
      if (pendingNowcastAutoPlayRef.current && data.timeSteps.length > 1) {
        pendingNowcastAutoPlayRef.current = false;
        setNowcastStepIndex(0);
        setIsNowcastPlaying(true);
      } else {
        setNowcastStepIndex((current) => {
          if (data.timeSteps.length === 0) return 0;
          return Math.min(current, data.timeSteps.length - 1);
        });
      }
    } catch {
      // 保留先前快取，不崩潰
    } finally {
      setIsNowcastLoading(false);
    }
  }, []);

  // 抓取雷達回波 PNG 清單（64km / 128km / 256km）
  const fetchRadar = useCallback(async (range: RadarRange, forceRefresh = false) => {
    setIsRadarLoading(true);
    try {
      const params = new URLSearchParams({ range });
      if (forceRefresh) {
        params.set('refresh', '1');
        params.set('_t', String(Date.now()));
      }
      const response = await fetch(`/api/weather/radar?${params.toString()}`, {
        cache: forceRefresh ? 'no-store' : 'default',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as WeatherRadarResponse;
      setRadarData(data);
      if (pendingRadarAutoPlayRef.current && data.frames.length > 1) {
        pendingRadarAutoPlayRef.current = false;
        setRadarFrameIndex(0);
        setIsRadarPlaying(true);
      } else {
        // 預設顯示最新一張雷達圖
        setRadarFrameIndex(Math.max(0, data.frames.length - 1));
      }
    } catch {
      // 保留既有快取
    } finally {
      setIsRadarLoading(false);
    }
  }, []);

  // 抓取指定氣象站過去 24 小時氣溫曲線（AWSGIS）
  const fetchTempHistory = useCallback(async (stationCode: string, forceRefresh = false) => {
    setIsTempHistoryLoading(true);
    try {
      const params = new URLSearchParams({ station: stationCode });
      if (forceRefresh) {
        params.set('refresh', '1');
        params.set('_t', String(Date.now()));
      }
      const response = await fetch(`/api/weather/temperature-history?${params.toString()}`, {
        cache: forceRefresh ? 'no-store' : 'default',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as WeatherTempHistoryResponse;
      setTempHistory(data);
    } catch {
      // 保留既有快取
    } finally {
      setIsTempHistoryLoading(false);
    }
  }, []);

  // 抓取指定測風站過去 24 小時風速與風向曲線（AWSGIS）
  const fetchWindHistory = useCallback(async (stationCode: string, forceRefresh = false) => {
    setIsWindHistoryLoading(true);
    try {
      const params = new URLSearchParams({ station: stationCode });
      if (forceRefresh) {
        params.set('refresh', '1');
        params.set('_t', String(Date.now()));
      }
      const response = await fetch(`/api/weather/wind-history?${params.toString()}`, {
        cache: forceRefresh ? 'no-store' : 'default',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as WeatherWindHistoryResponse;
      setWindHistory(data);
    } catch {
      // 保留既有快取
    } finally {
      setIsWindHistoryLoading(false);
    }
  }, []);

  // 抓取潮汐資料
  const fetchTide = useCallback(async (stationCode: string, forceRefresh = false) => {
    setIsTideLoading(true);
    try {
      const params = new URLSearchParams({ station: stationCode });
      if (forceRefresh) {
        params.set('refresh', '1');
        params.set('_t', String(Date.now()));
      }
      const response = await fetch(`/api/weather/tide?${params.toString()}`, {
        cache: forceRefresh ? 'no-store' : 'default',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as WeatherTideResponse;
      setTideData(data);
    } catch {
      // 靜默處理，保留既有狀態
    } finally {
      setIsTideLoading(false);
    }
  }, []);

  // 抓取雷暴警告區域與雲對地閃電（HKO RHR）
  const fetchThunderstorm = useCallback(async (forceRefresh = false) => {
    setIsThunderstormLoading(true);
    try {
      const params = new URLSearchParams({ lang: language });
      if (forceRefresh) {
        params.set('refresh', '1');
        params.set('_t', String(Date.now()));
      }
      const response = await fetch(`/api/weather/thunderstorm?${params.toString()}`, {
        cache: forceRefresh ? 'no-store' : 'default',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as WeatherThunderstormResponse;
      setThunderstormData(data);
    } catch {
      // 保留既有快取
    } finally {
      setIsThunderstormLoading(false);
    }
  }, [language]);

  // 抓取天文台 AWSGIS 過去 1 小時累計雨量分佈圖（已套香港陸地遮罩）
  const fetchRainfallMap = useCallback(async (forceRefresh = false) => {
    try {
      const params = new URLSearchParams();
      if (forceRefresh) {
        params.set('refresh', '1');
        params.set('_t', String(Date.now()));
      }
      const url = params.toString() ? `/api/weather/rainfall-map?${params}` : '/api/weather/rainfall-map';
      const response = await fetch(url, {
        cache: forceRefresh ? 'no-store' : 'default',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as WeatherRainfallMapResponse;
      setRainfallMap(data);
    } catch {
      // 保留既有快取
    }
  }, []);

  // 初始載入總覽（用於 NavRail 警告狀態徽章）與語系切換時重抓
  useEffect(() => {
    void fetchOverview(false);
  }, [fetchOverview]);

  // 僅在面板開啟或有任一天氣圖層啟用時進行背景輪詢（遵守 §9.3）
  useEffect(() => {
    if (!isWeatherPanelOpen && !hasAnyActiveLayer) return;

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void fetchOverview(false);
    }, OVERVIEW_POLL_MS);

    return () => window.clearInterval(timer);
  }, [fetchOverview, hasAnyActiveLayer, isWeatherPanelOpen]);

  // 開啟面板或啟用 nowcast 圖層時載入降雨臨近預報
  useEffect(() => {
    if (!isWeatherPanelOpen && !layers.nowcast) return;
    if (!nowcast) {
      void fetchNowcast(false);
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void fetchNowcast(false);
    }, NOWCAST_POLL_MS);
    return () => window.clearInterval(timer);
  }, [fetchNowcast, isWeatherPanelOpen, layers.nowcast, nowcast]);

  // 開啟面板或啟用 radar 圖層時載入雷達回波，切換範圍時立即重抓
  useEffect(() => {
    if (!isWeatherPanelOpen && !layers.radar) return;
    void fetchRadar(radarRange, false);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void fetchRadar(radarRange, false);
    }, RADAR_POLL_MS);
    return () => window.clearInterval(timer);
  }, [fetchRadar, isWeatherPanelOpen, layers.radar, radarRange]);

  // 開啟面板或啟用 thunderstorm 圖層時載入雷暴警告區域與雲對地閃電
  useEffect(() => {
    if (!isWeatherPanelOpen && !layers.thunderstorm) return;
    void fetchThunderstorm(false);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void fetchThunderstorm(false);
    }, THUNDERSTORM_POLL_MS);
    return () => window.clearInterval(timer);
  }, [fetchThunderstorm, isWeatherPanelOpen, layers.thunderstorm]);

  // 啟用過去 1 小時雨量站圖層（或開啟面板）時載入過去一小時累計雨量分佈圖
  useEffect(() => {
    if (!isWeatherPanelOpen && !layers.rainfall) return;
    void fetchRainfallMap(false);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void fetchRainfallMap(false);
    }, OVERVIEW_POLL_MS);
    return () => window.clearInterval(timer);
  }, [fetchRainfallMap, isWeatherPanelOpen, layers.rainfall]);

  // 預載目前雷達範圍的所有影格，確保動畫切換流暢無閃爍
  useEffect(() => {
    if (!layers.radar || !radarData?.frames.length) return;
    radarData.frames.forEach((frame) => {
      const img = new window.Image();
      img.src = frame.imageUrl;
    });
  }, [layers.radar, radarData]);

  // 雷達回波時間軸動畫播放
  useEffect(() => {
    if (!isRadarPlaying) return;
    const totalFrames = radarData?.frames.length ?? 0;
    if (totalFrames <= 1) {
      setIsRadarPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setRadarFrameIndex((prev) => (prev + 1) % totalFrames);
    }, RADAR_PLAY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isRadarPlaying, radarData?.frames.length]);

  // 啟用 radar 圖層時自動由第 0 幀開始播放；關閉時自動暫停
  useEffect(() => {
    const wasEnabled = prevRadarLayerEnabledRef.current;
    prevRadarLayerEnabledRef.current = layers.radar;

    if (!wasEnabled && layers.radar) {
      if ((radarData?.frames.length ?? 0) > 1) {
        pendingRadarAutoPlayRef.current = false;
        setRadarFrameIndex(0);
        setIsRadarPlaying(true);
      } else {
        pendingRadarAutoPlayRef.current = true;
      }
      return;
    }

    if (!layers.radar) {
      pendingRadarAutoPlayRef.current = false;
      if (isRadarPlaying) {
        setIsRadarPlaying(false);
      }
    }
  }, [isRadarPlaying, layers.radar, radarData?.frames.length]);

  // 開啟面板或在地圖選取潮汐站時載入所選潮汐站資料
  useEffect(() => {
    if (!isWeatherPanelOpen && selectedFeature?.layerType !== 'tide') return;
    void fetchTide(selectedTideStation);
  }, [fetchTide, isWeatherPanelOpen, selectedFeature?.layerType, selectedTideStation]);

  // 地圖點擊潮汐站時自動同步切換潮汐站並載入互動圖表資料
  useEffect(() => {
    if (selectedFeature?.layerType === 'tide' && selectedFeature.code && selectedFeature.code !== selectedTideStation) {
      setSelectedTideStation(selectedFeature.code);
    }
  }, [selectedFeature, selectedTideStation]);

  // 地圖點擊氣溫站時載入該站過去 24 小時氣溫曲線
  useEffect(() => {
    if (selectedFeature?.layerType !== 'temperature' || !selectedFeature.code) return;
    void fetchTempHistory(selectedFeature.code, false);
  }, [fetchTempHistory, selectedFeature?.code, selectedFeature?.layerType]);

  // 地圖點擊測風站時載入該站過去 24 小時風速曲線
  useEffect(() => {
    if (selectedFeature?.layerType !== 'wind' || !selectedFeature.code) return;
    void fetchWindHistory(selectedFeature.code, false);
  }, [fetchWindHistory, selectedFeature?.code, selectedFeature?.layerType]);

  // 降雨臨近預報時間軸動畫播放
  useEffect(() => {
    if (!isNowcastPlaying) return;
    const totalSteps = nowcast?.timeSteps.length ?? 0;
    if (totalSteps <= 1) {
      setIsNowcastPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setNowcastStepIndex((prev) => (prev + 1) % totalSteps);
    }, NOWCAST_PLAY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isNowcastPlaying, nowcast?.timeSteps.length]);

  // 啟用 nowcast 圖層時自動由第 0 步開始播放；關閉時自動暫停
  useEffect(() => {
    const wasEnabled = prevNowcastLayerEnabledRef.current;
    prevNowcastLayerEnabledRef.current = layers.nowcast;

    if (!wasEnabled && layers.nowcast) {
      if ((nowcast?.timeSteps.length ?? 0) > 1) {
        pendingNowcastAutoPlayRef.current = false;
        setNowcastStepIndex(0);
        setIsNowcastPlaying(true);
      } else {
        pendingNowcastAutoPlayRef.current = true;
      }
      return;
    }

    if (!layers.nowcast) {
      pendingNowcastAutoPlayRef.current = false;
      if (isNowcastPlaying) {
        setIsNowcastPlaying(false);
      }
    }
  }, [isNowcastPlaying, layers.nowcast, nowcast?.timeSteps.length]);

  const toggleLayer = useCallback((layerId: WeatherLayerId) => {
    setLayers((current) => {
      const nextValue = !current[layerId];
      // 若關閉目前選取特徵所屬的圖層，一併關閉 Popup
      if (!nextValue) {
        setSelectedFeature((prev) => {
          if (!prev) return null;
          if (layerId === 'temperature' && prev.layerType === 'temperature') return null;
          if (layerId === 'wind' && prev.layerType === 'wind') return null;
          if (layerId === 'rainfall' && prev.layerType === 'rainfall') return null;
          if (layerId === 'tideStations' && prev.layerType === 'tide') return null;
          return prev;
        });
      }
      return { ...current, [layerId]: nextValue };
    });
  }, []);

  const setLayerVisible = useCallback((layerId: WeatherLayerId, visible: boolean) => {
    setLayers((current) => (current[layerId] === visible ? current : { ...current, [layerId]: visible }));
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([
      fetchOverview(true),
      fetchNowcast(true),
      isWeatherPanelOpen || layers.radar ? fetchRadar(radarRange, true) : Promise.resolve(),
      isWeatherPanelOpen || layers.thunderstorm ? fetchThunderstorm(true) : Promise.resolve(),
      isWeatherPanelOpen || layers.rainfall ? fetchRainfallMap(true) : Promise.resolve(),
      isWeatherPanelOpen || selectedFeature?.layerType === 'tide'
        ? fetchTide(selectedTideStation, true)
        : Promise.resolve(),
    ]);
  }, [fetchNowcast, fetchOverview, fetchRadar, fetchRainfallMap, fetchThunderstorm, fetchTide, isWeatherPanelOpen, layers.radar, layers.rainfall, layers.thunderstorm, radarRange, selectedFeature?.layerType, selectedTideStation]);

  const activeWarningsCount = useMemo(() => {
    if (!overview) return 0;
    return overview.warnings.length + (overview.hsww ? 1 : 0);
  }, [overview]);

  const activeLayerCount = useMemo(
    () => Object.values(layers).filter(Boolean).length,
    [layers],
  );

  return {
    overview,
    isOverviewLoading,
    overviewError,
    nowcast,
    isNowcastLoading,
    nowcastStepIndex,
    setNowcastStepIndex,
    isNowcastPlaying,
    setIsNowcastPlaying,
    radarRange,
    setRadarRange,
    radarOpacity,
    setRadarOpacity,
    radarData,
    isRadarLoading,
    radarFrameIndex,
    setRadarFrameIndex,
    isRadarPlaying,
    setIsRadarPlaying,
    selectedTideStation,
    setSelectedTideStation,
    tideData,
    isTideLoading,
    tempHistory,
    isTempHistoryLoading,
    windHistory,
    isWindHistoryLoading,
    thunderstormData,
    isThunderstormLoading,
    showLightning,
    setShowLightning,
    showThunderstormWarningArea,
    setShowThunderstormWarningArea,
    rainfallMap,
    layers,
    toggleLayer,
    setLayerVisible,
    selectedFeature,
    setSelectedFeature,
    refreshAll,
    activeWarningsCount,
    activeLayerCount,
    hasAnyActiveLayer,
  };
}
