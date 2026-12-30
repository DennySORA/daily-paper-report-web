/*
 * What came since the owner was last at a place. In a long list old and new look alike, so what is new carries a mark,
 * the menu says how many there are, and both are gone the next time. A product that the owner opens on two computers
 * keeps the moment in its backend instead.
 */
import { useCallback, useEffect } from "react";
import { read, write } from "./remember";
import { createStore, useStore } from "./store";

const KEY = "news";
/** The first start on this computer. Whoever comes for the first time finds nothing new. */
const FIRST = `${KEY}.first`;
const first = read<number>(FIRST, 0) || Date.now();
write(FIRST, first);

/** When the owner left each place the last time. */
const left = createStore<{ at: Readonly<Record<string, number>> }>({ at: read(KEY, {}) });
const leaving = new Map<string, ReturnType<typeof setTimeout>>();
function leave(place: string): void {
  left.set(({ at }) => ({ at: { ...at, [place]: Date.now() } }));
  write(KEY, left.get().at);
}

/** Tells whether something came after the last visit, for example for the number in the menu. */
export function useNews(place: string): (moment: number) => boolean {
  const since = useStore(left, ({ at }) => at[place] ?? first);
  return useCallback((moment: number) => moment > since, [since]);
}

/** The same for the page of that place. What it marks stays marked until the owner leaves. */
export function useVisit(place: string): (moment: number) => boolean {
  useEffect(() => {
    clearTimeout(leaving.get(place));
    const go = () => {
      leave(place);
    };
    window.addEventListener("pagehide", go);
    return () => {
      window.removeEventListener("pagehide", go);
      // Development mounts each page twice, and that is no visit.
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-timeout -- it has to outlive the page
      leaving.set(place, setTimeout(go, 0));
    };
  }, [place]);
  return useNews(place);
}
