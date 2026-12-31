"use client";

import { useCallback, useState, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const cache = new Map<string, { stored: string | null; value: unknown }>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function read<T>(key: string, parse: (stored: string | null) => T): T | null {
  let stored: string | null;
  try {
    stored = window.localStorage.getItem(key);
  } catch {
    return null;
  }
  const hit = cache.get(key);
  if (hit && hit.stored === stored) return hit.value as T;
  const value = parse(stored);
  cache.set(key, { stored, value });
  return value;
}

/**
 * A value kept in this browser. `value` is undefined until the page has loaded.
 * `update` returning null from `change` removes it. `parse` must be a stable function.
 */
export function useStored<T>(key: string, parse: (stored: string | null) => T) {
  const value = useSyncExternalStore(subscribe, () => read(key, parse), () => undefined);
  const [saveError, setSaveError] = useState("");

  const update = useCallback((change: (current: T | null) => T | null): boolean => {
    try {
      const next = change(read(key, parse));
      if (next === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      setSaveError("Could not save. Browser storage may be full or blocked.");
      return false;
    }
    setSaveError("");
    listeners.forEach((listener) => listener());
    return true;
  }, [key, parse]);

  return { value, saveError, update };
}
