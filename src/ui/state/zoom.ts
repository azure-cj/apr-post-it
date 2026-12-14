import { useCallback, useEffect, useState } from 'react';

/**
 * The app's own zoom, on top of Windows' text size: 80% to 150% in steps of
 * 10%. Applied to the whole page with CSS zoom (WebView2 is Chromium), kept on
 * this computer, and changed from the title bar, Ctrl and + / - / 0, or Ctrl
 * and the mouse wheel.
 */
export const ZOOM_LEVELS = [0.8, 0.9, 1, 1.1, 1.2, 1.25, 1.3, 1.4, 1.5] as const;
export const ZOOM_DEFAULT = 1;
const KEY = 'postit.zoom';

function stored(): number {
  try {
    const v = Number(window.localStorage.getItem(KEY));
    return ZOOM_LEVELS.includes(v as (typeof ZOOM_LEVELS)[number]) ? v : ZOOM_DEFAULT;
  } catch {
    return ZOOM_DEFAULT;
  }
}

/** The next level up or down from `level`. */
export function stepZoom(level: number, direction: 1 | -1): number {
  const i = ZOOM_LEVELS.findIndex((z) => z >= level - 1e-6);
  const at = i === -1 ? ZOOM_LEVELS.length - 1 : i;
  const exact = Math.abs(ZOOM_LEVELS[at]! - level) < 1e-6;
  const next = direction === 1 ? (exact ? at + 1 : at) : at - 1;
  return ZOOM_LEVELS[Math.max(0, Math.min(ZOOM_LEVELS.length - 1, next))]!;
}

export interface Zoom {
  readonly level: number;
  readonly zoomIn: () => void;
  readonly zoomOut: () => void;
  readonly reset: () => void;
  readonly canIn: boolean;
  readonly canOut: boolean;
}

export function useZoom(enabled = true): Zoom {
  const [level, setLevel] = useState(stored);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('zoom', enabled && level !== 1 ? String(level) : '');
    // Heights measured from the window (100vh) divide by this, so a zoomed page still fits it.
    root.style.setProperty('--zoom', String(enabled ? level : 1));
    try {
      window.localStorage.setItem(KEY, String(level));
    } catch {
      /* private window or blocked storage: the level just isn't remembered */
    }
  }, [level, enabled]);

  const zoomIn = useCallback(() => setLevel((l) => stepZoom(l, 1)), []);
  const zoomOut = useCallback(() => setLevel((l) => stepZoom(l, -1)), []);
  const reset = useCallback(() => setLevel(ZOOM_DEFAULT), []);

  useEffect(() => {
    if (!enabled) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey) return;
      if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        zoomIn();
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        zoomOut();
      } else if (e.key === '0') {
        e.preventDefault();
        reset();
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      if (e.deltaY < 0) zoomIn();
      else if (e.deltaY > 0) zoomOut();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', onWheel);
    };
  }, [enabled, zoomIn, zoomOut, reset]);

  return {
    level,
    zoomIn,
    zoomOut,
    reset,
    canIn: level < ZOOM_LEVELS[ZOOM_LEVELS.length - 1]! - 1e-6,
    canOut: level > ZOOM_LEVELS[0]! + 1e-6,
  };
}
