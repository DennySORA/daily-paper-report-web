/*
 * What can be taken back. act() runs a change at once, says so and offers 復原, so nothing asks first. The desk binds
 * undo and redo to their usual keys.
 */
import { type Notice, notify, spend } from "../ui/notices";

interface Step {
  title: string;
  quiet: boolean;
  /** The notice that offers 復原. */
  notice?: number;
  run: () => void;
  undo: () => void;
}
const LIMIT = 50;
const done: Step[] = [];
const undone: Step[] = [];

/**
 * `title` says what happened, such as 已封鎖 3 個來源. `quiet` shows no notice, for small steps that follow each other
 * quickly and say it in their own place. They can be taken back all the same, just as quietly.
 */
export function act(
  title: string,
  run: () => void,
  undo: () => void,
  {
    tone = "info",
    body,
    quiet = false,
    applied = false,
  }: { tone?: Notice["tone"]; body?: string; quiet?: boolean; applied?: boolean } = {},
): void {
  const step: Step = { title, quiet, run, undo };
  if (!applied) run();
  done.push(step);
  if (done.length > LIMIT) done.shift();
  undone.length = 0;
  if (quiet) return;
  step.notice = notify({
    tone,
    title,
    ...(body === undefined ? {} : { body }),
    action: {
      label: "復原",
      run: () => {
        if (applied) {
          // An independent row edit can be undone without rolling back later work.
          const at = done.indexOf(step);
          if (at < 0) return;
          done.splice(at, 1);
          step.undo();
          if (step.notice !== undefined) spend(step.notice);
        } else while (done.includes(step)) back();
      },
    },
  });
}
function back(): Step | undefined {
  const step = done.pop();
  if (!step) return undefined;
  if (step.notice !== undefined) spend(step.notice);
  step.undo();
  undone.push(step);
  return step;
}
export function undoLast(): void {
  const step = back();
  if (step?.quiet === true) return;
  notify(step ? { tone: "info", title: `已復原：${step.title}` } : { tone: "info", title: "沒有可以復原的動作" });
}
export function redoLast(): void {
  const step = undone.pop();
  if (!step) {
    notify({ tone: "info", title: "沒有可以重做的動作" });
    return;
  }
  step.run();
  done.push(step);
  if (!step.quiet) notify({ tone: "info", title: `已重做：${step.title}` });
}
