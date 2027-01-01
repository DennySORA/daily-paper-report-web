import { useEffect, useMemo } from "react";
import { createStore, useStore } from "../ui/store";
import { notify } from "../ui/notices";
import { type Day, type Progress, type Story, parseDay, parseIndex, rateDay } from "./types";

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
    catchUp();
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
  /** The `rated` of the day whose ratings the stories carry. */
  rated?: number;
  /** Why the ratings that the index names are not in the stories. */
  unrated?: string;
}
const reports = createStore<{ data: Map<string, Result> }>({ data: new Map() });
const pathOf = (day: Day) => day.date.replaceAll("-", "/");
/** Ratings come later and into a file of their own, so they never make the report itself out of date. */
const keyFor = (day: Day) => day.revision ?? JSON.stringify({ ...day, rated: undefined });
function record(day: Day, result: Result) {
  if (reports.get().data.get(day.date)?.revision !== result.revision && result.loading !== true) return;
  reports.set(({ data }) => ({ data: new Map(data).set(day.date, result) }));
}

type Answer = { data: unknown } | { error: string };
const requests = new Map<string, Promise<Answer>>();
/** The file with the ratings of a day. Whoever asks while it is on its way gets the same answer. */
function ratingsOf(day: Day) {
  const key = JSON.stringify(day);
  let request = requests.get(key);
  if (!request) {
    request = get("articles/" + pathOf(day))
      .then(
        (data) => ({ data }),
        (e: unknown) => ({ error: message(e) }),
      )
      .finally(() => {
        requests.delete(key);
      });
    requests.set(key, request);
  }
  return request;
}
/** A file that is missing or broken leaves the articles as they are, and says why. */
function withRatings(stories: Story[], day: Day, answer: Answer): Result {
  const revision = keyFor(day);
  if ("error" in answer) return { revision, stories, unrated: answer.error };
  try {
    return { revision, stories: rateDay(stories, answer.data, day), rated: day.rated ?? 0 };
  } catch (e) {
    return { revision, stories, unrated: message(e) };
  }
}
async function rate(day: Day) {
  const answer = await ratingsOf(day);
  const stories = reports.get().data.get(day.date)?.stories;
  if (stories) record(day, withRatings(stories, day, answer));
}
/** Ratings may come days after their issue, and what could not be read a minute ago may be there now. */
function catchUp() {
  for (const day of index.get().days) {
    const result = reports.get().data.get(day.date);
    if (result?.stories && day.rated !== undefined && result.rated !== day.rated) void rate(day);
  }
}

const PATIENCE = 1500; // milliseconds that a report which is there waits for its ratings
async function load(day: Day, retry: boolean) {
  const result = reports.get().data.get(day.date);
  const revision = keyFor(day);
  if (result?.revision === revision && (result.error === undefined || !retry)) return;
  record(day, { revision, loading: true });
  try {
    const ratings = day.rated === undefined ? undefined : ratingsOf(day);
    const stories = parseDay(await get(pathOf(day)), day);
    const late = new Promise<undefined>((done) => {
      setTimeout(done, PATIENCE, undefined);
    });
    const answer = await Promise.race([ratings, late]);
    record(day, answer ? withRatings(stories, day, answer) : { revision, stories });
    if (ratings && !answer) void rate(day);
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
    const reasons: string[] = [];
    for (const day of days) {
      const result = data.get(day.date);
      if (result?.revision === keyFor(day) && result.stories) stories.push(...result.stories);
      if (result?.revision !== keyFor(day) || result.loading === true) pending++;
      else if (result.error !== undefined) failed.push(day);
      else if (result.unrated !== undefined) reasons.push(result.unrated);
    }
    return {
      stories,
      failed,
      pending,
      unrated: reasons[0],
      retry: () => {
        for (const day of failed) void load(day, true);
        catchUp();
      },
    };
  }, [data, days]);
}
