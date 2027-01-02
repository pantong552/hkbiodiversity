import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { MapRef } from 'react-map-gl/maplibre';

type MapInstance = ReturnType<MapRef['getMap']>;

/**
 * 取得 MapLibre 協作手勢（雙指拖拉）多語系提示文字
 */
export function getCooperativeGesturesLocale(language: string): Record<string, string> {
  if (language === 'zh') {
    return {
      'CooperativeGesturesHandler.MobileHelpText': '請使用雙指移動地圖',
      'CooperativeGesturesHandler.WindowsHelpText': '請按住 Ctrl 並捲動滾輪以縮放地圖',
      'CooperativeGesturesHandler.MacHelpText': '請按住 ⌘ 並捲動滾輪以縮放地圖',
    };
  }

  return {
    'CooperativeGesturesHandler.MobileHelpText': 'Use two fingers to move the map',
    'CooperativeGesturesHandler.WindowsHelpText': 'Use Ctrl + scroll to zoom the map',
    'CooperativeGesturesHandler.MacHelpText': 'Use ⌘ + scroll to zoom the map',
  };
}

/**
 * 在 Mobile 模式下啟用 MapLibre cooperativeGestures：
 * - 單指觸控拖拉維持頁面捲動
 * - 雙指觸控才可拖拉與縮放地圖
 *
 * 額外處理：MapLibre 內建的 .maplibregl-cooperative-gesture-screen 在連續 touchmove 時
 * 會無防抖反覆新增／移除 maplibregl-show class，容易在行動端造成地圖與遮罩閃動。
 * 因此隱藏原生提示遮罩，改由 cooperativegestureprevented 事件搭配單一防抖計時器，
 * 穩定顯示輕量浮動提示文字。
 */
export function useMobileCooperativeGestures(
  mapRef: RefObject<MapRef | null>,
  isMobile: boolean,
  language: string,
  mapLoaded: boolean
) {
  const mapLocale = useMemo(() => getCooperativeGesturesLocale(language), [language]);
  const [showGestureHint, setShowGestureHint] = useState(false);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isHintVisibleRef = useRef(false);

  const hideGestureHint = useCallback(() => {
    if (hintTimerRef.current) {
      clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
    if (isHintVisibleRef.current) {
      isHintVisibleRef.current = false;
      setShowGestureHint(false);
    }
  }, []);

  const triggerGestureHint = useCallback(() => {
    if (!isHintVisibleRef.current) {
      isHintVisibleRef.current = true;
      setShowGestureHint(true);
    }
    if (hintTimerRef.current) {
      clearTimeout(hintTimerRef.current);
    }
    hintTimerRef.current = setTimeout(() => {
      isHintVisibleRef.current = false;
      setShowGestureHint(false);
      hintTimerRef.current = null;
    }, 1200);
  }, []);

  const syncCooperativeGestures = useCallback(
    (map?: MapInstance | null) => {
      const targetMap = map ?? mapRef.current?.getMap();
      if (!targetMap?.cooperativeGestures) return;

      if (isMobile) {
        if (!targetMap.cooperativeGestures.isEnabled()) {
          targetMap.cooperativeGestures.enable();
        }
      } else if (targetMap.cooperativeGestures.isEnabled()) {
        targetMap.cooperativeGestures.disable();
      }
    },
    [mapRef, isMobile]
  );

  useEffect(() => {
    if (!mapLoaded) return;
    syncCooperativeGestures();
  }, [mapLoaded, syncCooperativeGestures]);

  // 監聽 MapLibre 官方的 cooperativegestureprevented 事件，以單一防抖計時器平順顯示提示
  useEffect(() => {
    if (!mapLoaded || !isMobile) return;
    const map = mapRef.current?.getMap();
    if (!map) return;

    const handlePrevented = (event: { gestureType?: string }) => {
      if (event?.gestureType === 'touch_pan') {
        triggerGestureHint();
      }
    };

    const handleMoveStart = () => {
      hideGestureHint();
    };

    map.on('cooperativegestureprevented', handlePrevented);
    map.on('movestart', handleMoveStart);

    return () => {
      map.off('cooperativegestureprevented', handlePrevented);
      map.off('movestart', handleMoveStart);
    };
  }, [mapRef, mapLoaded, isMobile, triggerGestureHint, hideGestureHint]);

  useEffect(() => {
    return () => {
      if (hintTimerRef.current) {
        clearTimeout(hintTimerRef.current);
      }
    };
  }, []);

  return {
    mapLocale,
    syncCooperativeGestures,
    showGestureHint: isMobile && showGestureHint,
    gestureHintText: mapLocale['CooperativeGesturesHandler.MobileHelpText'],
  };
}
