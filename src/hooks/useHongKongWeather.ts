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
  const [radarHours, setRadarHoursState] = useState<number>(2); // 預設 2 小時（20 段）
  const [radarOpacity, setRadarOpacity] = useState(0.75);
  const [radarData, setRadarData] = useState<WeatherRadarResponse | null>(null);
  const [isRadarLoading, setIsRadarLoading] = useState(false);
  const [radarFrameIndex, setRadarFrameIndex] = useState(0);
  const [isRadarPlaying, setIsRadarPlaying] = useState(false);
  const [radarLoadedCount, setRadarLoadedCount] = useState(0);
  const [radarTotalCount, setRadarTotalCount] = useState(0);
  const [isRadarFramesReady, setIsRadarFramesReady] = useState(false);

  const setRadarHours = useCallback((nextHours: number) => {
    const clamped = Math.max(1, Math.min(60, Math.round(nextHours)));
    setRadarHoursState(clamped);
  }, []);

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
  const prevRadarRangeRef = useRef<RadarRange>('064');
  const prevRadarHoursRef = useRef<number>(2);
  const radarPreloadKeyRef = useRef<string | null>(null);
  // 前端雷達清單快取（key: `${range}:${hours}`），避免切回已抓過或更短的期間時重複請求
  const radarResponseCacheRef = useRef<Map<string, { data: WeatherRadarResponse; fetchedAt: number }>>(new Map());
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

  // 從前端快取取得指定 (range, hours) 的雷達清單；若已有同 range 且較長的未過期快取，直接截取最新段數複用
  const getCachedRadarResponse = useCallback((range: RadarRange, hours: number): WeatherRadarResponse | null => {
    const now = Date.now();
    const cache = radarResponseCacheRef.current;
    const exactKey = `${range}:${hours}`;
    const exact = cache.get(exactKey);
    if (exact && now - exact.fetchedAt < RADAR_POLL_MS && exact.data.frames.length > 0) {
      return exact.data;
    }

    const targetCount = hours * 10;
    let bestSuperset: { data: WeatherRadarResponse; fetchedAt: number; hours: number } | null = null;
    for (const entry of cache.values()) {
      if (entry.data.range !== range) continue;
      if (now - entry.fetchedAt >= RADAR_POLL_MS) continue;
      const entryHours = entry.data.hours ?? 2;
      if (entryHours > hours && entry.data.frames.length >= targetCount) {
        if (!bestSuperset || entry.fetchedAt > bestSuperset.fetchedAt) {
          bestSuperset = { data: entry.data, fetchedAt: entry.fetchedAt, hours: entryHours };
        }
      }
    }

    if (bestSuperset) {
      const slicedFrames = bestSuperset.data.frames.slice(-targetCount);
      return {
        ...bestSuperset.data,
        hours,
        metadata: {
          ...bestSuperset.data.metadata,
          dataset: `radar_${range}km_${hours}h`,
        },
        frames: slicedFrames,
      };
    }

    return null;
  }, []);

  // 抓取雷達回波 PNG 清單（64km / 128km / 256km，預設過去 2 小時＝20 段，支援 1–60 小時）
  // 注意：不在此處直接啟動播放，改由所有影格預載完成後再開始播放
  const fetchRadar = useCallback(async (range: RadarRange, hours: number, forceRefresh = false) => {
    if (!forceRefresh) {
      const cached = getCachedRadarResponse(range, hours);
      if (cached) {
        setRadarData(cached);
        setRadarFrameIndex(Math.max(0, cached.frames.length - 1));
        return;
      }
    }

    setIsRadarLoading(true);
    try {
      const params = new URLSearchParams({ range, hours: String(hours) });
      if (forceRefresh) {
        params.set('refresh', '1');
        params.set('_t', String(Date.now()));
      }
      const response = await fetch(`/api/weather/radar?${params.toString()}`, {
        cache: forceRefresh ? 'no-store' : 'default',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as WeatherRadarResponse;
      if (data.frames.length > 0) {
        radarResponseCacheRef.current.set(`${range}:${hours}`, {
          data,
          fetchedAt: Date.now(),
        });
      }
      setRadarData(data);
      // 先顯示最新一張（若尚未自動播放，預載完成後會從第 0 幀開始）
      setRadarFrameIndex(Math.max(0, data.frames.length - 1));
    } catch {
      // 保留既有快取
    } finally {
      setIsRadarLoading(false);
    }
  }, [getCachedRadarResponse]);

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

  // 開啟面板或啟用 radar 圖層時載入雷達回波，切換範圍或回溯時數時立即重抓
  useEffect(() => {
    if (!isWeatherPanelOpen && !layers.radar) return;
    void fetchRadar(radarRange, radarHours, false);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void fetchRadar(radarRange, radarHours, false);
    }, RADAR_POLL_MS);
    return () => window.clearInterval(timer);
  }, [fetchRadar, isWeatherPanelOpen, layers.radar, radarHours, radarRange]);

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

  // 切換雷達範圍（scale）或回溯時數時：先暫停播放並重置進度，等待新影格 ready 後自動播放
  useEffect(() => {
    if (prevRadarRangeRef.current === radarRange && prevRadarHoursRef.current === radarHours) return;
    prevRadarRangeRef.current = radarRange;
    prevRadarHoursRef.current = radarHours;
    radarPreloadKeyRef.current = null;
    setIsRadarPlaying(false);
    setRadarLoadedCount(0);
    setRadarTotalCount(0);
    setIsRadarFramesReady(false);
    if (layers.radar) {
      pendingRadarAutoPlayRef.current = true;
    }
  }, [layers.radar, radarHours, radarRange]);

  // 預載目前雷達範圍與時數的所有影格：追蹤載入進度，全部 ready 後才自動開始播放
  useEffect(() => {
    const dataHours = radarData?.hours ?? 2;
    if (!layers.radar || !radarData || radarData.range !== radarRange || dataHours !== radarHours || !radarData.frames.length) {
      return;
    }

    const frames = radarData.frames;
    const preloadKey = `${radarRange}:${radarHours}:${frames.map((frame) => frame.imageUrl).join('|')}`;
    if (radarPreloadKeyRef.current === preloadKey) {
      return;
    }
    radarPreloadKeyRef.current = preloadKey;

    let cancelled = false;
    let settledCount = 0;

    setRadarLoadedCount(0);
    setRadarTotalCount(frames.length);
    setIsRadarFramesReady(false);

    const markFrameSettled = () => {
      if (cancelled) return;
      settledCount += 1;
      setRadarLoadedCount(settledCount);
      if (settledCount >= frames.length) {
        setIsRadarFramesReady(true);
        if (pendingRadarAutoPlayRef.current && frames.length > 1) {
          pendingRadarAutoPlayRef.current = false;
          setRadarFrameIndex(0);
          setIsRadarPlaying(true);
        }
      }
    };

    frames.forEach((frame) => {
      const img = new window.Image();
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        markFrameSettled();
      };
      img.onload = finish;
      img.onerror = finish;
      img.src = frame.imageUrl;
      if (img.complete) {
        finish();
      }
    });

    return () => {
      cancelled = true;
      radarPreloadKeyRef.current = null;
    };
  }, [layers.radar, radarData, radarHours, radarRange]);

  // 雷達回波時間軸動畫播放（僅在該 scale 與時數的所有影格 ready 時播放）
  useEffect(() => {
    if (!isRadarPlaying) return;
    const dataHours = radarData?.hours ?? 2;
    const totalFrames = radarData?.range === radarRange && dataHours === radarHours ? (radarData?.frames.length ?? 0) : 0;
    if (totalFrames <= 1 || !isRadarFramesReady) {
      setIsRadarPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setRadarFrameIndex((prev) => (prev + 1) % totalFrames);
    }, RADAR_PLAY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isRadarFramesReady, isRadarPlaying, radarData?.frames.length, radarData?.hours, radarData?.range, radarHours, radarRange]);

  // 啟用 radar 圖層時：若同一 scale 與時數的影格已全部 ready 才直接播放，否則等待預載完成；關閉時自動暫停
  useEffect(() => {
    const wasEnabled = prevRadarLayerEnabledRef.current;
    prevRadarLayerEnabledRef.current = layers.radar;

    if (!wasEnabled && layers.radar) {
      const dataHours = radarData?.hours ?? 2;
      if (radarData?.range === radarRange && dataHours === radarHours && isRadarFramesReady && radarData.frames.length > 1) {
        pendingRadarAutoPlayRef.current = false;
        setRadarFrameIndex(0);
        setIsRadarPlaying(true);
      } else {
        pendingRadarAutoPlayRef.current = true;
        setIsRadarPlaying(false);
      }
      return;
    }

    if (!layers.radar) {
      pendingRadarAutoPlayRef.current = false;
      if (isRadarPlaying) {
        setIsRadarPlaying(false);
      }
    }
  }, [isRadarFramesReady, isRadarPlaying, layers.radar, radarData?.frames.length, radarData?.hours, radarData?.range, radarHours, radarRange]);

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
      isWeatherPanelOpen || layers.radar ? fetchRadar(radarRange, radarHours, true) : Promise.resolve(),
      isWeatherPanelOpen || layers.thunderstorm ? fetchThunderstorm(true) : Promise.resolve(),
      isWeatherPanelOpen || layers.rainfall ? fetchRainfallMap(true) : Promise.resolve(),
      isWeatherPanelOpen || selectedFeature?.layerType === 'tide'
        ? fetchTide(selectedTideStation, true)
        : Promise.resolve(),
    ]);
  }, [fetchNowcast, fetchOverview, fetchRadar, fetchRainfallMap, fetchThunderstorm, fetchTide, isWeatherPanelOpen, layers.radar, layers.rainfall, layers.thunderstorm, radarHours, radarRange, selectedFeature?.layerType, selectedTideStation]);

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
    radarHours,
    setRadarHours,
    radarOpacity,
    setRadarOpacity,
    radarData,
    isRadarLoading,
    radarFrameIndex,
    setRadarFrameIndex,
    isRadarPlaying,
    setIsRadarPlaying,
    radarLoadedCount,
    radarTotalCount,
    isRadarFramesReady,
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
