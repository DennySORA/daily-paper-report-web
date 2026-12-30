/* Charts that draw themselves in and follow live values. Drawn with SVG and CSS, no chart package. */
import { type PointerEvent, useId, useState } from "react";
import { Ticker } from "./controls";
import { cn } from "./look";

const STOPS = ["cyan", "blue", "iris", "violet"] as const;

/** A smooth path through evenly spaced heights. It is flat at every peak and dip, so it never overshoots the data. */
function curve(heights: readonly number[], step: number): string {
  const slope = (index: number) => {
    const here = heights[index] ?? 0;
    const before = here - (heights[index - 1] ?? here);
    const after = (heights[index + 1] ?? here) - here;
    return before * after <= 0
      ? 0
      : Math.sign(after) * Math.min(2 * Math.abs(before), 2 * Math.abs(after), Math.abs(before + after) / 2);
  };
  return heights
    .map((height, index) => {
      if (index === 0) return `M0 ${height.toFixed(1)}`;
      const from = heights[index - 1] ?? height;
      const x = index * step;
      const points = [
        x - (step * 2) / 3,
        from + slope(index - 1) / 3,
        x - step / 3,
        height - slope(index) / 3,
        x,
        height,
      ];
      return `C${points.map((value) => value.toFixed(1)).join(" ")}`;
    })
    .join("");
}

const WIDTH = 720;
const HEIGHT = 160;

interface TrendChartProps {
  label: string;
  points: readonly number[];
  max: number;
  format: (value: number) => string;
  /** The words under both ends of the time axis. */
  from: string;
  to: string;
  className?: string;
}

/** One series over time. It fills the height it is given and reads out under the pointer. */
export function TrendChart({ label, points, max, format, from, to, className }: TrendChartProps) {
  const id = useId();
  const [at, setAt] = useState<number | null>(null);
  const last = Math.max(points.length - 1, 1);
  const line = curve(
    points.map((value) => HEIGHT - (Math.min(value, max) / max) * HEIGHT),
    WIDTH / last,
  );
  const read = at === null ? undefined : points[at];
  const newest = points.at(-1);
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setAt(Math.min(last, Math.max(0, Math.round(((event.clientX - box.left) / box.width) * last))));
  };
  return (
    <figure
      className={cn(
        "m-0 grid min-h-36 grid-cols-[auto_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 text-caption text-fg-tertiary",
        className,
      )}
    >
      <div aria-hidden className="machine -my-2 flex flex-col justify-between text-right">
        {[max, max / 2, 0].map((value) => (
          <span key={value}>{format(value)}</span>
        ))}
      </div>
      <div
        className="relative min-h-0"
        onPointerMove={onPointerMove}
        onPointerLeave={() => {
          setAt(null);
        }}
      >
        <div aria-hidden className="absolute inset-0 flex flex-col justify-between [&>i]:h-px [&>i]:bg-line-subtle">
          <i />
          <i />
          <i />
        </div>
        <svg
          viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={label}
          className="absolute inset-0 size-full animate-draw-in overflow-visible [clip-path:inset(-8px_0)]"
        >
          <defs>
            <linearGradient id={`${id}line`} gradientUnits="userSpaceOnUse" x1="0" x2={WIDTH} y1="0" y2="0">
              {STOPS.map((stop, index) => (
                <stop key={stop} offset={index / 3} style={{ stopColor: `var(--color-brand-${stop})` }} />
              ))}
            </linearGradient>
            <linearGradient id={`${id}area`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" style={{ stopColor: "var(--color-brand-blue)", stopOpacity: 0.42 }} />
              <stop offset="1" style={{ stopColor: "var(--color-brand-blue)", stopOpacity: 0 }} />
            </linearGradient>
          </defs>
          <path
            d={line && `${line}V${String(HEIGHT)}H0Z`}
            fill={`url(#${id}area)`}
            className="transition-[d] duration-(--duration-spring-smooth) ease-linear"
          />
          <path
            d={line}
            fill="none"
            stroke={`url(#${id}line)`}
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            className="transition-[d] duration-(--duration-spring-smooth) ease-linear"
          />
        </svg>
        {newest === undefined ? (
          <span className="absolute inset-0 grid place-content-center">還沒有讀數</span>
        ) : (
          <i
            aria-hidden
            className="live-dot absolute right-0 size-2 translate-x-1/2 -translate-y-1/2 text-brand-violet transition-[top] duration-(--duration-spring-smooth) ease-linear"
            style={{ position: "absolute", top: `${String((1 - Math.min(newest, max) / max) * 100)}%` }}
          />
        )}
        {at !== null && read !== undefined && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 w-px bg-line-strong"
            style={{ left: `${String((at / last) * 100)}%` }}
          >
            <span
              className="absolute left-0 size-2.5 -translate-1/2 rounded-full bg-brand-cyan shadow-glow-sm"
              style={{ top: `${String((1 - Math.min(read, max) / max) * 100)}%` }}
            />
            <span
              className={cn(
                "machine absolute top-1 w-max rounded-md bg-overlay px-2 py-0.5 text-fg shadow-popover",
                at > last / 2 ? "right-2" : "left-2",
              )}
            >
              {format(read)}
            </span>
          </div>
        )}
      </div>
      <figcaption className="col-start-2 flex justify-between">
        <span>{from}</span>
        <span>{to}</span>
      </figcaption>
    </figure>
  );
}

/** A line without axes, for a row or a tile. */
export function Spark({ label, points, className }: { label: string; points: readonly number[]; className?: string }) {
  const id = useId();
  const low = Math.min(...points);
  const range = Math.max(Math.max(...points) - low, 1e-6);
  const line = curve(
    points.map((value) => 30 - ((value - low) / range) * 28),
    100 / Math.max(points.length - 1, 1),
  );
  return (
    <svg
      viewBox="0 0 100 32"
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
      className={cn("block h-8 w-24 animate-draw-in overflow-visible", className)}
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--color-brand-blue)", stopOpacity: 0.45 }} />
          <stop offset="1" style={{ stopColor: "var(--color-brand-blue)", stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <path
        d={`${line}V32H0Z`}
        fill={`url(#${id})`}
        className="transition-[d] duration-(--duration-spring-smooth) ease-linear"
      />
      <path
        d={line}
        fill="none"
        strokeWidth="1.75"
        vectorEffect="non-scaling-stroke"
        className="stroke-brand-cyan transition-[d] duration-(--duration-spring-smooth) ease-linear"
      />
    </svg>
  );
}

interface BarsProps {
  label: string;
  /** Null for a period without a reading. It stays empty and reads —. */
  bars: readonly { id: string; label: string; value: number | null }[];
  format: (value: number) => string;
}

/** One bar for each period. They grow from the ground one after another, and the pointer lifts one out. */
export function Bars({ label, bars, format }: BarsProps) {
  const max = Math.max(...bars.map((bar) => bar.value ?? 0), 1e-6);
  return (
    <ol aria-label={label} className="group/bars m-0 flex h-full min-h-36 list-none gap-1.5 p-0">
      {bars.map((bar, index) => (
        <li key={bar.id} className="group/bar flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="relative min-h-0 flex-1">
            <div
              style={{ height: `${String(((bar.value ?? 0) / max) * 100)}%`, "--i": index }}
              className="absolute inset-x-0 bottom-0 origin-bottom animate-grow-up rounded-t-md bg-linear-to-t from-brand-blue/25 via-brand-blue/70 to-brand-cyan transition-[height,opacity] duration-(--duration-spring-smooth) ease-(--ease-spring-smooth) group-hover/bar:opacity-100 group-hover/bars:opacity-45"
            >
              <span className="machine pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 w-max -translate-x-1/2 rounded-md bg-overlay px-1.5 py-0.5 text-caption text-fg opacity-0 shadow-popover transition-opacity group-hover/bar:opacity-100">
                {bar.value === null ? "—" : format(bar.value)}
              </span>
            </div>
          </div>
          <span className="truncate text-center text-caption text-fg-tertiary">{bar.label}</span>
        </li>
      ))}
    </ol>
  );
}

const TURN = 2 * Math.PI * 42;

interface GaugeProps {
  label: string;
  /** 0 to 1, or null when nobody knows. The ring is empty then. */
  value: number | null;
  text: string;
  note?: string;
}

/** A ring that fills to its value. The number in the middle rolls. */
export function Gauge({ label, value, text, note }: GaugeProps) {
  const id = useId();
  const arc = 0.75;
  return (
    <div className="grid min-w-0 justify-items-center gap-1 text-center">
      <div className="relative size-32">
        <svg viewBox="0 0 100 100" className="size-full rotate-135 overflow-visible" aria-hidden>
          <defs>
            <linearGradient id={id} x1="0" x2="1" y1="0" y2="1">
              {STOPS.map((stop, index) => (
                <stop key={stop} offset={index / 3} style={{ stopColor: `var(--color-brand-${stop})` }} />
              ))}
            </linearGradient>
          </defs>
          <circle
            cx="50"
            cy="50"
            r="42"
            fill="none"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={`${String(TURN * arc)} ${String(TURN)}`}
            className="stroke-line"
          />
          {value !== null && (
            <circle
              cx="50"
              cy="50"
              r="42"
              fill="none"
              stroke={`url(#${id})`}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={`${String(TURN * arc * Math.max(value, 0.004))} ${String(TURN)}`}
              className="drop-shadow-[0_0_6px_rgb(62_137_255_/_0.6)] transition-[stroke-dasharray] duration-(--duration-spring-smooth) ease-(--ease-spring-smooth) starting:[stroke-dasharray:0_264]"
            />
          )}
        </svg>
        <div
          role="meter"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={1}
          aria-valuenow={value ?? undefined}
          aria-valuetext={text}
          className="absolute inset-0 grid place-content-center"
        >
          <Ticker className="text-metric font-semibold">{text}</Ticker>
        </div>
      </div>
      <strong className="text-data font-medium">{label}</strong>
      {note !== undefined && <span className="max-w-full truncate text-caption text-fg-tertiary">{note}</span>}
    </div>
  );
}
