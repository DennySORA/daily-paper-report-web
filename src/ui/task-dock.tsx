/* One non-modal progress surface in either shell. Closing it leaves the job running. */
import {
  ArrowUpRight,
  CircleAlert,
  CircleCheck,
  CircleStop,
  Download,
  History,
  ListChecks,
  Play,
  X,
} from "lucide-react";
import { useEffect } from "react";
import { Button } from "./controls";
import { Meter } from "./data";
import { Popover } from "./menus";
import { useCollection } from "./organize";
import { Item } from "./organizer";
import { type Receipt, TASK_SCOPE, useTaskHistory } from "./task-history";
import { cancelTask, canRetry, downloadTask, duration, openTasks, retryTask, useTasksOpen, watchTasks } from "./tasks";

const count = (n: number) => n.toLocaleString("zh-TW");
const clock = new Intl.DateTimeFormat("zh-TW", {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});
const outcome = {
  running: { label: "執行中", icon: ListChecks, color: "text-action-fg" },
  completed: { label: "完成", icon: CircleCheck, color: "text-success" },
  cancelled: { label: "取消", icon: CircleStop, color: "text-fg-secondary" },
  failed: { label: "失敗", icon: CircleAlert, color: "text-danger" },
};

function Active({ job }: { job: Receipt }) {
  const { title, total, done, unit, left, detail = "" } = job;

  return (
    <li className="grid min-w-0 animate-row-in grid-cols-1 gap-2.5 rounded-lg border border-action/25 bg-action/8 p-3">
      <div className="flex items-center gap-3">
        <strong className="min-w-0 flex-1 truncate text-body" title={title}>
          {title}
        </strong>
        <Button
          icon={CircleStop}
          size="xs"
          variant="danger"
          onClick={() => {
            cancelTask(job);
          }}
        >
          取消
        </Button>
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate">
          <strong className="machine text-section text-action-fg">{count(done)}</strong> / {count(total)} {unit}
        </span>
        <span className="shrink-0 text-fg-secondary">
          {left === undefined ? (
            "正在估算"
          ) : left > 0 ? (
            <>
              約剩 <strong className="machine text-fg">{count(left)}</strong> 秒
            </>
          ) : (
            "正在收尾"
          )}
        </span>
      </div>
      <Meter label={title + "進度"} value={done / total} running />
      {detail.length > 0 && (
        <span className="truncate text-caption text-fg-secondary" title={detail}>
          {detail}
        </span>
      )}
    </li>
  );
}

function Past({ row }: { row: Receipt }) {
  const { icon: Icon, label, color } = outcome[row.state];
  const { file, title } = row;
  const when = clock.format(row.at);
  return (
    <Item
      as="li"
      scope={TASK_SCOPE}
      id={row.id}
      label={title + " " + when}
      className="animate-row-in rounded-md px-1 py-2 hover:bg-white/5"
      body="flex items-center gap-2"
    >
      <Icon className={"size-4 shrink-0 " + color} aria-hidden />
      <div className="grid min-w-0 flex-1 grid-cols-1 gap-0.5">
        <span className="flex items-baseline gap-2">
          <span className="flex-1 truncate font-medium" title={file?.name ?? title}>
            {title}
          </span>
          <span className="shrink-0 text-caption text-fg-secondary">{when}</span>
        </span>
        <span className="machine text-caption text-fg-secondary">
          {label} {count(row.done)}/{count(row.total)} {row.unit} · {duration(row.seconds)}
        </span>
        {row.error !== undefined && <span className="text-caption wrap-anywhere text-danger">{row.error}</span>}
      </div>
      {canRetry(row) && (
        <Button
          icon={Play}
          size="xs"
          variant="quiet"
          onClick={() => {
            retryTask(row);
          }}
        >
          繼續
        </Button>
      )}
      {file && (
        <Button
          icon={Download}
          size="xs"
          variant="quiet"
          title={file.name}
          onClick={() => {
            downloadTask(file);
          }}
        >
          下載
        </Button>
      )}
    </Item>
  );
}

function Recent() {
  const { rows, temporary, loaded } = useTaskHistory();
  const list = useCollection(TASK_SCOPE);
  const visible = rows.filter(({ id, state }) => state !== "running" && list.visible(id));

  return (
    <>
      <div className="flex items-center gap-2 px-1 pt-1 text-caption font-medium text-fg-secondary">
        <History className="size-3.5" aria-hidden /> 最近 10 次
        {temporary && <span className="ml-auto text-warning">無法寫入瀏覽器，紀錄只保留到關閉網頁</span>}
      </div>
      {visible.length === 0 ? (
        <p className="px-1 py-3 text-center text-fg-tertiary">{loaded ? "還沒有工作紀錄" : "讀取紀錄中"}</p>
      ) : (
        <ul aria-label="最近 10 次工作" className="divide-y divide-line-subtle">
          {visible.map((row) => (
            <Past key={row.id} row={row} />
          ))}
        </ul>
      )}
    </>
  );
}

export function TaskDock() {
  useEffect(watchTasks, []);
  const open = useTasksOpen();
  const { rows } = useTaskHistory();
  const active = rows
    .filter((row) => row.state === "running" && row.seconds >= 1)
    .sort((a, b) => b.started - a.started);
  const first = active[0];
  const heading = first ? "工作進度" : "工作紀錄";
  return (
    <Popover
      label={heading}
      open={open}
      onOpenChange={openTasks}
      className="w-[30rem]"
      trigger={
        first ? (
          <Button
            size="xs"
            icon={ListChecks}
            aria-label="工作進度"
            className="border-action/40 bg-action/10 text-action-fg"
          >
            {active.length > 1 ? (
              <>{active.length} 項進行中</>
            ) : (
              <>
                進行中{" "}
                <span className="machine w-10 text-right">
                  {String(Math.floor((first.done / first.total) * 100)) + "%"}
                </span>
              </>
            )}
          </Button>
        ) : (
          <Button icon={History} size="xs" variant="quiet" aria-label="工作紀錄" aria-description="查看工作進度">
            工作紀錄
          </Button>
        )
      }
    >
      <div data-task-dock className="grid gap-2">
        <div className="flex min-h-8 items-center justify-between gap-2 pl-1">
          <strong className="text-body">{heading}</strong>
          {first ? (
            <Button
              icon={ArrowUpRight}
              size="xs"
              variant="quiet"
              onClick={() => {
                openTasks(false);
              }}
            >
              收到右上角
            </Button>
          ) : (
            <Button
              icon={X}
              size="icon-xs"
              aria-label="關閉工作紀錄"
              variant="quiet"
              onClick={() => {
                openTasks(false);
              }}
            />
          )}
        </div>
        <div className="grid max-h-[65vh] min-w-0 grid-cols-1 gap-2 overflow-y-auto">
          {first && (
            <ul className="grid min-w-0 grid-cols-1 gap-2" aria-label="執行中的工作">
              {active.map((job) => (
                <Active key={job.key} job={job} />
              ))}
            </ul>
          )}
          <Recent />
        </div>
      </div>
    </Popover>
  );
}
