import { Archive as ArchiveIcon } from "lucide-react";
import { DateLink, DayStatus, MonthGrid, MonthName, progressStatus, type CalendarProps } from "./Calendar";
import { number } from "./data/types";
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

export function Archive(props: CalendarProps) {
  const { days, lang, progress = [] } = props;
  const zh = lang === "zh";
  // A new month without a paper yet stands below the one that is still being read.
  const busy = new Set(progress.filter((d) => d.collected).map((d) => d.date.slice(0, 7)));
  for (const day of days) if (day.papers > 0) busy.add(day.date.slice(0, 7));
  const months = [...new Set([...progress, ...days].map((d) => d.date.slice(0, 7)))].sort(
    (a, b) => Number(busy.has(b)) - Number(busy.has(a)) || b.localeCompare(a),
  );
  const selected = progress.find((row) => row.date === props.date);
  const published = days.find((d) => d.date === props.date);
  const releases = days.filter((d) => d.papers > 0).length;
  return (
    <div data-dpr-archive="">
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
            {number(releases)} {zh ? "個公告日" : "announcement days"} · {number(days.length - releases)}{" "}
            {zh ? "天休刊" : "days off"}
          </span>
        )}
      </header>
      <div data-dpr-months="" data-progress={progress.length > 0}>
        {months.map((month) => {
          const group = days.filter((d) => d.date.startsWith(month));
          const rows = progress.filter((d) => d.date.startsWith(month));
          const totals = rows.reduce(
            (sum, d) => ({
              collected: sum.collected + (d.collected ?? 0),
              initial: sum.initial + d.initial,
              deep: sum.deep + d.deep,
            }),
            { collected: 0, initial: 0, deep: 0 },
          );
          const announcements = group.filter((d) => d.papers > 0);
          const pending = announcements.filter((d) => d.mode === "preview").length;
          return (
            <section key={month} aria-labelledby={"archive-" + month}>
              <header>
                <h2 id={"archive-" + month}>
                  <MonthName month={month} lang={lang} />
                </h2>
                {rows.length ? (
                  <span className="archive-totals">
                    {zh ? "收集" : "Collected"} <b>{number(totals.collected)}</b>
                    {zh ? "初評" : "Screened"} <b>{number(totals.initial)}</b>
                    {zh ? "全文" : "Reviewed"} <b>{number(totals.deep)}</b>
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
              {selected?.date.startsWith(month) && (
                <div className="archive-detail" aria-live="polite">
                  <time>{selected.date}</time>
                  <strong>
                    {published && published.papers > 0 ? (zh ? "已發布" : "Published") : progressStatus(selected, zh)}
                  </strong>
                  {selected.collected !== null && (
                    <>
                      <span>
                        {zh ? "收集 " : "Collected "}
                        {number(selected.collected)}
                      </span>
                      <span>
                        {zh ? "初評 " : "Screened "}
                        {number(selected.initial)}
                      </span>
                      <span>
                        {zh ? "全文 " : "Reviewed "}
                        {number(selected.deep)}
                      </span>
                      <span>
                        {zh ? "文章 " : "Articles "}
                        {number(selected.articles)}
                      </span>
                      <span>
                        {selected.frozen
                          ? zh
                            ? "收集已凍結"
                            : "Collection complete"
                          : zh
                            ? "收集核對中"
                            : "Checking collection"}
                      </span>
                    </>
                  )}
                </div>
              )}
              {group.length > 0 && <DailyLeads {...props} days={group} />}
            </section>
          );
        })}
      </div>
    </div>
  );
}
