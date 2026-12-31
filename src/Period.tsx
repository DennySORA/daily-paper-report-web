import { CalendarRange, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { useShelves } from "./data/shelves";
import { Reading } from "./screens/daily";
import { useKeys } from "./ui/keys";
import { DailyLeads } from "./Archive";
import type { CalendarProps } from "./Calendar";
import { type Story, number, parseDay } from "./data/types";
import { navigate, useParam } from "./ui/route";
import "./calendar.css";

interface PeriodProps extends CalendarProps {
  period: "week" | "month";
  onPeriod: (period: "week" | "month") => void;
  periods?: boolean;
}

function startOf(date: string, period: PeriodProps["period"]) {
  if (period === "month") return date.slice(0, 7) + "-01";
  const monday = new Date(date + "T00:00:00Z");
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday.toISOString().slice(0, 10);
}

async function getReport(start: string, kind: "weekly" | "monthly", signal: AbortSignal) {
  const load = async (path: string): Promise<unknown> => {
    const response = await fetch("./data/periods/" + path + ".json", { signal, cache: "no-store" });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  };
  const index = await load("index");
  if (index === null || typeof index !== "object" || !("weekly" in index) || !("monthly" in index))
    throw new Error("index");
  const list = index[kind];
  if (!Array.isArray(list)) throw new Error("index");
  const rows: unknown[] = list;
  for (const row of rows) {
    if (
      row === null ||
      typeof row !== "object" ||
      !("start" in row) ||
      typeof row.start !== "string" ||
      startOf(row.start, kind === "weekly" ? "week" : "month") !== start
    )
      continue;
    if (!("date" in row) || typeof row.date !== "string" || !/^\d{4}-W?\d{2}$/u.test(row.date))
      throw new Error("period");
    if (
      !("candidates" in row) ||
      typeof row.candidates !== "number" ||
      !("reviewed" in row) ||
      typeof row.reviewed !== "number"
    )
      throw new Error("counts");
    const data = await load(kind + "/" + row.date);
    return parseDay(data, {
      date: row.date,
      mode: "deep",
      papers: 100,
      articles: 0,
      candidates: row.candidates,
      reviewed: row.reviewed,
    }).map((story) => {
      if (
        !("daily_date" in story) ||
        typeof story.daily_date !== "string" ||
        story.paper?.score == null ||
        story.paper.rank == null ||
        story.paper.initial_rank == null
      )
        throw new Error("daily_date");
      return { ...story, date: story.daily_date, key: story.daily_date + "~" + story.paper.id };
    });
  }
  return [];
}

function PeriodReading({ stories, lang }: { stories: Story[]; lang: CalendarProps["lang"] }) {
  const shelves = useShelves();
  const [open, setOpen] = useParam("paper");
  const selected = stories.find((story) => story.key === open) ?? stories[0];
  const zh = lang === "zh";
  if (!selected) return null;
  return (
    <div data-dpr-reader="">
      <ol aria-label={zh ? "本期評比" : "Period ranking"}>
        {stories.map((story) => {
          const title = zh ? (story.paper?.title_zh ?? story.title) : story.title;
          return (
            <li key={story.key}>
              <button
                type="button"
                aria-current={story.key === selected.key}
                onClick={() => {
                  setOpen(story.key);
                }}
              >
                <b>{String(story.paper?.rank)}</b>
                <span>
                  {title}
                  <small>
                    {story.date} · {zh ? "當日" : "Day"} #{String(story.paper?.initial_rank)}
                  </small>
                </span>
                <strong>{story.paper?.score != null ? story.paper.score.toFixed(2) : "—"}</strong>
              </button>
            </li>
          );
        })}
      </ol>
      <div key={selected.key}>
        <a href={"#/papers/" + selected.date + "?open=" + encodeURIComponent(selected.key)}>
          {zh ? "回到原日報" : "Open daily report"} · {selected.date}
        </a>
        <Reading story={selected} lang={lang} shelves={shelves} period />
      </div>
    </div>
  );
}

function Selection({ start, period, lang }: Pick<PeriodProps, "period" | "lang"> & { start: string }) {
  const [results, setResults] = useState<Story[] | null | undefined>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    void getReport(start, period === "week" ? "weekly" : "monthly", abort.signal)
      .then((items) => {
        if (!abort.signal.aborted) setResults(items);
      })
      .catch(() => {
        if (!abort.signal.aborted) setResults(null);
      });
    return () => {
      abort.abort();
    };
  }, [period, start, attempt]);
  const zh = lang === "zh";
  if (results === null)
    return (
      <p role="alert">
        {zh ? "無法載入本期評比" : "Could not load this report"}
        <button
          type="button"
          onClick={() => {
            setResults(undefined);
            setAttempt((n) => n + 1);
          }}
        >
          {zh ? "重試" : "Retry"}
        </button>
      </p>
    );
  if (!results) return <p role="status">{zh ? "正在讀取評比…" : "Loading results…"}</p>;
  return results.length > 0 ? <PeriodReading stories={results} lang={lang} /> : <Pending lang={lang} />;
}

function Pending({ lang }: Pick<PeriodProps, "lang">) {
  return (
    <p data-dpr-wait="">
      {lang === "zh"
        ? "本期尚未公布排名。各公告日的前 100 篇會合併後重新評分。"
        : "No ranking yet. The top 100 papers from each announcement day will be scored again together."}
    </p>
  );
}

export function Period({ period, onPeriod, periods, ...props }: PeriodProps) {
  const { days, date, lang, progress = [] } = props;
  const zh = lang === "zh";
  const groups = Map.groupBy(days, (d) => startOf(d.date, period));
  const keys = Array.from(groups.keys()).sort((a, b) => b.localeCompare(a));
  const current = startOf(date, period);
  const selectPeriod = (key: string) => {
    const target = groups.get(key)?.at(-1);
    if (target) navigate("/" + period + "/" + target.date);
  };
  const at = keys.indexOf(current);
  const older = keys[at + 1];
  const newer = keys[at - 1];
  useKeys({
    "[": () => {
      if (older !== undefined) selectPeriod(older);
    },
    "]": () => {
      if (newer !== undefined) selectPeriod(newer);
    },
  });
  const scope = groups.get(current) ?? [];
  const end = new Date(current + "T00:00:00Z");
  if (period === "week") end.setUTCDate(end.getUTCDate() + 6);
  else end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const included = scope.filter((d) => d.papers > 0 && d.mode === "deep").length;
  // A day without an announcement has collected 0. The days that are still being read count as well.
  const announced = progress.filter((d) => startOf(d.date, period) === current && d.collected !== 0).length;
  const available = periods ?? days.some((d) => d.periods === true);
  return (
    <div data-dpr-period="">
      <header>
        <CalendarRange size={16} />
        <h1>{zh ? "週報與月報" : "Weekly & monthly"}</h1>
        <div>
          <button
            type="button"
            aria-pressed={period === "week"}
            onClick={() => {
              onPeriod("week");
            }}
          >
            {zh ? "週報" : "Weekly"}
          </button>
          <button
            type="button"
            aria-pressed={period === "month"}
            onClick={() => {
              onPeriod("month");
            }}
          >
            {zh ? "月報" : "Monthly"}
          </button>
        </div>
        <button
          type="button"
          aria-label={zh ? "上一期" : "Previous period"}
          disabled={older === undefined}
          onClick={() => {
            if (older !== undefined) selectPeriod(older);
          }}
        >
          <ChevronLeft size={16} />
        </button>
        <strong>
          {(days.at(-1)?.date ?? current) > current ? days.at(-1)?.date : current} – {end.toISOString().slice(0, 10)}
        </strong>
        <button
          type="button"
          aria-label={zh ? "下一期" : "Next period"}
          disabled={newer === undefined}
          onClick={() => {
            if (newer !== undefined) selectPeriod(newer);
          }}
        >
          <ChevronRight size={16} />
        </button>
        <span>
          {zh ? "日報已完成 " : "Daily reports ready "}
          {number(included)} / {number(Math.max(announced, included))}
        </span>
      </header>
      {available ? (
        <Selection key={period + current} start={current} period={period} lang={lang} />
      ) : (
        <Pending lang={lang} />
      )}
      <section>
        <h2>{zh ? "本期日報" : "Daily reports"}</h2>
        <DailyLeads {...props} days={scope} />
      </section>
    </div>
  );
}
