/* The small parts of a desk: readings, facts, a number to drag, a live switch. Buttons, tabs and menus come from ui. */
import type { LucideIcon } from "lucide-react";
import { type PointerEvent, type ReactNode, useId, useState } from "react";
import { Button, Tip } from "../ui/controls";
import { keyWords } from "../ui/keys";
import { cn, TOOL_BUTTON, TOOL_BUTTON_ON, type Tone } from "../ui/look";
import { Popover } from "../ui/menus";
import { span } from "./format";
import { clamp } from "./frame";
import { useBehind, type Window } from "./window";

const INK: Partial<Record<Tone, string>> = {
  action: "text-brand-cyan",
  info: "text-info",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
};

const VITAL = "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-data whitespace-nowrap";
interface VitalProps {
  icon: LucideIcon;
  /** What it is. The bar shows only the icon and the value, and the tip says this. */
  label: string;
  value: string;
  unit?: string;
  /** warning and danger color the whole reading, the others only the icon. */
  tone?: Tone;
  /** The numbers behind it, such as <Facts …/>. They open on a click. Without them it is a plain reading. */
  children?: ReactNode;
}

/** One live reading in the bar of a desk. */
export function Vital({ icon: Icon, label, value, unit, tone, children }: VitalProps) {
  const loud = tone === "warning" || tone === "danger";
  const reading = (
    <>
      <Icon aria-hidden className={cn("size-[15px]", tone && INK[tone])} />
      <b className={cn("font-semibold text-fg tabular-nums", loud && INK[tone])}>{value}</b>
      {unit !== undefined && <span>{unit}</span>}
    </>
  );
  if (children === undefined)
    return (
      <Tip label={label}>
        <span className={cn(VITAL, "text-fg-secondary")}>
          <span className="sr-only">{label}</span>
          {reading}
        </span>
      </Tip>
    );
  return (
    <Popover
      label={label}
      trigger={
        <button
          type="button"
          aria-label={`${label} ${value}${unit ?? ""}`}
          className={cn(
            VITAL,
            "pressable text-fg-secondary hover:bg-white/6 hover:text-fg aria-expanded:bg-white/10 aria-expanded:text-fg",
          )}
        >
          {reading}
        </button>
      }
    >
      <p className="m-0 mb-2 font-semibold">{label}</p>
      {children}
    </Popover>
  );
}

interface FactsProps {
  title?: ReactNode;
  /** A value that is undefined leaves its row out. */
  rows: readonly (readonly [name: string, value: ReactNode])[];
  columns?: 1 | 2;
  className?: string;
}

/** Names and values, one line each: in a pane, in a popover or beside the pointer. */
export function Facts({ title, rows, columns = 1, className }: FactsProps) {
  return (
    <div className={cn("min-w-0", className)}>
      {title !== undefined && <p className="m-0 mb-1 truncate font-semibold text-fg">{title}</p>}
      <dl className={cn("m-0 grid gap-x-5", columns === 2 && "grid-cols-2")}>
        {rows.map(([name, value]) =>
          value === undefined ? null : (
            <div key={name} className="flex min-w-0 items-baseline justify-between gap-4 leading-6">
              <dt className="shrink-0 text-fg-secondary">{name}</dt>
              <dd className="m-0 min-w-0 truncate text-right font-medium text-fg tabular-nums">{value}</dd>
            </div>
          ),
        )}
      </dl>
    </div>
  );
}

interface StatProps {
  label: string;
  value: string;
  unit?: string;
  /** Beside the label, such as the change since yesterday. */
  note?: ReactNode;
  tone?: Tone;
  /** `lg` for the one number that decides. */
  size?: "md" | "lg";
  className?: string;
  /** Below the number, such as a <Trace>. */
  children?: ReactNode;
}

/** One number that matters, with its name. */
export function Stat({ label, value, unit, note, tone, size = "md", className, children }: StatProps) {
  return (
    <div className={cn("grid min-w-0 content-start gap-0.5", className)}>
      <div className="flex min-w-0 items-baseline justify-between gap-2 text-caption">
        <span className="truncate text-fg-secondary">{label}</span>
        <span className="shrink-0 text-fg-tertiary tabular-nums">{note}</span>
      </div>
      <div
        className={cn(
          "truncate font-semibold tracking-[-0.02em] tabular-nums",
          size === "lg" ? "text-[30px] leading-9 [text-shadow:0_0_26px_rgb(73_160_255_/_0.42)]" : "text-metric",
          tone && INK[tone],
        )}
      >
        {value}
        {unit !== undefined && (
          <small className="ml-1 text-caption font-medium tracking-normal text-fg-secondary">{unit}</small>
        )}
      </div>
      {children}
    </div>
  );
}

/** The color of a category beside its name. */
export function Dot({ color, className }: { color: string; className?: string }) {
  return (
    <i
      aria-hidden
      className={cn(
        "inline-block size-[7px] shrink-0 rounded-full bg-current shadow-[0_0_8px_-1px_currentColor]",
        className,
      )}
      style={{ color }}
    />
  );
}

/** A share from 0 to 1 as a thin bar in the color of its category, or in the brand light. */
export function Level({
  label,
  value,
  color,
  className,
}: {
  label: string;
  value: number;
  color?: string;
  className?: string;
}) {
  const share = clamp(value, 0, 1) * 100;
  return (
    <span
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share)}
      className={cn("relative block h-1.5 min-w-6 overflow-clip rounded-full bg-action-fg/14", className)}
    >
      <span
        className={cn(
          "absolute inset-y-0 left-0 rounded-full transition-[width] duration-(--duration-slow)",
          color === undefined ? "bg-brand-gradient" : "bg-linear-to-r from-current/45 to-current",
        )}
        style={{ width: `${share.toFixed(1)}%`, color }}
      />
    </span>
  );
}

/** A key as it is written on this system, such as "mod+z". */
export function KeyCap({ keys }: { keys: string }) {
  return (
    <kbd className="inline-flex h-[18px] items-center rounded-sm bg-raised px-1.5 font-sans text-caption text-fg-secondary inset-ring inset-ring-line">
      {keyWords(keys)}
    </kbd>
  );
}

/** A tool that stays on, with its name as the tip. Give children for a word beside the icon. */
export function Toggle({
  icon: Icon,
  label,
  on,
  onChange,
  children,
}: {
  icon: LucideIcon;
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <Tip label={label}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={on}
        onClick={() => {
          onChange(!on);
        }}
        className={cn(
          TOOL_BUTTON,
          "size-6 text-caption",
          children !== undefined && "w-auto gap-1.5 px-2",
          on && TOOL_BUTTON_ON,
        )}
      >
        <Icon aria-hidden />
        {children}
      </button>
    </Tip>
  );
}

/** Says whether the window follows the newest value, and returns to it. */
export function LiveButton({ view }: { view: Window }) {
  const behind = useBehind(view);
  const live = behind === 0;
  return (
    <Tip label={live ? "正在跟著最新的資料" : "回到最新"}>
      <button
        type="button"
        onClick={() => {
          view.reset();
        }}
        className={cn(
          "inline-flex h-5.5 shrink-0 pressable items-center gap-1.5 rounded-full border border-current/35 bg-current/12 px-2.5 text-caption font-semibold tabular-nums hover:bg-current/20",
          live ? "text-success" : "text-warning",
        )}
      >
        {live ? (
          <i aria-hidden className="live-dot" />
        ) : (
          <i aria-hidden className="size-[7px] rounded-[1.5px] bg-current" />
        )}
        {live ? "即時" : `${span(behind)}前`}
      </button>
    </Tip>
  );
}

interface NumberDragProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
  className?: string;
}

/** A number: drag its name, use the arrow keys (Shift for ten steps) or type. */
export function NumberDrag({ label, value, min, max, step = 1, unit, onChange, className }: NumberDragProps) {
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const digits = String(step).split(".")[1]?.length ?? 0;
  const put = (next: number) => {
    const fixed = Number(clamp(Math.round(next / step) * step, min, max).toFixed(digits));
    if (fixed !== value) onChange(fixed);
  };
  const start = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    const name = event.currentTarget;
    const from = event.clientX;
    name.setPointerCapture(event.pointerId);
    const drag = { moved: false };
    const move = (next: globalThis.PointerEvent) => {
      drag.moved ||= Math.abs(next.clientX - from) > 3;
      put(value + Math.round((next.clientX - from) / 4) * step);
    };
    // The click that ends a drag would put the caret in the field, and the field would then take the keys of the page.
    const click = (end: globalThis.MouseEvent) => {
      if (drag.moved) end.preventDefault();
    };
    name.addEventListener("click", click, { once: true });
    name.addEventListener("pointermove", move);
    name.addEventListener(
      "lostpointercapture",
      () => {
        name.removeEventListener("pointermove", move);
      },
      { once: true },
    );
  };
  return (
    <div className={cn("flex min-w-0 items-center justify-between gap-2 text-data", className)}>
      <label
        htmlFor={id}
        onPointerDown={start}
        className="cursor-ew-resize touch-none truncate text-fg-secondary select-none hover:text-fg"
      >
        {label}
      </label>
      <span className="flex h-6.5 w-24 shrink-0 items-center gap-1 rounded-md border border-line-control/60 bg-sunken/70 px-2 focus-within:border-focus">
        <input
          id={id}
          inputMode="decimal"
          value={typed ?? value.toFixed(digits)}
          onChange={(event) => {
            setTyped(event.target.value);
          }}
          onBlur={() => {
            if (typed !== null && typed.trim() !== "" && Number.isFinite(Number(typed))) put(Number(typed));
            setTyped(null);
          }}
          onKeyDown={(event) => {
            const by = { ArrowUp: 1, ArrowDown: -1 }[event.key];
            if (event.key === "Enter") event.currentTarget.blur();
            if (by === undefined) return;
            event.preventDefault();
            put(value + by * step * (event.shiftKey ? 10 : 1));
          }}
          className="w-full min-w-0 border-0 bg-transparent p-0 text-right text-data text-fg tabular-nums outline-none"
        />
        {unit !== undefined && <span className="shrink-0 text-caption text-fg-tertiary">{unit}</span>}
      </span>
    </div>
  );
}

/** A quiet button of a pane head: an icon with its name as the tip. */
export function PaneTool({ icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return <Button size="icon-xs" variant="quiet" icon={icon} aria-label={label} onClick={onClick} />;
}
