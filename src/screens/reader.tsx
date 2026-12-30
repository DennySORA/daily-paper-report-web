import {
  ArrowDownRight,
  ArrowUpRight,
  BookMarked,
  Bookmark,
  BookOpen,
  Check,
  Columns2,
  ExternalLink,
  FileText,
  Quote,
} from "lucide-react";
import { useEffect } from "react";
import { type Shelves, toggle, viewed } from "../data/shelves";
import { type Paper, type Story, label, linkTo, number, score } from "../data/types";
import { Gauge } from "../ui/charts";
import { copyAndTell } from "../ui/clipboard";
import { Badge, Button, CopyButton, Link } from "../ui/controls";
import { Meter } from "../ui/data";
import { useKeys } from "../ui/keys";
import { Panel } from "../ui/layout";
import { buttonLook, cn } from "../ui/look";
import { address } from "../ui/route";

interface ItemProps {
  story: Story;
  shelves: Shelves;
}
export function Tools({ story, shelves }: ItemProps) {
  const saved = shelves.saved.includes(story.key);
  const compare = shelves.compare.includes(story.key);
  return (
    <>
      <Button
        size="sm"
        variant="quiet"
        icon={saved ? BookMarked : Bookmark}
        aria-pressed={saved}
        className={saved ? "text-brand-cyan" : ""}
        onClick={() => {
          toggle("saved", story.key);
        }}
      >
        {saved ? "已收藏" : "收藏"}
      </Button>
      {story.paper && (
        <Button
          size="sm"
          variant="quiet"
          icon={Columns2}
          aria-pressed={compare}
          className={compare ? "text-brand-cyan" : ""}
          onClick={() => {
            toggle("compare", story.key);
          }}
        >
          {compare ? "移出比較" : "比較"}
        </Button>
      )}
      <CopyButton
        value={new URL(address(linkTo(story)), location.href).href}
        label="複製日報連結"
        copied="已複製連結"
        refused="瀏覽器不允許複製"
      />
    </>
  );
}

function SourceLinks({ story }: { story: Story }) {
  const p = story.paper;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <a
        href={story.url}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(buttonLook("secondary", "sm"), "no-underline")}
      >
        {p ? "arXiv" : "閱讀原文"}
        <ExternalLink aria-hidden />
      </a>
      {p && (
        <a
          href={p.pdf_url}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonLook("secondary", "sm"), "no-underline")}
        >
          PDF <FileText aria-hidden />
        </a>
      )}
      {p?.html_url != null && (
        <a
          href={p.html_url}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonLook("secondary", "sm"), "no-underline")}
        >
          HTML <ExternalLink aria-hidden />
        </a>
      )}
    </div>
  );
}

export function Scores({ paper }: { paper: Paper }) {
  const axes = paper.axes ?? [];
  const total = axes.reduce((n, a) => n + a.weight, 0);
  return (
    <div className="grid gap-3">
      {axes.map((axis, index) => (
        <div key={axis.label} className="grid gap-1">
          <div className="flex flex-wrap items-baseline gap-2 text-data">
            <span className="min-w-0 wrap-anywhere">{axis.label}</span>
            {total > 0 && <span className="text-caption text-fg-tertiary">{score((axis.weight * 100) / total)}%</span>}
            <span className="machine ml-auto text-brand-cyan">{score(axis.score)}</span>
          </div>
          <Meter label={axis.label} value={axis.score / 100} index={index} />
        </div>
      ))}
    </div>
  );
}

export function RankChange({ paper: p }: { paper: Paper }) {
  if (p.initial_rank === undefined || p.rank === undefined || p.rank === p.initial_rank) return null;
  const up = p.rank < p.initial_rank;
  const Arrow = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      title={"初評第 " + number(p.initial_rank) + " 名"}
      className={cn("machine inline-flex items-center text-caption", up ? "text-success" : "text-warning")}
    >
      <Arrow aria-hidden className="size-3.5" />
      {number(Math.abs(p.rank - p.initial_rank))}
    </span>
  );
}

export function Facts({ story, shelves, open, href }: ItemProps & { open: boolean; href: string }) {
  const p = story.paper;
  const read = shelves.read.includes(story.key);
  return (
    <Panel
      title={p ? "論文資訊" : "文章來源"}
      index={1}
      scroll={false}
      foot={<Tools story={story} shelves={shelves} />}
    >
      <div key={story.key} className="grid min-h-0 flex-1 animate-fade-in content-start gap-5 overflow-y-auto p-4">
        <div className="grid gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={story.mode.endsWith("preview") ? "warning" : "info"}>
              {p ? label[story.mode] : story.date}
            </Badge>
            {p && (
              <span className="machine text-caption text-fg-secondary">
                {p.id}v{p.version}
              </span>
            )}
          </div>
          {!open && (
            <Link href={href} className={cn(buttonLook("primary", "sm"), "min-h-9 no-underline")}>
              <BookOpen aria-hidden />
              {(p?.insight ?? "") !== "" ? "閱讀完整導讀" : "展開閱讀"}
            </Link>
          )}
          <SourceLinks story={story} />
        </div>
        {p?.score !== undefined && (
          <div className="grid gap-4">
            <div className="flex flex-wrap items-center justify-evenly gap-3">
              <Gauge label="加權分數" value={p.score / 100} text={score(p.score)} />
              <div className="grid gap-1 text-data">
                <span className="text-fg-secondary">當日排名</span>
                <div className="flex items-center gap-1.5 font-semibold">
                  <span className="machine text-metric">#{p.rank}</span>
                  <RankChange paper={p} />
                </div>
                {story.mode.startsWith("deep") && p.initial_rank !== undefined && (
                  <span className="text-fg-secondary">初評 #{p.initial_rank}</span>
                )}
                {story.mode.startsWith("deep") && p.initial_score !== undefined && (
                  <span className="machine text-fg-secondary">{score(p.initial_score)} 分</span>
                )}
              </div>
            </div>
            <Scores paper={p} />
          </div>
        )}
        {story.article && (
          <section className="grid gap-1 wrap-anywhere">
            <strong>{story.article.source}</strong>
            <time className="text-data text-fg-secondary">
              {story.article.published.slice(0, 16).replace("T", " ")}
            </time>
          </section>
        )}
        {p && (
          <>
            <section className="grid gap-2">
              <h3 className="m-0 text-data font-semibold">研究領域</h3>
              <div className="flex flex-wrap gap-1">
                {p.categories.map((c) => (
                  <Badge key={c} tone="entity">
                    {c}
                  </Badge>
                ))}
              </div>
            </section>
            <section className="grid gap-1">
              <h3 className="m-0 text-data font-semibold">機構與學校</h3>
              <div className="text-body wrap-anywhere text-fg-secondary">
                {p.affiliations && p.affiliations.length > 0 ? p.affiliations.join(" · ") : "尚無可確認的機構"}
              </div>
            </section>
            <section className="grid gap-1">
              <h3 className="m-0 text-data font-semibold">
                作者 <span className="machine text-fg-tertiary">{number(p.authors.length)}</span>
              </h3>
              <div className="text-body wrap-anywhere text-fg-secondary">{p.authors.join(" · ")}</div>
            </section>
            <Button
              size="sm"
              icon={Quote}
              onClick={() => {
                copyAndTell(
                  p.authors.join(", ") +
                    ". " +
                    story.title +
                    ". arXiv:" +
                    p.id +
                    "v" +
                    String(p.version) +
                    ". " +
                    story.url,
                  "已複製引用資料",
                );
              }}
            >
              複製引用資料
            </Button>
          </>
        )}
        <Button
          size="sm"
          variant="quiet"
          icon={read ? Check : BookOpen}
          onClick={() => {
            toggle("read", story.key);
          }}
        >
          {read ? "標為未讀" : "標為已讀"}
        </Button>
      </div>
    </Panel>
  );
}

function Passage({ title, text }: { title: string; text: string | undefined }) {
  if (text === undefined || text === "") return null;
  return (
    <section className="grid gap-3">
      <h3 className="m-0 text-section font-semibold text-brand-cyan">{title}</h3>
      <p className="m-0 text-reading whitespace-pre-wrap text-fg">{text}</p>
    </section>
  );
}
export function Reader({ story }: { story: Story }) {
  const p = story.paper;
  useEffect(() => {
    viewed(story.key);
  }, [story.key]);
  useKeys({
    b: () => {
      toggle("saved", story.key);
    },
  });
  return (
    <article key={story.key} className="min-h-0 animate-fade-in overflow-y-auto px-10 py-9">
      <div className="mx-auto grid max-w-[76ch] gap-8 wrap-anywhere">
        <header className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2 text-data text-fg-secondary">
            <time>{story.date}</time>
            {p?.rank !== undefined && <Badge tone="info">第 {p.rank} 名</Badge>}
            <span>{story.article?.source ?? p?.categories.join(" · ")}</span>
          </div>
          <h2 className="m-0 text-title font-semibold">{story.title}</h2>
        </header>
        {story.mode === "deep-preview" && p && (p.insight ?? "") === "" && (
          <p className="text-body text-warning">全文分數已凍結，中文導讀翻譯中。</p>
        )}
        <Passage title={p ? "新摘要" : "文章摘要"} text={story.summary} />
        <Passage title="心得" text={p?.insight} />
        <Passage title="概論" text={p?.overview} />
        <Passage title="細論" text={p?.details} />
        {p?.axes?.some((a) => (a.comment ?? "") !== "") === true && (
          <section className="grid gap-6 border-y border-line py-7">
            <h3 className="m-0 text-page">各項評語</h3>
            {p.axes.map((axis) => (
              <Passage key={axis.label} title={axis.label + "　" + score(axis.score) + " / 100"} text={axis.comment} />
            ))}
          </section>
        )}
        <Passage title="原文摘要" text={p?.abstract} />

        {story.article && (story.summary ?? "") === "" && (
          <a
            href={story.url}
            className={cn(buttonLook("primary"), "justify-self-start no-underline")}
            target="_blank"
            rel="noopener noreferrer"
          >
            前往來源閱讀全文 <ExternalLink aria-hidden />
          </a>
        )}
      </div>
    </article>
  );
}
