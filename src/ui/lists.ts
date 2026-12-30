/* What a list remembers: which items are picked, which one the details beside it show, and how much is rendered. */
import {
  type KeyboardEvent as Press,
  type PointerEvent as Move,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

/**
 * One item, a range with Shift, all or none. Pass the ids in the order on screen, memoized. Opening details never changes
 * it, and `active` is false while something lies over the list and has Escape for itself.
 */
export function useSelection(ids: readonly string[], active = true) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const anchorRef = useRef<string | null>(null);

  /** Toggles one item. With `range` it adds everything between the last picked item and this one. */
  const pick = useCallback(
    (id: string, range: boolean) => {
      const to = ids.indexOf(id);
      const from = range && anchorRef.current !== null ? ids.indexOf(anchorRef.current) : -1;
      anchorRef.current = id;
      setPicked((now) => {
        if (from !== -1) return new Set([...now, ...ids.slice(Math.min(from, to), Math.max(from, to) + 1)]);
        const next = new Set(now);
        if (!next.delete(id)) next.add(id);
        return next;
      });
    },
    [ids],
  );
  const pickAll = () => {
    setPicked(new Set(ids));
  };
  const clear = useCallback(() => {
    anchorRef.current = null;
    setPicked(new Set());
  }, []);

  useEffect(() => {
    if (!active) return;
    // An open menu or dialog handles its own Escape first and prevents the default.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) clear();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [clear, active]);

  return { picked, chosen: ids.filter((id) => picked.has(id)), pick, pickAll, clear };
}

/**
 * The one item whose details stand beside the list. It stays while the list changes around it, and the first item takes
 * over when it is gone. Give `setCurrent` to TileGrid or DataTable as `onInspect`.
 */
export function useCurrent(ids: readonly string[], place = ""): [string | null, (id: string) => void] {
  const [last, setLast] = useState<string | null>(null);
  const [previous, setPrevious] = useState(place);
  const current = previous === place && last !== null && ids.includes(last) ? last : (ids[0] ?? null);
  // A newer item may arrive above it, so what the owner reads is held, not worked out again.
  if (previous !== place) setPrevious(place);
  if (current !== last) setLast(current);
  return [current, setLast];
}

const REST = 140; // milliseconds. A pointer on its way to the details crosses other items without changing them.
const ARROWS: Record<string, readonly [x: number, y: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const recordOf = (target: EventTarget): string | undefined =>
  target instanceof Element ? target.closest<HTMLElement>("[data-record]")?.dataset["record"] : undefined;

/** The nearest opener in one direction, across the groups of a grid. */
function neighbor(list: HTMLElement, from: Element, [x, y]: readonly [number, number]): HTMLElement | undefined {
  const box = from.getBoundingClientRect();
  let [found, least]: [HTMLElement | undefined, number] = [undefined, Infinity];
  for (const other of list.querySelectorAll<HTMLElement>("[data-item]")) {
    const { left, right, top, bottom } = other.getBoundingClientRect();
    const [dx, dy] = [(left + right - box.left - box.right) / 2, (top + bottom - box.top - box.bottom) / 2];
    // Left and right stay in the row, up and down leave it.
    const ahead = x === 0 ? dy * y > box.height / 2 : dx * x > 1 && Math.abs(dy) < box.height / 2;
    const far = x === 0 ? Math.abs(dy) * 4 + Math.abs(dx) : Math.abs(dx);
    if (ahead && far < least) [found, least] = [other, far];
  }
  return found;
}

/** The handlers of a list with details beside it. TileGrid and DataTable use them, so a page only passes `onInspect`. */
export function useInspection(onInspect: ((id: string) => void) | undefined) {
  const inspectRef = useRef(onInspect);
  const waitRef = useRef<{ id: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  useEffect(() => {
    inspectRef.current = onInspect;
  });
  const drop = useCallback(() => {
    if (waitRef.current) clearTimeout(waitRef.current.timer);
    waitRef.current = null;
  }, []);
  useEffect(() => drop, [drop]);
  const watches = onInspect !== undefined;
  return useMemo(
    () => ({
      onKeyDown: (event: Press<HTMLElement>) => {
        const way = ARROWS[event.key];
        const from = event.target instanceof Element ? event.target.closest("[data-item]") : null;
        if (!way || !from || event.metaKey || event.ctrlKey || event.altKey) return;
        const next = neighbor(event.currentTarget, from, way);
        if (!next) return;
        event.preventDefault();
        next.focus({ preventScroll: true });
        next.scrollIntoView({ block: "nearest", behavior: "smooth" });
      },
      ...(watches && {
        onPointerMove: (event: Move) => {
          const id = event.buttons === 0 ? recordOf(event.target) : undefined;
          if (id === waitRef.current?.id) return;
          drop();
          if (id === undefined) return;
          const show = () => inspectRef.current?.(id);
          waitRef.current = { id, timer: setTimeout(show, REST) };
        },
        onPointerLeave: drop,
        onFocus: ({ target }: { target: EventTarget }) => {
          const id = recordOf(target);
          // A click focuses as well, and what was clicked is meant at once.
          if (id === undefined) return;
          drop();
          inspectRef.current?.(id);
        },
      }),
    }),
    [watches, drop],
  );
}

/**
 * How many rows of a very long list to render. Give `end` to TileGrid or DataTable: when the end comes near, more follow.
 * A new `place`, such as another filter, starts again from the first rows.
 */
export function useGrowing(total: number, place: string, step = 120) {
  const [grown, setGrown] = useState({ place, count: step });
  const count = grown.place === place ? grown.count : step;
  const end = useCallback(
    (mark: HTMLElement | null) => {
      if (!mark || count >= total) return;
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry?.isIntersecting === true) setGrown({ place, count: count + step });
        },
        { rootMargin: "600px" },
      );
      observer.observe(mark);
      return () => {
        observer.disconnect();
      };
    },
    [count, total, place, step],
  );
  return { count, end };
}
