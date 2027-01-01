import { Paragraphs } from "./paragraphs";
import {
  Bookmark,
  CheckCircle,
  Circle,
  ChevronLeft,
  ChevronRight,
  Copy,
  Link2,
  ExternalLink,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
} from "lucide-react";
import { useMemo, useEffect, useState, useRef } from "react";
import { type Notes, type Day, type Story, score, number, textOf, categories } from "../data/types";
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
export function Daily({
  day,
  view,
  article,
  lang,
  shelves,
  stories,
  pending,
  failed,
  retry,
}: ListProps & { day: Day; view: string; article: boolean; lang: Lang }) {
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
  const papers = useMemo(() => base.filter((s) => s.paper).length, [base]);
  const group = useMemo(
    () => (tab === "all" ? base : base.filter((s) => (tab === "paper" ? s.paper : s.article))),
    [base, tab],
  );
  const topics = useMemo(() => [...new Set(group.flatMap(categories))].sort(), [group]);
  const seen = useMemo(() => new Set(shelves.read), [shelves.read]);
  const filtered = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/u).filter(Boolean);
    const rows = group.filter(
      (s) =>
        (!unread || !seen.has(s.key)) &&
        (!topic || categories(s).includes(topic)) &&
        terms.every((term) => textOf(s).includes(term)),
    );
    if (order === "title") rows.sort((a, b) => titleOf(a, lang).localeCompare(titleOf(b, lang)));
    if (order === "score") {
      const groupOf = (s: Story) => (s.paper?.score == null ? 2 : s.paper.deep_read === false ? 1 : 0);
      rows.sort((a, b) => groupOf(a) - groupOf(b) || (b.paper?.score ?? -1) - (a.paper?.score ?? -1));
    }
    return rows;
  }, [group, query, unread, seen, order, lang, topic]);
  const place = tab + topic + query + order + String(unread);
  const at = Math.max(
    0,
    filtered.findIndex((s) => s.key === open),
  );
  const item = filtered[at];
  const adjust = (values: Record<string, string | null>) => {
    updateQuery({ ...values, open: item?.key ?? open });
  };
  const reset = () => {
    adjust({ q: null, filter: null, topic: null, tab: "all", unread: null, order: null });
  };
  const setUnread = (v: boolean) => {
    adjust({ unread: v ? "1" : null });
  };
  const { count, end } = useGrowing(filtered.length - at, place);
  const { count: above, end: begin } = useGrowing(at, place);
  const start = Math.max(0, at - above);
  const shownCount = group.reduce((n, s) => (seen.has(s.key) ? n + 1 : n), 0);
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const node = activeRef.current;
    if (!node?.parentElement) return;
    const row = node.getBoundingClientRect();
    const list = node.parentElement.getBoundingClientRect();
    if (row.top < list.top) node.parentElement.scrollTop += row.top - list.top;
    else if (row.bottom > list.bottom) node.parentElement.scrollTop += row.bottom - list.bottom;
  }, [item, hidden, at]);
  const step = (dir: number) => {
    const next = filtered[at + dir];
    if (next) setOpen(next.key);
  };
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
                  ["all", t("全部", "All"), base.length],
                  ["paper", t("論文", "Papers"), papers],
                  ["article", t("文章", "Articles"), base.length - papers],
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
                  placeholder={t("篩選標題、作者、主題", "Filter title, author, topic")}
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
                {number(filtered.length)} / {number(group.length)}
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
                  {base.some((s) => s.paper?.score != null) && <option value="score">{t("分數", "Score")}</option>}
                </select>
              </label>
            </div>
          </div>
          <LoadState lang={lang} pending={pending} failed={failed} retry={retry} />
          <div className="story-list">
            {start > 0 && <div ref={begin} />}
            {filtered.slice(start, at + count).map((s, offset) => {
              const index = start + offset;
              const p = s.paper;
              return (
                <button
                  type="button"
                  ref={index === at ? activeRef : null}
                  key={s.key}
                  aria-current={index === at ? "true" : undefined}
                  onClick={() => {
                    setOpen(s.key);
                  }}
                >
                  <span className="mark">
                    {p?.rank != null ? "#" + String(p.rank) : p?.place === undefined ? null : t("補讀", "Later")}
                    {shelves.saved.includes(s.key) ? <Bookmark /> : seen.has(s.key) ? <CheckCircle /> : <i />}
                  </span>
                  <span>
                    <strong>{titleOf(s, lang)}</strong>
                    <em>
                      {lang === "zh" && p?.title_zh != null
                        ? s.title
                        : (p?.authors.join(", ") ?? s.article?.published.replace("T", " ").slice(0, 16))}
                    </em>
                    <small>
                      {p?.score != null && (
                        <b>
                          <progress max="100" value={p.score} /> {score(p.score)}{" "}
                        </b>
                      )}
                      {p?.deep_read === false && <span>{stageOf(s, lang)} · </span>}
                      {s.date !== day.date || view !== "papers" ? s.date + " · " : ""}
                      {p && <span>arXiv · </span>}
                      {categories(s).join(" · ")}
                    </small>
                  </span>
                </button>
              );
            })}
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
            {item ? number(at + 1) : 0} / {number(filtered.length)}
          </span>
          <button type="button" title={t("上一篇", "Previous")} disabled={at === 0} onClick={prev}>
            <ChevronLeft />
          </button>
          <button type="button" title={t("下一篇", "Next")} disabled={at + 1 >= filtered.length} onClick={next}>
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
  const read = shelves.read.includes(s.key);
  const saved = shelves.saved.includes(s.key);
  const titleZh = p?.title_zh;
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
    : p?.axes;
  const hasComments = axes?.some((x, i) => (notes?.comments[i] ?? x.comment ?? "").trim() !== "") === true;
  return (
    <article className="reading">
      <div className="row faint">
        {p && (
          <>
            <span className="tag">
              {sample
                ? t("單篇測試", "Test")
                : p.score != null && (p.rank != null || p.place !== undefined)
                  ? (p.rank == null ? t("補讀", "Later") : "#" + String(p.rank)) + " · " + score(p.score)
                  : p.unrated_reason != null
                    ? t("未評", "Unrated")
                    : t("等 dot 打分", "Waiting for dot")}
            </span>
            <span className="arxiv">arXiv</span>
            <a href={s.url} target="_blank" rel="noreferrer">
              {p.id}
              {p.version > 0 ? "v" + String(p.version) : ""}
            </a>
          </>
        )}
        {a?.source} · {a?.published.replace("T", " ").slice(0, 16) ?? s.date}
        {p?.score != null && <span>· {stageOf(s, lang)}</span>}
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
      <h2>{lang === "zh" ? (titleZh ?? s.title) : s.title}</h2>
      {lang === "zh" && titleZh != null && <p>{s.title}</p>}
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
      {a && (s.summary ?? "").trim() === "" && (
        <p className="faint">
          {t("來源未提供摘要，可開啟原文閱讀。", "This feed did not include a summary. Open the article to read it.")}
        </p>
      )}
      {p?.unrated_reason != null && (
        <p>
          {t("未評原因", "Unrated")} · {p.unrated_reason}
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
      {p?.score != null && (p.rank != null || p.place !== undefined) && (
        <div className="row score-line">
          <span>
            {p.deep_read === false ? t("初評加權分數", "Weighted initial score") : t("加權總分", "Weighted score")}
          </span>
          <b>{score(p.score)}</b>
          <span>/ 100</span>
          {p.initial_rank != null &&
            p.initial_score != null &&
            (p.initial_rank !== p.rank || p.initial_score !== p.score) && (
              <span className="faint">
                {period ? t("當日", "That day") : t("初評", "Initial")} #{p.initial_rank} · {score(p.initial_score)} →{" "}
                {period && t("本期 ", "this report ")}
                {p.rank == null ? t("補讀", "later") : "#" + String(p.rank)}
              </span>
            )}
          {p.breakdown && p.breakdown.length > 0 && (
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
        const content = notes?.[key] ?? (key === "summary" ? s.summary : p?.[key]);
        return content != null && content !== "" ? (
          <section key={key}>
            <h3 className="row">
              {a ? t("摘要", "Summary") : t(zh, en)}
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
      {p?.breakdown && p.breakdown.length > 0 && <Weights items={p.breakdown} lang={lang} />}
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
    </article>
  );
}
