import { Archive as ArchiveIcon, CalendarClock, CalendarDays } from "lucide-react";
import { motion } from "motion/react";
import { type KeyboardEvent, useEffect, useRef } from "react";
import { DateLink, DayStatus, MonthGrid, MonthName, progressStatus, type CalendarProps } from "./Calendar";
import { number, type Progress } from "./data/types";
import { snappy } from "./ui/motion";
import { navigate } from "./ui/route";
import { type Tab, TabPanel } from "./ui/tabs";
import "./calendar.css";

export function DailyLeads({ days, ...options }: CalendarProps) {
  const zh = options.lang === "zh";
  return (
    <ol data-dpr-leads="">
      {days.map((d) => {
        const rated = d.papers > 0 && d.mode !== "preview";
        const title = rated ? (zh ? (d.lead_title_zh ?? d.lead_title) : d.lead_title) : undefined;
        const count =
          d.papers === 0
            ? number(d.articles) + (zh ? " 篇文章" : " articles")
            : number(d.papers) + (zh ? " 篇論文" : " papers");
        const weekday = new Date(d.date + "T12:00:00Z").toLocaleDateString(zh ? "zh-TW" : "en-US", {
          weekday: zh ? "narrow" : "short",
          timeZone: "UTC",
        });
        return (
          <li key={d.date}>
            <DateLink {...options} day={d} title={title ?? count}>
              <time dateTime={d.date}>
                {d.date.slice(5)} {zh ? "（" + weekday + "）" : weekday}
              </time>
              {title !== undefined ? (
                <span>
                  <b>#1</b> {title}
                </span>
              ) : (
                <span>
                  <DayStatus day={d} lang={options.lang} /> · {count}
                </span>
              )}
            </DateLink>
          </li>
        );
      })}
    </ol>
  );
}

interface MonthTab extends Tab<string> {
  issues: number;
}

/** Newest first, the months of one year behind its label. The strip scrolls by itself and keeps the chosen one in view. */
function MonthTabs({ tabs, value, zh }: { tabs: readonly MonthTab[]; value: string; zh: boolean }) {
  const stripRef = useRef<HTMLDivElement>(null);
  const placedRef = useRef(false);
  useEffect(() => {
    stripRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ inline: "center", block: "nearest", behavior: placedRef.current ? "smooth" : "instant" });
    placedRef.current = true;
  }, [value]);
  const choose = (month: string) => {
    if (month !== value) navigate("/archive/" + month, { replace: true });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const at = tabs.findIndex((tab) => tab.id === value);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    const next = to === undefined ? undefined : tabs[(to + tabs.length) % tabs.length];
    if (!next) return;
    event.preventDefault();
    choose(next.id);
    document.getElementById("archive-tab-" + next.id)?.focus({ preventScroll: true });
  };
  return (
    <motion.div
      ref={stripRef}
      layoutScroll
      role="tablist"
      aria-label={zh ? "月份" : "Months"}
      data-dpr-tabs=""
      onWheel={(event) => {
        if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) event.currentTarget.scrollLeft += event.deltaY;
      }}
    >
      {[...new Set(tabs.map((tab) => tab.id.slice(0, 4)))].map((year) => (
        <div key={year} role="presentation">
          <span aria-hidden>{zh ? year + " 年" : year}</span>
          {tabs
            .filter((tab) => tab.id.startsWith(year))
            .map(({ id, label, issues }) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={"archive-tab-" + id}
                aria-selected={id === value}
                aria-controls={"archive-panel-" + id}
                aria-label={
                  zh
                    ? year + " 年 " + label + "，已發布 " + number(issues) + " 份日報"
                    : label + " " + year + ", " + number(issues) + " published"
                }
                tabIndex={id === value ? 0 : -1}
                onClick={() => {
                  choose(id);
                }}
                onKeyDown={onKeyDown}
              >
                {id === value && <motion.i layoutId="archive-month" transition={snappy} style={{ borderRadius: 6 }} />}
                <span data-label={label}>{label}</span>
                <small>{number(issues)}</small>
              </button>
            ))}
        </div>
      ))}
    </motion.div>
  );
}

/** What is known of the day that the address names, or of the one that is being worked on. */
function DayDetail({ row, published, zh }: { row: Progress; published: boolean; zh: boolean }) {
  const metrics = [
    [zh ? "收集" : "Collected", row.collected ?? 0],
    [zh ? "初評" : "Screened", row.initial],
    [zh ? "全文" : "Reviewed", row.deep],
    [zh ? "文章" : "Articles", row.articles],
  ] as const;
  return (
    <div data-dpr-detail="" aria-live="polite">
      <time dateTime={row.date}>{row.date}</time>
      <strong>{published ? (zh ? "已發布" : "Published") : progressStatus(row, zh)}</strong>
      {row.collected !== null && (
        <>
          <span>
            {row.frozen ? (zh ? "收集已凍結" : "Collection complete") : zh ? "收集核對中" : "Checking collection"}
          </span>
          <dl>
            {metrics.map(([label, n]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{number(n)}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </div>
  );
}

function Month({ month, ...props }: CalendarProps & { month: string }) {
  const { days, lang, progress = [] } = props;
  const zh = lang === "zh";
  const group = days.filter((d) => d.date.startsWith(month));
  const rows = progress.filter((d) => d.date.startsWith(month));
  const total = (key: "collected" | "initial" | "deep") => rows.reduce((sum, d) => sum + (d[key] ?? 0), 0);
  const announcements = group.filter((d) => d.papers > 0);
  const pending = announcements.filter((d) => d.mode === "preview").length;
  const selected = rows.find((row) => row.date === props.date);
  return (
    <div data-dpr-month="">
      <section aria-labelledby={"archive-" + month}>
        <header>
          <h2 id={"archive-" + month}>
            <MonthName month={month} lang={lang} />
          </h2>
          {rows.length ? (
            <span data-dpr-totals="">
              {zh ? "收集" : "Collected"} <b>{number(total("collected"))}</b>
              {zh ? "初評" : "Screened"} <b>{number(total("initial"))}</b>
              {zh ? "全文" : "Reviewed"} <b>{number(total("deep"))}</b>
            </span>
          ) : (
            <span>
              {number(announcements.length)} {zh ? "個公告日" : "announcement days"}
              {pending > 0 && (
                <em>
                  {" "}
                  · {number(pending)} {zh ? "天待評" : "pending"}
                </em>
              )}
            </span>
          )}
        </header>
        <MonthGrid {...props} month={month} />
      </section>
      <aside>
        {selected && (
          <DayDetail row={selected} published={announcements.some((d) => d.date === selected.date)} zh={zh} />
        )}
        <h2>{zh ? "每日第一名" : "Top paper of each day"}</h2>
        {group.length > 0 ? (
          <DailyLeads {...props} days={group} />
        ) : (
          <p data-dpr-none="">
            <CalendarClock size={26} strokeWidth={1.5} aria-hidden />
            <strong>{zh ? "這個月還沒有日報" : "No issue this month yet"}</strong>
            {zh
              ? "每天的評讀與翻譯完成後，第一名會列在這裡。"
              : "The top paper of each day appears here after review and translation."}
          </p>
        )}
      </aside>
    </div>
  );
}

/** One month at a time. The address names it, or a day in it. */
export function Archive({ month, ...props }: CalendarProps & { month?: string | undefined }) {
  const { days, lang, progress = [] } = props;
  const zh = lang === "zh";
  const releases = days.filter((d) => d.papers > 0);
  const tabs: MonthTab[] = [...new Set([...progress, ...days].map((d) => d.date.slice(0, 7)))]
    .sort((a, b) => b.localeCompare(a))
    .map((id) => ({
      id,
      label: zh
        ? String(Number(id.slice(5))) + "月"
        : new Date(id + "-01T12:00:00Z").toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
      icon: CalendarDays,
      issues: releases.filter((d) => d.date.startsWith(id)).length,
    }));
  const value = (tabs.find((tab) => tab.id === month) ?? tabs.find((tab) => props.date.startsWith(tab.id)) ?? tabs[0])
    ?.id;
  return (
    <div data-dpr-archive="" data-progress={progress.length > 0}>
      <header>
        <ArchiveIcon size={16} />
        <h1>{zh ? "封存" : "Archive"}</h1>
        {progress.length ? (
          <span>
            {zh
              ? "每日進度 · 評讀與翻譯完成後公布排名"
              : "Daily progress · Rankings appear after review and translation"}
          </span>
        ) : (
          <span>
            {number(releases.length)} {zh ? "個公告日" : "announcement days"} · {number(days.length - releases.length)}{" "}
            {zh ? "天休刊" : "days off"}
          </span>
        )}
      </header>
      {value !== undefined && (
        <>
          <MonthTabs tabs={tabs} value={value} zh={zh} />
          <TabPanel name="archive" tabs={tabs} value={value}>
            <Month {...props} month={value} />
          </TabPanel>
        </>
      )}
    </div>
  );
}
