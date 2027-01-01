import { Tooltip } from "radix-ui";
import {
  Activity,
  Archive as ArchiveIcon,
  Bookmark,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  FileCode,
  FileText,
  Keyboard,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { useMemo, useState, useEffect, useRef } from "react";
import { useIndex, useReports, refresh } from "./data/store";
import { useShelves } from "./data/shelves";
import { collectionStatus, dayPath, number, type Source, type Day } from "./data/types";
import { useRemembered } from "./ui/remember";
import { useParam, usePath, navigate } from "./ui/route";
import { useKeys } from "./ui/keys";
import { NoticeStack } from "./ui/toasts";
import { Daily } from "./screens/daily";
import { DailyProgress } from "./screens/progress";
import { DotDelivery } from "./screens/dot-status";
import { Compare, LoadState } from "./screens/compare";
import { Calendar } from "./Calendar";
import { Archive } from "./Archive";
import { Period } from "./Period";

export type View = "papers" | "articles" | "week" | "month" | "compare" | "search" | "saved" | "archive" | "sources";
const menu = [
  ["papers", "日報", "Daily", Newspaper],
  ["archive", "封存", "Archive", ArchiveIcon],
  ["week", "週報與月報", "Reports", CalendarRange],
  ["search", "搜尋", "Search", Search],
  ["saved", "收藏", "Saved", Bookmark],
  ["sources", "來源狀態", "Sources", Activity],
] as const;
export function App() {
  const [, section = "", place] = usePath().split("/");
  // The archive opens at a month, or at a day as every other page.
  const month = section === "archive" && /^\d{4}-\d{2}$/u.test(place ?? "") ? place : undefined;
  const date = month === undefined ? place : undefined;
  const [lang, setLang] = useRemembered<"zh" | "en">("daily.language", "zh");
  const [rail, setRail] = useRemembered("daily.rail", false);
  const [help, setHelp] = useState(false);
  const { days, progress, loaded, error } = useIndex();
  const selected =
    progress.find((d) => d.date === date) ??
    progress.find((d) => d.deep > 0) ??
    progress.find((d) => d.collected !== null) ??
    progress[0];
  const waiting = !days.length && !!selected;
  const pendingDate = date && progress.some((d) => d.date === date) && !days.some((d) => d.date === date);
  const showArchive = waiting || (pendingDate && (section === "papers" || section === "articles"));
  useEffect(() => {
    if (waiting && !section) navigate("/archive", { replace: true });
  }, [waiting, section]);
  const current = days.find((d) => d.date === date) ?? days[0];
  const shelves = useShelves();
  const [q] = useParam("q");
  const [tab] = useParam("tab");
  const searchRef = useRef<HTMLInputElement>(null);
  const en = lang === "en";
  const t = (zh: string, eng: string) => (en ? eng : zh);
  const active = showArchive
    ? "archive"
    : section === "articles"
      ? "papers"
      : section === "month"
        ? "week"
        : section === "compare"
          ? "saved"
          : section || "papers";
  const name = menu.find((row) => row[0] === active) ?? menu[0];
  const scope = useMemo(() => {
    if (!current) return [];
    if (active === "search") return days;
    if (active === "saved") {
      const dates = new Set((section === "compare" ? shelves.compare : shelves.saved).map((k) => k.slice(0, 10)));
      return days.filter((d) => dates.has(d.date));
    }
    if (active === "week" || active === "archive") return [];
    return [current];
  }, [current, section, active, days, shelves.saved, shelves.compare]);
  const report = useReports(scope);
  const day = current?.date ?? selected?.date ?? "";
  const calendarDate = active === "archive" && selected && (!current || pendingDate || !date) ? selected.date : day;
  const go = (value: string) => {
    const to = days.find((d) => d.date === value);
    const articles =
      to?.papers === 0 || ((tab === "article" || (tab == null && section === "articles")) && current?.papers !== 0);
    navigate(
      active === "sources"
        ? "/sources/" + value
        : dayPath(value, articles) + (tab === "paper" && !articles ? "?tab=paper" : ""),
    );
  };
  const at = current ? days.indexOf(current) : -1;
  const jump = (index: number) => {
    const d = days[index];
    if (d) go(d.date);
  };
  const find = () => {
    searchRef.current?.focus();
    searchRef.current?.select();
  };
  useKeys({
    "mod+k": find,
    b: () => {
      setRail(!rail);
    },
    "?": () => {
      setHelp(!help);
    },
    escape: () => {
      setHelp(false);
    },
  });
  useKeys(
    {
      "[": () => {
        jump(at + 1);
      },
      "]": () => {
        jump(at - 1);
      },
    },
    active !== "week",
  );
  useEffect(() => {
    document.documentElement.lang = en ? "en" : "zh-Hant";
    document.title =
      (section === "compare" ? (en ? "Compare papers" : "並排比較") : name[en ? 2 : 1]) +
      (calendarDate ? " · " + (month ?? calendarDate) : "") +
      " | " +
      (en ? "Paper Daily" : "論文日報");
  }, [en, name, calendarDate, month, section]);
  const currentDate = day
    ? new Date(day + "T12:00:00").toLocaleDateString(en ? "en-US" : "zh-TW", { weekday: en ? "short" : "narrow" })
    : "";
  return (
    <Tooltip.Provider delayDuration={300} disableHoverableContent>
      <div className={"classic" + (rail ? " rail" : "")} lang={en ? "en" : "zh-Hant"}>
        <header className="bar">
          <a href="#/" className="brand">
            <FileText /> {t("論文日報", "Paper Daily")}
          </a>
          <form
            className="find"
            onSubmit={(e) => {
              e.preventDefault();
              const typed = searchRef.current?.value.trim() ?? "";
              const parts = /^(?:(\d{4})[-/.])?(\d{1,2})[-/.](\d{1,2})$/u.exec(typed);
              const requested = parts
                ? [parts[1] ?? day.slice(0, 4), parts[2]?.padStart(2, "0"), parts[3]?.padStart(2, "0")].join("-")
                : typed;
              const match = days.find((d) => d.date === requested);
              navigate(
                progress.some((d) => d.date === requested) && !match
                  ? "/archive/" + requested
                  : match
                    ? dayPath(match.date, match.papers === 0)
                    : "/search/" + day + "?q=" + encodeURIComponent(typed),
              );
              searchRef.current?.blur();
            }}
          >
            <Search />
            <input
              ref={searchRef}
              type="search"
              aria-label={t("搜尋論文或日期", "Search papers or dates")}
              key={section + day + (q ?? "")}
              defaultValue={q ?? ""}
              onKeyDown={(e) => {
                if (e.key === "Escape") e.currentTarget.blur();
              }}
              placeholder={t("搜尋論文、文章或日期", "Search papers, articles or dates")}
            />
            <kbd>Ctrl</kbd>
            <kbd>K</kbd>
          </form>
          <div className="row actions">
            <div className="pills">
              <button
                type="button"
                aria-pressed={!en}
                onClick={() => {
                  setLang("zh");
                }}
              >
                中文
              </button>
              <button
                type="button"
                aria-pressed={en}
                onClick={() => {
                  setLang("en");
                }}
              >
                EN
              </button>
            </div>
            <button
              type="button"
              title={t("快捷鍵", "Shortcuts")}
              onClick={() => {
                setHelp(!help);
              }}
            >
              <Keyboard />
            </button>
            <a
              href="https://github.com/DennySORA/daily-paper-report-web"
              target="_blank"
              rel="noreferrer"
              title="GitHub"
            >
              <FileCode />
            </a>
          </div>
        </header>
        <nav aria-label={t("主要導覽", "Navigation")}>
          {menu.map(([id, zh, eng, Icon]) => (
            <a
              key={id}
              aria-current={name[0] === id ? "page" : undefined}
              title={t(zh, eng)}
              href={"#/" + id + (id === "archive" ? "" : "/" + day)}
            >
              <Icon />
              <span>{t(zh, eng)}</span>
            </a>
          ))}
          {!rail && (current || selected) && (
            <Calendar days={days} progress={progress} lang={lang} date={calendarDate} />
          )}
          <button
            className="nav-shrink"
            type="button"
            title={t("切換側欄", "Toggle sidebar")}
            onClick={() => {
              setRail(!rail);
            }}
          >
            {rail ? <PanelLeftOpen /> : <PanelLeftClose />}
            <span>{t("收合側欄", "Collapse sidebar")}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setHelp(!help);
            }}
          >
            <kbd>?</kbd>
            <span>{t("查看快捷鍵", "Keyboard shortcuts")}</span>
          </button>
        </nav>
        <main>
          {active === "archive" && (current || selected) ? (
            <>
              {waiting && section && section !== "archive" && (
                <p className="archive-note">
                  {section === "search"
                    ? t(
                        "目前可搜尋日期，論文與文章將於日報發布後開放搜尋。",
                        "Search by date now. Paper and article search opens after publication.",
                      )
                    : section === "week" || section === "month"
                      ? t(
                          "每日精選發布後，將再評選週報與月報。",
                          "Weekly and monthly reports will follow the daily selections.",
                        )
                      : section === "saved"
                        ? t("日報發布後，即可收藏論文或文章。", "You can save papers and articles once published.")
                        : section === "sources"
                          ? t(
                              "各日的收集進度如下，來源明細將隨日報發布。",
                              "Source details will appear with each daily report.",
                            )
                          : t(
                              "首份日報正在準備中，點選日期查看進度。",
                              "The first issue is in progress. Select a date for details.",
                            )}
                </p>
              )}
              <Archive days={days} progress={progress} date={calendarDate} month={month} lang={lang} />
            </>
          ) : !current ? (
            <div className="box empty">
              {error || (!loaded ? t("讀取中", "Loading") : t("尚無日報", "No daily reports"))}
              <button
                type="button"
                onClick={() => {
                  void refresh();
                }}
              >
                {t("重新載入", "Retry")}
              </button>
            </div>
          ) : active === "week" ? (
            <Period
              days={days}
              progress={progress}
              date={day}
              lang={lang}
              period={section === "month" ? "month" : "week"}
              onPeriod={(kind) => {
                navigate("/" + kind + "/" + day);
              }}
              periods={current.periods === true}
            />
          ) : section === "compare" ? (
            <Compare {...report} shelves={shelves} lang={lang} date={day} />
          ) : (
            <>
              <div className="daily-header row">
                <h1 id="page-title">
                  {active === "papers"
                    ? day + (en ? " · " + currentDate : "（" + currentDate + "）")
                    : t(name[1], name[2])}
                </h1>
                {active === "papers" && at === 0 && <small className="tag">{t("最新", "Latest")}</small>}
                {(active === "papers" || active === "sources") && (
                  <>
                    <button
                      type="button"
                      className="rim"
                      disabled={!days[at + 1]}
                      title={t("前一天", "Previous day")}
                      onClick={() => {
                        jump(at + 1);
                      }}
                    >
                      <ChevronLeft />
                    </button>
                    <DateChoice days={days} date={day} lang={lang} onDate={go} />
                    <button
                      type="button"
                      className="rim"
                      disabled={at <= 0}
                      title={t("後一天", "Next day")}
                      onClick={() => {
                        jump(at - 1);
                      }}
                    >
                      <ChevronRight />
                    </button>
                  </>
                )}
                <span className="push faint" aria-live="polite">
                  {(active === "papers" || active === "sources") &&
                    (current.papers === 0 ? (
                      t("arXiv 休刊日 · 文章 ", "No arXiv announcement · Articles ") + number(current.articles)
                    ) : active === "papers" && current.mode === "preview" ? (
                      t(
                        collectionStatus(current),
                        current.progress?.frozen_at != null
                          ? "Collection frozen · Waiting for dot"
                          : "Checking collection · Waiting for dot",
                      )
                    ) : (
                      <>
                        {t("全文已讀 ", "Full reviews ")}
                        <strong>{number(current.reviewed)}</strong>
                        {t(" 篇", "")}
                        {current.mode === "preview" &&
                          current.reviewed === 0 &&
                          ((current.progress?.initial ?? 0) > 0
                            ? t(" · 初評中", " · Screening")
                            : t(" · 尚未評分", " · Not yet rated"))}
                      </>
                    ))}
                </span>
                {active === "saved" && shelves.compare.length > 0 && (
                  <a className="rim" href={"#/compare/" + day}>
                    {t("查看比較", "Compare")} ({shelves.compare.length})
                  </a>
                )}
                {current.progress?.calendar === true && active === "papers" && (
                  <DailyProgress date={day} days={days} lang={lang} />
                )}
              </div>
              {active === "sources" ? (
                <>
                  <LoadState {...report} lang={lang} />
                  <Sources current={current} sources={report.stories[0]?.sources ?? []} en={en} />
                </>
              ) : (
                <Daily
                  key={section + day}
                  day={current}
                  view={active}
                  article={section === "articles" || (active === "papers" && current.papers === 0)}
                  lang={lang}
                  shelves={shelves}
                  {...report}
                />
              )}
            </>
          )}
        </main>
        <footer className="row">
          {active === "archive" && selected ? (
            <>
              <CalendarRange />{" "}
              {t("點選日期查看進度或已發布的日報", "Select a date for progress or a published report")}
              <span className="push">
                {t("已發布 ", "Published ")}
                {number(days.length)}
                {t(" 份日報", " issues")}
              </span>
            </>
          ) : (
            <>
              <CheckCircle2 />
              {t("收集進度", "Collection")}
              <Clock />
              {current?.progress?.frozen_at?.slice(0, 16).replace("T", " ") ?? day}
              <span>
                {t("論文 ", "Papers ")}
                {number(current?.papers ?? 0)} · {t("文章 ", "Articles ")}
                {number(current?.articles ?? 0)}
              </span>
              <a className="push" href={"#/sources/" + day}>
                {t("來源 ", "Sources ")}
                {report.stories[0]?.sources?.length ?? "—"}
              </a>
            </>
          )}
        </footer>
        {help && (
          <div className="box keyhelp">
            <button
              type="button"
              onClick={() => {
                setHelp(false);
              }}
            >
              ×
            </button>
            <p>Ctrl K · {t("搜尋", "Search")}</p>
            <p>J / K · {t("下一篇 / 上一篇", "Next / Previous")}</p>
            <p>[ / ] · {t("上一日或期 / 下一日或期", "Previous / Next day or issue")}</p>
            <p>O / P · {t("開啟原文 / PDF", "Open article / PDF")}</p>
            <p>S · {t("收藏", "Save")}</p>
            <p>M · {t("標記已讀或未讀", "Mark read or unread")}</p>
            <p>E · {t("新摘要雙語對照", "Bilingual summary")}</p>
            <p>1 / 2 / 3 · {t("全部 / 論文 / 文章", "All / Papers / Articles")}</p>
            <p>U · {t("只看未讀", "Unread only")}</p>
            <p>/ · {t("篩選清單", "Filter list")}</p>
            <p>F · {t("展開或收起清單", "Toggle list")}</p>
            <p>B · {t("展開或收起側欄", "Toggle sidebar")}</p>
          </div>
        )}
        <NoticeStack english={en} />
      </div>
    </Tooltip.Provider>
  );
}
function DateChoice({
  days,
  date,
  lang,
  onDate,
}: {
  days: Day[];
  date: string;
  onDate: (v: string) => void;
  lang: string;
}) {
  const calendarRef = useRef<HTMLDivElement>(null);
  return (
    <div className="pick-day">
      <button type="button" className="rim" title={lang === "en" ? "Calendar" : "月曆"} popoverTarget="pick-date">
        <CalendarRange />
      </button>
      <div id="pick-date" popover="auto" ref={calendarRef}>
        <Calendar
          days={days}
          date={date}
          lang={lang === "en" ? "en" : "zh"}
          onDate={(v) => {
            calendarRef.current?.hidePopover();
            onDate(v);
          }}
        />
      </div>
    </div>
  );
}
function Sources({ current, sources, en }: { current: Day; sources: Source[]; en: boolean }) {
  return (
    <div className="box sources">
      {current.progress?.calendar === true && location.hostname !== "paper.dennysora.me" && (
        <DotDelivery lang={en ? "en" : "zh"} />
      )}
      <h2 className="row">
        {current.date}
        {current.progress?.calendar === true && location.hostname !== "paper.dennysora.me" && (
          <a href="./collection/" className="rim push">
            {en ? "Collection" : "收集進度"}
          </a>
        )}
      </h2>
      <div className="source-row faint">
        <span>{en ? "Source" : "來源"}</span>
        <span>{en ? "Status" : "狀態"}</span>
        <span>{en ? "Collected" : "收集篇數"}</span>
        <span>{en ? "Updated" : "更新時間"}</span>
        <span>{en ? "Original" : "原站"}</span>
      </div>
      <div className="source-row">
        <strong>arXiv</strong>
        <span>
          {current.papers === 0
            ? en
              ? "No announcement"
              : "休刊"
            : current.progress && current.progress.frozen_at == null
              ? en
                ? "Checking"
                : "核對中"
              : en
                ? "Complete"
                : "已核對"}
        </span>
        <a href={"#/papers/" + current.date}>{number(current.candidates)}</a>
        <span>{current.progress?.frozen_at?.slice(0, 16).replace("T", " ") ?? "—"}</span>
        <a href={"https://arxiv.org/catchup/cs/" + current.date + "?abs=True"} target="_blank" rel="noreferrer">
          arXiv · cs
        </a>
      </div>
      {sources.map((s) => (
        <div className="source-row" key={s.source}>
          <strong>{s.source}</strong>
          <span>
            {s.ok ? (s.covered ? (en ? "Complete" : "已核對") : en ? "Pending" : "核對中") : en ? "Failed" : "讀取失敗"}
          </span>
          {s.count > 0 ? (
            <a href={"#/articles/" + current.date + "?topic=" + encodeURIComponent(s.source)}>{s.count}</a>
          ) : (
            <span>0</span>
          )}
          <span>{s.fetched?.slice(0, 16).replace("T", " ") ?? "—"}</span>
          {s.url != null && /^https?:/iu.test(s.url) && (
            <a href={s.url} target="_blank" rel="noreferrer">
              {en ? "Source" : "來源"}
            </a>
          )}
        </div>
      ))}
    </div>
  );
}
