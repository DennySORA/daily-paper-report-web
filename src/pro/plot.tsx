/*
 * Values over time or any other axis: lines, areas, steps, bars, candles, bands and dots on several scales. Drag pans,
 * the wheel zooms, a drag with Shift measures, a double click returns. Plots with the same window move together.
 */
import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "../ui/look";
import { useNow } from "../ui/store";
import { num } from "./format";
import { type Mark, PlotEngine, type PlotOptions, type Scale, type Series } from "./plot-engine";
import { useCursor, type Window } from "./window";

interface PlotProps {
  /** What it shows, in words. */
  label: string;
  view: Window;
  series: readonly Series[];
  /** The first one draws the grid. One scale on the right unless given. */
  scales?: Readonly<Record<string, Scale>>;
  marks?: readonly Mark[];
  /** Room for the numbers around the data. `bottom: 0` hides the axis, for plots stacked over one that shows it. */
  gutter?: Partial<PlotOptions["gutter"]>;
  /** Names with their newest value, or the one under the pointer. A click hides a series. On when there are several. */
  legend?: boolean;
  /** Draws below or above the data, in the units of the plot. */
  under?: PlotOptions["under"];
  over?: PlotOptions["over"];
  /** Turns dragging into picking a stretch. A double click clears it with null. */
  onBrush?: PlotOptions["onBrush"];
  onHover?: PlotOptions["onHover"];
  /** A click without a drag. */
  onPick?: PlotOptions["onPick"];
  /** False leaves the wheel to the page around it. */
  wheel?: boolean;
  pan?: boolean;
  /** Reads the height under the pointer too. */
  level?: boolean;
  className?: string;
  children?: ReactNode;
}

const NONE: ReadonlySet<string> = new Set();
const RIGHT: Readonly<Record<string, Scale>> = { y: { side: "right" } };
const NO_MARKS: readonly Mark[] = [];

export function Plot(props: PlotProps) {
  const { label, view, series, scales = RIGHT, marks = NO_MARKS, gutter, className, children } = props;
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<PlotEngine>(null);
  const [hidden, setHidden] = useState(NONE);
  const [solo, setSolo] = useState<string | null>(null);
  useEffect(() => {
    if (!hostRef.current) return;
    const engine = new PlotEngine(hostRef.current);
    engineRef.current = engine;
    return () => {
      engineRef.current = null;
      engine.close();
    };
  }, []);
  useEffect(() => {
    engineRef.current?.set({
      view,
      series,
      scales,
      marks,
      gutter: { top: 10, right: 56, bottom: 24, left: 8, ...gutter },
      hidden,
      solo,
      under: props.under,
      over: props.over,
      onBrush: props.onBrush,
      onHover: props.onHover,
      onPick: props.onPick,
      wheel: props.wheel ?? true,
      pan: props.pan ?? true,
      level: props.level ?? false,
    });
  });
  const named = series.filter((one) => one.name !== undefined);
  return (
    <div
      ref={hostRef}
      role="img"
      aria-label={label}
      className={cn("relative size-full min-h-0 touch-none overflow-clip", className)}
    >
      {(props.legend ?? named.length > 1) && (
        <Legend
          view={view}
          series={named}
          scales={scales}
          hidden={hidden}
          onToggle={(id) => {
            const next = new Set(hidden);
            if (!next.delete(id)) next.add(id);
            setHidden(next);
          }}
          onSolo={setSolo}
        />
      )}
      {children}
    </div>
  );
}

interface LegendProps {
  view: Window;
  series: readonly Series[];
  scales: Readonly<Record<string, Scale>>;
  hidden: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onSolo: (id: string | null) => void;
}

function Legend({ view, series, scales, hidden, onToggle, onSolo }: LegendProps) {
  const at = useCursor(view);
  useNow(500);
  const first = Object.keys(scales)[0] ?? "";
  return (
    <div className="pointer-events-none absolute top-1 left-1.5 z-2 flex flex-wrap gap-x-1 gap-y-0.5">
      {series.map((one) => {
        const value =
          at === null || at > one.data.end || at < view.t0 ? one.data.last(one.column) : one.data.at(at, one.column);
        const words = one.format ?? scales[one.scale ?? first]?.format ?? ((number: number) => num(number, 1));
        const off = hidden.has(one.id);
        return (
          <button
            key={one.id}
            type="button"
            aria-pressed={!off}
            onClick={() => {
              onToggle(one.id);
            }}
            onPointerDown={(event) => {
              event.stopPropagation();
            }}
            onPointerEnter={() => {
              onSolo(one.id);
            }}
            onPointerLeave={() => {
              onSolo(null);
            }}
            className={cn(
              "pointer-events-auto flex h-5.5 items-center gap-1.5 rounded-sm px-1.5 text-caption whitespace-nowrap text-fg-secondary hover:bg-white/6 hover:text-fg focus-visible:-outline-offset-2",
              off && "opacity-45",
            )}
          >
            <i
              aria-hidden
              className="h-[3px] w-[11px] shrink-0 rounded-full bg-current shadow-[0_0_7px_currentColor]"
              style={{ color: off ? "var(--color-fg-tertiary)" : one.color }}
            />
            {one.name}
            <b className="font-semibold text-fg tabular-nums">{Number.isNaN(value) ? "—" : words(value)}</b>
          </button>
        );
      })}
    </div>
  );
}
