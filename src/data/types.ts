export type Mode = "deep" | "abstract" | "preview" | "initial-preview" | "deep-preview";
export interface Day {
  lead_title?: string;
  lead_title_zh?: string;
  periods?: boolean;
  progress?: {
    stage: "collect" | "first" | "second" | "ready";
    calendar?: boolean;
    frozen_at?: string | null;
    translation_target?: number;
    initial?: number;
    unrated?: number;
    bylines?: number;
    translations?: number;
  };
  revision?: string;
  date: string;
  mode: Mode;
  papers: number;
  articles: number;
  candidates: number;
  reviewed: number;
}
export interface Axis {
  label: string;
  score: number;
  weight: number;
  comment?: string;
}
export interface Signal {
  key: string;
  label: string;
  weight: number;
  score: number;
  points: number;
  evidence: string[];
}

export function signals(value: unknown): value is Signal[] {
  return (
    Array.isArray(value) &&
    value.every(
      (s: Signal) =>
        typeof s.key === "string" &&
        typeof s.label === "string" &&
        [s.weight, s.points, s.score].every(Number.isFinite) &&
        strings(s.evidence),
    )
  );
}

export interface Notes {
  insight: string;
  overview: string;
  details: string;
  summary: string;
  comments: string[];
}
export interface Source {
  source: string;
  count: number;
  ok: boolean;
  covered: boolean;
  fetched: string | null;
  url: string | null;
}
export interface Paper {
  title_zh?: string;
  en?: Notes;
  id: string;
  version: number;
  authors: string[];
  affiliations?: string[];
  affiliation_reason?: string | null;
  deep_read?: boolean;
  abstract: string;
  categories: string[];
  pdf_url: string;
  html_url?: string | null;
  rank?: number | null;
  /** Read after the ranking was closed. It has no rank, only the place that its score would take. */
  place?: number;
  /** A week or month never got its own grades for this paper. These come from the grades of the day. */
  converted?: boolean;
  score?: number | null;
  initial_rank?: number | null;
  initial_score?: number | null;
  axes?: Axis[];
  breakdown?: Signal[];
  unrated_reason?: string | null;
  insight?: string;
  overview?: string;
  details?: string;
}
export interface Article {
  source: string;
  published: string;
}
interface Base {
  title: string;
  summary?: string;
  url: string;
}
export interface Digest {
  sources?: Source[];
  date: string;
  mode: Mode;
  papers: (Base & Paper)[];
  late?: (Base & Paper)[];
  articles: (Base & Article)[];
}
export interface Story extends Base {
  sources?: Source[] | undefined;
  key: string;
  date: string;
  mode: Mode;
  paper?: Paper;
  article?: Article;
}

const validUrl = (url: unknown) => typeof url === "string" && /^https?:\/\//iu.test(url);
function strings(input: unknown) {
  return Array.isArray(input) && input.every((s: unknown) => typeof s === "string");
}
function validIndex(days: unknown): days is Day[] {
  return (
    Array.isArray(days) &&
    days.every(
      (day: Day) =>
        /^\d{4}-\d{2}-\d{2}$/u.test(day.date) &&
        ["deep", "abstract", "preview", "initial-preview", "deep-preview"].includes(day.mode) &&
        Number.isInteger(day.papers) &&
        Number.isInteger(day.articles) &&
        Number.isInteger(day.candidates) &&
        (day.progress?.calendar !== true || day.papers === day.candidates) &&
        Number.isInteger(day.reviewed),
    )
  );
}
export interface Progress {
  date: string;
  collected: number | null;
  initial: number;
  deep: number;
  articles: number;
  frozen: boolean;
  /** The final ranking stands. Only its translation is missing. */
  ranked?: boolean;
}

function validProgress(rows: unknown): rows is Progress[] {
  return (
    Array.isArray(rows) &&
    rows.every(
      (d: Progress) =>
        /^\d{4}-\d{2}-\d{2}$/u.test(d.date) &&
        typeof d.frozen === "boolean" &&
        [d.collected === null ? 0 : d.collected, d.initial, d.deep, d.articles].every(
          (n) => Number.isSafeInteger(n) && n >= 0,
        ),
    )
  );
}
export function parseIndex(value: unknown) {
  if (value !== null && typeof value === "object" && "days" in value && validIndex(value.days)) {
    if ("periods" in value && value.periods === true) for (const d of value.days) d.periods = true;
    const progress = "progress" in value ? value.progress : [];
    if (!validProgress(progress)) throw new Error("日報進度格式不完整");
    const recent = (a: { date: string }, b: { date: string }) => b.date.localeCompare(a.date);
    return { days: value.days.sort(recent), progress: progress.sort(recent) };
  }
  throw new Error("日報清單格式不完整");
}
const validFacts = (p: Base & Paper) =>
  typeof p.id === "string" &&
  typeof p.title === "string" &&
  typeof p.abstract === "string" &&
  strings(p.authors) &&
  strings(p.categories) &&
  (p.affiliations === undefined || strings(p.affiliations)) &&
  validUrl(p.url) &&
  validUrl(p.pdf_url) &&
  (p.html_url == null || validUrl(p.html_url)) &&
  (p.breakdown === undefined || signals(p.breakdown));
const validReview = (p: Base & Paper) =>
  Array.isArray(p.axes) &&
  p.axes.length > 0 &&
  p.axes.every((a) => typeof a.comment === "string" && Number.isFinite(a.score)) &&
  [p.insight, p.overview, p.details, p.summary].every((s) => typeof s === "string" && s.trim() !== "");
const validLate = (p: Base & Paper) =>
  validFacts(p) && validReview(p) && p.rank == null && Number.isFinite(p.score) && Number.isSafeInteger(p.place);
function validDigest(data: unknown, day: Day): data is Digest {
  return (
    data !== null &&
    typeof data === "object" &&
    "date" in data &&
    data.date === day.date &&
    "mode" in data &&
    data.mode === day.mode &&
    (day.mode === "preview" || ("reviewer" in data && data.reviewer === "dot")) &&
    "papers" in data &&
    Array.isArray(data.papers) &&
    "articles" in data &&
    Array.isArray(data.articles) &&
    data.papers.length === day.papers &&
    data.articles.length === day.articles &&
    data.papers.every(
      (p: Digest["papers"][number]) =>
        validFacts(p) &&
        (day.mode !== "preview" && Number.isFinite(p.rank) && Number.isFinite(p.score)
          ? day.mode !== "deep" || (day.progress?.calendar === true && (p.rank ?? 0) > 100) || validReview(p)
          : p.rank == null &&
            p.score == null &&
            p.initial_rank == null &&
            p.initial_score == null &&
            [p.insight, p.overview, p.details, p.summary].every((s) => s == null || s === "") &&
            (p.breakdown?.length ?? 0) === 0 &&
            (p.axes?.length ?? 0) === 0 &&
            (typeof p.unrated_reason === "string" || day.mode === "preview" || day.mode === "initial-preview")),
    ) &&
    (!("late" in data) || (Array.isArray(data.late) && data.late.every(validLate))) &&
    data.articles.every(
      (a: Digest["articles"][number]) =>
        typeof a.title === "string" &&
        typeof a.source === "string" &&
        typeof a.published === "string" &&
        validUrl(a.url),
    )
  );
}
export function parseDay(data: unknown, day: Day): Story[] {
  if (!validDigest(data, day)) throw new Error(day.date + " 的篇數或導讀欄位與清單不符");
  const { date, mode } = data;
  return [
    ...[...data.papers, ...(data.late ?? [])].map((paper) => ({
      ...paper,
      date,
      mode,
      sources: data.sources,
      key: date + "~" + paper.id,
      paper,
    })),
    ...data.articles.map((article) => ({
      ...article,
      date,
      mode,
      sources: data.sources,
      key: date + "~" + article.url,
      article,
    })),
  ];
}

export const number = (n: number) => n.toLocaleString("zh-TW");
export const score = (n: number) => n.toLocaleString("zh-TW", { maximumFractionDigits: 2 });
export const weekDay = (day: string) => new Date(day + "T12:00:00").toLocaleDateString("zh-TW", { weekday: "short" });
export const label = {
  deep: "全文精選",
  abstract: "摘要初選",
  preview: "等 dot 打分",
  "initial-preview": "dot 初評已凍結",
  "deep-preview": "dot 深讀翻譯中",
};
export function paperStage(story: Story) {
  const p = story.paper;
  if (!p) return story.date;
  if (p.unrated_reason != null) return "未評";
  if (p.place !== undefined) return "補讀 · 不列入名次";
  if (p.deep_read === false) return "未讀全文 · 初評";
  if (p.deep_read && p.rank != null && p.rank > 100) return "全文已評";
  return label[story.mode];
}
export const collectionLabel = (d: Day) => (d.progress?.frozen_at != null ? "收集已凍結" : "收集核對中");
export const collectionStatus = (d: Day) =>
  d.papers === 0
    ? collectionLabel(d)
    : d.progress?.frozen_at != null
      ? "收集已凍結，等 dot 打分"
      : "收集核對中，等 dot 打分";
export const dayPath = (date: string, article = false) => (article ? "/articles/" : "/papers/") + date;
export const linkTo = (story: Story) => dayPath(story.date, !!story.article) + "?open=" + encodeURIComponent(story.key);
export const categories = (story: Story) => (story.article ? [story.article.source] : (story.paper?.categories ?? []));

const textCache = new WeakMap<Story, string>();
export function textOf(s: Story) {
  const previous = textCache.get(s);
  if (previous !== undefined) return previous;
  const p = s.paper;
  const result = [
    s.title,
    p?.title_zh,
    s.summary,
    s.date,
    s.article?.source,
    p?.authors.join(" "),
    p?.affiliations?.join(" "),
    p?.abstract,
    p?.categories.join(" "),
    p?.id,
    s.url,
    p?.unrated_reason,
    p?.affiliation_reason,
    p?.breakdown?.flatMap((s) => s.evidence).join(" "),
    p?.insight,
    p?.overview,
    p?.en?.insight,
    p?.en?.overview,
    p?.en?.details,
    p?.en?.summary,
    p?.en?.comments.join(" "),
    p?.details,
    p?.axes?.map((a) => a.comment).join(" "),
  ]
    .join(" ")
    .toLowerCase();
  textCache.set(s, result);
  return result;
}
