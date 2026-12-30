import { useEffect, useState } from "react";
import { number } from "../data/types";
import { say, type Lang } from "../data/reading";

interface DotStatus {
  last_received_at: string | null;
  received_hour: number;
  queued: number;
  returned: number;
  updated_at: string;
}
function timestamp(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}
function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
function valid(data: unknown): data is DotStatus {
  return (
    typeof data === "object" &&
    data !== null &&
    "last_received_at" in data &&
    (data.last_received_at === null || timestamp(data.last_received_at)) &&
    "received_hour" in data &&
    count(data.received_hour) &&
    "queued" in data &&
    count(data.queued) &&
    "returned" in data &&
    count(data.returned) &&
    "updated_at" in data &&
    timestamp(data.updated_at)
  );
}
const taipei = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Taipei",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
function stamp(iso: string) {
  return <time dateTime={iso}>{taipei.format(new Date(iso))}</time>;
}
export function DotDelivery({ lang }: { lang: Lang }) {
  const t = say(lang);
  const [status, setStatus] = useState<DotStatus | null>(null);
  useEffect(() => {
    let request: AbortController | undefined;
    const refresh = async () => {
      request?.abort();
      const current = new AbortController();
      request = current;
      try {
        const response = await fetch("./data/dot.json", { cache: "no-store", signal: current.signal });
        const data: unknown = response.ok ? await response.json() : null;
        if (!current.signal.aborted) setStatus(valid(data) ? data : null);
      } catch {
        if (!current.signal.aborted) setStatus(null);
      }
    };
    const poll = () => {
      void refresh();
    };
    poll();
    const timer = setInterval(poll, 60_000);
    return () => {
      clearInterval(timer);
      request?.abort();
    };
  }, []);
  if (!status) return null;
  return (
    <section className="dot-delivery" aria-labelledby="dot-title">
      <div className="row">
        <h2 id="dot-title">{t("dot 交件狀態", "dot deliveries")}</h2>
        <span className="faint push">
          {t("台北時間", "Taipei time")} · {t("更新於", "Updated")} {stamp(status.updated_at)}
        </span>
      </div>
      <dl>
        <div>
          <dt>{t("最近一次交件", "Last delivery")}</dt>
          <dd>
            {status.last_received_at === null ? t("尚無交件", "No deliveries yet") : stamp(status.last_received_at)}
          </dd>
        </div>
        <div>
          <dt>{t("過去一小時交件", "Received in the last hour")}</dt>
          <dd>{number(status.received_hour)}</dd>
        </div>
        <div>
          <dt>{t("排隊中", "Queued")}</dt>
          <dd>{number(status.queued)}</dd>
        </div>
        <div>
          <dt>{t("累計退回", "Returned in total")}</dt>
          <dd>{number(status.returned)}</dd>
        </div>
      </dl>
    </section>
  );
}
