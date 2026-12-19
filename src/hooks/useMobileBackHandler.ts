'use client';

import { useEffect, useId, useRef } from 'react';

interface BackEntry {
  id: string;
  onBack: () => void;
  closingManually: boolean;
  backTimer: ReturnType<typeof setTimeout> | null;
}

const backStack: BackEntry[] = [];
const handledMobileBackEvents = new WeakSet<PopStateEvent>();
let pendingManualPopCount = 0;
let popstateListenerAttached = false;

/**
 * 判斷指定的 popstate 事件是否屬於行動版覆蓋層（由 useMobileBackHandler 管理）。
 * 無論監聽器註冊先後順序，皆可安全避免頁面層級的返回守衛誤觸發。
 */
export function isMobileBackPopState(event: PopStateEvent): boolean {
  if (handledMobileBackEvents.has(event)) return true;
  if (pendingManualPopCount > 0) {
    pendingManualPopCount -= 1;
    handledMobileBackEvents.add(event);
    return true;
  }
  if (backStack.length > 0) {
    handledMobileBackEvents.add(event);
    return true;
  }
  return false;
}

function handlePopState(event: PopStateEvent) {
  const alreadyMarked = handledMobileBackEvents.has(event);
  const entry = backStack.pop();
  if (entry) {
    handledMobileBackEvents.add(event);
    const shouldClose = !entry.closingManually;
    if (entry.closingManually && !alreadyMarked && pendingManualPopCount > 0) {
      pendingManualPopCount -= 1;
    }
    entry.closingManually = true;
    if (entry.backTimer) clearTimeout(entry.backTimer);
    entry.backTimer = null;
    if (shouldClose) entry.onBack();
  }

  if (backStack.length === 0 && popstateListenerAttached) {
    window.removeEventListener('popstate', handlePopState);
    popstateListenerAttached = false;
  }
}

function attachPopstateListener() {
  if (popstateListenerAttached) return;
  window.addEventListener('popstate', handlePopState);
  popstateListenerAttached = true;
}

export function useMobileBackHandler(
  active: boolean,
  onBack: () => void,
  maxWidth = 1100,
) {
  const id = useId();
  const onBackRef = useRef(onBack);

  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);

  useEffect(() => {
    if (!active || window.innerWidth > maxWidth) return;

    let entry = backStack.find((item) => item.id === id);
    if (entry) {
      if (entry.backTimer) clearTimeout(entry.backTimer);
      entry.backTimer = null;
      entry.closingManually = false;
      entry.onBack = () => onBackRef.current();
    } else {
      const currentState = window.history.state;
      const state = currentState && typeof currentState === 'object'
        ? { ...currentState, __mobileBackOverlayId: id }
        : { __mobileBackOverlayId: id };
      window.history.pushState(state, '');
      entry = {
        id,
        onBack: () => onBackRef.current(),
        closingManually: false,
        backTimer: null,
      };
      backStack.push(entry);
    }
    attachPopstateListener();

    return () => {
      if (!entry || entry.closingManually) return;
      entry.closingManually = true;
      entry.backTimer = setTimeout(() => {
        entry!.backTimer = null;
        if (backStack[backStack.length - 1] === entry) {
          pendingManualPopCount += 1;
          window.history.back();
        } else {
          const index = backStack.indexOf(entry!);
          if (index !== -1) backStack.splice(index, 1);
        }
      }, 0);
    };
  }, [active, id, maxWidth]);
}
