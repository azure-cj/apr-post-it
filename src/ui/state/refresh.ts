import { useEffect, useRef, useSyncExternalStore } from 'react';

/**
 * The title bar's Refresh: the screen on show registers how it reads its rows
 * again (and whether it is reading), and the title bar calls that. A screen
 * that registers nothing is simply shown again (the shell re-mounts it).
 */
interface Registered {
  readonly refresh: () => void;
  readonly busy: boolean;
}

let current: Registered | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** What the title bar's Refresh does now, if a screen said so. */
export function useScreenRefresh(): Registered | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}

/** A screen's way to read its rows again, for the title bar's Refresh, while it is on show. */
export function useRegisterRefresh(refresh: (() => void) | undefined, busy = false): void {
  const fn = useRef(refresh);
  fn.current = refresh;
  const has = refresh !== undefined;
  useEffect(() => {
    if (!has) return undefined;
    const entry: Registered = { refresh: () => fn.current?.(), busy };
    current = entry;
    emit();
    return () => {
      if (current === entry) {
        current = null;
        emit();
      }
    };
  }, [has, busy]);
}
