import { useEffect, useMemo } from "react";
import { createStore, useStore } from "../ui/store";
import { notify } from "../ui/notices";
import { type Day, type Progress, type Story, parseDay, parseIndex } from "./types";

async function get(path: string): Promise<unknown> {
  const response = await fetch("./data/" + path + ".json", { cache: "no-store" });
  if (!response.ok) throw new Error(path + " 無法讀取（HTTP " + String(response.status) + "）");
  return response.json();
}
interface Index {
  days: Day[];
  progress: Progress[];
  loading: boolean;
  error: string;
  loaded: boolean;
}
const index = createStore<Index>({ days: [], progress: [], loading: false, loaded: false, error: "" });
const message = (e: unknown) => (e instanceof Error ? e.message : "連線失敗");
export async function refresh() {
  if (index.get().loading) return;
  index.set({ loading: true, error: "" });
  try {
    const { days, progress } = parseIndex(await get("index"));
    if (JSON.stringify(days) !== JSON.stringify(index.get().days)) {
      const keep = new Map<string, Result>();
      for (const day of days) {
        const result = reports.get().data.get(day.date);
        if (result?.revision === keyFor(day)) keep.set(day.date, result);
      }
      index.set({ days });
      reports.set({ data: keep });
    }
    index.set({ loaded: true, progress });
  } catch (e) {
    const error = message(e);
    index.set({ error });
    if (index.get().loaded) notify({ tone: "warning", title: "無法更新，仍顯示先前的日報", body: error });
  } finally {
    index.set({ loading: false });
  }
}
export function useIndex() {
  useEffect(() => {
    void refresh();
    const visible = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", visible);
    const timer = setInterval(() => {
      if (index.get().progress.length > 0 || index.get().days.some((day) => day.progress)) visible();
    }, 60_000);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  return useStore(index, (s) => s);
}

interface Result {
  revision: string;
  loading?: boolean;
  stories?: Story[];
  error?: string;
}
const reports = createStore<{ data: Map<string, Result> }>({ data: new Map() });
const keyFor = (day: Day) => day.revision ?? JSON.stringify(day);
function record(day: Day, result: Result) {
  if (reports.get().data.get(day.date)?.revision !== result.revision && result.loading !== true) return;
  reports.set(({ data }) => ({ data: new Map(data).set(day.date, result) }));
}
async function load(day: Day, retry: boolean) {
  const result = reports.get().data.get(day.date);
  const revision = keyFor(day);
  if (result?.revision === revision && (result.error === undefined || !retry)) return;
  record(day, { revision, loading: true });
  try {
    const raw = await get(day.date.replaceAll("-", "/"));
    record(day, { revision, stories: parseDay(raw, day) });
  } catch (e) {
    // The preview may have moved to a newer snapshot since this tab opened.
    if (day.progress && !retry) {
      await refresh();
      const latest = index.get().days.find((d) => d.date === day.date);
      if (latest && keyFor(latest) !== revision) return;
    }
    record(day, { revision, error: message(e) });
  }
}
export function useReports(days: Day[]) {
  useEffect(() => {
    let stop = false;
    const run = async () => {
      for (const day of days) {
        if (stop) return;
        await load(day, false);
      }
    };
    void run();
    return () => {
      stop = true;
    };
  }, [days]);
  const data = useStore(reports, (s) => s.data);
  return useMemo(() => {
    const stories: Story[] = [];
    const failed: Day[] = [];
    let pending = 0;
    for (const day of days) {
      const result = data.get(day.date);
      if (result?.revision === keyFor(day) && result.stories) stories.push(...result.stories);
      if (result?.revision !== keyFor(day) || result.loading === true) pending++;
      else if (result.error !== undefined) failed.push(day);
    }
    return {
      stories,
      failed,
      pending,
      retry: () => {
        for (const day of failed) void load(day, true);
      },
    };
  }, [data, days]);
}
