import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

const PREFIX = 'vannie.pref.';

/**
 * Small UI choices that should survive a reload (map open or closed, last calendar view).
 * Starts with the fallback, then switches to the stored value once it has loaded.
 */
export function usePref<T extends string | boolean>(key: string, fallback: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(fallback);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(PREFIX + key)
      .then((raw) => {
        if (!live || raw == null) return;
        const parsed = JSON.parse(raw) as T;
        if (typeof parsed === typeof fallback) setValue(parsed);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = (v: T) => {
    setValue(v);
    AsyncStorage.setItem(PREFIX + key, JSON.stringify(v)).catch(() => {});
  };
  return [value, set];
}
