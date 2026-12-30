import {
  Bookmark,
  CheckCircle,
  Circle,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
} from "lucide-react";
import { useMemo, useEffect, useState, useRef } from "react";
import { type Notes, type Day, type Story, score, number, textOf, categories } from "../data/types";
import { type Shelves, toggle } from "../data/shelves";
import { useParam } from "../ui/route";
import { useGrowing } from "../ui/lists";
import { useKeys } from "../ui/keys";
import { useRemembered } from "../ui/remember";
import { copyAndTell } from "../ui/clipboard";
import { type ListProps, LoadState } from "./compare";
import { Weights } from "./weights";

type Lang = "zh" | "en";
const axisNames: Record<string, string> = {
  研究價值: "Research value",
  原創貢獻: "Originality",
  方法嚴謹度: "Methodological rigor",
  證據強度: "Evidence",
  適用範圍: "Scope",
  可重現性: "Reproducibility",
  實作效益: "Practical impact",
  表達品質: "Clarity",
};
interface Sample {
  paper: { id: string };
  axes: { label: string; weight: number }[];
  deep: Notes & { scores: number[] };
  zh: Notes;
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
function titleOf(s: Story, lang: Lang) {
  return lang === "zh" ? (s.paper?.title_zh ?? s.title) : s.title;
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
  const t = (a: string, b: string) => (lang === "zh" ? a : b);
  const [open, setOpen] = useParam("open");
  const [q] = useParam("q");
  const [tab, setTab] = useState(article ? "article" : "all");
  const [query, setQuery] = useState(view === "search" ? (q ?? "") : "");
  const [topic, setTopic] = useState("");
  const [unread, setUnread] = useState(false);
  const [order, setOrder] = useState("default");
  const [hidden, hide] = useRemembered("daily.hide", false);
  const sample = useSample(day.progress?.calendar === true);
  const base = useMemo(
    () => (view === "saved" ? stories.filter((s) => shelves.saved.includes(s.key)) : stories),
    [stories, view, shelves.saved],
  );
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
    if (order === "score") rows.sort((a, b) => (b.paper?.score ?? -1) - (a.paper?.score ?? -1));
    return rows;
  }, [group, query, unread, seen, order, lang, topic]);
  const place = tab + topic + query + order + String(unread);
  const at = Math.max(
    0,
    filtered.findIndex((s) => s.key === open),
  );
  const item = filtered[at];
  const { count, end } = useGrowing(filtered.length - at, place);
  const { count: above, end: begin } = useGrowing(at, place);
  const start = Math.max(0, at - above);
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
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
    b: () => {
      if (item) toggle("saved", item.key);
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
                    setTopic("");
                    setTab(id);
                    setOpen(null);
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
                  value={query}
                  onChange={(e) => {
                    if (query !== "" && item && item.key !== open) setOpen(item.key);
                    setQuery(e.target.value);
                  }}
                />
              </label>
              <select
                aria-label={t("篩選主題", "Filter topic")}
                value={topic}
                onChange={(e) => {
                  setTopic(e.target.value);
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
              </span>
              <label className="push">
                {t("排序", "Sort")}{" "}
                <select
                  value={order}
                  onChange={(e) => {
                    setOrder(e.target.value);
                  }}
                >
                  <option value="default">{t("原始排序", "Default")}</option>
                  <option value="title">{t("標題", "Title")}</option>
                  {base.some((s) => s.paper?.score != null) && <option value="score">{t("分數", "Score")}</option>}
                </select>
              </label>
            </div>
          </div>
          <LoadState pending={pending} failed={failed} retry={retry} />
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
                    {p?.rank != null ? "#" + String(p.rank) : null}
                    {shelves.saved.includes(s.key) ? <Bookmark /> : seen.has(s.key) ? <CheckCircle /> : <i />}
                  </span>
                  <span>
                    <strong>{titleOf(s, lang)}</strong>
                    <em>
                      {lang === "zh" && p?.title_zh != null ? s.title : (p?.authors.join(", ") ?? s.article?.published)}
                    </em>
                    <small>
                      {p?.score != null && (
                        <b>
                          <progress max="100" value={p.score} /> {score(p.score)}{" "}
                        </b>
                      )}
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
          <Reading
            story={item}
            key={item.key}
            lang={lang}
            shelves={shelves}
            sample={
              item.mode === "preview" &&
              item.date === "2026-12-01" &&
              item.paper?.score == null &&
              item.paper?.unrated_reason == null &&
              sample?.paper.id === item.paper?.id
                ? sample
                : undefined
            }
          />
        ) : (
          <div className="empty">{pending > 0 ? t("讀取中", "Loading") : t("沒有符合條件的內容", "No matches")}</div>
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
}: {
  story: Story;
  lang: Lang;
  shelves: Shelves;
  sample?: Sample | undefined;
}) {
  const t = (a: string, b: string) => (lang === "zh" ? a : b);
  const p = s.paper;
  const a = s.article;
  const read = shelves.read.includes(s.key);
  const saved = shelves.saved.includes(s.key);
  const notes = sample ? (lang === "zh" ? sample.zh : sample.deep) : lang === "en" ? p?.en : undefined;
  const axisLabel = (name: string) => (lang === "en" ? (axisNames[name] ?? name) : name);
  const axes = sample
    ? sample.axes.map((axis, i) => ({ ...axis, score: sample.deep.scores[i], comment: notes?.comments[i] }))
    : p?.axes;
  return (
    <article className="reading">
      <div className="row faint">
        {p && (
          <>
            <span className="tag">
              {sample
                ? t("單篇測試", "Test")
                : p.rank != null && p.score != null
                  ? "#" + String(p.rank) + " · " + score(p.score)
                  : p.unrated_reason != null
                    ? t("未評", "Unrated")
                    : t("等 dot 打分", "Waiting for dot")}
            </span>
            <span className="arxiv">arXiv</span>
            <a href={s.url} target="_blank" rel="noreferrer">
              {p.id}
            </a>
          </>
        )}
        {a?.source} · {a?.published ?? s.date}
        {sample && (
          <span className="push">
            {t("Codex 單篇機制測試，不計入排名", "Codex single-paper test · Excluded from ranking")}
          </span>
        )}
      </div>
      <h2>{titleOf(s, lang)}</h2>
      {lang === "zh" && p?.title_zh != null && <p>{s.title}</p>}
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
              {t("比較", "Compare")}
            </button>
          </>
        )}
        {shelves.compare.length > 0 && (
          <a href={"#/compare/" + s.date}>
            {t("查看比較", "View comparison")} ({shelves.compare.length})
          </a>
        )}
      </div>
      {p?.unrated_reason != null && (
        <p>
          {t("未評原因", "Unrated")} · {p.unrated_reason}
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
          <h3>{t("各項評語", "Review")}</h3>
          <div className="axes">
            {axes.map((x, i) => (
              <div key={x.label}>
                <div className="row">
                  <strong>{axisLabel(x.label)}</strong>
                  <span className="faint">{x.weight}%</span>
                  <b className="push">{x.score}</b>
                </div>
                <p>{notes?.comments[i] ?? x.comment}</p>
              </div>
            ))}
          </div>
        </>
      )}
      {(
        [
          ["insight", "心得", "Insights"],
          ["overview", "概論", "Overview"],
          ["details", "細論", "Details"],
          ["summary", p ? "新摘要" : "摘要", "Summary"],
        ] as const
      ).map(([key, zh, en]) => {
        const content = notes?.[key] ?? (key === "summary" ? s.summary : p?.[key]);
        return content != null && content !== "" ? (
          <section key={key}>
            <h3>{t(zh, en)}</h3>
            <p>{content}</p>
          </section>
        ) : null;
      })}
      {p?.breakdown && p.breakdown.length > 0 && <Weights items={p.breakdown} />}
      {p && (
        <>
          <h3>{t("原始摘要", "Abstract")}</h3>
          <p>{p.abstract}</p>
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
