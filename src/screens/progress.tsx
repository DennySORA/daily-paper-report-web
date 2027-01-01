import { say, type Lang } from "../data/reading";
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
  backup: { pushed: string | null; verified: string | null; bytes: number; stopped?: boolean } | null;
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
const stamp = (iso: string | null, lang: Lang) =>
  iso === null
    ? say(lang)("尚無紀錄", "N/A")
    : new Date(iso).toLocaleString(lang === "zh" ? "zh-TW" : "en-GB", {
        timeZone: "Asia/Taipei",
        dateStyle: "short",
        timeStyle: "short",
        hour12: false,
      });
function Stage({ day: d, calendar, lang }: { day: Row; calendar: Day | undefined; lang: Lang }) {
  const t = say(lang);
  if (d.live) return <Badge tone="success">{t("已上線", "Live")}</Badge>;
  if (d.pushed) return <Badge tone="info">{t("確認上線中", "Verifying release")}</Badge>;
  if (d.second)
    return (
      <Badge tone="entity">{d.zh >= 100 ? t("等待發佈", "Ready to publish") : t("翻譯導讀", "Translating")}</Badge>
    );
  if (d.first)
    return (
      <Badge tone="action">
        {d.remaining === 0 ? t("等待二次凍結", "Second freeze pending") : t("閱讀全文", "Reading full texts")}
      </Badge>
    );
  if (d.initial === 0)
    return (
      <Badge tone="warning">
        {lang === "zh" && calendar ? collectionStatus(calendar) : t("等 dot 打分", "Waiting for dot")}
      </Badge>
    );
  if (d.checked === 0 && d.initial + d.unrated === d.candidates)
    return <Badge>{t("等待查機構", "Pending affiliations")}</Badge>;
  if (d.checked === 0) return <Badge tone="info">{t("摘要初評", "Abstract reviews")}</Badge>;
  if (d.initial + d.unrated < d.candidates && d.checked < d.candidates)
    return <Badge tone="info">{t("初評與查機構", "Reviews and affiliations")}</Badge>;
  if (d.initial + d.unrated < d.candidates) return <Badge tone="info">{t("摘要初評", "Abstract reviews")}</Badge>;
  if (d.checked < d.candidates) return <Badge tone="info">{t("查機構", "Affiliations")}</Badge>;
  return <Badge>{t("等待初評凍結", "First freeze pending")}</Badge>;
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
function Board({ status, date, calendar, lang }: { status: Status; date: string; calendar: Day[]; lang: Lang }) {
  const t = say(lang);
  const { days, backup, paused_until: pause } = status;
  const due = pause !== null && Date.parse(pause) > Date.parse(status.updated);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-6 pb-4">
        <Badge tone="success">
          {t("上線", "Live")} {days.filter((d) => d.live).length} / {days.length}
        </Badge>
        <Badge tone="info">
          {t("初評凍結", "First freeze")} {days.filter((d) => d.first).length}
        </Badge>
        <Badge tone="entity">
          {t("全文凍結", "Second freeze")} {days.filter((d) => d.second).length}
        </Badge>
        {due && (
          <Badge tone="warning">
            {t("暫停至", "Paused until")} {stamp(pause, lang)}
          </Badge>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto border-y border-line">
        <table className="machine w-full border-separate border-spacing-0 text-right text-data">
          <thead>
            <tr>
              {[
                t("公告日", "Date"),
                t("目前階段", "Status"),
                t("論文", "Papers"),
                t("文章", "Articles"),
                t("初評 / 可評", "Reviewed / eligible"),
                t("未評", "Unrated"),
                t("查署名 / 論文", "Bylines / total"),
                t("有機構", "Matched"),
                t("全文已讀", "Read"),
                t("前百待讀", "Pending"),
                t("繁中導讀", "Chinese"),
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
                  <Stage lang={lang} day={d} calendar={calendar.find((e) => e.date === d.date)} />
                </td>
                <td>{number(d.candidates)}</td>
                <td>{number(d.articles)}</td>
                <td>
                  <Measure name={t("初評", "Abstract reviews")} value={d.initial} total={d.candidates - d.unrated} />
                </td>
                <td>{number(d.unrated)}</td>
                <td>
                  <Measure name={t("查署名", "Bylines")} value={d.checked} total={d.candidates} />
                </td>
                <td>{number(d.matched)}</td>
                <td>{number(d.deep)}</td>
                <td className={d.remaining === 0 ? "text-success" : "text-fg-secondary"}>
                  {d.remaining === null ? "—" : number(d.remaining)}
                </td>
                <td>
                  <Measure name={t("繁中導讀", "Chinese")} value={d.zh} total={100} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <footer className="flex flex-wrap items-center gap-x-6 gap-y-1 px-6 py-4 text-data text-fg-secondary">
        {backup && (
          <>
            <span>
              {backup.stopped
                ? t("加密備份已停用，最後一份", "Encrypted backup stopped, last copy")
                : t("加密備份", "Encrypted backup")}{" "}
              {number(backup.bytes)} {t("位元組", "bytes")}
            </span>
            <span>
              {t("上傳", "Uploaded")} {stamp(backup.pushed, lang)}
            </span>
            <span>
              {t("還原驗證", "Restore verified")} {stamp(backup.verified, lang)}
            </span>
          </>
        )}
        <span>{t("前百待讀會隨全文改分而變動。", "Pending reviews change as the top 100 shifts.")}</span>
      </footer>
    </>
  );
}

export function DailyProgress({ date, days, lang = "zh" }: { date: string; days: Day[]; lang?: Lang }) {
  const t = say(lang);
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
        className="ml-3"
        data-item="progress"
        onClick={() => {
          setDisplay("1");
        }}
      >
        {t("每日進度", "Daily progress")}
      </Button>
      <DetailsDialog
        closeLabel={t("關閉", "Close")}
        item={open ? "progress" : null}
        onClose={() => {
          setDisplay(null);
        }}
        className="max-w-[min(90vw,82rem)]"
      >
        <DetailsHeader
          name={t("每日進度", "Daily progress")}
          note={
            status
              ? t("台北時間 ", "Updated in Taipei ") + stamp(status.updated, lang)
              : t("收集、評分與上線進度", "Collection, reviews and publication")
          }
        >
          <Button
            size="sm"
            variant="quiet"
            icon={RefreshCw}
            onClick={() => {
              setVersion((n) => n + 1);
            }}
          >
            {t("更新", "Refresh")}
          </Button>
        </DetailsHeader>
        {error && (
          <Failure
            title={t("無法更新進度", "Progress unavailable")}
            body={t("可按更新重試。", "Select Refresh to retry.")}
          />
        )}
        {status ? (
          <Board lang={lang} status={status} date={date} calendar={days} />
        ) : (
          !error && <SkeletonRows label={t("讀取進度", "Loading progress")} />
        )}
      </DetailsDialog>
    </>
  );
}
