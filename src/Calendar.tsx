import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState, type KeyboardEvent, type ReactNode } from "react";
import { type Day, type Progress, dayPath, number } from "./data/types";
import "./calendar.css";

export interface CalendarProps {
  days: Day[];
  progress?: Progress[];
  date: string;
  lang: "zh" | "en";
  onDate?: (date: string) => void;
}

const weekdays = { zh: ["日", "一", "二", "三", "四", "五", "六"], en: ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] };

export function MonthName({ month, lang }: { month: string; lang: CalendarProps["lang"] }) {
  return new Date(month + "-01T12:00:00Z").toLocaleDateString(lang === "zh" ? "zh-TW" : "en-US", {
    year: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

function statusText(day: Day, lang: CalendarProps["lang"]) {
  const zh = lang === "zh";
  if (day.papers === 0) return zh ? "休刊" : "No issue";
  switch (day.mode) {
    case "deep":
      return zh ? "全文精選" : "Reviewed";
    case "abstract":
      return zh ? "摘要初選" : "Screened";
    case "deep-preview":
      return zh ? "翻譯中" : "Translating";
    case "initial-preview":
      return zh ? "初評已凍結" : "Screened";
    case "preview":
      if (day.progress?.frozen_at == null) return zh ? "收集核對中" : "Collecting";
      return zh ? "等 dot 打分" : "Awaiting dot";
  }
}

export function DayStatus({ day, lang }: { day: Day; lang: CalendarProps["lang"] }) {
  return statusText(day, lang);
}

export function DateLink({
  day,
  date,
  lang,
  onDate,
  children,
  title,
  grid = false,
}: Omit<CalendarProps, "days"> & {
  day: Day;
  children: ReactNode;
  title?: string;
  grid?: boolean;
}) {
  const papers = number(day.papers);
  const articles = number(day.articles);
  const hint =
    day.date +
    " · " +
    statusText(day, lang) +
    " · " +
    (lang === "zh" ? papers + " 篇論文、" + articles + " 篇文章" : papers + " papers, " + articles + " articles");
  return (
    <a
      onKeyDown={grid ? move : undefined}
      href={"#" + dayPath(day.date, day.papers === 0)}
      title={title ?? hint}
      aria-label={grid ? hint : undefined}
      data-date={day.date}
      aria-current={date === day.date ? "date" : undefined}
      data-state={
        day.papers === 0
          ? "off"
          : day.mode === "preview"
            ? day.progress?.frozen_at == null
              ? "collect"
              : "wait"
            : day.mode
      }
      onClick={(event) => {
        if (!onDate || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        onDate(day.date);
      }}
    >
      {children}
    </a>
  );
}

function move(event: KeyboardEvent<HTMLAnchorElement>) {
  const anchor = event.currentTarget;
  const links = Array.from(
    anchor.parentElement?.parentElement?.querySelectorAll<HTMLAnchorElement>("a[data-date]") ?? [],
  );
  const current = anchor.dataset["date"];
  if (current === undefined) return;
  let next: HTMLAnchorElement | undefined;
  if (event.key === "Home") next = links[0];
  else if (event.key === "End") next = links.at(-1);
  else {
    const step = new Map([
      ["ArrowLeft", -1],
      ["ArrowRight", 1],
      ["ArrowUp", -7],
      ["ArrowDown", 7],
    ]).get(event.key);
    if (step === undefined) return;
    const target = new Date(current + "T00:00:00Z");
    target.setUTCDate(target.getUTCDate() + step);
    const iso = target.toISOString().slice(0, 10);
    next =
      step > 0
        ? links.find((link) => (link.dataset["date"] ?? "") >= iso)
        : links.findLast((link) => (link.dataset["date"] ?? "") <= iso);
  }
  if (next) {
    event.preventDefault();
    event.stopPropagation();
    next.focus();
  }
}

export function progressStatus(row: Progress, zh: boolean) {
  if (row.collected === null) return zh ? "待公告" : "Upcoming";
  if (row.collected === 0) return zh ? "休刊" : "No issue";
  if (row.ranked === true) return zh ? "翻譯中" : "Translating";
  if (row.deep > 0) return zh ? "全文評讀中" : "Reviewing";
  if (row.initial >= row.collected) return zh ? "初評完成" : "Screened";
  if (row.initial > 0) return zh ? "初評中" : "Screening";
  if (row.frozen) return zh ? "待初評" : "Queued";
  return zh ? "收集中" : "Collecting";
}

function ProgressLink({
  row,
  day,
  date,
  zh,
  compact,
}: {
  row: Progress;
  day: Day | undefined;
  date: string;
  zh: boolean;
  compact: boolean;
}) {
  const status = day && day.papers > 0 ? (zh ? "已發布" : "Published") : progressStatus(row, zh);
  const state =
    row.collected === 0 ? "off" : day ? "deep" : row.deep ? "review" : row.initial || row.frozen ? "wait" : "collect";
  const metrics = [
    [zh ? "收集" : "Collected", row.collected],
    [zh ? "初評" : "Screened", row.initial],
    [zh ? "全文" : "Reviewed", row.deep],
  ] as const;
  const hint = [row.date, status, ...metrics.map(([label, n]) => label + " " + (n === null ? "—" : number(n)))].join(
    " · ",
  );
  return (
    <a
      data-date={row.date}
      data-state={state}
      aria-current={date === row.date ? "date" : undefined}
      title={hint}
      aria-label={hint}
      onKeyDown={move}
      href={day ? "#" + dayPath(row.date, day.papers === 0) : "#/archive/" + row.date}
    >
      <span>
        {Number(row.date.slice(-2))}
        {!compact && <small>{status}</small>}
      </span>
      {!compact &&
        (row.collected === null ? (
          <small>{zh ? "等待 arXiv 公告" : "Awaiting arXiv"}</small>
        ) : row.collected === 0 ? (
          <small>
            {zh ? "文章 " : "Articles "}
            {number(row.articles)}
          </small>
        ) : (
          metrics.map(([label, n]) => (
            <small key={label}>
              {label}
              <b>{number(n ?? 0)}</b>
            </small>
          ))
        ))}
    </a>
  );
}

export function MonthGrid({
  days,
  month,
  compact = false,
  progress = [],
  ...options
}: CalendarProps & { month: string; compact?: boolean }) {
  const start = new Date(month + "-01T00:00:00Z");
  const first = start.getUTCDay();
  start.setUTCMonth(start.getUTCMonth() + 1, 0);
  const counts = new Map(progress.map((row) => [row.date, row]));
  const byDay = new Map(days.map((d) => [d.date, d]));
  const last = days[0]?.date ?? "";
  const earliest = days.at(-1)?.date ?? "";
  const zh = options.lang === "zh";
  return (
    <div data-dpr-grid={compact ? "compact" : "full"}>
      {weekdays[options.lang].map((day) => (
        <span key={day} aria-hidden="true">
          {day}
        </span>
      ))}
      {Array.from({ length: start.getUTCDate() }, (_, i) => {
        const when = month + "-" + String(i + 1).padStart(2, "0");
        const day = byDay.get(when);
        const row = counts.get(when);
        const missing = !row && !day && when > earliest && when < last;
        const emptyLabel = missing ? (zh ? "未收錄" : "Missing") : undefined;
        return (
          <div key={when} style={i === 0 ? { gridColumnStart: first + 1 } : undefined} data-missing={missing}>
            {row ? (
              <ProgressLink row={row} day={day} date={options.date} zh={zh} compact={compact} />
            ) : day ? (
              <DateLink {...options} day={day} grid>
                <span>{i + 1}</span>
                {!compact && <small>{day.papers === 0 ? (zh ? "休刊" : "Off") : number(day.papers)}</small>}
              </DateLink>
            ) : (
              <span title={emptyLabel}>
                {i + 1}
                {!compact && missing && <small>{emptyLabel}</small>}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function BrowseMonth(props: CalendarProps) {
  const { date, days, lang } = props;
  const months = [...new Set([...days, ...(props.progress ?? [])].map((day) => day.date.slice(0, 7)))].sort((a, b) =>
    b.localeCompare(a),
  );
  const [focus, setFocus] = useState(date.slice(0, 7));
  const month = months.includes(focus) ? focus : months[0];
  const zh = lang === "zh";
  if (month === undefined) return null;
  const at = months.indexOf(month);
  const older = months[at + 1];
  const newer = months[at - 1];
  return (
    <section data-dpr-calendar="" aria-label={zh ? "日報月曆" : "Digest calendar"}>
      <header>
        <button
          type="button"
          disabled={older === undefined}
          aria-label={zh ? "上個月" : "Previous month"}
          onClick={() => {
            if (older !== undefined) setFocus(older);
          }}
        >
          <ChevronLeft size={15} />
        </button>
        <strong aria-live="polite">
          <MonthName lang={lang} month={month} />
        </strong>
        <button
          type="button"
          disabled={newer === undefined}
          aria-label={zh ? "下個月" : "Next month"}
          onClick={() => {
            if (newer !== undefined) setFocus(newer);
          }}
        >
          <ChevronRight size={15} />
        </button>
      </header>
      <MonthGrid {...props} month={month} compact />
      <footer>
        <span data-state="collect">
          {props.progress?.length ? (zh ? "收集" : "Collecting") : zh ? "核對中" : "Checking"}
        </span>
        <span data-state="wait">{props.progress?.length ? (zh ? "初評" : "Screening") : zh ? "待評" : "Pending"}</span>
        <span data-state="deep">{props.progress?.length ? (zh ? "已發布" : "Published") : zh ? "已評" : "Rated"}</span>
        {props.progress?.length ? <span data-state="review">{zh ? "全文" : "Review"}</span> : null}
        <span data-state="off">{zh ? "休刊" : "Off"}</span>
      </footer>
    </section>
  );
}

export function Calendar(props: CalendarProps) {
  return <BrowseMonth key={props.date} {...props} />;
}
