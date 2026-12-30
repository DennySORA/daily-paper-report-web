/* Your own drawing inside a page, and the smallest chart: a line without axes for a row or a card. */
import { type ComponentProps, useEffect, useRef } from "react";
import { cn } from "../ui/look";
import { type Draw, fall, glow, spot, Surface } from "./paint";
import type { Columns } from "./window";

interface CanvasProps extends Omit<ComponentProps<"div">, "children" | "draggable"> {
  /** What it shows, in words. */
  label: string;
  /** Draws one frame. It runs after each render, or on every frame while `live`. */
  draw: Draw;
  live?: boolean;
}

/** A canvas that fills its box and stays sharp. The box takes the pointer handlers. */
export function Canvas({ label, draw, live = false, className, ...rest }: CanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<Surface>(null);
  useEffect(() => {
    if (!hostRef.current) return;
    const surface = new Surface(hostRef.current, () => undefined);
    surfaceRef.current = surface;
    return () => {
      surfaceRef.current = null;
      surface.close();
    };
  }, []);
  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) return;
    surface.live = live;
    surface.use(draw);
  });
  return (
    <div
      ref={hostRef}
      role="img"
      aria-label={label}
      {...rest}
      className={cn("relative min-h-0 min-w-0 overflow-clip", className)}
    />
  );
}

interface TraceProps {
  label: string;
  data: Columns;
  column?: string;
  /** A token such as "var(--color-series-2)". */
  color: string;
  /** How much of the axis it shows, ending at the newest value. */
  span: number;
  /** The range from the ground to the top. Without `max` the highest value touches the top. */
  min?: number;
  max?: number;
  /** A shining point at the newest value. */
  head?: boolean;
  className?: string;
}

/** The recent past as a line. It has no axis, so a number stands beside it. */
export function Trace({ label, data, column, color, span, min = 0, max, head = true, className }: TraceProps) {
  const draw: Draw = (c, { width, height }) => {
    const values = data.column(column);
    const end = data.end;
    const first = Math.max(0, data.index(end - span));
    if (data.length === 0) return;
    let top = max ?? min + 1e-6;
    if (max === undefined) for (let at = first; at < values.length; at += 1) top = Math.max(top, values[at] ?? 0);
    const path = new Path2D();
    const room = head ? 4 : 1;
    const x = (at: number) => ((at - (end - span)) / span) * (width - room);
    const y = (value: number) => height - 1.5 - ((value - min) / (top - min || 1)) * (height - 4);
    for (let at = first; at < values.length; at += 1) path.lineTo(x(data.t[at] ?? 0), y(values[at] ?? 0));
    const area = new Path2D(path);
    area.lineTo(x(end), height);
    area.lineTo(x(data.t[first] ?? 0), height);
    c.fillStyle = fall(c, color, 0, height, 0.34);
    c.fill(area);
    glow(c, path, color, 1.3, 0.8);
    if (head) spot(c, x(end), y(data.last(column)), color, 1.8);
  };
  return <Canvas label={label} draw={draw} className={cn("h-7 w-24", className)} />;
}
