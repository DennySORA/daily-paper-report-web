/* A run lives outside the route that starts it. Each checkpoint travels with its completed count. */
import { notify, dismiss, spend } from "./notices";
import { read, write } from "./remember";
import { createStore, useStore } from "./store";
import { type Receipt, currentTasks, updateTasks } from "./task-history";

export interface LongTask {
  /** Include the input/version in this key. Only one run per key may be active. */
  key: string;
  title: string;
  total: number;
  unit?: string;
  /** Pass signal to the operation. Report absolute counts with the matching immutable, cloneable checkpoint. */
  run: (context: {
    signal: AbortSignal;
    done: number;
    checkpoint: unknown;
    progress: (done: number, detail?: string, checkpoint?: unknown) => void;
  }) => Promise<File> | Promise<void>;
}

const definitions = new Map<string, LongTask>();
const controllers = new Map<string, AbortController>();
const failures = new Map<string, number>();
const dock = createStore({ open: false });
export const useTasksOpen = () => useStore(dock, (value) => value.open);
export function openTasks(open: boolean) {
  dock.set({ open });
}

export function downloadTask(file: File) {
  const anchor = document.createElement("a");
  const url = URL.createObjectURL(file);
  anchor.href = url;
  anchor.download = file.name;
  anchor.click();
  // Keep the object alive while the browser hands it to the download manager.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}

export const duration = (seconds: number) => `${seconds.toFixed(1)} 秒`;
const token = () => crypto.getRandomValues(new Uint32Array(3)).join("-");
const RELEASED = "aurora.tasks.released";
const released = () => read<string[]>(RELEASED, []);
const stale = (row: Receipt) =>
  row.runner === undefined || Date.now() - row.at > 4000 || released().includes(row.runner);
const match = (row: Receipt) => definitions.get(row.key)?.total === row.total;

/** Register on app startup so that reload and failed jobs can resume without reopening the original route. */
export function defineTask(task: LongTask) {
  if (!Number.isSafeInteger(task.total) || task.total < 1) throw new RangeError("工作總數必須是正整數");
  definitions.set(task.key, task);
  return task;
}

export function startTask(task: LongTask) {
  void claim(defineTask(task));
}
export function canRetry(row: Receipt) {
  return row.state === "failed" && match(row);
}
export function retryTask(row: Receipt) {
  const task = definitions.get(row.key);
  if (task && canRetry(row)) void claim(task, row);
}

const channel = typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel("aurora.tasks");
function changed() {
  channel?.postMessage("refresh");
}

// Only take over a lease if its owner disappeared. A pagehide releases it immediately on a normal close.
async function claim(task: LongTask, resume?: Receipt) {
  const { key, title, total, unit = "筆" } = task;
  const runner = token();
  const row = await updateTasks((rows) => {
    const active = rows.find((one) => one.key === key && one.state === "running");
    if (active && (active.id !== resume?.id || !stale(active))) return;
    const prior = rows.find((one) => one.id === resume?.id);
    if (resume && (prior?.state !== resume.state || prior.total !== total || prior.at !== resume.at)) return;
    return {
      id: prior?.id ?? token(),
      key,
      title,
      total,
      unit,
      runner,
      state: "running",
      at: Date.now(),
      started: Date.now(),
      done: prior?.done ?? 0,
      seconds: prior?.seconds ?? 0,
      checkpoint: prior?.checkpoint,
    };
  });
  if (!row) {
    if (!resume) openTasks(true);
    return;
  }
  const failure = failures.get(row.id);
  if (failure !== undefined) {
    dismiss(failure);
    spend(failure);
    failures.delete(row.id);
  }
  changed();
  void run(task, row, runner);
}

export function cancelTask(row: Receipt) {
  const local = row.runner !== undefined ? controllers.get(row.runner) : undefined;
  if (local) {
    local.abort();
    return;
  }
  // Another tab is sampling. Invalidate its lease before telling it to stop.
  void updateTasks((rows) => {
    const current = rows.find((one) => one.id === row.id && one.state === "running");
    return current && closed(current, "cancelled");
  }).then(changed);
}

function closed(row: Receipt, state: Receipt["state"]): Receipt {
  const { id, key, title, unit, total, done, seconds, started } = row;
  return { id, key, title, unit, total, done, seconds, started, at: Date.now(), state };
}

async function run(task: LongTask, initial: Receipt, runner: string) {
  const controller = new AbortController();
  const { signal } = controller;
  controllers.set(runner, controller);
  const started = performance.now();
  const elapsed = () => initial.seconds + (performance.now() - started) / 1000;
  let current = initial;
  let lastWrite = started;
  let paused = false;
  let finished = false;
  const save = (next: Receipt) => updateTasks((rows) => (rows.some((row) => row.runner === runner) ? next : undefined));
  function persist() {
    lastWrite = performance.now();
    void save({ ...current, seconds: elapsed(), at: Date.now() }).then((saved) => {
      if (!saved && !finished) controller.abort();
    });
  }
  function progress(count: number, detail = "", checkpoint?: unknown) {
    if (finished || !Number.isSafeInteger(count) || count < current.done || count > initial.total) return;
    const added = count - initial.done;
    const seconds = elapsed();
    current = {
      ...current,
      done: count,
      seconds,
      detail,
      checkpoint,
      ...(added > 0 && { left: Math.ceil(((initial.total - count) * (seconds - initial.seconds)) / added) }),
    };
    if (performance.now() - lastWrite >= 200) persist();
  }
  const show = setTimeout(() => {
    persist();
    openTasks(true);
  }, 1000);
  const pulse = setInterval(() => {
    if (performance.now() - lastWrite > 750) persist();
  }, 1000);
  function leave() {
    // Closing a tab may cut short its asynchronous IndexedDB write. Release the previous checkpoint too.
    try {
      write(RELEASED, [runner, ...released().slice(0, 31)]);
    } catch {
      // A tab without local storage will be reclaimed by lease expiry.
    }
    paused = true;
    controller.abort();
  }
  window.addEventListener("pagehide", leave);
  async function finish(state: Receipt["state"], file?: File, error?: string) {
    if (finished) return;
    finished = true;
    clearTimeout(show);
    clearInterval(pulse);
    window.removeEventListener("pagehide", leave);
    controllers.delete(runner);
    const result = closed({ ...current, seconds: elapsed() }, state);
    if (state === "completed") {
      result.done = result.total;
      if (file) result.file = file;
    } else if (state !== "cancelled") {
      result.checkpoint = current.checkpoint;
      if (state === "failed") result.error = error === undefined || error.length === 0 ? "工作無法完成" : error;
    }
    if (!(await save(result))) return;
    changed();
    const time = duration(result.seconds);
    const { title, total, unit } = result;
    if (state === "completed") {
      notify({
        tone: "success",
        title: title + "完成",
        body: `${total.toLocaleString("zh-TW")} ${unit}，共 ${time}`,
        action: file
          ? {
              label: "下載",
              run: () => {
                downloadTask(file);
              },
            }
          : {
              label: "查看紀錄",
              run: () => {
                openTasks(true);
              },
            },
      });
    } else if (state === "cancelled") {
      notify({ tone: "info", title: "已取消" + title, body: `已處理 ${String(result.done)} ${unit}，共 ${time}` });
    } else if (state === "failed") {
      failures.set(
        result.id,
        notify({
          tone: "danger",
          title: title + "失敗",
          body: result.error ?? "工作無法完成",
          action: {
            label: "繼續",
            once: true,
            run: () => {
              retryTask(result);
            },
          },
        }),
      );
    }
  }
  signal.addEventListener(
    "abort",
    () => {
      void finish(paused ? "running" : "cancelled");
    },
    { once: true },
  );
  try {
    const file = await task.run({ signal, progress, done: initial.done, checkpoint: initial.checkpoint });
    await finish("completed", file ?? undefined);
  } catch (cause) {
    await finish("failed", undefined, cause instanceof Error ? cause.message : String(cause));
  }
}

export function watchTasks() {
  async function refresh() {
    await updateTasks();
    const rows = currentTasks();
    for (const [runner, controller] of controllers) {
      if (!rows.some((one) => one.runner === runner)) controller.abort();
    }
    for (const row of rows) {
      const task = definitions.get(row.key);
      if (task && row.state === "running" && match(row) && stale(row)) void claim(task, row);
    }
  }
  const sync = () => {
    void refresh();
  };
  sync();
  const check = setInterval(() => {
    if (currentTasks().some((row) => row.state === "running" && !controllers.has(row.runner ?? ""))) sync();
  }, 1000);
  channel?.addEventListener("message", sync);
  window.addEventListener("pageshow", sync);
  window.addEventListener("focus", sync);
  return () => {
    clearInterval(check);
    channel?.removeEventListener("message", sync);
    window.removeEventListener("pageshow", sync);
    window.removeEventListener("focus", sync);
  };
}
