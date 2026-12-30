import { ArrowLeft, ArrowRight, BookMarked, Check, ChevronRight, Layers, Rows3 } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useMemo } from "react";
import type { View } from "../app";
import { reorder, toggle } from "../data/shelves";
import { type Day, type Story, categories, number, score, textOf, weekDay } from "../data/types";
import { Badge, Button, Link } from "../ui/controls";
import { FilterMenu, SearchField } from "../ui/filters";
import { useKeys } from "../ui/keys";
import { Page, Panel, Split, Toolbar } from "../ui/layout";
import { useCurrent, useGrowing, useInspection } from "../ui/lists";
import { buttonLook, cn } from "../ui/look";
import { Select } from "../ui/menus";
import { snappy } from "../ui/motion";
import { useRemembered } from "../ui/remember";
import { here, navigate, useChoice, useParam } from "../ui/route";
import { placed, useSortable } from "../ui/sortable";
import { EmptyState, Region, SkeletonRows } from "../ui/states";
import { SegmentedControl } from "../ui/tabs";
import { Viewer } from "../ui/viewer";
import { type ListProps, LoadState } from "./compare";
import { Facts, RankChange, Reader } from "./reader";

interface LibraryProps extends ListProps {
  title: string;
  day: Day;
  days: Day[];
  scope: Day[];
  view: View;
}
const positions = new Map<string, number>();
const exact = (s: Story) => s.paper?.score ?? -1;
const change = (s: Story) => (s.paper?.initial_rank ?? 0) - (s.paper?.rank ?? 0);
function dimension(s: Story, label: string | undefined) {
  if (label === undefined) return;
  return (
    s.paper?.breakdown?.find((x) => x.label === label)?.score ?? s.paper?.axes?.find((x) => x.label === label)?.score
  );
}
const byTitle = new Intl.Collator("zh-Hant");
const sorts = [
  { id: "default", label: "公告順序" },
  { id: "score", label: "分數最高" },
  { id: "rise", label: "名次上升" },
  { id: "title", label: "標題順序" },
] as const;

function Dates({ day, days, view }: Pick<LibraryProps, "day" | "days" | "view">) {
  const calendar = day.progress?.calendar === true;
  const i = days.indexOf(day);
  const prev = days[i + 1];
  const next = days[i - 1];
  const go = (date: string) => {
    navigate("/" + view + "/" + date);
  };
  return (
    <>
      <Button
        size="icon-sm"
        variant="quiet"
        icon={ArrowLeft}
        aria-label={calendar ? "前一天" : "上一個公告日"}
        disabled={!prev}
        onClick={() => {
          if (prev) go(prev.date);
        }}
      />
      <Select
        label={calendar ? "選擇日期" : "選擇公告日"}
        options={days.map((d) => ({
          id: d.date,
          label: d.date + "　" + weekDay(d.date) + (d.papers === 0 ? " · 休刊" : ""),
        }))}
        value={day.date}
        onChange={go}
      />
      <Button
        size="icon-sm"
        variant="quiet"
        icon={ArrowRight}
        aria-label={calendar ? "後一天" : "下一個公告日"}
        disabled={!next}
        onClick={() => {
          if (next) go(next.date);
        }}
      />
      {next && days[0] && (
        <Link className={cn(buttonLook("quiet", "sm"), "no-underline")} href={"/" + view + "/" + days[0].date}>
          最新
        </Link>
      )}
    </>
  );
}
function Summary({
  story: s,
  custom,
  compact,
  showDate,
  saved,
  read,
}: {
  story: Story;
  custom: string | undefined;
  compact: boolean;
  showDate: boolean;
  saved: boolean;
  read: boolean;
}) {
  const p = s.paper;
  const subscore = dimension(s, custom);
  const excerpt = p?.unrated_reason ?? ((s.summary ?? "") || p?.abstract);
  const authors = p?.authors.join(", ");
  return (
    <>
      {p?.rank != null && (
        <span className="grid w-11 justify-items-center gap-0.5 self-start">
          <span
            className={cn("machine text-metric font-semibold", p.rank <= 3 ? "text-brand-cyan" : "text-fg-secondary")}
          >
            {String(p.rank).padStart(2, "0")}
          </span>
          <RankChange paper={p} />
        </span>
      )}
      {p?.unrated_reason != null && <span className="w-11 text-center text-data text-warning">未評</span>}
      <span className="grid min-w-0 flex-1 gap-1.5">
        <span className="flex min-w-0 items-center gap-2 text-caption">
          {s.mode === "deep-preview" && (p?.insight ?? "") !== "" && <Badge tone="success">中文導讀</Badge>}
          {saved && <BookMarked aria-label="已收藏" className="size-3.5 shrink-0 text-brand-cyan" />}
          {read && <Check aria-label="已讀" className="size-3.5 shrink-0 text-success" />}
          {showDate && p && <time className="machine shrink-0 text-fg-tertiary">{s.date}</time>}
          {p && (
            <span className="flex shrink-0 gap-1">
              {p.categories.slice(0, 2).map((c, i) => (
                <Badge key={c} tone={i === 0 ? "info" : "entity"}>
                  {c}
                </Badge>
              ))}
              {p.categories.length > 2 && (
                <span title={p.categories.join(" · ")} className="self-center text-fg-tertiary">
                  +{p.categories.length - 2}
                </span>
              )}
            </span>
          )}
          {authors !== undefined && (
            <span title={authors} className="min-w-0 truncate text-data text-fg-tertiary">
              {authors}
            </span>
          )}
          {s.article && (
            <>
              <span className="truncate text-file">{s.article.source}</span>
              <time className="machine text-fg-tertiary">{s.article.published.slice(0, 16).replace("T", " ")}</time>
            </>
          )}
        </span>
        <span
          className={cn(
            "font-semibold wrap-anywhere group-hover:text-brand-cyan",
            compact ? "truncate text-body" : "text-reading leading-6",
          )}
          title={s.title}
        >
          {s.title}
        </span>
        {!compact && excerpt !== undefined && (
          <span className="line-clamp-2 text-reading wrap-anywhere text-fg-secondary">{excerpt}</span>
        )}
      </span>
      {p?.score != null ? (
        <span className="machine w-16 shrink-0 self-start text-right text-metric font-semibold text-brand-cyan">
          {score(p.score)}
          {subscore !== undefined && <span className="block text-caption text-entity">{score(subscore)} 分</span>}
        </span>
      ) : (
        <ChevronRight
          aria-hidden
          className="size-4.5 shrink-0 self-center text-fg-tertiary group-hover:text-brand-cyan"
        />
      )}
    </>
  );
}
function query(key: string, value: string) {
  const url = here();
  if (value) url.searchParams.set(key, value);
  else url.searchParams.delete(key);
  navigate(url.pathname + url.search, { replace: true });
}
const search = (text: string) => {
  query("q", text);
};
function target(key: string) {
  const url = here();
  url.searchParams.set("open", key);
  return url.pathname + url.search;
}
function optionsFor(stories: Story[]) {
  const counts = new Map<string, number>();
  for (const s of stories) for (const id of categories(s)) counts.set(id, (counts.get(id) ?? 0) + 1);
  return Array.from(counts, ([id, count]) => ({ id, label: id, count })).sort(
    (a, b) => b.count - a.count || a.id.localeCompare(b.id),
  );
}

export function Library({ day, days, scope, stories, shelves, title, view, pending, failed, retry }: LibraryProps) {
  const [opened, setOpen] = useParam("open");
  const [q] = useParam("q");
  const [tags] = useParam("tags");
  const [read, setRead] = useChoice("state", [
    "all",
    "unread",
    "read",
    "saved",
    "unrated",
    "pending",
    "selected",
  ] as const);
  const [requested] = useParam("order");
  const rated = useMemo(() => stories.find((s) => (s.paper?.axes?.length ?? 0) > 0)?.paper?.axes, [stories]);
  const factors = useMemo(
    () => stories.find((s) => (s.paper?.breakdown?.length ?? 0) > 0)?.paper?.breakdown,
    [stories],
  );
  const custom = factors?.find((a) => a.label === requested)?.label ?? rated?.find((a) => a.label === requested)?.label;
  const sort = custom ?? sorts.find((o) => requested === o.id)?.id ?? "default";
  const [style, setStyle] = useRemembered<"cards" | "rows">("digest.style", "cards");
  const saved = view === "saved";
  const daily = view === "papers" || view === "articles";
  const quiet = view === "papers" && day.progress?.calendar === true && day.papers === 0;
  const articles = view === "articles" || quiet;
  const period = view === "week" || view === "month";
  const look = useMemo(() => new Map(stories.map((s) => [s.key, s])), [stories]);
  const active = opened !== null ? look.get(opened) : undefined;
  const savedSet = useMemo(() => new Set(shelves.saved), [shelves.saved]);
  const readSet = useMemo(() => new Set(shelves.read), [shelves.read]);
  const input = useMemo(() => {
    if (view === "saved") {
      return shelves.saved.flatMap((id) => look.get(id) ?? []);
    }
    if (articles) return stories.filter((s) => s.article);
    if (view === "papers") return stories.filter((s) => s.paper);
    return stories;
  }, [view, stories, shelves.saved, look, articles]);
  const found = useMemo(() => {
    const words = q?.trim().toLowerCase().split(/\s+/u).filter(Boolean) ?? [];
    return input.filter((s) => {
      if (
        s.key !== opened &&
        ((read === "unread" && readSet.has(s.key)) ||
          (read === "read" && !readSet.has(s.key)) ||
          (read === "saved" && !savedSet.has(s.key)) ||
          (read === "selected" && s.paper?.selected !== true) ||
          (read === "unrated" && s.paper?.unrated_reason == null) ||
          (read === "pending" && (!s.paper || s.paper.score != null || s.paper.unrated_reason != null)))
      )
        return false;
      if (words.length === 0) return true;
      const text = textOf(s);
      return words.every((word) => text.includes(word));
    });
  }, [q, input, read, readSet, savedSet, opened]);
  const options = useMemo(() => optionsFor(found), [found]);
  const filter = useMemo(() => tags?.split("|") ?? [], [tags]);
  const ids = useMemo(() => {
    const rows = found.filter((s) => filter.length === 0 || categories(s).some((c) => filter.includes(c)));
    if (sort === "score" || (sort === "default" && period)) rows.sort((a, b) => exact(b) - exact(a));
    if (sort === "rise") rows.sort((a, b) => change(b) - change(a));
    if (custom !== undefined) {
      rows.sort((a, b) => (dimension(b, custom) ?? -1) - (dimension(a, custom) ?? -1) || exact(b) - exact(a));
    }
    if (sort === "title") rows.sort((a, b) => byTitle.compare(a.title, b.title));
    if (view === "papers" || period)
      rows.sort((a, b) => Number(a.paper?.unrated_reason != null) - Number(b.paper?.unrated_reason != null));
    return rows.map((s) => s.key);
  }, [sort, found, filter, period, custom, view]);
  const place = JSON.stringify([day.date, view, q, tags, read, sort, style]);
  const [current, rest] = useCurrent(ids, place);
  const watch = useInspection(rest);
  const inspected = active ?? (current !== null ? look.get(current) : undefined);
  const order = useSortable(
    ids,
    (next) => {
      reorder([...placed(shelves.saved, next)]);
    },
    saved && sort === "default",
  );
  useKeys(
    {
      b: () => {
        if (current !== null) toggle("saved", current);
      },
    },
    opened === null,
  );
  const { count, end } = useGrowing(ids.length, place);
  const restore = useCallback(
    (box: HTMLDivElement | null) => {
      if (!box) return;
      box.scrollTop = positions.get(place) ?? 0;
      return () => {
        positions.set(place, box.scrollTop);
      };
    },
    [place],
  );
  const narrowed = q !== null || tags !== null || read !== "all";
  const note =
    (period ? (scope.at(-1)?.date ?? "") + " 至 " + (scope[0]?.date ?? "") + "　" : "") +
    number(ids.length) +
    " 篇" +
    (saved ? " · 僅存於此瀏覽器" : "");
  const ranked = input.some((s) => s.paper?.score != null);
  const adjusted = input.some((s) => s.mode.startsWith("deep"));
  const ordering: { id: string; label: string }[] = sorts
    .filter(
      (opt) =>
        (ranked && (opt.id !== "rise" || adjusted) && (!(period || daily) || opt.id !== "score")) ||
        opt.id === "default" ||
        opt.id === "title",
    )
    .map((opt) => ({
      ...opt,
      label:
        opt.id === "default"
          ? saved
            ? "自訂順序"
            : period && ranked
              ? "依分數"
              : daily && ranked
                ? "每日排名"
                : "公告順序"
          : opt.label,
    }));
  if (ranked && factors) for (const f of factors) ordering.push({ id: f.label, label: "依" + f.label });
  if (ranked && rated) for (const axis of rated) ordering.push({ id: axis.label, label: "依" + axis.label });
  return (
    <Page
      title={quiet ? "休刊日文章" : title}
      note={note}
      actions={daily || period ? <Dates day={day} days={days} view={view} /> : undefined}
    >
      <Split
        name="papers.details"
        label="詳細資訊"
        size={344}
        min={268}
        max={468}
        rest={630}
        side={
          inspected ? (
            <Facts story={inspected} shelves={shelves} open={!!active} href={target(inspected.key)} />
          ) : (
            <Panel title="詳細資訊">
              <EmptyState title="沒有選取的內容" body="有搜尋結果時，這裡會顯示來源與相關資料。" />
            </Panel>
          )
        }
      >
        <div className="relative grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]">
          <div inert={!!active} className="grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]">
            <Panel raised scroll={false} busy={pending > 0}>
              <Toolbar label="搜尋、篩選與排序" className="gap-x-2 border-b border-line-subtle px-3">
                <SearchField
                  label={articles ? "搜尋文章、來源與摘要" : "搜尋標題、作者、機構與摘要"}
                  value={q ?? ""}
                  onChange={search}
                />
                {options.length > 0 && (
                  <FilterMenu
                    title={articles ? "來源" : view === "papers" ? "研究領域" : "領域與來源"}
                    options={options}
                    value={filter}
                    onChange={(ids) => {
                      query("tags", ids.join("|"));
                    }}
                  />
                )}
                <Select
                  label="閱讀狀態"
                  options={
                    [
                      { id: "all", label: "全部" },
                      { id: "unread", label: "未讀" },
                      { id: "read", label: "已讀" },
                      { id: "saved", label: "已收藏" },
                      ...(read === "selected" || input.some((s) => s.paper?.selected === true)
                        ? ([{ id: "selected", label: "參評書目" }] as const)
                        : []),
                      ...(read === "unrated" || input.some((s) => s.paper?.unrated_reason != null)
                        ? ([{ id: "unrated", label: "未評" }] as const)
                        : []),
                      ...(read === "pending" ||
                      input.some(
                        (s) => s.paper !== undefined && s.paper.score == null && s.paper.unrated_reason == null,
                      )
                        ? ([{ id: "pending", label: "等 dot 打分" }] as const)
                        : []),
                    ] as const
                  }
                  value={read}
                  onChange={setRead}
                />
                <Select
                  label="排序"
                  options={ordering}
                  value={ordering.some((o) => o.id === sort) ? sort : "default"}
                  onChange={(id) => {
                    query("order", id === "default" ? "" : id);
                  }}
                />
                <SegmentedControl
                  label="檢視方式"
                  options={
                    [
                      { id: "cards", label: "摘要", icon: Layers },
                      { id: "rows", label: "精簡", icon: Rows3 },
                    ] as const
                  }
                  value={style}
                  onChange={setStyle}
                />
              </Toolbar>
              <LoadState pending={pending} failed={failed} retry={retry} />
              {opened !== null && !active && pending === 0 && failed.length === 0 && (
                <div role="alert" className="flex items-center gap-2 p-3 text-warning">
                  這份清單找不到指定的內容。
                  <Button
                    size="sm"
                    onClick={() => {
                      setOpen(null);
                    }}
                  >
                    回清單
                  </Button>
                </div>
              )}
              <Region
                state={ids.length > 0 ? "ready" : pending > 0 ? "loading" : failed.length > 0 ? "failed" : "empty"}
                loading={<SkeletonRows label="讀取日報" />}
                failed={<EmptyState title="暫時讀不到這份日報" body="可以重試或先瀏覽其他公告日。" />}
                empty={
                  narrowed ? (
                    <EmptyState title="沒有相符的內容" body="調整搜尋文字或縮減篩選條件。">
                      <Button
                        onClick={() => {
                          navigate(here().pathname, { replace: true });
                        }}
                      >
                        清除全部條件
                      </Button>
                    </EmptyState>
                  ) : (
                    <EmptyState
                      title={saved ? "尚無收藏" : "這一天沒有收錄的內容"}
                      body={saved ? "選一篇論文或文章，按下收藏或 B 鍵。" : "可以從其他公告日繼續閱讀。"}
                    >
                      <Link href="/" className={cn(buttonLook("primary"), "no-underline")}>
                        開啟最新日報
                      </Link>
                    </EmptyState>
                  )
                }
              >
                <motion.div layoutScroll ref={restore} {...watch} className="min-h-0 flex-1 overflow-y-auto">
                  <ol {...order.list} aria-label={title} className="m-0 list-none divide-y divide-line-subtle p-0">
                    {order.ids.slice(0, count).map((key, index) => {
                      const story = look.get(key);
                      if (!story) return null;
                      return (
                        <motion.li
                          key={key}
                          layout="position"
                          layoutDependency={order.held ?? place}
                          transition={snappy}
                          data-record={key}
                          data-held={order.held === key ? "" : undefined}
                          style={{ "--i": index }}
                          className={cn(
                            "group min-w-0 animate-row-in transition-colors hover:bg-brand-blue/8",
                            key === current && "bg-brand-blue/10 shadow-[inset_3px_0_0_var(--color-brand-cyan)]",
                          )}
                        >
                          <Link
                            href={target(key)}
                            aria-current={current === key ? "true" : undefined}
                            data-item={key}
                            className={cn(
                              "flex min-w-0 items-start gap-4 px-5 text-fg no-underline focus-visible:-outline-offset-2",
                              style === "rows" ? "py-2.5" : "py-4",
                            )}
                            onClick={(e) => {
                              if (window.getSelection()?.isCollapsed === false) e.preventDefault();
                            }}
                          >
                            <Summary
                              story={story}
                              custom={custom}
                              compact={style === "rows"}
                              showDate={!daily}
                              saved={savedSet.has(key)}
                              read={readSet.has(key)}
                            />
                          </Link>
                        </motion.li>
                      );
                    })}
                  </ol>
                  <div ref={end} aria-hidden />
                </motion.div>
              </Region>
            </Panel>
          </div>
          <Viewer
            item={active?.key ?? null}
            name={active?.paper?.id ?? active?.article?.source ?? ""}
            back={title}
            ids={ids}
            onStep={setOpen}
            onClose={() => {
              setOpen(null);
            }}
          >
            {active && <Reader story={active} />}
          </Viewer>
        </div>
      </Split>
    </Page>
  );
}
