import { Archive as ArchiveIcon } from "lucide-react";
import { DateLink, DayStatus, MonthGrid, MonthName, type CalendarProps } from "./Calendar";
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
  const { days, lang } = props;
  const zh = lang === "zh";
  const months = Map.groupBy(days, (d) => d.date.slice(0, 7));
  const releases = days.filter((d) => d.papers > 0).length;
  return (
    <div data-dpr-archive="">
      <header>
        <ArchiveIcon size={16} />
        <h1>{zh ? "封存" : "Archive"}</h1>
        <span>
          {number(releases)} {zh ? "個公告日" : "announcement days"} · {number(days.length - releases)}{" "}
          {zh ? "天休刊" : "days off"}
        </span>
      </header>
      <div data-dpr-months="">
        {Array.from(months, ([month, group]) => {
          const announcements = group.filter((d) => d.papers > 0);
          const pending = announcements.filter((d) => d.mode === "preview").length;
          return (
            <section key={month} aria-labelledby={"archive-" + month}>
              <header>
                <h2 id={"archive-" + month}>
                  <MonthName month={month} lang={lang} />
                </h2>
                <span>
                  {number(announcements.length)} {zh ? "個公告日" : "announcement days"}
                  {pending > 0 && (
                    <em>
                      {" "}
                      · {number(pending)} {zh ? "天待評" : "pending"}
                    </em>
                  )}
                </span>
              </header>
              <MonthGrid {...props} month={month} />
              <DailyLeads {...props} days={group} />
            </section>
          );
        })}
      </div>
    </div>
  );
}
