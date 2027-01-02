import { useCallback, useEffect, useMemo, type RefObject } from 'react';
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
 * 在桌面模式下則停用，維持原本滑鼠拖拉與滾輪縮放體驗。
 */
export function useMobileCooperativeGestures(
  mapRef: RefObject<MapRef | null>,
  isMobile: boolean,
  language: string,
  mapLoaded: boolean
) {
  const mapLocale = useMemo(() => getCooperativeGesturesLocale(language), [language]);

  const syncCooperativeGestures = useCallback(
    (map?: MapInstance | null) => {
      const targetMap = map ?? mapRef.current?.getMap();
      if (!targetMap?.cooperativeGestures) return;

      if (isMobile) {
        if (!targetMap.cooperativeGestures.isEnabled()) {
          targetMap.cooperativeGestures.enable();
        }

        // 即時同步提示文字（支援地圖載入後切換語系）
        const canvasContainer = targetMap.getCanvasContainer?.();
        const mobileMsgEl = canvasContainer?.querySelector('.maplibregl-mobile-message');
        if (mobileMsgEl) {
          mobileMsgEl.textContent = mapLocale['CooperativeGesturesHandler.MobileHelpText'];
        }
        const desktopMsgEl = canvasContainer?.querySelector('.maplibregl-desktop-message');
        if (desktopMsgEl) {
          const isMac = typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac');
          desktopMsgEl.textContent = isMac
            ? mapLocale['CooperativeGesturesHandler.MacHelpText']
            : mapLocale['CooperativeGesturesHandler.WindowsHelpText'];
        }
      } else if (targetMap.cooperativeGestures.isEnabled()) {
        targetMap.cooperativeGestures.disable();
      }
    },
    [mapRef, isMobile, mapLocale]
  );

  useEffect(() => {
    if (!mapLoaded) return;
    syncCooperativeGestures();
  }, [mapLoaded, syncCooperativeGestures]);

  return {
    mapLocale,
    syncCooperativeGestures,
  };
}
