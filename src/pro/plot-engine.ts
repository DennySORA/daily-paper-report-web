/*
 * Draws series over a window on two canvases: the data below, the pointer above, so moving the pointer never draws the
 * data again. <Plot> in plot.tsx is the way to use it.
 */
import { num, signed, span as spanWords } from "./format";
import { clamp, onFrame } from "./frame";
import {
  box,
  brand,
  fade,
  fall,
  font,
  type Frame,
  glow,
  INK,
  label,
  type Paint,
  solid,
  spot,
  Surface,
  textWidth,
  write,
} from "./paint";
import { type Columns, place, ticks, Window, windowTicks } from "./window";

export interface Scale {
  /** `none` hides its numbers. */
  side?: "left" | "right" | "none";
  format?: (value: number) => string;
  min?: number;
  max?: number;
  /** Always shows zero. */
  zero?: boolean;
  /** Free room above and below, as a share of the range. 0.1 unless given. */
  pad?: number;
  /** About how many numbers, or exactly which ones. */
  ticks?: number | readonly number[];
  log?: boolean;
  /** Values that stay in view besides the data, such as a limit. */
  keep?: readonly number[];
}
export interface Series {
  id: string;
  /** Shows it in the legend. */
  name?: string;
  /** A token such as "var(--color-series-2)". The cyan lead color draws the brand gradient. */
  color: string;
  data: Columns;
  /** The column of the values. The first one unless given. */
  column?: string;
  kind?: "line" | "step" | "bar" | "candle" | "band" | "dot";
  /** Which entry of `scales`. The first one unless given. */
  scale?: string;
  format?: (value: number) => string;
  width?: number;
  /** 0 to 1: the light under a line, or the opacity of a band or of bars. */
  fill?: number;
  dash?: readonly number[];
  /** Also draws a dashed average over about this many readings. */
  smooth?: number;
  /** A shining point at the newest value. */
  head?: boolean;
  /** The newest value as a label on the axis. "line" adds a dotted line to it. */
  tag?: boolean | "line";
  /** Above this value the line turns red. */
  limit?: number;
  /** Bars and candles: what one of them covers on the axis. */
  step?: number;
  /** Bars at the bottom that take only this share of the height, such as a volume. */
  share?: number;
  /** Bars: a color of its own for each. */
  paint?: (index: number) => string;
  /** The columns of a band (low, high) or a candle (open, high, low, close). */
  low?: string;
  high?: string;
  open?: string;
  close?: string;
  /** No point under the pointer. */
  quiet?: boolean;
}
export interface Mark {
  id: string;
  label?: string;
  color?: string;
  /** A level on a scale. With `onDrag` the owner can move it. */
  value?: number;
  scale?: string;
  onDrag?: (value: number, done: boolean) => void;
  /** The smallest step of a drag. */
  step?: number;
  /** Where the label of a level stands. */
  side?: "left" | "right";
  /** A place on the axis. */
  at?: number;
  /** A stretch of the axis. */
  from?: number;
  to?: number;
  /** The opacity of a stretch. */
  alpha?: number;
}
/** What `under` and `over` get to draw with. */
export interface PlotSpace extends Frame {
  left: number;
  top: number;
  /** The size of the data area. */
  innerWidth: number;
  innerHeight: number;
  x: (at: number) => number;
  y: (value: number, scale?: string) => number;
}
export interface PlotOptions {
  view: Window;
  series: readonly Series[];
  scales: Readonly<Record<string, Scale>>;
  marks: readonly Mark[];
  gutter: { top: number; right: number; bottom: number; left: number };
  hidden: ReadonlySet<string>;
  /** The series that the legend points at. The others step back. */
  solo: string | null;
  under: ((c: Paint, space: PlotSpace) => void) | undefined;
  over: ((c: Paint, space: PlotSpace) => void) | undefined;
  /** Dragging picks a stretch instead of panning. null clears it. */
  onBrush: ((range: readonly [number, number] | null) => void) | undefined;
  onHover: ((at: number | null, value: number) => void) | undefined;
  onPick: ((at: number, value: number) => void) | undefined;
  wheel: boolean;
  pan: boolean;
  /** The level under the pointer with its value. */
  level: boolean;
}

const EMPTY: PlotOptions = {
  view: new Window({ span: 1, kind: "number" }),
  series: [],
  scales: {},
  marks: [],
  gutter: { top: 0, right: 0, bottom: 0, left: 0 },
  hidden: new Set(),
  solo: null,
  under: undefined,
  over: undefined,
  onBrush: undefined,
  onHover: undefined,
  onPick: undefined,
  wheel: false,
  pan: false,
  level: false,
};
const plain = (value: number) => num(value);
const LEAD = INK.lead;
type Drag = "pan" | "measure" | "mark" | null;

export class PlotEngine {
  readonly #host: HTMLElement;
  readonly #base: Surface;
  readonly #top: Surface;
  readonly #ranges = new Map<string, { low: number; high: number }>();
  readonly #abort = new AbortController();
  readonly #stop: () => void;
  #off: (() => void) | undefined;
  #o = EMPTY;
  #easing = false;
  #drawnEnd = 0;
  #drawnSpan = 1;
  #drag: Drag = null;
  #hot: string | null = null;
  #moved: { id: string; value: number } | null = null;
  #pointer: { x: number; y: number } | null = null;
  #measure: { from: number; to: number } | null = null;
  readonly #levels = new Map<string, number>();

  /** Draws nothing until the first set(). */
  constructor(host: HTMLElement) {
    this.#host = host;
    this.#base = new Surface(host, (c, frame) => {
      this.#paint(c, frame);
    });
    this.#top = new Surface(host, (c, frame) => {
      this.#cross(c, frame);
    });
    this.#listen();
    this.#stop = onFrame(() => {
      const { view } = this.#o;
      const shift = Math.abs(view.t1 - this.#drawnEnd) / view.span + Math.abs(view.span / this.#drawnSpan - 1);
      if (this.#easing || (view.moving && shift * this.#width > 0.25)) this.#base.dirty();
    });
  }
  set(options: PlotOptions): void {
    const moved = options.view !== this.#o.view;
    this.#o = options;
    if (moved) this.#watch();
    this.#base.dirty();
    this.#top.dirty();
  }
  /** Draws again after data changed while the window stood still. */
  dirty(): void {
    this.#base.dirty();
  }
  clearMeasure(): void {
    this.#measure = null;
    this.#top.dirty();
  }
  close(): void {
    this.#abort.abort();
    this.#off?.();
    this.#stop();
    this.#base.close();
    this.#top.close();
  }

  get #width(): number {
    return Math.max(1, this.#base.width - this.#o.gutter.left - this.#o.gutter.right);
  }
  get #height(): number {
    return Math.max(1, this.#base.height - this.#o.gutter.top - this.#o.gutter.bottom);
  }
  get #first(): string {
    return Object.keys(this.#o.scales)[0] ?? "y";
  }
  #scale(name = this.#first): Scale {
    return this.#o.scales[name] ?? {};
  }
  readonly #x = (at: number): number =>
    this.#o.gutter.left + ((at - this.#o.view.t0) / this.#o.view.span) * this.#width;
  #at(x: number): number {
    return this.#o.view.t0 + ((x - this.#o.gutter.left) / this.#width) * this.#o.view.span;
  }
  readonly #y = (value: number, name = this.#first): number => {
    const range = this.#ranges.get(name) ?? { low: 0, high: 1 };
    const on = this.#scale(name).log === true ? Math.log10(Math.max(1e-9, value)) : value;
    return this.#o.gutter.top + (1 - (on - range.low) / (range.high - range.low || 1)) * this.#height;
  };
  #value(y: number, name = this.#first): number {
    const range = this.#ranges.get(name) ?? { low: 0, high: 1 };
    const on = range.low + (1 - (y - this.#o.gutter.top) / this.#height) * (range.high - range.low);
    return this.#scale(name).log === true ? 10 ** on : on;
  }
  #seen(data: Columns): readonly [number, number] {
    const { view } = this.#o;
    return [Math.max(0, data.index(view.t0)), Math.min(data.length - 1, data.index(view.t1) + 1)];
  }
  /** The value a series shows now: at the right edge of the window. */
  #current(series: Series): number {
    const { data } = series;
    if (series.kind === "candle") return data.last(series.close ?? "close");
    return data.at(Math.min(this.#o.view.t1, data.end), series.column);
  }
  #levelOf(mark: Mark): number | undefined {
    return this.#moved?.id === mark.id ? this.#moved.value : mark.value;
  }

  /** Fits every scale to what is on screen. The change eases, so a new peak never makes the lines jump. */
  #fit(delta: number): void {
    this.#easing = false;
    if (this.#drag === "mark") return;
    const { scales, series, marks, hidden } = this.#o;
    for (const [name, scale] of Object.entries(scales)) {
      let low = Infinity;
      let high = -Infinity;
      const take = (value: number | undefined) => {
        if (value === undefined || Number.isNaN(value)) return;
        if (value < low) low = value;
        if (value > high) high = value;
      };
      for (const one of series) {
        if (hidden.has(one.id) || (one.scale ?? this.#first) !== name || one.share !== undefined) continue;
        if (one.data.length === 0) continue;
        const [from, to] = this.#seen(one.data);
        const wide = one.kind === "candle" || one.kind === "band";
        const lows = one.data.column(wide ? (one.low ?? "low") : one.column);
        const highs = wide ? one.data.column(one.high ?? "high") : lows;
        for (let index = from; index <= to; index += 1) {
          take(lows[index]);
          take(highs[index]);
        }
      }
      for (const value of scale.keep ?? []) take(value);
      for (const mark of marks) if (mark.onDrag && (mark.scale ?? this.#first) === name) take(mark.value);
      if (!Number.isFinite(low)) [low, high] = [0, 1];
      if (scale.log === true) [low, high] = [Math.log10(Math.max(1e-6, low)), Math.log10(Math.max(1e-6, high))];
      const room = (high - low || Math.abs(high) * 0.1 || 1) * (scale.pad ?? 0.1);
      if (scale.zero === true) low = Math.min(0, low);
      else low -= room;
      high += room;
      low = scale.min ?? low;
      high = scale.max ?? high;
      const now = this.#ranges.get(name);
      if (!now || delta === 0) {
        this.#ranges.set(name, { low, high });
        continue;
      }
      const ease = 1 - Math.exp(-delta * 16);
      now.low += (low - now.low) * ease;
      now.high += (high - now.high) * ease;
      if (Math.abs(low - now.low) + Math.abs(high - now.high) > (high - low) * 0.002) this.#easing = true;
      else Object.assign(now, { low, high });
    }
  }

  #space(frame: Frame): PlotSpace {
    const { gutter } = this.#o;
    return {
      ...frame,
      left: gutter.left,
      top: gutter.top,
      innerWidth: this.#width,
      innerHeight: this.#height,
      x: this.#x,
      y: this.#y,
    };
  }
  #paint(c: Paint, frame: Frame): void {
    const { view, series, marks, gutter, hidden, solo } = this.#o;
    this.#drawnEnd = view.t1;
    this.#drawnSpan = view.span;
    this.#fit(frame.delta);
    const space = this.#space(frame);
    this.#axes(c, space);
    c.save();
    c.beginPath();
    c.rect(gutter.left, 0, this.#width, gutter.top + this.#height);
    c.clip();
    this.#o.under?.(c, space);
    for (const mark of marks) if (mark.from !== undefined) this.#stretch(c, mark, mark.from);
    for (const one of series) {
      if (hidden.has(one.id) || one.data.length === 0) continue;
      c.globalAlpha = solo !== null && solo !== one.id ? 0.2 : 1;
      this.#series(c, one, frame);
    }
    c.globalAlpha = 1;
    this.#o.over?.(c, space);
    c.restore();
    this.#levels.clear();
    for (const mark of marks) {
      if (mark.value !== undefined) this.#level(c, mark, frame);
      else if (mark.at !== undefined) this.#moment(c, mark, mark.at, frame);
    }
    for (const one of series) if (one.tag !== undefined && one.tag !== false) this.#tag(c, one, frame);
    this.#top.dirty();
  }
  #axes(c: Paint, { width, dpr, snap }: PlotSpace): void {
    const { view, scales, series, marks, gutter, hidden } = this.#o;
    const { left, top } = gutter;
    const bottom = top + this.#height;
    const right = left + this.#width;
    c.lineWidth = 1 / dpr;
    font(c);
    // A number of the axis steps aside for a label that stands at the same height.
    const taken = [
      ...marks.filter((mark) => mark.value !== undefined).map((mark) => this.#y(this.#levelOf(mark) ?? 0, mark.scale)),
      ...series
        .filter((one) => one.tag !== undefined && one.tag !== false && !hidden.has(one.id))
        .map((one) => this.#y(this.#current(one), one.scale)),
    ];
    for (const [name, scale] of Object.entries(scales)) {
      if (scale.side === "none") continue;
      const range = this.#ranges.get(name) ?? { low: 0, high: 1 };
      const wanted = typeof scale.ticks === "number" ? scale.ticks : Math.max(2, Math.floor(this.#height / 38));
      const list = typeof scale.ticks === "object" ? scale.ticks : ticks(range.low, range.high, wanted).list;
      const words = scale.format ?? plain;
      for (const tick of list) {
        const value = scale.log === true && typeof scale.ticks !== "object" ? 10 ** tick : tick;
        const y = this.#y(value, name);
        if (y < top - 1 || y > bottom + 1) continue;
        if (name === this.#first) {
          c.strokeStyle = solid(tick === 0 && scale.log !== true ? INK.zero : INK.grid);
          c.beginPath();
          c.moveTo(left, snap(y));
          c.lineTo(right, snap(y));
          c.stroke();
        }
        c.fillStyle = solid(INK.axis);
        // A number that the edge of the canvas would cut is left out.
        if (y < Math.max(top + 4, 6) || y > Math.min(bottom - 3, bottom + gutter.bottom - 6)) continue;
        if (scale.side === "left") write(c, words(value), left - 8, y, "right");
        else if (taken.every((other) => Math.abs(other - y) > 14)) write(c, words(value), right + 8, y);
      }
    }
    const axis = windowTicks(view, this.#width);
    for (const at of axis.list) {
      const x = this.#x(at);
      if (x < left || x > right) continue;
      c.strokeStyle = solid(INK.grid);
      c.beginPath();
      c.moveTo(snap(x), top);
      c.lineTo(snap(x), bottom);
      c.stroke();
      if (gutter.bottom < 16) continue;
      c.strokeStyle = solid(INK.tick);
      c.beginPath();
      c.moveTo(snap(x), bottom);
      c.lineTo(snap(x), bottom + 4);
      c.stroke();
      c.fillStyle = solid(INK.axis);
      const words = axis.format(at);
      const half = textWidth(c, words) / 2;
      if (x - half > 0 && x + half < width) write(c, words, x, bottom + 13, "center");
    }
  }

  #series(c: Paint, series: Series, frame: Frame): void {
    const [from, to] = this.#seen(series.data);
    if (to < from) return;
    if (series.kind === "bar" || series.kind === "candle") this.#bars(c, series, frame, from, to);
    else if (series.kind === "dot") this.#dots(c, series, from, to);
    else if (series.kind === "band") this.#band(c, series, from, to);
    else this.#line(c, series, from, to);
  }
  #bars(c: Paint, series: Series, { dpr }: Frame, from: number, to: number): void {
    const { data, color, share, scale } = series;
    const { top } = this.#o.gutter;
    const bottom = top + this.#height;
    const pixel = 1 / dpr;
    const round = (value: number) => Math.round(value * dpr) / dpr;
    const wide =
      series.step === undefined
        ? this.#width / Math.max(1, to - from)
        : (series.step / this.#o.view.span) * this.#width;
    const width = Math.max(pixel, round(Math.max(pixel, Math.min(wide * 0.72, wide - pixel * 2))));
    const values = data.column(series.column);
    let peak = 0;
    if (share !== undefined)
      for (let index = from; index <= to; index += 1) peak = Math.max(peak, Math.abs(values[index] ?? 0));
    const shades = new Map<string, CanvasGradient>();
    const shade = (tone: string) => {
      const alpha = series.fill ?? 1;
      let made = shades.get(tone);
      if (!made) {
        made = fall(c, tone, share === undefined ? top : bottom - this.#height * share, bottom, alpha, alpha * 0.42);
        shades.set(tone, made);
      }
      return made;
    };
    const column = (name: string) => data.column(name);
    for (let index = from; index <= to; index += 1) {
      const x = round(this.#x((data.t[index] ?? 0) + (series.step ?? 0) / 2) - width / 2);
      if (series.kind === "candle") {
        const open = column(series.open ?? "open")[index] ?? 0;
        const close = column(series.close ?? "close")[index] ?? 0;
        const y0 = round(this.#y(open, scale));
        const y1 = round(this.#y(close, scale));
        const highest = round(this.#y(column(series.high ?? "high")[index] ?? open, scale));
        const lowest = round(this.#y(column(series.low ?? "low")[index] ?? open, scale));
        c.fillStyle = solid(close >= open ? INK.good : INK.bad);
        c.fillRect(round(x + width / 2 - pixel / 2), highest, Math.max(pixel, width > 9 ? 1 : pixel), lowest - highest);
        if (width > 1.4) c.fillRect(x, Math.min(y0, y1), width, Math.max(pixel, Math.abs(y1 - y0)));
        continue;
      }
      const value = values[index] ?? Number.NaN;
      if (Number.isNaN(value)) continue;
      const ground = share === undefined ? this.#y(0, scale) : bottom;
      const end = share === undefined ? this.#y(value, scale) : bottom - (value / (peak || 1)) * this.#height * share;
      const height = Math.max(pixel, Math.abs(ground - end));
      c.fillStyle = shade(series.paint?.(index) ?? color);
      if (width > 4 && height > 3) {
        box(c, x, Math.min(end, ground), width, height, end <= ground ? [2, 2, 0, 0] : [0, 0, 2, 2]);
        c.fill();
      } else c.fillRect(x, Math.min(end, ground), width, height);
    }
  }
  #dots(c: Paint, series: Series, from: number, to: number): void {
    const values = series.data.column(series.column);
    c.fillStyle = solid(series.color);
    for (let index = from; index <= to; index += 1) {
      const value = values[index] ?? Number.NaN;
      if (Number.isNaN(value)) continue;
      c.beginPath();
      c.arc(this.#x(series.data.t[index] ?? 0), this.#y(value, series.scale), series.width ?? 2, 0, Math.PI * 2);
      c.fill();
    }
  }
  #band(c: Paint, series: Series, from: number, to: number): void {
    const { data, scale } = series;
    const lows = data.column(series.low ?? "low");
    const highs = data.column(series.high ?? "high");
    c.fillStyle = fade(series.color, series.fill ?? 0.16);
    c.beginPath();
    for (let index = from; index <= to; index += 1)
      c.lineTo(this.#x(data.t[index] ?? 0), this.#y(highs[index] ?? 0, scale));
    for (let index = to; index >= from; index -= 1)
      c.lineTo(this.#x(data.t[index] ?? 0), this.#y(lows[index] ?? 0, scale));
    c.closePath();
    c.fill();
  }
  /** The parts of a line. NaN ends one. With many readings for each pixel only their highest and lowest are drawn. */
  #parts(series: Series, from: number, to: number): { path: Path2D; x0: number; x1: number }[] {
    const { data, scale } = series;
    const values = data.column(series.column);
    const parts: { path: Path2D; x0: number; x1: number }[] = [];
    const pen = { down: false };
    const go = (x: number, y: number) => {
      const open = pen.down ? parts.at(-1) : undefined;
      if (open) {
        open.path.lineTo(x, y);
        open.x1 = x;
        return;
      }
      const path = new Path2D();
      path.moveTo(x, y);
      parts.push({ path, x0: x, x1: x });
      pen.down = true;
    };
    const dense = this.#width / Math.max(1, to - from) < 0.6;
    let column = -Infinity;
    let highest = 0;
    let lowest = 0;
    let before = 0;
    const flush = () => {
      if (column === -Infinity) return;
      go(column, highest);
      go(column, lowest);
      column = -Infinity;
    };
    for (let index = from; index <= to; index += 1) {
      const value = values[index] ?? Number.NaN;
      if (Number.isNaN(value)) {
        flush();
        pen.down = false;
        continue;
      }
      const x = this.#x(data.t[index] ?? 0);
      const y = this.#y(value, scale);
      if (!dense) {
        if (series.kind === "step" && pen.down) go(x, before);
        go(x, y);
        before = y;
      } else if (x - column > 0.5) {
        flush();
        column = x;
        highest = y;
        lowest = y;
      } else {
        highest = Math.min(highest, y);
        lowest = Math.max(lowest, y);
      }
    }
    flush();
    return parts;
  }
  #line(c: Paint, series: Series, from: number, to: number): void {
    const { data, color, scale, fill = 0, width = 1.6, limit } = series;
    const { left, top } = this.#o.gutter;
    const right = left + this.#width;
    const parts = this.#parts(series, from, to);
    const path = new Path2D();
    for (const part of parts) path.addPath(part.path);
    const leads = color === LEAD;
    const pen = leads ? brand(c, right, 0, left, 0) : color;
    if (fill > 0) {
      const own = this.#scale(scale);
      const floor = top + this.#height;
      const ground = own.min !== undefined || own.zero === true ? Math.min(floor, this.#y(0, scale)) : floor;
      c.fillStyle = fall(
        c,
        leads ? "var(--color-brand-blue)" : color,
        top,
        ground,
        Math.min(0.55, fill * 1.9),
        fill * 0.08,
      );
      for (const part of parts) {
        const area = new Path2D(part.path);
        area.lineTo(part.x1, ground);
        area.lineTo(part.x0, ground);
        area.closePath();
        c.fill(area);
      }
    }
    if (series.dash) {
      c.setLineDash([...series.dash]);
      c.strokeStyle = typeof pen === "string" ? solid(pen) : pen;
      c.lineWidth = width;
      c.stroke(path);
      c.setLineDash([]);
    } else glow(c, path, pen, width, this.#o.series.length > 8 ? 0.4 : 1);
    if (limit !== undefined) {
      c.save();
      c.beginPath();
      c.rect(left, 0, this.#width, Math.max(0, this.#y(limit, scale)));
      c.clip();
      c.strokeStyle = solid(INK.bad);
      c.lineWidth = width;
      c.stroke(path);
      c.restore();
    }
    if (series.smooth !== undefined) this.#average(c, series, series.smooth, from, to);
    if (series.head === true) {
      const at = Math.min(this.#o.view.t1, data.end);
      spot(c, Math.min(this.#x(at), right), this.#y(data.at(at, series.column), scale), color);
    }
  }
  #average(c: Paint, series: Series, count: number, from: number, to: number): void {
    const values = series.data.column(series.column);
    const weight = 2 / (count + 1);
    let index = Math.max(0, from - count * 3);
    let mean = values[index] ?? 0;
    const alpha = c.globalAlpha;
    c.strokeStyle = solid(INK.tag);
    c.globalAlpha = alpha * 0.85;
    c.lineWidth = 1.25;
    c.setLineDash([5, 4]);
    c.beginPath();
    for (; index <= to; index += 1) {
      mean += ((values[index] ?? mean) - mean) * weight;
      if (index >= from) c.lineTo(this.#x(series.data.t[index] ?? 0), this.#y(mean, series.scale));
    }
    c.stroke();
    c.setLineDash([]);
    c.globalAlpha = alpha;
  }

  #stretch(c: Paint, mark: Mark, from: number): void {
    const { top, left } = this.#o.gutter;
    const color = mark.color ?? "var(--color-white)";
    const x0 = this.#x(from);
    const x1 = this.#x(mark.to ?? this.#o.view.t1);
    c.fillStyle = fade(color, mark.alpha ?? 0.1);
    c.fillRect(x0, top, x1 - x0, this.#height);
    if (mark.label === undefined || x1 - x0 < 30) return;
    font(c, 12, 550);
    c.fillStyle = fade(color, 0.95);
    write(c, mark.label, Math.max(x0, left) + 6, top + 10);
  }
  #level(c: Paint, mark: Mark, { snap, dpr }: Frame): void {
    const { top, left, right: gutter } = this.#o.gutter;
    const value = this.#levelOf(mark) ?? 0;
    const color = mark.color ?? "var(--color-white)";
    const y = this.#y(value, mark.scale);
    const right = left + this.#width;
    this.#levels.set(mark.id, y);
    if (y < top - 2 || y > top + this.#height + 2) return;
    const hot = this.#hot === mark.id;
    c.strokeStyle = fade(color, hot ? 1 : 0.75);
    c.lineWidth = hot ? 1.5 : 1;
    if (!mark.onDrag) c.setLineDash([4, 3]);
    c.beginPath();
    c.moveTo(left, snap(y));
    c.lineTo(right, snap(y));
    c.stroke();
    c.setLineDash([]);
    c.lineWidth = 1 / dpr;
    // Near an edge the line keeps its place, and its words stay whole.
    const at = clamp(y, 10, Math.max(10, top + this.#height + this.#o.gutter.bottom - 10));
    if (mark.label !== undefined) {
      font(c, 12, 600);
      const width = textWidth(c, mark.label) + 12;
      const x = mark.side === "right" ? right - width - 6 : left + 8;
      c.fillStyle = solid(color);
      box(c, x, at - 9, width, 18, 5);
      c.fill();
      c.fillStyle = solid(INK.dark);
      write(c, mark.label, x + 6, at + 0.5);
    }
    const words = this.#scale(mark.scale).format ?? plain;
    if (gutter > 30) label(c, words(value), right + 1, at, { ground: color, width: gutter - 3 });
  }
  #moment(c: Paint, mark: Mark, at: number, { snap, dpr }: Frame): void {
    const { top, left } = this.#o.gutter;
    const right = left + this.#width;
    const x = this.#x(at);
    if (x < left || x > right) return;
    const color = mark.color ?? "var(--color-white)";
    c.strokeStyle = fade(color, 0.7);
    c.lineWidth = 1;
    c.setLineDash([3, 3]);
    c.beginPath();
    c.moveTo(snap(x), top);
    c.lineTo(snap(x), top + this.#height);
    c.stroke();
    c.setLineDash([]);
    c.lineWidth = 1 / dpr;
    if (mark.label === undefined) return;
    font(c, 12, 600);
    const width = textWidth(c, mark.label) + 10;
    const from = clamp(x - width / 2, left + 2, right - width - 2);
    c.fillStyle = solid(color);
    box(c, from, top, width, 18, 5);
    c.fill();
    c.fillStyle = solid(INK.dark);
    write(c, mark.label, from + 5, top + 9.5);
  }
  #tag(c: Paint, series: Series, { snap }: Frame): void {
    if (this.#o.hidden.has(series.id) || series.data.length === 0) return;
    const { top, left, right: gutter } = this.#o.gutter;
    const right = left + this.#width;
    const value = this.#current(series);
    const y = clamp(this.#y(value, series.scale), top + 8, top + this.#height - 8);
    if (series.tag === "line") {
      c.strokeStyle = fade(series.color, 0.6);
      c.setLineDash([2, 3]);
      c.beginPath();
      c.moveTo(left, snap(y));
      c.lineTo(right, snap(y));
      c.stroke();
      c.setLineDash([]);
    }
    label(c, this.#words(series, value), right + 1, y, { ground: series.color, width: gutter - 3 });
  }
  #words(series: Series, value: number): string {
    return (series.format ?? this.#scale(series.scale).format ?? plain)(value);
  }

  /** The pointer, the points it reads and a measured stretch. */
  #cross(c: Paint, frame: Frame): void {
    const { view, series, hidden, gutter, scales } = this.#o;
    const { top, left, bottom, right: gutterRight } = gutter;
    const { snap, dpr, width } = frame;
    const height = this.#height;
    if (this.#measure) this.#measured(c, this.#measure);
    const at = view.cursor;
    if (at === null || at < view.t0 || at > view.t1) return;
    const x = this.#x(at);
    c.fillStyle = fade(INK.cursor, 0.09);
    c.fillRect(x - 3, top, 6, height);
    c.lineWidth = 1 / dpr;
    c.strokeStyle = fade(INK.cursor, 0.8);
    c.beginPath();
    c.moveTo(snap(x), top);
    c.lineTo(snap(x), top + height);
    c.stroke();
    for (const one of series) {
      const silent = one.kind === "bar" || one.kind === "band" || one.kind === "candle" || one.quiet === true;
      if (silent || hidden.has(one.id) || at > one.data.end) continue;
      const value = one.data.at(at, one.column);
      if (Number.isNaN(value)) continue;
      const y = this.#y(value, one.scale);
      c.fillStyle = solid(INK.dark);
      c.beginPath();
      c.arc(x, y, 4.5, 0, Math.PI * 2);
      c.fill();
      spot(c, x, y, one.color, 3);
    }
    if (bottom >= 16) label(c, place(view, at), clamp(x, 36, width - 36), top + height + 2, { side: "below" });
    const pointer = this.#pointer;
    if (!pointer || !this.#o.level || pointer.y < top || pointer.y > top + height) return;
    c.setLineDash([3, 3]);
    c.beginPath();
    c.moveTo(left, snap(pointer.y));
    c.lineTo(left + this.#width, snap(pointer.y));
    c.stroke();
    c.setLineDash([]);
    if (gutterRight <= 30) return;
    const words = (scales[this.#first]?.format ?? plain)(this.#value(pointer.y));
    label(c, words, left + this.#width + 1, pointer.y, { width: gutterRight - 3 });
  }
  #measured(c: Paint, range: { from: number; to: number }): void {
    const { view, series, hidden, gutter } = this.#o;
    const low = Math.min(range.from, range.to);
    const high = Math.max(range.from, range.to);
    const x = this.#x(low);
    const width = this.#x(high) - x;
    c.fillStyle = fade("var(--color-brand-blue)", 0.16);
    c.fillRect(x, gutter.top, width, this.#height);
    c.fillStyle = solid(INK.cursor);
    c.fillRect(x, gutter.top, 1, this.#height);
    c.fillRect(x + width - 1, gutter.top, 1, this.#height);
    const words = [view.kind === "time" ? spanWords((high - low) / 1000) : view.format(high - low)];
    const first = series.find((one) => !hidden.has(one.id) && one.kind !== "bar" && one.data.length > 0);
    if (first) {
      const column = first.kind === "candle" ? (first.close ?? "close") : first.column;
      const before = first.data.at(low, column);
      const after = first.data.at(high, column);
      if (!Number.isNaN(before) && !Number.isNaN(after)) {
        words.push(`${after >= before ? "+" : "−"}${this.#words(first, Math.abs(after - before))}`);
        // From almost nothing every change is thousands of percent, which says nothing.
        const share = (after - before) / (Math.abs(before) || 1);
        if (Math.abs(share) < 10) words.push(`${signed(share * 100, 1)}%`);
      }
    }
    font(c, 12, 600);
    const text = words.join("　");
    const wide = textWidth(c, text) + 18;
    const middle = gutter.top + this.#height / 2;
    const left = clamp(x + width / 2 - wide / 2, gutter.left + 4, gutter.left + this.#width - wide - 4);
    c.fillStyle = solid(INK.tag);
    box(c, left, middle - 12, wide, 24, 7);
    c.fill();
    c.fillStyle = solid(INK.dark);
    write(c, text, left + 9, middle + 0.5);
  }

  #watch(): void {
    this.#off?.();
    this.#off = this.#o.view.listen((reason) => {
      if (reason === "view") this.#base.dirty();
      this.#top.dirty();
    });
  }
  #listen(): void {
    const host = this.#host;
    const { signal } = this.#abort;
    const spotOf = (event: MouseEvent) => {
      const frame = host.getBoundingClientRect();
      return { x: event.clientX - frame.left, y: event.clientY - frame.top };
    };
    host.addEventListener(
      "pointermove",
      (event) => {
        const point = spotOf(event);
        this.#pointer = point;
        if (this.#drag === null) this.#warm(this.#markAt(point));
        const inside = point.x >= this.#o.gutter.left && point.x <= this.#o.gutter.left + this.#width;
        this.#o.view.point(inside ? this.#at(point.x) : null);
        this.#top.dirty();
        this.#o.onHover?.(inside ? this.#at(point.x) : null, this.#value(point.y));
      },
      { signal },
    );
    host.addEventListener(
      "pointerleave",
      () => {
        if (this.#drag !== null) return;
        this.#pointer = null;
        this.#warm(null);
        this.#o.view.point(null);
        this.#o.onHover?.(null, 0);
      },
      { signal },
    );
    // A drag with Shift measures here. The browser would select the words around it as well.
    host.addEventListener(
      "mousedown",
      (event) => {
        if (event.shiftKey) event.preventDefault();
      },
      { signal },
    );
    host.addEventListener(
      "wheel",
      (event) => {
        if (!this.#o.wheel) return;
        event.preventDefault();
        const { view } = this.#o;
        if (Math.abs(event.deltaX) > Math.abs(event.deltaY) * 0.8) view.pan((event.deltaX / this.#width) * view.span);
        else view.zoom(Math.exp(event.deltaY * (event.ctrlKey ? 0.012 : 0.0028)), this.#at(spotOf(event).x));
      },
      { signal, passive: false },
    );
    host.addEventListener(
      "dblclick",
      () => {
        this.#measure = null;
        this.#o.view.reset();
        this.#o.onBrush?.(null);
      },
      { signal },
    );
    host.addEventListener(
      "pointerdown",
      (event) => {
        if (event.button === 0) this.#down(event, spotOf(event));
      },
      { signal },
    );
  }
  #markAt({ x, y }: { x: number; y: number }): string | null {
    if (x > this.#o.gutter.left + this.#width + this.#o.gutter.right) return null;
    const near = this.#o.marks.find(
      (mark) => mark.onDrag !== undefined && Math.abs((this.#levels.get(mark.id) ?? Infinity) - y) < 6,
    );
    return near?.id ?? null;
  }
  #warm(id: string | null): void {
    if (id === this.#hot) return;
    this.#hot = id;
    this.#host.style.cursor = id === null ? "" : "ns-resize";
    this.#base.dirty();
  }
  #down(event: PointerEvent, start: { x: number; y: number }): void {
    const host = this.#host;
    const { view } = this.#o;
    const mark = this.#o.marks.find((one) => one.id === this.#markAt(start));
    const picks = this.#o.onBrush !== undefined || event.shiftKey;
    const from = this.#at(start.x);
    host.setPointerCapture(event.pointerId);
    view.fling(0);
    this.#drag = mark ? "mark" : picks ? "measure" : this.#o.pan ? "pan" : null;
    if (this.#drag === "measure") this.#measure = { from, to: from };
    let before = event.clientX;
    let when = performance.now();
    let travel = 0;
    let speed = 0;
    const box = host.getBoundingClientRect();
    const move = (next: PointerEvent) => {
      const step = next.clientX - before;
      before = next.clientX;
      travel += Math.abs(step) + Math.abs(next.movementY);
      if (this.#drag === "mark" && mark) {
        const { top } = this.#o.gutter;
        const raw = this.#value(clamp(next.clientY - box.top, top, top + this.#height), mark.scale);
        const value = mark.step === undefined ? raw : Math.round(raw / mark.step) * mark.step;
        this.#moved = { id: mark.id, value };
        mark.onDrag?.(value, false);
        this.#base.dirty();
      } else if (this.#drag === "measure") {
        const { left } = this.#o.gutter;
        this.#measure = { from, to: this.#at(clamp(next.clientX - box.left, left, left + this.#width)) };
        this.#top.dirty();
      } else if (this.#drag === "pan" && travel > 2) {
        const now = performance.now();
        const by = (-step / this.#width) * view.span;
        speed = speed * 0.6 + (by / Math.max(1, now - when)) * 1000 * 0.4;
        when = now;
        view.pan(by);
        host.style.cursor = "grabbing";
      }
    };
    const up = () => {
      host.removeEventListener("pointermove", move);
      host.style.cursor = "";
      const did = this.#drag;
      this.#drag = null;
      if (did === "mark" && mark) {
        if (this.#moved) mark.onDrag?.(this.#moved.value, true);
        this.#moved = null;
        this.#base.dirty();
        return;
      }
      if (did === "pan" && travel > 8 && performance.now() - when < 60) view.fling(speed);
      const measured = this.#measure;
      const tiny = !measured || Math.abs(this.#x(measured.from) - this.#x(measured.to)) < 4;
      if (did === "measure" && tiny) this.#measure = null;
      if (travel < 4) this.#o.onPick?.(from, this.#value(start.y));
      if (did === "measure" && this.#o.onBrush)
        this.#o.onBrush(
          measured && !tiny ? [Math.min(measured.from, measured.to), Math.max(measured.from, measured.to)] : null,
        );
      this.#top.dirty();
    };
    host.addEventListener("pointermove", move);
    host.addEventListener("lostpointercapture", up, { once: true });
  }
}
