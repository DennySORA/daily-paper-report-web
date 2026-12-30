import { act } from "../pro/history";
import { notify } from "../ui/notices";
import { read, write } from "../ui/remember";
import { createStore, useStore } from "../ui/store";

const BOOKS = { saved: "收藏", compare: "比較", read: "已讀" };
type Shelf = keyof typeof BOOKS;
const key = (shelf: Shelf) => "paper.reader." + shelf;
const get = (shelf: Shelf) => read<string[]>(key(shelf), []).filter((item) => typeof item === "string");
const current = () => ({ saved: get("saved"), compare: get("compare"), read: get("read") });
const store = createStore(current(), ({ set }) => {
  const update = () => {
    set(current());
  };
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener("storage", update);
  };
});
export const useShelves = () => useStore(store, (s) => s);
export type Shelves = ReturnType<typeof current>;

function save(shelf: Shelf, values: string[]) {
  try {
    write(key(shelf), values);
    store.set({ [shelf]: values });
    return true;
  } catch {
    notify({
      tone: "danger",
      title: "瀏覽器無法儲存，原本的內容已保留",
      action: {
        label: "重試",
        run: () => {
          save(shelf, values);
        },
      },
    });
    return false;
  }
}
function place(shelf: Shelf, id: string, index: number) {
  const values = get(shelf).filter((i) => i !== id);
  if (index >= 0) values.splice(index, 0, id);
  return save(shelf, values);
}
export function toggle(shelf: Shelf, id: string) {
  const before = get(shelf).indexOf(id);
  const after = before < 0 ? 0 : -1;
  if (!place(shelf, id, after)) return;
  act(
    shelf === "read" ? (after < 0 ? "已標示為未讀" : "已標示為已讀") : (after < 0 ? "已移出" : "已加入") + BOOKS[shelf],
    () => {
      place(shelf, id, after);
    },
    () => {
      place(shelf, id, before);
    },
    { applied: true },
  );
}
export function viewed(id: string) {
  if (!get("read").includes(id)) place("read", id, 0);
}
export function reorder(next: string[]) {
  const old = get("saved");
  if (save("saved", next))
    act(
      "已調整收藏順序",
      () => {
        save("saved", next);
      },
      () => {
        save("saved", old);
      },
      { applied: true },
    );
}
