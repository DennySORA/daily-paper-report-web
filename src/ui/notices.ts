/* One small store for notices. Any module calls notify(), and the shell shows them at the top right. */
import { useSyncExternalStore } from "react";

export interface Notice {
  id: number;
  tone: "success" | "info" | "warning" | "danger";
  title: string;
  body?: string;
  /**
   * One answer. A deletion acts at once and offers 復原 here instead of asking first. `once` is for an answer that counts
   * one time, such as 復原. The others, such as 看紀錄, can be given again from the bell.
   */
  action?: { label: string; once?: boolean; run: () => void };
}
interface State {
  shown: readonly Notice[];
  history: readonly Notice[];
}

let state: State = { shown: [], history: [] };
let nextId = 1;
const listeners = new Set<() => void>();

function set(next: State) {
  state = next;
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Newest first, at most four on screen. The history keeps the last fifty. Returns the id for `spend`. */
export function notify(notice: Omit<Notice, "id">): number {
  const added = { ...notice, id: nextId++ };
  set({ shown: [added, ...state.shown].slice(0, 4), history: [added, ...state.history].slice(0, 50) });
  return added.id;
}
/** Takes the answer away once it can do nothing more. The words stay in the bell. */
export function spend(id: number) {
  const plain = (notice: Notice): Notice => {
    if (notice.id !== id) return notice;
    const { tone, title, body } = notice;
    return { id, tone, title, ...(body !== undefined && { body }) };
  };
  set({ shown: state.shown.map(plain), history: state.history.map(plain) });
}
/** The owner gives the answer, on the card or in the bell. */
export function answer({ id, action }: Notice) {
  dismiss(id);
  if (action?.once === true) spend(id);
  action?.run();
}
export function dismiss(id: number) {
  set({ ...state, shown: state.shown.filter((notice) => notice.id !== id) });
}
/** Takes the cards away and keeps the history, for example while the list is open. */
export function hideNotices() {
  set({ ...state, shown: [] });
}
export function clearNotices() {
  set({ shown: [], history: [] });
}
export const useNotices = () => useSyncExternalStore(subscribe, () => state);
