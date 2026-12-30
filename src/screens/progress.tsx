import { Activity, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { type Day, collectionStatus, dayPath, number } from "../data/types";
import { Badge, Button, Link } from "../ui/controls";
import { Meter } from "../ui/data";
import { DetailsDialog, DetailsHeader } from "../ui/details";
import { cn } from "../ui/look";
import { useParam } from "../ui/route";
import { Failure, SkeletonRows } from "../ui/states";

interface Row {
  date: string;
  candidates: number;
  articles: number;
  checked: number;
  matched: number;
  initial: number;
  unrated: number;
  first: boolean;
  deep: number;
  remaining: number | null;
  second: boolean;
  zh: number;
  pushed: boolean;
  live: boolean;
}
interface Status {
  updated: string;
  paused_until: string | null;
  backup: { pushed: string | null; verified: string | null; bytes: number } | null;
  days: Row[];
}
function isStatus(s: unknown): s is Status {
  return (
    s !== null &&
    typeof s === "object" &&
    "days" in s &&
    Array.isArray(s.days) &&
    "updated" in s &&
    typeof s.updated === "string" &&
    s.days.every(
      (d: Row) =>
        typeof d.date === "string" &&
        [d.initial, d.checked, d.deep, d.matched, d.zh, d.unrated, d.candidates, d.articles].every((n) =>
          Number.isFinite(n),
        ),
    )
  );
}
const stamp = (iso: string | null) =>
  iso === null
    ? "尚無紀錄"
    : new Date(iso).toLocaleString("zh-TW", {
        timeZone: "Asia/Taipei",
        dateStyle: "short",
        timeStyle: "short",
        hour12: false,
      });
function Stage({ day: d, calendar }: { day: Row; calendar: Day | undefined }) {
  if (d.live) return <Badge tone="success">已上線</Badge>;
  if (d.pushed) return <Badge tone="info">確認上線中</Badge>;
  if (d.second) return <Badge tone="entity">{d.zh >= 100 ? "等待發佈" : "翻譯導讀"}</Badge>;
  if (d.first) return <Badge tone="action">{d.remaining === 0 ? "等待二次凍結" : "閱讀全文"}</Badge>;
  if (d.initial === 0) return <Badge tone="warning">{calendar ? collectionStatus(calendar) : "等 dot 打分"}</Badge>;
  if (d.checked === 0 && d.initial + d.unrated === d.candidates) return <Badge>等待查機構</Badge>;
  if (d.checked === 0) return <Badge tone="info">摘要初評</Badge>;
  if (d.initial + d.unrated < d.candidates && d.checked < d.candidates) return <Badge tone="info">初評與查機構</Badge>;
  if (d.initial + d.unrated < d.candidates) return <Badge tone="info">摘要初評</Badge>;
  if (d.checked < d.candidates) return <Badge tone="info">查機構</Badge>;
  return <Badge>等待初評凍結</Badge>;
}
function Measure({ value, total, name }: { value: number; total: number; name: string }) {
  return (
    <div className="grid gap-1">
      <span>
        {number(value)} <span className="text-fg-tertiary">/ {number(total)}</span>
      </span>
      <Meter value={value / Math.max(total, 1)} label={name} tone={value === total ? "success" : "brand"} />
    </div>
  );
}
function Board({ status, date, calendar }: { status: Status; date: string; calendar: Day[] }) {
  const { days, backup, paused_until: pause } = status;
  const due = pause !== null && Date.parse(pause) > Date.parse(status.updated);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-6 pb-4">
        <Badge tone="success">
          上線 {days.filter((d) => d.live).length} / {days.length} 天
        </Badge>
        <Badge tone="info">初評凍結 {days.filter((d) => d.first).length} 天</Badge>
        <Badge tone="entity">全文凍結 {days.filter((d) => d.second).length} 天</Badge>
        {due && <Badge tone="warning">暫停至 {stamp(pause)}</Badge>}
      </div>
      <div className="min-h-0 flex-1 overflow-auto border-y border-line">
        <table className="machine w-full border-separate border-spacing-0 text-right text-data">
          <thead>
            <tr>
              {[
                "公告日",
                "目前階段",
                "參評書目",
                "文章",
                "初評 / 可評",
                "參評中未評",
                "查署名 / 參評",
                "有機構",
                "全文已讀",
                "前百待讀",
                "繁中導讀",
              ].map((col) => (
                <th
                  key={col}
                  scope="col"
                  className="sticky top-0 z-10 border-b border-line bg-raised px-3 py-2 font-medium whitespace-nowrap text-fg-secondary first:pl-6 last:pr-6"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr
                key={d.date}
                className={cn(
                  "transition-colors hover:bg-brand-blue/12 [&>td]:border-b [&>td]:border-line-subtle [&>td]:px-3 [&>td]:py-2",
                  d.date === date && "bg-brand-blue/8",
                )}
              >
                <td>
                  <Link
                    href={dayPath(d.date)}
                    className="pressable rounded-sm whitespace-nowrap text-brand-cyan no-underline hover:underline"
                  >
                    {d.date}
                  </Link>
                </td>
                <td>
                  <Stage day={d} calendar={calendar.find((e) => e.date === d.date)} />
                </td>
                <td>{number(d.candidates)}</td>
                <td>{number(d.articles)}</td>
                <td>
                  <Measure name="初評" value={d.initial} total={d.candidates - d.unrated} />
                </td>
                <td>{number(d.unrated)}</td>
                <td>
                  <Measure name="查署名" value={d.checked} total={d.candidates} />
                </td>
                <td>{number(d.matched)}</td>
                <td>{number(d.deep)}</td>
                <td className={d.remaining === 0 ? "text-success" : "text-fg-secondary"}>
                  {d.remaining === null ? "—" : number(d.remaining)}
                </td>
                <td>
                  <Measure name="繁中導讀" value={d.zh} total={100} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <footer className="flex flex-wrap items-center gap-x-6 gap-y-1 px-6 py-4 text-data text-fg-secondary">
        {backup && (
          <>
            <span>加密備份 {number(backup.bytes)} 位元組</span>
            <span>上傳 {stamp(backup.pushed)}</span>
            <span>還原驗證 {stamp(backup.verified)}</span>
          </>
        )}
        <span>前百待讀會隨全文改分而變動。</span>
      </footer>
    </>
  );
}

export function DailyProgress({ date, days }: { date: string; days: Day[] }) {
  const [display, setDisplay] = useParam("progress");
  const [status, setStatus] = useState<Status>();
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const open = display === "1";
  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    const update = async () => {
      try {
        const response = await fetch("./data/status.json", { cache: "no-store", signal: abort.signal });
        const data: unknown = await response.json();
        if (!response.ok || !isStatus(data)) throw new Error("Invalid progress response");
        if (!abort.signal.aborted) {
          setStatus(data);
          setError(false);
        }
      } catch {
        if (!abort.signal.aborted) setError(true);
      }
    };
    void update();
    const timer = setInterval(() => {
      void update();
    }, 60_000);
    return () => {
      abort.abort();
      clearInterval(timer);
    };
  }, [open, version]);
  return (
    <>
      <Button
        size="sm"
        variant="quiet"
        icon={Activity}
        className="ml-auto"
        data-item="progress"
        onClick={() => {
          setDisplay("1");
        }}
      >
        每日進度
      </Button>
      <DetailsDialog
        item={open ? "progress" : null}
        onClose={() => {
          setDisplay(null);
        }}
        className="max-w-[min(90vw,82rem)]"
      >
        <DetailsHeader
          name="每日進度"
          note={status ? "台北時間 " + stamp(status.updated) + " 更新" : "收集、評分與上線進度"}
        >
          <Button
            size="sm"
            variant="quiet"
            icon={RefreshCw}
            onClick={() => {
              setVersion((n) => n + 1);
            }}
          >
            更新
          </Button>
        </DetailsHeader>
        {error && <Failure title="無法更新進度" body="可按更新重試。" />}
        {status ? <Board status={status} date={date} calendar={days} /> : !error && <SkeletonRows label="讀取進度" />}
      </DetailsDialog>
    </>
  );
}
