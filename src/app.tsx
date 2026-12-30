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
import { Compare } from "./screens/compare";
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
  const [, section = "", date] = usePath().split("/");
  const [lang, setLang] = useRemembered<"zh" | "en">("daily.language", "zh");
  const [rail, setRail] = useRemembered("daily.rail", false);
  const [help, setHelp] = useState(false);
  const { days, loaded, error } = useIndex();
  const current = days.find((d) => d.date === date) ?? days[0];
  const shelves = useShelves();
  const [q] = useParam("q");
  const [term, setTerm] = useState(q ?? "");
  const searchRef = useRef<HTMLInputElement>(null);
  const en = lang === "en";
  const t = (zh: string, eng: string) => (en ? eng : zh);
  const active =
    section === "articles"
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
  const day = current?.date ?? "";
  const go = (value: string) => {
    navigate(active === "sources" ? "/sources/" + value : dayPath(value, section === "articles"));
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
    "?": () => {
      setHelp(!help);
    },
    escape: () => {
      setHelp(false);
    },
    "[": () => {
      jump(at + 1);
    },
    "]": () => {
      jump(at - 1);
    },
  });
  useEffect(() => {
    document.title = name[en ? 2 : 1] + " · " + day + " | " + (en ? "Paper Daily" : "論文日報");
  }, [en, name, day]);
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
              const typed = term.trim();
              navigate(days.some((d) => d.date === typed) ? dayPath(typed) : "/search?q=" + encodeURIComponent(typed));
              searchRef.current?.blur();
            }}
          >
            <Search />
            <input
              ref={searchRef}
              type="search"
              aria-label={t("搜尋論文或日期", "Search papers or dates")}
              value={term}
              onChange={(e) => {
                setTerm(e.target.value);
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
              href={"#/" + id + "/" + day}
            >
              <Icon />
              <span>{t(zh, eng)}</span>
            </a>
          ))}
          {!rail && current && <Calendar days={days} lang={lang} date={day} />}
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
          {!current ? (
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
          ) : active === "archive" ? (
            <Archive days={days} date={day} lang={lang} />
          ) : active === "week" ? (
            <Period
              days={days}
              date={day}
              lang={lang}
              period={section === "month" ? "month" : "week"}
              onPeriod={(kind) => {
                navigate("/" + kind + "/" + day);
              }}
              periods={current.periods === true}
            />
          ) : section === "compare" ? (
            <Compare {...report} shelves={shelves} />
          ) : (
            <>
              <div className="daily-header row">
                <h1 id="page-title">{active === "papers" ? day + "（" + currentDate + "）" : t(name[1], name[2])}</h1>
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
                <span className="push faint">
                  {active === "papers" &&
                    (current.papers === 0
                      ? t("休刊日", "No announcement")
                      : current.mode === "preview"
                        ? t(
                            collectionStatus(current),
                            current.progress?.frozen_at != null
                              ? "Collection frozen · Waiting for dot"
                              : "Checking collection · Waiting for dot",
                          )
                        : t("全文已讀 ", "Full reviews ") + number(current.reviewed))}
                </span>
                {current.progress && !en && <DailyProgress date={day} days={days} />}
              </div>
              {active === "sources" ? (
                <Sources current={current} sources={report.stories[0]?.sources ?? []} en={en} />
              ) : (
                <Daily
                  key={section + day + (q ?? "")}
                  day={current}
                  view={active}
                  article={section === "articles"}
                  lang={lang}
                  shelves={shelves}
                  {...report}
                />
              )}
            </>
          )}
        </main>
        <footer className="row">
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
            <p>[ / ] · {t("前一天 / 後一天", "Previous / Next day")}</p>
            <p>B · {t("收藏", "Save")}</p>
          </div>
        )}
        <NoticeStack />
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
      <h2 className="row">
        {current.date}
        {current.progress?.calendar === true && (
          <a href="./collection/" className="rim push">
            {en ? "Collection" : "收集進度"}
          </a>
        )}
      </h2>
      <div className="source-row">
        <span>arXiv</span>
        <span>{number(current.papers)}</span>
      </div>
      {sources.map((s) => (
        <div className="source-row" key={s.source}>
          <strong>{s.source}</strong>
          <span>
            {s.ok ? (s.covered ? (en ? "Complete" : "已核對") : en ? "Pending" : "核對中") : en ? "Failed" : "讀取失敗"}
          </span>
          <span>{s.count}</span>
          <span>{s.fetched?.slice(0, 16).replace("T", " ")}</span>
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
