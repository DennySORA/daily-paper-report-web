/* One small store for state that several parts of a page share. The backend's data fits in here as well as sample data. */
import { useSyncExternalStore } from "react";

export interface Store<T extends object> {
  get: () => T;
  /** Changes some fields, or computes the change from the present state. */
  set: (change: Partial<T> | ((now: T) => Partial<T>)) => void;
  listen: (listener: () => void) => () => void;
}

/** `wake` runs while anything shows the store, such as a timer or a socket, and returns how to stop it. */
export function createStore<T extends object>(initial: T, wake?: (store: Store<T>) => () => void): Store<T> {
  let state = initial;
  let sleep: (() => void) | undefined;
  const listeners = new Set<() => void>();
  const store: Store<T> = {
    get: () => state,
    set: (change) => {
      state = { ...state, ...(typeof change === "function" ? change(state) : change) };
      for (const listener of listeners) listener();
    },
    listen: (listener) => {
      listeners.add(listener);
      if (listeners.size === 1) sleep = wake?.(store);
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        sleep?.();
        sleep = undefined;
      };
    },
  };
  return store;
}

/** Pass a function that picks one stable part, such as (state) => state.jobs. A list made on the spot renders forever. */
export const useStore = <T extends object, S>(store: Store<T>, pick: (state: T) => S): S =>
  useSyncExternalStore(store.listen, () => pick(store.get()));

const clocks = new Map<number, Store<{ now: number }>>();
function clockOf(every: number): Store<{ now: number }> {
  let clock = clocks.get(every);
  if (!clock) {
    clock = createStore({ now: Date.now() }, ({ set }) => {
      const timer = setInterval(() => {
        set({ now: Date.now() });
      }, every);
      return () => {
        clearInterval(timer);
      };
    });
    clocks.set(every, clock);
  }
  return clock;
}
/** The time in milliseconds, new every second or as often as you say. Everything that asks for the same pace moves together. */
export const useNow = (every = 1000): number => useStore(clockOf(every), (clock) => clock.now);
