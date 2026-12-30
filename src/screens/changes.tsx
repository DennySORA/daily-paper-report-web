import { ArrowRight, ArrowUpRight, ArrowDownRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type Day, type Signal, type Story, dayPath, linkTo, number, score, signals } from "../data/types";
import { Badge, Button, Link } from "../ui/controls";
import { Page, Panel, Split } from "../ui/layout";
import { buttonLook, cn } from "../ui/look";
import { useChoice, useParam } from "../ui/route";
import { EmptyState, Failure, SkeletonRows } from "../ui/states";
import { SegmentedControl } from "../ui/tabs";
import { Byline, Weights } from "./weights";
import { type ListProps, LoadState } from "./compare";

interface Entry {
  id: string;
  title: string;
  authors?: string[];
  affiliations?: string[];
  categories?: string[];
  rank: number;
  score: number;
  reason: string;
  breakdown: Signal[];
  old_rank: number | null;
  new_rank: number | null;
  old_score: number | null;
  new_score: number | null;
}
interface Comparison {
  date: string;
  before: Entry[];
  after: Entry[];
}
function validEntries(value: unknown, field: "old_rank" | "new_rank"): value is Entry[] {
  return (
    Array.isArray(value) &&
    value.length === 20 &&
    value.every(
      (row: Entry, i) =>
        row.rank === i + 1 &&
        (row[field] === null || Number.isInteger(row[field])) &&
        [row.old_score, row.new_score].every((n) => n === null || Number.isFinite(n)) &&
        typeof row.id === "string" &&
        typeof row.title === "string" &&
        typeof row.reason === "string" &&
        Number.isFinite(row.score) &&
        signals(row.breakdown),
    )
  );
}
function validComparison(data: unknown, date: string): data is Comparison {
  return (
    typeof data === "object" &&
    data !== null &&
    "date" in data &&
    data.date === date &&
    "before" in data &&
    validEntries(data.before, "new_rank") &&
    "after" in data &&
    validEntries(data.after, "old_rank")
  );
}
type Props = Pick<ListProps, "stories" | "failed" | "pending" | "retry"> & { day: Day };
export function Changes(props: Props) {
  const [data, setData] = useState<Comparison>();
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const { date, comparison } = props.day;
  useEffect(() => {
    let active = true;
    async function load() {
      const response = await fetch("./data/comparison.json", { cache: "no-cache" });
      if (!response.ok) throw new Error("讀取失敗（HTTP " + String(response.status) + "）");
      const raw: unknown = await response.json();
      if (!validComparison(raw, date)) throw new Error("對照資料的日期、名次或加權欄位不完整。");
      if (active) setData(raw);
    }
    void load().catch((e: unknown) => {
      if (active) setError(e instanceof Error ? e.message : "連線失敗");
    });
    return () => {
      active = false;
    };
  }, [date, comparison, reload]);
  if (data && !error) return <TwoLists data={data} {...props} />;
  return (
    <Page title="改版對照" note={date}>
      <Panel>
        {error ? (
          <Failure title="無法讀取本日對照" body={error}>
            <Button
              onClick={() => {
                setError("");
                setReload((n) => n + 1);
              }}
            >
              重試
            </Button>
          </Failure>
        ) : (
          <SkeletonRows label="讀取改版對照" />
        )}
      </Panel>
    </Page>
  );
}
type Filter = "all" | "switch" | "keep";
function TwoLists({ data, stories, failed, pending, retry }: Props & { data: Comparison }) {
  const [filter, choose] = useChoice("show", ["all", "switch", "keep"] as const);
  const [id, select] = useParam("paper");
  const oldIds = new Set(data.before.map((r) => r.id));
  const common = new Set(data.after.filter((r) => oldIds.has(r.id)).map((r) => r.id));
  const matches = (row: Entry) => filter === "all" || (filter === "keep") === common.has(row.id);
  const before = data.before.filter(matches);
  const after = data.after.filter(matches);
  const focused = after.find((r) => r.id === id) ?? before.find((r) => r.id === id) ?? after[0] ?? before[0];
  const entered = data.after.length - common.size;
  const left = data.before.length - common.size;
  function list(rows: Entry[], side: "before" | "after") {
    const original = side === "before";
    return (
      <Panel
        key={side + filter}
        raised
        title={original ? "原模型前 20 名" : "改版後前 20 名"}
        meta={original ? "僅模型分數" : "六項加權"}
        body="p-0"
      >
        {rows.length === 0 ? (
          <EmptyState title="沒有相符的論文" body="切換至全部就能查看兩份榜單。" />
        ) : (
          <ol className="m-0 list-none divide-y divide-line-subtle p-0" key={filter}>
            {rows.map((row, i) => (
              <RankRow
                key={row.id}
                row={row}
                original={original}
                index={i}
                selected={focused?.id === row.id}
                reveal={id === row.id}
                shared={common.has(row.id)}
                select={select}
              />
            ))}
          </ol>
        )}
      </Panel>
    );
  }
  return (
    <Page
      title="改版對照"
      note={data.date + "　留榜 " + number(common.size) + " · 新入榜 " + number(entered) + " · 離榜 " + number(left)}
      actions={
        <>
          <SegmentedControl<Filter>
            label="顯示範圍"
            options={[
              { id: "all", label: "全部" },
              { id: "switch", label: "進出榜" },
              { id: "keep", label: "留榜" },
            ]}
            value={filter}
            onChange={(choice) => {
              choose(choice);
            }}
          />
          <Link href={dayPath(data.date)} className={cn(buttonLook("quiet", "sm"), "no-underline")}>
            當日日報
            <ArrowRight aria-hidden />
          </Link>
        </>
      }
    >
      <Split
        name="changes.details"
        size={354}
        min={302}
        max={460}
        rest={732}
        label="名次變化"
        side={
          <Panel title="名次變化" scroll={false}>
            <LoadState pending={pending} failed={failed} retry={retry} />
            {focused ? (
              <Explanation key={focused.id} row={focused} story={stories.find((s) => s.paper?.id === focused.id)} />
            ) : (
              <EmptyState title="無對照項目" body="切換至全部即可檢視加權依據。" />
            )}
          </Panel>
        }
      >
        <div className="grid min-h-0 min-w-0 grid-cols-2 grid-rows-[minmax(0,1fr)] gap-3">
          {list(before, "before")}
          {list(after, "after")}
        </div>
      </Split>
    </Page>
  );
}

function RankRow({
  row,
  original,
  index,
  shared,
  selected,
  reveal,
  select,
}: {
  row: Entry;
  original: boolean;
  index: number;
  shared: boolean;
  selected: boolean;
  reveal: boolean;
  select: (key: string) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (reveal) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [reveal]);
  const paired = original ? row.new_rank : row.old_rank;
  const change = paired == null ? null : original ? row.rank - paired : paired - row.rank;
  const Arrow = change != null && change > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <li className="animate-row-in" style={{ "--i": index }}>
      <button
        type="button"
        ref={ref}
        aria-pressed={selected}
        onClick={() => {
          select(row.id);
        }}
        className={cn(
          "grid w-full cursor-pointer grid-cols-[2rem_minmax(0,1fr)] gap-x-2 px-3 py-3 text-left transition-colors hover:bg-brand-blue/8 focus-visible:-outline-offset-2",
          selected && "bg-brand-blue/12 shadow-[inset_3px_0_0_var(--color-brand-cyan)]",
        )}
      >
        <span
          className={cn(
            "machine text-metric font-semibold",
            row.rank <= 3 || selected ? "text-brand-cyan" : "text-fg-secondary",
          )}
        >
          {String(row.rank).padStart(2, "0")}
        </span>
        <span className="grid min-w-0 gap-1.5">
          <span className="line-clamp-2 text-reading leading-6 font-semibold wrap-anywhere" title={row.title}>
            {row.title}
          </span>
          <span className="flex flex-wrap items-center gap-2 text-caption text-fg-tertiary">
            <span>
              {original ? "改版後" : "原模型"} {paired == null ? (original ? "未評" : "未收錄") : "#" + number(paired)}
            </span>
            {change !== null && change !== 0 && (
              <span className={cn("machine inline-flex items-center", change > 0 ? "text-success" : "text-warning")}>
                <Arrow aria-hidden className="size-3.5" />
                {number(Math.abs(change))}
              </span>
            )}
            {!shared && <Badge tone={original ? "warning" : "success"}>{original ? "離榜" : "新入榜"}</Badge>}
            <span className="machine ml-auto text-data text-brand-cyan">{score(row.score)} 分</span>
          </span>
        </span>
      </button>
    </li>
  );
}
function Explanation({ row, story }: { row: Entry; story: Story | undefined }) {
  const from = row.old_rank;
  const to = row.new_rank;
  const byline =
    row.authors && row.categories && row.affiliations
      ? { authors: row.authors, categories: row.categories, affiliations: row.affiliations }
      : story?.paper;
  return (
    <div className="min-h-0 flex-1 animate-fade-in overflow-y-auto p-4">
      <div className="grid gap-4 wrap-anywhere">
        <div className="flex items-center gap-2 text-data text-fg-secondary">
          原模型 <b className="machine text-section text-fg">{from == null ? "未收錄" : "#" + number(from)}</b>
          <ArrowRight aria-hidden className="size-4" />
          改版後 <b className="machine text-section text-brand-cyan">{to == null ? "未評" : "#" + number(to)}</b>
        </div>
        <div className="machine text-data text-fg-secondary">
          {row.old_score == null ? "原榜未收錄" : score(row.old_score) + " 分"} →{" "}
          {row.new_score == null ? "未評" : score(row.new_score) + " 分"}
        </div>
        <h3 className="m-0 text-section font-semibold">{row.title}</h3>
        <div className="text-body whitespace-pre-wrap text-fg-secondary">{row.reason}</div>
        {story && (
          <Link href={linkTo(story)} className={cn(buttonLook("secondary", "sm"), "no-underline")}>
            開啟論文 {row.id}
            <ArrowRight aria-hidden />
          </Link>
        )}
        {row.breakdown.length > 0 ? (
          <Weights items={row.breakdown} />
        ) : (
          <span className="text-warning">此篇未納入評分。</span>
        )}
        {byline && <Byline paper={byline} />}
      </div>
    </div>
  );
}
