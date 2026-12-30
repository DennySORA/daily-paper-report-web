/* A choice that is still there tomorrow: the view, a filter, a panel size, the last folder. */
import { useCallback, useState } from "react";

/** All pages opened from disk share one storage, so there each key starts with the path of its file. */
const OWNER = location.protocol === "file:" ? `${location.pathname}:` : "";

/** What stands under a key, or the fallback. For state outside a component, such as ui/fold.ts. */
export function read<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(OWNER + key);
    if (saved === null) return fallback;
    const value: unknown = JSON.parse(saved);
    // A value of another shape comes from an older version of the screen.
    if (typeof value !== typeof fallback || Array.isArray(value) !== Array.isArray(fallback)) return fallback;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the shapes match
    return value as T;
  } catch {
    return fallback;
  }
}

export function write(key: string, value: unknown): void {
  localStorage.setItem(OWNER + key, JSON.stringify(value));
}

/** useState that survives a reload. Give each choice its own key, such as "library.view". */
export function useRemembered<T>(key: string, fallback: T): [T, (next: T) => void] {
  const [value, setValue] = useState(() => read(key, fallback));
  const remember = useCallback(
    (next: T) => {
      setValue(next);
      write(key, next);
    },
    [key],
  );
  return [value, remember];
}
