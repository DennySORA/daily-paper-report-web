import {
  Bookmark,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  Columns2,
  FileText,
  Globe,
  ListOrdered,
  Newspaper,
  RefreshCw,
  Search,
  Telescope,
} from "lucide-react";
import { lazy, Suspense, useEffect, useMemo } from "react";
import { useShelves } from "./data/shelves";
import { refresh, useIndex, useReports } from "./data/store";
import { type Day, dayPath, label, number, weekDay } from "./data/types";
import { DailyProgress } from "./screens/progress";
import { Library } from "./screens/library";
import { Changes } from "./screens/changes";
import { Compare } from "./screens/compare";
import { Button, Link } from "./ui/controls";
import { Page, Panel } from "./ui/layout";
import { buttonLook } from "./ui/look";
import { usePath } from "./ui/route";
import { type Place, Reading, Shell } from "./ui/shell";
import { EmptyState, Failure, SkeletonRows } from "./ui/states";

const SceneCanvas = lazy(() => import("./scenes/scene-canvas"));
const names = {
  papers: "論文日報",
  articles: "技術文章",
  search: "跨日搜尋",
  saved: "我的收藏",
  compare: "並排比較",
  week: "每週回顧",
  month: "整月回顧",
  changes: "改版對照",
};
const pages = Object.keys(names);
export type View = keyof typeof names;
const valid = (view: string): view is View => pages.includes(view);

function monday(day: string) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}
function inScope(view: View, days: Day[], day: Day, items: string[]) {
  switch (view) {
    case "papers":
    case "changes":
    case "articles":
      return [day];
    case "week":
      return days.filter((d) => monday(d.date) === monday(day.date));
    case "month":
      return days.filter((d) => d.date.startsWith(day.date.slice(0, 7)));
    case "saved":
    case "compare": {
      const dates = new Set(items.map((item) => item.slice(0, 10)));
      return days.filter((d) => dates.has(d.date));
    }
    case "search":
      return days;
  }
}

export function App() {
  const path = usePath();
  const [, section = "", requested] = path.split("/");
  const view = valid(section) ? section : "papers";
  const across = view !== "papers" && view !== "articles" && view !== "changes";
  const { days, loading, error, loaded } = useIndex();
  const comparison = days.find((d) => d.progress !== undefined && d.comparison !== undefined);
  const day =
    view === "changes"
      ? requested === undefined || requested === comparison?.date
        ? comparison
        : undefined
      : requested === undefined
        ? days[0]
        : days.find((d) => d.date === requested);
  const shelves = useShelves();
  const selected = view === "compare" ? shelves.compare : shelves.saved;
  const scope = useMemo(() => (day ? inScope(view, days, day, selected) : []), [days, day, view, selected]);
  const { stories, failed, pending, retry } = useReports(scope);
  const current = day?.date ?? "";
  const article = view === "articles";
  useEffect(() => {
    document.title = names[view] + (day && !across ? " · " + day.date : "") + " | 每日論文報";
  }, [view, day, across]);
  const places: Place[] = [
    { href: dayPath(current), label: names.papers, icon: ListOrdered, count: day?.papers ?? 0 },
    { href: dayPath(current, true), label: names.articles, icon: Globe, count: day?.articles ?? 0 },
    { href: "/search", label: names.search, icon: Search },
    { href: "/saved", label: names.saved, icon: Bookmark, count: shelves.saved.length },
    { href: "/compare", label: names.compare, icon: Columns2, count: shelves.compare.length },
    { href: "/week/" + current, label: names.week, icon: ChartNoAxesCombined },
    { href: "/month/" + current, label: names.month, icon: Telescope },
    ...(comparison ? [{ href: "/changes/" + comparison.date, label: names.changes, icon: ChartNoAxesCombined }] : []),
    ...days.map(({ date, papers, articles }) => ({
      label: date.slice(5).replace("-", " / ") + "　" + weekDay(date),
      href:
        "/" + (article ? "articles" : view === "week" || view === "month" ? view : "papers") + "/" + date + "?archive",
      icon: FileText,
      count: article ? articles : papers,
      group: { icon: CalendarDays, label: date.slice(0, 4) + " 年 " + date.slice(5, 7) + " 月" },
    })),
  ];
  const active = places[pages.indexOf(view)]?.href ?? "/";
  const status = (
    <>
      {!across && day && <Reading icon={CalendarDays} label="公告日" value={day.date} />}
      {!across && day && (
        <Reading
          icon={BookOpen}
          label={
            day.progress?.stage === "first"
              ? "初評已凍結"
              : day.progress?.weighted === false && day.mode === "initial-preview"
                ? "僅模型初評"
                : label[day.mode]
          }
          tone={day.mode.endsWith("preview") ? "warning" : "action"}
        />
      )}
      {across && scope.length > 0 && (
        <Reading
          icon={CalendarDays}
          label="收錄範圍"
          value={(scope.at(-1)?.date ?? "") + " — " + (scope[0]?.date ?? "")}
        />
      )}
      {across && scope.some((d) => d.mode.endsWith("preview")) && (
        <Reading icon={BookOpen} label="內網預覽" tone="warning" />
      )}
      {!across && day && <Reading icon={FileText} label="候選" value={number(day.candidates)} />}
      {!across && day?.progress?.stage === "collect" && (
        <>
          <Reading icon={BookOpen} label="初評" value={number(day.progress.initial ?? 0)} />
          {(day.progress.unrated ?? 0) > 0 && (
            <Reading icon={FileText} label="未評" value={number(day.progress.unrated ?? 0)} />
          )}
          <Reading icon={Search} label="已查機構" value={number(day.progress.bylines ?? 0)} />
        </>
      )}
      {!across && day?.progress?.stage === "second" && (
        <Reading
          icon={BookOpen}
          label="已翻譯"
          value={number(day.progress.translations ?? 0) + " / " + number(day.papers - (day.progress.unrated ?? 0))}
        />
      )}
      {!across && day && day.reviewed > 0 && (
        <Reading icon={ListOrdered} label="已讀全文" value={number(day.reviewed)} />
      )}
      {day && <Reading icon={Newspaper} label="公告日數" value={number(days.length)} />}
      <Button
        variant="quiet"
        icon={RefreshCw}
        size="icon-sm"
        aria-label="更新日報清單"
        pending={loading}
        onClick={() => {
          void refresh();
        }}
      />
      {day?.progress && <DailyProgress date={day.date} />}
    </>
  );
  return (
    <Shell
      path={active}
      places={places}
      link={DayLink}
      name="每日論文報"
      status={status}
      scene={
        <Suspense>
          <SceneCanvas
            view={pages.indexOf(view)}
            activity={pending > 0 ? "busy" : "idle"}
            successes={shelves.saved.length}
            light={0.8}
          />
        </Suspense>
      }
    >
      {!day || (!valid(section) && section !== "") || path.split("/").length > 3 ? (
        <Page title="每日論文報">
          <Panel>
            {!loaded && !error ? (
              <SkeletonRows label="讀取公告日" />
            ) : error ? (
              <Failure title="無法讀取日報" body="目前連不上日報清單。">
                <Button
                  onClick={() => {
                    void refresh();
                  }}
                >
                  重試
                </Button>
              </Failure>
            ) : days.length === 0 ? (
              <EmptyState title="尚無已發佈的日報" body="日報完成後會出現在這裡。">
                <Button
                  onClick={() => {
                    void refresh();
                  }}
                >
                  重新整理
                </Button>
              </EmptyState>
            ) : (
              <EmptyState title="找不到這份日報" body="這個網址沒有對應的公告日。">
                <Link href="/" className={buttonLook("primary")}>
                  開啟最新日報
                </Link>
              </EmptyState>
            )}
          </Panel>
        </Page>
      ) : view === "changes" ? (
        <Changes key={day.date} day={day} stories={stories} pending={pending} failed={failed} retry={retry} />
      ) : view === "compare" ? (
        <Compare stories={stories} shelves={shelves} pending={pending} failed={failed} retry={retry} />
      ) : (
        <Library
          view={view}
          title={names[view]}
          day={day}
          days={days}
          scope={scope}
          stories={stories}
          shelves={shelves}
          pending={pending}
          failed={failed}
          retry={retry}
        />
      )}
    </Shell>
  );
}

function DayLink({ href = "", ...props }: React.ComponentProps<"a">) {
  const path = usePath();
  const date = href.endsWith("?archive") ? href.slice(0, -8) : null;
  return (
    <Link
      {...props}
      href={date ?? href}
      className={(props.className ?? "") + (date !== null && path === date ? " bg-brand-blue/10 text-brand-cyan" : "")}
    />
  );
}
