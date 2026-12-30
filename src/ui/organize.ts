/* One identity for a record wherever it appears. Only presentation state lives here, never the record itself. */
import { type KeyboardEvent, useMemo } from "react";
import { act } from "../pro/history";
import { notify } from "./notices";
import { read, write } from "./remember";
import { createStore, useStore } from "./store";

export interface Entry {
  scope: string;
  id: string;
  label: string;
}
type Action = "archive" | "restore" | "fold" | "unfold" | "delete";
const WORD = { archive: "已封存", restore: "已還原", fold: "已折疊", unfold: "已展開", delete: "已刪除" };
const AWAY = 1;
const SHUT = 2;
const REMOVED = 4;
const KEY = "aurora.organizer";
const keyOf = (scope: string, id: string) => `${String(scope.length)}:${scope}${id}`;
export const entryKey = ({ scope, id }: Entry) => keyOf(scope, id);

type RecordState = Entry & { flags: number };
type Saved = [string, string, string, number];
function load() {
  const values = new Map<string, RecordState>();
  for (const [scope, id, label, flags] of read<Saved[]>(KEY, [])) {
    values.set(keyOf(scope, id), { scope, id, label, flags });
  }
  return values;
}

const book = createStore({ values: load(), picked: new Map<string, Entry>(), selecting: false });
export const useBook = () => useStore(book, (state) => state);
export const useCollection = (scope: string) => {
  const { values, picked } = useBook();
  return useMemo(() => {
    const flags = (id: string) => values.get(keyOf(scope, id))?.flags ?? 0;
    return {
      visible: (id: string) => (flags(id) & (AWAY | REMOVED)) === 0,
      archived: (id: string) => (flags(id) & AWAY) !== 0,
      folded: (id: string) => (flags(id) & SHUT) !== 0,
      selected: (id: string) => picked.has(keyOf(scope, id)),
    };
  }, [scope, values, picked]);
};

export function useSelectionState(entries: readonly Entry[]) {
  const { values, picked } = useBook();
  const all = (bit: number) =>
    entries.length > 0 && entries.every((one) => ((values.get(entryKey(one))?.flags ?? 0) & bit) !== 0);
  return { away: all(AWAY), shut: all(SHUT), chosen: entries.every((one) => picked.has(entryKey(one))) };
}

export function selectItems(selecting: boolean) {
  book.set({ selecting, picked: new Map() });
}

export function toggleItem(entry: Entry) {
  const picked = new Map(book.get().picked);
  if (!picked.delete(entryKey(entry))) picked.set(entryKey(entry), entry);
  book.set({ picked, selecting: true });
}

// A backend can mirror placement changes in its own store. Restoring from the shelf and undo use this same path.
type Placement = "active" | "archived" | "deleted";
const place = (flags: number): Placement =>
  (flags & REMOVED) !== 0 ? "deleted" : (flags & AWAY) !== 0 ? "archived" : "active";
const mirrors = new Map<string, (ids: string[], from: Placement, to: Placement) => void>();
/** Collections whose view shows what was put away in a place of its own. The shelf in the bar leaves them out. */
const placed = new Set<string>();
export function mirrorCollection(
  scope: string,
  change: (ids: string[], from: Placement, to: Placement) => void,
  { shelf = true } = {},
) {
  mirrors.set(scope, change);
  if (!shelf) placed.add(scope);
}

interface Change {
  entry: Entry;
  before: number;
  after: number;
}
function save(values: Map<string, RecordState>, changes: Change[]) {
  if (changes.length === 0) return false;
  const groups = new Map<string, { ids: string[]; run: (ids: string[]) => void }>();
  for (const { entry, before, after } of changes) {
    const { scope, id, label } = entry;
    const key = entryKey(entry);
    if (after === 0) values.delete(key);
    else {
      if ((after & AWAY) !== 0 && (before & AWAY) === 0) values.delete(key);
      values.set(key, { scope, id, label, flags: after });
    }
    const mirror = mirrors.get(scope);
    const from = place(before);
    const to = place(after);
    if (!mirror || from === to) continue;
    const batch = keyOf(scope, from + to);
    const group = groups.get(batch) ?? {
      ids: [],
      run: (ids: string[]) => {
        mirror(ids, from, to);
      },
    };
    group.ids.push(id);
    groups.set(batch, group);
  }
  try {
    // A whole selection, including a virtual table, is one atomic storage write.
    write(
      KEY,
      Array.from(values.values(), ({ scope, id, label, flags }) => [scope, id, label, flags]),
    );
  } catch {
    notify({ tone: "danger", title: "無法儲存整理結果", body: "瀏覽器空間不足或已停用儲存。原來的項目都還在。" });
    return false;
  }
  for (const { ids, run } of groups.values()) run(ids);
  book.set({ values, picked: new Map(), selecting: false });
  return true;
}

/** Keep the initial archive of a sample collection exactly once, including after the last restore. */
export function seedArchive(entries: readonly Entry[]) {
  const first = entries[0];
  if (!first) return;
  const key = KEY + ".seed." + first.scope;
  if (read<boolean>(key, false)) return;
  const values = load();
  const changes = entries
    .filter((entry) => !values.has(entryKey(entry)))
    .map((entry) => ({ entry, before: 0, after: AWAY }));
  if (changes.length === 0 || save(values, changes)) write(key, true);
}

function nextFlags(flags: number, action: Action) {
  if ((flags & REMOVED) !== 0) return flags;
  switch (action) {
    case "fold":
      return flags | SHUT;
    case "unfold":
      return flags & ~SHUT;
    case "archive":
      return flags | AWAY;
    case "restore":
      return flags & ~AWAY;
    case "delete":
      return REMOVED;
  }
}

export function organize(entries: readonly Entry[], action: Action) {
  const values = load();
  const changes: Change[] = [];
  for (const entry of new Map(entries.map((one) => [entryKey(one), one])).values()) {
    const before = values.get(entryKey(entry))?.flags ?? 0;
    const after = nextFlags(before, action);
    if (before !== after) changes.push({ entry, before, after });
  }
  if (!save(values, changes)) return;
  const undo = () => {
    const current = load();
    // A later edit to the same item wins. Never roll the whole list back.
    const reverse: Change[] = [];
    for (const { entry, before, after } of changes) {
      const now = current.get(entryKey(entry))?.flags ?? 0;
      const mask = before ^ after;
      if ((now & mask) === (after & mask) && (now & REMOVED) === (after & REMOVED))
        reverse.push({ entry, before: now, after: now ^ mask });
    }
    save(current, reverse);
  };
  const title =
    WORD[action] + " " + (changes.length === 1 ? (changes[0]?.entry.label ?? "") : String(changes.length) + " 筆");
  act(
    title,
    () => {
      save(load(), changes);
    },
    undo,
    { applied: true },
  );
}

export function itemShortcut(event: KeyboardEvent, entry: Entry) {
  if (
    event.defaultPrevented ||
    event.nativeEvent.isComposing ||
    event.key.toLowerCase() !== "e" ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    !(event.target instanceof Element) ||
    !event.currentTarget.contains(event.target) ||
    event.target.closest("input:not([type=checkbox]), textarea, select, [contenteditable], [role=menu]")
  )
    return;
  event.preventDefault();
  event.stopPropagation();
  if (!event.repeat) archiveSelection(entry);
}

export function archiveSelection(entry: Entry) {
  const { picked, values } = book.get();
  const target = picked.size > 0 ? [...picked.values()] : [entry];
  const restore = target.every((one) => ((values.get(entryKey(one))?.flags ?? 0) & AWAY) !== 0);
  organize(target, restore ? "restore" : "archive");
}

export const archivedEntries = (values: ReadonlyMap<string, RecordState>) =>
  [...values.values()].filter((one) => (one.flags & AWAY) !== 0 && !placed.has(one.scope)).reverse();
window.addEventListener("storage", (event) => {
  if (event.key === null || event.key.endsWith(KEY)) book.set({ values: load(), picked: new Map(), selecting: false });
});

export function isVisible(scope: string, id: string) {
  return ((book.get().values.get(keyOf(scope, id))?.flags ?? 0) & (AWAY | REMOVED)) === 0;
}

export function isArchived(scope: string, id: string) {
  return ((book.get().values.get(keyOf(scope, id))?.flags ?? 0) & AWAY) !== 0;
}
