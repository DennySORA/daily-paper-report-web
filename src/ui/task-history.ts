/* A write and the check for another tab running the same job share one IndexedDB transaction. */
import { isArchived, mirrorCollection } from "./organize";
import { createStore, useStore } from "./store";

export const TASK_SCOPE = "aurora.tasks";
export interface Receipt {
  id: string;
  key: string;
  title: string;
  total: number;
  done: number;
  unit: string;
  seconds: number;
  at: number;
  started: number;
  restored?: number;
  state: "running" | "completed" | "cancelled" | "failed";
  runner?: string;
  detail?: string;
  left?: number;
  checkpoint?: unknown;
  error?: string;
  file?: File;
}

const history = createStore<{ rows: readonly Receipt[]; temporary: boolean; loaded: boolean }>({
  rows: [],
  temporary: false,
  loaded: false,
});
export const useTaskHistory = () => useStore(history, (value) => value);
export const currentTasks = () => history.get().rows;
export const useTaskRunning = (key: string) =>
  useStore(history, ({ rows }) => rows.some((job) => job.key === key && job.state === "running"));

const name = location.protocol === "file:" ? location.pathname + TASK_SCOPE : TASK_SCOPE;
const STORE = "recent";
const LIMIT = 10;
function record(value: unknown): value is Receipt {
  return (
    typeof value === "object" && value !== null && "id" in value && "key" in value && "at" in value && "state" in value
  );
}

function latest(rows: readonly Receipt[]) {
  // An archived result outlives the ten recent runs. Restoring it brings it back into view.
  const sorted = rows.toSorted((a, b) => (b.restored ?? b.at) - (a.restored ?? a.at));
  let remaining = LIMIT;
  return sorted.filter((one) => one.state === "running" || isArchived(TASK_SCOPE, one.id) || remaining-- > 0);
}

type Change = (rows: readonly Receipt[]) => Receipt | undefined;
export function updateTasks(change?: Change, restored: readonly string[] = []): Promise<Receipt | undefined> {
  return new Promise((resolve) => {
    function apply(previous: readonly Receipt[]) {
      const item = change?.(previous);
      const rows = previous
        .filter((one) => one.id !== item?.id)
        .map((one) => (restored.includes(one.id) ? { ...one, restored: Date.now() } : one));
      if (item) rows.push(item);
      return { rows: latest(rows), item };
    }
    function memory() {
      const { rows, item } = apply(currentTasks());
      history.set({ rows, temporary: true, loaded: true });
      resolve(item);
    }
    if (history.get().temporary) {
      memory();
      return;
    }
    try {
      const opening = indexedDB.open(name, 1);
      opening.onupgradeneeded = () => {
        opening.result.createObjectStore(STORE, { keyPath: "id" });
      };
      opening.onerror = memory;
      opening.onsuccess = () => {
        const db = opening.result;
        const tx = db.transaction(STORE, "readwrite");
        const store = tx.objectStore(STORE);
        const reading = store.getAll();
        tx.onabort = memory;
        reading.onsuccess = () => {
          const values: unknown[] = reading.result;
          const previous = values.filter(record);
          const { rows, item } = apply(previous);
          try {
            for (const row of rows) if (!previous.includes(row)) store.put(row);
            for (const old of previous) if (!rows.some((row) => row.id === old.id)) store.delete(old.id);
          } catch {
            tx.abort();
            return;
          }
          tx.oncomplete = () => {
            history.set({ rows, loaded: true });
            resolve(item);
          };
        };
        db.close();
      };
    } catch {
      memory();
    }
  });
}

mirrorCollection(TASK_SCOPE, (ids, from, to) => {
  if (from === "archived" && to === "active") void updateTasks(undefined, ids);
});
