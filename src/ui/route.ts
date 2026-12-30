/* The address bar as the only owner of place and tab, so reload, back and a bookmark all work. No router package. */
import { useCallback, useEffect, useSyncExternalStore } from "react";

/** Static hosting needs every deep link to open the root HTML. */
export const here = (): URL => new URL(location.hash.startsWith("#/") ? location.hash.slice(1) : "/", "http://app");

const listeners = new Set<() => void>();
const announce = () => {
  for (const listener of listeners) listener();
};
function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("popstate", announce);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("popstate", announce);
  };
}

/** Goes to a path. `replace` leaves no step for the back button, which suits a tab or a filter. */
export function navigate(to: string, { replace = false } = {}): void {
  const { pathname, search } = here();
  const from = pathname + search;
  if (to === from) return;
  const shown = `#${to}`;
  // A step remembers where it came from, so that closing something is the same as going back.
  if (replace) history.replaceState(history.state, "", shown);
  else history.pushState({ from }, "", shown);
  announce();
}
/** Change a set of filters and selection in a single history entry. */
export function updateQuery(values: Record<string, string | null>) {
  const url = here();
  for (const [key, value] of Object.entries(values)) {
    if (value == null || value === "") url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  navigate(url.pathname + url.search, { replace: true });
}
const cameFrom = (to: string): boolean => {
  const step: unknown = history.state;
  return typeof step === "object" && step !== null && "from" in step && step.from === to;
};

export const usePath = (): string => useSyncExternalStore(subscribe, () => here().pathname);

/**
 * One value in the query, such as ?open=a12, or null. Opening adds a step for the back button, another value replaces it,
 * and closing takes the step back.
 */
export function useParam(name: string): [string | null, (next: string | null) => void] {
  const value = useSyncExternalStore(subscribe, () => here().searchParams.get(name));
  const change = useCallback(
    (next: string | null) => {
      const url = here();
      const opens = next !== null && !url.searchParams.has(name);
      if (next === null) url.searchParams.delete(name);
      else url.searchParams.set(name, next);
      const to = url.pathname + url.search;
      if (next === null && cameFrom(to)) history.back();
      else navigate(to, { replace: !opens });
    },
    [name],
  );
  return [value, change];
}

/** One choice in the query, such as ?tab=done. An unknown value reads as the first option, which stays out of the address. */
export function useChoice<T extends string>(name: string, options: readonly [T, ...T[]]): [T, (next: T) => void] {
  const raw = useSyncExternalStore(subscribe, () => here().searchParams.get(name));
  const value = options.find((option) => option === raw) ?? options[0];
  const choose = (next: T) => {
    const url = here();
    if (next === options[0]) url.searchParams.delete(name);
    else url.searchParams.set(name, next);
    navigate(url.pathname + url.search, { replace: true });
  };
  return [value, choose];
}

/** The index of the place that holds this path. The longest address wins, so "/" never hides the others. */
export function placeAt(places: readonly { href: string }[], path: string): number {
  let best = -1;
  places.forEach(({ href }, index) => {
    const inside = path === href || path.startsWith(href.endsWith("/") ? href : `${href}/`);
    if (inside && href.length > (places[best]?.href.length ?? 0)) best = index;
  });
  return best;
}

const FIELD = "input:not([type=radio], [type=checkbox]), textarea, [contenteditable], [role=dialog]";
/** 1 to 9 open the places, unless the key belongs to a field or a dialog, or the view used it. */
export function usePlaceKeys(places: readonly { href: string }[]): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || !/^[1-9]$/.test(event.key))
        return;
      if (event.target instanceof Element && event.target.closest(FIELD)) return;
      const place = places[Number(event.key) - 1];
      if (place?.href.startsWith("./") === true) location.assign(place.href);
      else if (place) navigate(place.href);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [places]);
}

/** The href that a link shows, so a modified click opens the right page in a new tab. */
export const address = (href: string): string => `#${href}`;
