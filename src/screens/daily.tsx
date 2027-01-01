import { Paragraphs } from "./paragraphs";
import {
  Bookmark,
  CheckCircle,
  Circle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Link2,
  ExternalLink,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
} from "lucide-react";
import { Fragment, useMemo, useEffect, useState, useRef, type Ref } from "react";
import {
  type Notes,
  type Day,
  type Story,
  score,
  number,
  textOf,
  categories,
  isBehind,
  isRated,
  reviewOf,
} from "../data/types";
import { type Shelves, toggle } from "../data/shelves";
import { useParam, updateQuery } from "../ui/route";
import { useGrowing } from "../ui/lists";
import { useKeys } from "../ui/keys";
import { useRemembered } from "../ui/remember";
import { copyAndTell } from "../ui/clipboard";
import { type ListProps, LoadState } from "./compare";
import { Weights } from "./weights";

import { type Lang, axisName, copyLink, reviewParts, say, stageOf, titleOf } from "../data/reading";
interface Sample {
  paper: { id: string };
  axes: { label: string; weight: number }[];
  deep: Notes & { scores: number[] };
  zh: Notes & { title_zh?: string };
  translator?: string;
}
function validSample(input: unknown): input is Sample {
  const notes = (v: unknown): v is Notes =>
    v != null &&
    typeof v === "object" &&
    "comments" in v &&
    Array.isArray(v.comments) &&
    v.comments.length === 8 &&
    v.comments.every((c: unknown) => typeof c === "string") &&
    "insight" in v &&
    typeof v.insight === "string" &&
    "overview" in v &&
    typeof v.overview === "string" &&
    "details" in v &&
    typeof v.details === "string" &&
    "summary" in v &&
    typeof v.summary === "string";
  return (
    input != null &&
    typeof input === "object" &&
    "paper" in input &&
    input.paper != null &&
    typeof input.paper === "object" &&
    "id" in input.paper &&
    typeof input.paper.id === "string" &&
    "axes" in input &&
    Array.isArray(input.axes) &&
    input.axes.length === 8 &&
    input.axes.every(
      (a: unknown) =>
        a != null &&
        typeof a === "object" &&
        "label" in a &&
        typeof a.label === "string" &&
        "weight" in a &&
        Number.isFinite(a.weight),
    ) &&
    "zh" in input &&
    notes(input.zh) &&
    (!("title_zh" in input.zh) || typeof input.zh.title_zh === "string") &&
    "deep" in input &&
    notes(input.deep) &&
    "scores" in input.deep &&
    Array.isArray(input.deep.scores) &&
    input.deep.scores.length === 8 &&
    input.deep.scores.every(Number.isFinite)
  );
}
function useSample(local: boolean) {
  const [sample, setSample] = useState<Sample>();
  useEffect(() => {
    if (!local) return;
    const controller = new AbortController();
    void fetch("./sample/sample.json", { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        if (r.ok) {
          const data: unknown = await r.json();
          if (validSample(data)) setSample(data);
        }
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
    };
  }, [local]);
  return local ? sample : undefined;
}
function sampleFor(s: Story, sample: Sample | undefined) {
  return s.mode === "preview" &&
    s.date === "2026-12-01" &&
    s.paper &&
    s.paper.score == null &&
    s.paper.unrated_reason == null &&
    sample?.paper.id === s.paper.id
    ? sample
    : undefined;
}
const timeOf = (s: Story) => s.article?.published.replace("T", " ").slice(0, 16);
/** Read in full before what only a beginning stands for, and that before what has no score. */
function byScore(a: Story, b: Story) {
  const level = (s: Story) => {
    const r = reviewOf(s);
    return r?.score == null ? 2 : r.deep_read === false || isBehind(s) ? 1 : 0;
  };
  return level(a) - level(b) || (reviewOf(b)?.score ?? -1) - (reviewOf(a)?.score ?? -1);
}

function Row({
  story: s,
  lang,
  dated,
  current,
  saved,
  seen,
  index,
  ref,
  onOpen,
}: {
  story: Story;
  lang: Lang;
  /** Names the day as well, in a list over several days. */
  dated: boolean;
  current: boolean;
  saved: boolean;
  seen: boolean;
  /** Its place behind the row that opened it, for the way it comes in. */
  index: number;
  ref: Ref<HTMLButtonElement>;
  onOpen: (key: string) => void;
}) {
  const t = say(lang);
  const p = s.paper;
  const r = reviewOf(s);
  const title = titleOf(s, lang);
  const said = r?.unrated_reason != null ? t("未評", "Unrated") + " · " + r.unrated_reason : s.article?.note;
  return (
    <button
      type="button"
      ref={ref}
      style={{ "--i": index }}
      aria-current={current ? "true" : undefined}
      onClick={() => {
        onOpen(s.key);
      }}
    >
      <span className="mark">
        {r?.rank != null ? "#" + String(r.rank) : p?.place === undefined ? null : t("補讀", "Later")}
        {saved ? <Bookmark /> : seen ? <CheckCircle /> : <i />}
      </span>
      <span>
        <strong>{title}</strong>
        <em>{title === s.title ? (p?.authors.join(", ") ?? timeOf(s)) : s.title}</em>
        <small>
          {r?.score != null && (
            <b>
              <progress max="100" value={r.score} /> {score(r.score)}{" "}
            </b>
          )}
          {/* Says what is not the rule: a paper that nobody read in full, and an article that was read and still not kept. */}
          {(p ? p.deep_read === false : r?.deep_read === true && isBehind(s)) && <span>{stageOf(s, lang)} · </span>}
          {dated ? s.date + " · " : ""}
          {p && <span>arXiv · </span>}
          {categories(s).join(" · ")}
        </small>
        {said !== undefined && said !== "" && <span className="said">{said}</span>}
      </span>
    </button>
  );
}

export function Daily({
  day,
  view,
  article,
  lang,
  shelves,
  stories,
  pending,
  failed,
  unrated,
  retry,
}: ListProps & {
  day: Day;
  view: string;
  article: boolean;
  lang: Lang;
  /** Why the ratings of the articles could not be read. */
  unrated?: string | undefined;
}) {
  const t = say(lang);
  const [open, setOpen] = useParam("open");
  const [q] = useParam("q");
  const [section] = useParam("tab");
  const [filter] = useParam("filter");
  const [category] = useParam("topic");
  const [status] = useParam("unread");
  const [sort] = useParam("order");
  const tab = section ?? (article ? "article" : "all");
  const query = view === "search" ? (q ?? "") : (filter ?? "");
  const topic = category ?? "";
  const unread = status === "1";
  const order = sort ?? "default";
  const fieldRef = useRef<HTMLInputElement>(null);
  const choose = (id: string) => {
    updateQuery({ topic: null, tab: id, open: null });
  };
  const [hidden, hide] = useRemembered("daily.hide", false);
  const sample = useSample(day.progress?.calendar === true && (view !== "papers" || day.date === "2026-12-01"));
  const base = useMemo(() => {
    const title = sample?.zh.title_zh?.trim() ?? "";
    const entries =
      title === ""
        ? stories
        : stories.map((s) => (s.paper && sampleFor(s, sample) ? { ...s, paper: { ...s.paper, title_zh: title } } : s));
    if (view !== "saved") return entries;
    const byKey = new Map(entries.map((s) => [s.key, s]));
    return shelves.saved.flatMap((k) => {
      const s = byKey.get(k);
      return s ? [s] : [];
    });
  }, [stories, view, shelves.saved, sample]);
  // What was saved was picked by hand, so nothing of it hides.
  const folds = view !== "saved";
  const papers = useMemo(() => base.filter((s) => s.paper).length, [base]);
  const articles = useMemo(
    () => base.filter((s) => s.article !== undefined && !(folds && isBehind(s))).length,
    [base, folds],
  );
  const group = useMemo(
    () => (tab === "all" ? base : base.filter((s) => (tab === "paper" ? s.paper : s.article))),
    [base, tab],
  );
  const topics = useMemo(() => [...new Set(group.flatMap(categories))].sort(), [group]);
  const seen = useMemo(() => new Set(shelves.read), [shelves.read]);
  const terms = useMemo(() => query.toLowerCase().split(/\s+/u).filter(Boolean), [query]);
  /** Everything that fits, and how much of it stands in front of the row that holds the others. */
  const [rows, front] = useMemo(() => {
    const found = group.filter(
      (s) =>
        (!unread || !seen.has(s.key)) &&
        (!topic || categories(s).includes(topic)) &&
        terms.every((term) => textOf(s).includes(term)),
    );
    if (order === "title") found.sort((a, b) => titleOf(a, lang).localeCompare(titleOf(b, lang)));
    if (order === "score") found.sort(byScore);
    if (!folds) return [found, found.length] as const;
    const kept = found.filter((s) => !isBehind(s));
    return [[...kept, ...found.filter(isBehind)], kept.length] as const;
  }, [group, terms, unread, seen, order, lang, topic, folds]);
  const place = tab + topic + query + order + String(unread);
  const [others, setOthers] = useRemembered("daily.others", false);
  /** A search or a source opens the others by itself. This is the one in which they were closed again. */
  const [shut, setShut] = useState<string | null>(null);
  const narrowed = terms.length > 0 || topic !== "";
  const unfolded = narrowed ? shut !== place : others;
  const listed = unfolded ? rows.length : front;
  const found = rows.findIndex((s) => s.key === open);
  /** What is being read may lie in the closed row, for example after a link. Then the steps go on in there. */
  const behind = found >= front;
  const reach = behind ? rows.length : listed;
  const at = Math.max(0, found);
  const item = at < reach ? rows[at] : undefined;
  const graded = base.some(isRated);
  /** One line stands before the first article: that they are not rated yet, or below papers that their ranks begin anew. */
  const noted =
    view === "papers" && (tab === "article" || order === "default")
      ? rows.slice(0, front).find((s) => s.article !== undefined && !(graded && rows[0]?.paper === undefined))
      : undefined;
  const adjust = (values: Record<string, string | null>) => {
    updateQuery({ ...values, open: item?.key ?? open });
  };
  const reset = () => {
    adjust({ q: null, filter: null, topic: null, tab: "all", unread: null, order: null });
  };
  const setUnread = (v: boolean) => {
    adjust({ unread: v ? "1" : null });
  };
  const middle = Math.min(at, listed);
  const { count, end } = useGrowing(listed - middle, place);
  const { count: above, end: begin } = useGrowing(middle, place);
  const start = Math.max(0, middle - above);
  const stop = Math.min(listed, middle + count);
  const inside = unfolded || !folds ? group : group.filter((s) => !isBehind(s));
  const shownCount = inside.reduce((n, s) => (seen.has(s.key) ? n + 1 : n), 0);
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const node = activeRef.current;
    if (!node?.parentElement) return;
    const row = node.getBoundingClientRect();
    const list = node.parentElement.getBoundingClientRect();
    // The row above the others stays at the top while one scrolls through them, with 6 px on either side.
    const cover = behind ? node.parentElement.querySelector<HTMLElement>(".others") : null;
    const lid = cover && cover !== node ? cover.offsetHeight + 12 : 0;
    // Above the first one there may be a line of words.
    if (at === 0) node.parentElement.scrollTop = 0;
    else if (row.top < list.top + lid) node.parentElement.scrollTop += row.top - list.top - lid;
    else if (row.bottom > list.bottom) node.parentElement.scrollTop += row.bottom - list.bottom;
  }, [item, hidden, at, behind]);
  const step = (dir: number) => {
    const next = at + dir < reach ? rows[at + dir] : undefined;
    if (next) setOpen(next.key);
  };
  const fold = (row: HTMLElement) => {
    if (narrowed) setShut(unfolded ? place : null);
    else setOthers(!others);
    if (unfolded) return;
    // They open below the edge of the list, so the list goes to them.
    requestAnimationFrame(() => {
      if (behind) activeRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      else row.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  };
  const entry = (s: Story, index: number) => (
    <Fragment key={s.key}>
      {s === noted && (
        <div className="remark" role={graded ? undefined : "status"}>
          {graded
            ? t("以下是文章，名次另外排。", "Articles from here on, with ranks of their own.")
            : day.rated === undefined
              ? t(
                  "這一期的文章還沒評分，照發布時間排列。",
                  "The articles of this issue are not rated yet. Newest first.",
                )
              : unrated === undefined
                ? t("正在讀取文章評分。", "Loading the ratings of the articles.")
                : t("文章評分讀不到，先照發布時間排列。", "The ratings could not be read. Newest first.")}
          {!graded && unrated !== undefined && (
            <button type="button" title={unrated} onClick={retry}>
              {t("重試", "Retry")}
            </button>
          )}
        </div>
      )}
      <Row
        story={s}
        lang={lang}
        dated={s.date !== day.date || view !== "papers"}
        current={s === item}
        saved={shelves.saved.includes(s.key)}
        seen={seen.has(s.key)}
        index={index}
        ref={s === item ? activeRef : null}
        onOpen={setOpen}
      />
    </Fragment>
  );
  const next = () => {
    step(1);
  };
  const prev = () => {
    step(-1);
  };
  useKeys({
    j: next,
    k: prev,
    arrowdown: next,
    arrowup: prev,
    s: () => {
      if (item) toggle("saved", item.key);
    },
    m: () => {
      if (item) toggle("read", item.key);
    },
    o: () => {
      if (item) window.open(item.url, "_blank", "noopener,noreferrer");
    },
    p: () => {
      if (item?.paper) window.open(item.paper.pdf_url, "_blank", "noopener,noreferrer");
    },
    f: () => {
      hide(!hidden);
    },
    u: () => {
      setUnread(!unread);
    },
    "1": () => {
      choose("all");
    },
    "2": () => {
      choose("paper");
    },
    "3": () => {
      choose("article");
    },
    "/": () => {
      if (hidden) hide(false);
      requestAnimationFrame(() => {
        fieldRef.current?.focus();
        fieldRef.current?.select();
      });
    },
  });
  return (
    <div className="workspace">
      {!hidden && (
        <aside className="box choices">
          <div className="filters">
            <div className="pills">
              {(
                [
                  ["all", t("全部", "All"), papers + articles],
                  ["paper", t("論文", "Papers"), papers],
                  ["article", t("文章", "Articles"), articles],
                ] as const
              ).map(([id, label, n]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={tab === id}
                  onClick={() => {
                    choose(id);
                  }}
                >
                  {label} <span>{number(n)}</span>
                </button>
              ))}
            </div>
            <div className="row">
              <label className="local-search">
                <Search />
                <input
                  type="search"
                  aria-label={t("篩選清單", "Filter list")}
                  placeholder={
                    tab === "article"
                      ? t("篩選標題、來源、評語", "Filter title or review")
                      : t("篩選標題、作者、主題", "Filter title, author, topic")
                  }
                  ref={fieldRef}
                  value={query}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") e.currentTarget.blur();
                  }}
                  onChange={(e) => {
                    adjust({ [view === "search" ? "q" : "filter"]: e.target.value });
                  }}
                />
              </label>
              <select
                aria-label={t("篩選主題", "Filter topic")}
                value={topic}
                onChange={(e) => {
                  adjust({ topic: e.target.value });
                }}
              >
                <option value="">
                  {tab === "article" ? t("全部來源", "All sources") : t("全部主題", "All topics")}
                </option>
                {topics.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="row faint">
              <label>
                <input
                  type="checkbox"
                  checked={unread}
                  onChange={(e) => {
                    setUnread(e.target.checked);
                  }}
                />{" "}
                {t("只看未讀", "Unread")}
              </label>
              <span>
                {number(listed)} / {number(inside.length)}
                {shownCount > 0 && (
                  <small>
                    {" "}
                    · {t("已讀", "Read")} {number(shownCount)}
                  </small>
                )}
              </span>
              <label className="push">
                {t("排序", "Sort")}{" "}
                <select
                  value={order}
                  onChange={(e) => {
                    adjust({ order: e.target.value });
                  }}
                >
                  <option value="default">{t("原始排序", "Default")}</option>
                  <option value="title">{t("標題", "Title")}</option>
                  {base.some((s) => reviewOf(s)?.score != null) && <option value="score">{t("分數", "Score")}</option>}
                </select>
              </label>
            </div>
          </div>
          <LoadState lang={lang} pending={pending} failed={failed} retry={retry} />
          <div className="story-list">
            {start > 0 && <div ref={begin} />}
            {rows.slice(start, Math.min(stop, front)).map((s) => entry(s, 0))}
            {rows.length > front && stop >= front && (
              <button
                type="button"
                className="others"
                aria-expanded={unfolded}
                ref={behind && !unfolded ? activeRef : null}
                aria-current={behind && !unfolded ? "true" : undefined}
                onClick={(e) => {
                  fold(e.currentTarget);
                }}
              >
                <ChevronDown />
                {rows.slice(front).some((s) => reviewOf(s)?.score != null)
                  ? t(
                      "其他 " + number(rows.length - front) + " 篇，分數較低",
                      "Others with lower scores: " + number(rows.length - front),
                    )
                  : t(
                      "其他 " + number(rows.length - front) + " 篇，沒有評分",
                      "Others without a score: " + number(rows.length - front),
                    )}
              </button>
            )}
            {rows.slice(Math.max(start, front), stop).map((s, i) => entry(s, i))}
            <div ref={end} />
          </div>
        </aside>
      )}
      <section className="box reader">
        <div className="row reader-bar">
          <button
            type="button"
            onClick={() => {
              hide(!hidden);
            }}
          >
            {hidden ? <PanelLeftOpen /> : <PanelLeftClose />}
            {hidden ? t("展開清單", "Show list") : t("收起清單", "Hide list")}
          </button>
          {shelves.compare.length > 0 && view !== "saved" && (
            <a href={"#/compare/" + (item?.date ?? day.date)}>
              {t("查看比較", "View comparison")} ({shelves.compare.length})
            </a>
          )}
          <span className="push">
            {item ? number(at + 1) : 0} / {number(reach)}
          </span>
          <button type="button" title={t("上一篇", "Previous")} disabled={at === 0} onClick={prev}>
            <ChevronLeft />
          </button>
          <button type="button" title={t("下一篇", "Next")} disabled={at + 1 >= reach} onClick={next}>
            <ChevronRight />
          </button>
        </div>
        {item ? (
          <Reading story={item} key={item.key} lang={lang} shelves={shelves} sample={sampleFor(item, sample)} />
        ) : (
          <div className="empty">
            {pending > 0
              ? t("讀取中", "Loading")
              : view === "saved" && base.length === 0
                ? t("尚未收藏。按 S 或「收藏」儲存論文與文章。", "Press S or Save to keep a paper or article here.")
                : t("沒有符合條件的內容", "No matches")}
            {pending === 0 && base.length > 0 && (
              <button type="button" className="clear-filters" onClick={reset}>
                {t("清除篩選", "Reset filters")}
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export function Reading({
  story: s,
  lang,
  shelves,
  sample,
  period = false,
}: {
  story: Story;
  lang: Lang;
  shelves: Shelves;
  sample?: Sample | undefined;
  /** In a weekly or monthly report the earlier rank is that of its own day. */
  period?: boolean;
}) {
  const t = say(lang);
  const p = s.paper;
  const a = s.article;
  const r = reviewOf(s);
  const rated = p !== undefined || isRated(s);
  const read = shelves.read.includes(s.key);
  const saved = shelves.saved.includes(s.key);
  const title = titleOf(s, lang);
  const notes = sample ? (lang === "zh" ? sample.zh : sample.deep) : lang === "en" ? p?.en : undefined;
  const axisLabel = (name: string) => axisName(name, lang);
  const [both, setBoth] = useState(false);
  const alternate =
    (lang === "zh"
      ? (sample?.deep.summary ?? p?.en?.summary)
      : (sample?.zh.summary ?? (p?.en ? s.summary : undefined))) ?? "";
  useKeys({
    e: () => {
      if (alternate && !a) setBoth(!both);
    },
  });
  const axes = sample
    ? sample.axes.map((axis, i) => ({ ...axis, score: sample.deep.scores[i], comment: notes?.comments[i] }))
    : r?.axes;
  const hasComments = axes?.some((x, i) => (notes?.comments[i] ?? x.comment ?? "").trim() !== "") === true;
  return (
    <article className="reading">
      <div className="row faint">
        {rated && (
          <span className="tag">
            {sample
              ? t("單篇測試", "Test")
              : r?.score != null
                ? (r.rank != null ? "#" + String(r.rank) : p ? t("補讀", "Later") : t("未入選", "Not kept")) +
                  " · " +
                  score(r.score)
                : r?.unrated_reason != null
                  ? t("未評", "Unrated")
                  : t("等 dot 打分", "Waiting for dot")}
          </span>
        )}
        {p && (
          <>
            <span className="arxiv">arXiv</span>
            <a href={s.url} target="_blank" rel="noreferrer">
              {p.id}
              {p.version > 0 ? "v" + String(p.version) : ""}
            </a>
          </>
        )}
        {a?.source} · {timeOf(s) ?? s.date}
        {r?.score != null && <span>· {stageOf(s, lang)}</span>}
        {sample && (
          <span className="push">
            {sample.translator === "dot"
              ? t(
                  "Codex 單篇測試 · dot 翻譯 · 不計排名",
                  "Codex single-paper test · Translated by dot · Excluded from ranking",
                )
              : t("Codex 單篇機制測試，不計入排名", "Codex single-paper test · Excluded from ranking")}
          </span>
        )}
      </div>
      <h2>{title}</h2>
      {title !== s.title && <p>{s.title}</p>}
      <div className="row links">
        <a href={s.url} className="primary" target="_blank" rel="noreferrer">
          {p ? t("開啟 arXiv", "Open arXiv") : t("開啟原文", "Read article")}
          <ExternalLink />
        </a>
        {p && (
          <a href={p.pdf_url} target="_blank" rel="noreferrer">
            PDF <ExternalLink />
          </a>
        )}
        {p?.html_url != null && (
          <a href={p.html_url} target="_blank" rel="noreferrer">
            {t("HTML 全文", "HTML")} <ExternalLink />
          </a>
        )}
        <button
          type="button"
          className="rim"
          aria-pressed={saved}
          onClick={() => {
            toggle("saved", s.key);
          }}
        >
          <Bookmark />
          {saved ? t("已收藏", "Saved") : t("收藏", "Save")}
        </button>
        <button
          type="button"
          aria-pressed={read}
          onClick={() => {
            toggle("read", s.key);
          }}
        >
          {read ? <CheckCircle /> : <Circle />}
          {read ? t("已讀", "Read") : t("未讀", "Unread")}
        </button>
        {p && (
          <>
            <button
              type="button"
              onClick={() => {
                copyAndTell(
                  "@misc{arxiv" +
                    p.id +
                    ",\n  title={" +
                    s.title +
                    "},\n  author={" +
                    p.authors.join(" and ") +
                    "},\n  year={" +
                    s.date.slice(0, 4) +
                    "},\n  archivePrefix={arXiv},\n  eprint={" +
                    p.id +
                    "}\n}",
                  t("已複製 BibTeX", "Copied BibTeX"),
                );
              }}
            >
              <Copy /> BibTeX
            </button>
            <button
              type="button"
              aria-pressed={shelves.compare.includes(s.key)}
              onClick={() => {
                toggle("compare", s.key);
              }}
            >
              {shelves.compare.includes(s.key) ? t("移出比較", "Remove") : t("比較", "Compare")}
            </button>
          </>
        )}
        <button
          type="button"
          title={t("複製日報連結", "Copy daily link")}
          onClick={() => {
            copyLink(s, lang);
          }}
        >
          <Link2 />
        </button>
      </div>
      {!rated && (s.summary ?? "").trim() === "" && (
        <p className="faint">
          {t("來源未提供摘要，可開啟原文閱讀。", "This feed did not include a summary. Open the article to read it.")}
        </p>
      )}
      {a && r?.score != null && lang === "en" && (
        <p className="faint" style={{ marginBottom: 12 }}>
          The review of this article exists in Chinese only.
        </p>
      )}
      {r?.unrated_reason != null && (
        <p>
          {t("未評原因", "Unrated")} · {r.unrated_reason}
        </p>
      )}
      {p?.place !== undefined && (
        <p className="faint" style={{ marginBottom: 12 }}>
          {t(
            "這篇在排名確定之後才讀完。照分數會是第 " + String(p.place) + " 名，已確定的名次不再更動。",
            "The full text was read after the ranking was closed. Its score would take place " +
              String(p.place) +
              ". The ranking itself stays as it is.",
          )}
        </p>
      )}
      {r?.score != null && (
        <div className="row score-line">
          <span>
            {r.deep_read === false ? t("初評加權分數", "Weighted initial score") : t("加權總分", "Weighted score")}
          </span>
          <b>{score(r.score)}</b>
          <span>/ 100</span>
          {r.initial_rank != null &&
            r.initial_score != null &&
            (r.initial_rank !== r.rank || r.initial_score !== r.score) && (
              <span className="faint">
                {period ? t("當日", "That day") : t("初評", "Initial")} #{r.initial_rank} · {score(r.initial_score)} →{" "}
                {period && t("本期 ", "this report ")}
                {r.rank != null ? "#" + String(r.rank) : p ? t("補讀", "later") : t("未入選", "not kept")}
              </span>
            )}
          {r.breakdown && r.breakdown.length > 0 && (
            <button
              type="button"
              className="rim push"
              onClick={(e) => {
                e.currentTarget
                  .closest("article")
                  ?.querySelector(".score-sources")
                  ?.scrollIntoView({ block: "start", behavior: "smooth" });
              }}
            >
              {t("查看加權依據", "See score sources")}
            </button>
          )}
        </div>
      )}
      {period && (
        <p className="faint" style={{ marginBottom: 12 }}>
          {p?.converted === true
            ? t(
                "這篇沒有收到這一期的重評，分數由當天的分數換算，算法取自同期其他論文。評語和心得是當天讀完全文時寫的。",
                "No new scores arrived for this paper. They are converted from those of the day, in the way the other papers of this report moved. The review was written when the full text was read that day.",
              )
            : t(
                "分數是這一期重新打的，評語和心得是當天讀完全文時寫的。",
                "The scores are new for this report. The review was written when the full text was read that day.",
              )}
        </p>
      )}
      {a && isBehind(s) && r?.score != null && (
        <div className="verdict">
          <strong>{t("未入選原因", "Why it was not kept")}</strong>
          <p>{(a.note ?? "") || t("沒有說明", "No reason was given")}</p>
          {r.deep_read === false && (
            <p className="faint">
              {t("只看過開頭和大綱，沒有讀完全文。", "Only its beginning and its outline were looked at.")}
            </p>
          )}
        </div>
      )}
      {axes && axes.length > 0 && (
        <>
          <div className="axis-bars">
            {axes.map((x) => (
              <div key={x.label}>
                <div className="row">
                  {axisLabel(x.label)}
                  <span className="push">{x.score}</span>
                </div>
                <progress aria-label={axisLabel(x.label)} max="100" value={x.score} />
              </div>
            ))}
          </div>
          {hasComments && (
            <>
              <h3>{t("各項評語", "Review")}</h3>
              <div className="axes">
                {axes.map((x, i) => (
                  <div key={x.label}>
                    <div className="row">
                      <strong>{axisLabel(x.label)}</strong>
                      <span className="faint">{x.weight}%</span>
                      <b className="push">{x.score}</b>
                    </div>
                    <Paragraphs text={notes?.comments[i] ?? x.comment} />
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
      {reviewParts.map(([key, zh, en]) => {
        const content = notes?.[key] ?? r?.[key];
        return content != null && content !== "" ? (
          <section key={key}>
            <h3 className="row">
              {t(zh, en)}
              {key === "summary" && alternate && !a && (
                <button
                  type="button"
                  className="push rim"
                  aria-expanded={both}
                  onClick={() => {
                    setBoth(!both);
                  }}
                >
                  {both ? t("收起對照", "Hide Chinese") : t("英文對照", "Show Chinese")}
                </button>
              )}
            </h3>
            <Paragraphs text={content} />
            {both && key === "summary" && !a && (
              <div className="alternate">
                <Paragraphs text={alternate} />
              </div>
            )}
          </section>
        ) : null;
      })}
      {r?.breakdown && r.breakdown.length > 0 && <Weights items={r.breakdown} lang={lang} />}
      {p && (
        <>
          <h3>{t("原始摘要", "Abstract")}</h3>
          <Paragraphs text={p.abstract} />
          <h3>{t("作者", "Authors")}</h3>
          <p>{p.authors.join(", ")}</p>
          <h3>{t("機構", "Affiliations")}</h3>
          <p>
            {p.affiliations && p.affiliations.length > 0
              ? p.affiliations.join(" · ")
              : (p.affiliation_reason ?? t("尚無機構資料", "Unavailable"))}
          </p>
          <h3>{t("主題", "Topics")}</h3>
          <p>{p.categories.join(" · ")}</p>
        </>
      )}
      {a && (s.summary ?? "").trim() !== "" && (
        <section>
          <h3>{rated ? t("來源摘要", "Summary by the source") : t("摘要", "Summary")}</h3>
          <Paragraphs text={s.summary} />
        </section>
      )}
      {a && rated && (
        <div className="facts">
          <div>
            <h3>{t("來源", "Source")}</h3>
            <p>{a.source}</p>
          </div>
          <div>
            <h3>{t("發布時間", "Published")}</h3>
            <p>{timeOf(s)}</p>
          </div>
          {a.chars != null && (
            <div>
              <h3>{t("原文長度", "Length")}</h3>
              <p>
                {number(a.chars)} {t("字", "characters")}
              </p>
            </div>
          )}
          <div>
            <h3>{t("原文", "Original")}</h3>
            <p>
              <a href={s.url} target="_blank" rel="noreferrer">
                {t("開啟原文", "Read article")} <ExternalLink />
              </a>
            </p>
          </div>
        </div>
      )}
    </article>
  );
}
