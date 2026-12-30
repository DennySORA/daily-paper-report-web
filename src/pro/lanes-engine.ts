/*
 * Draws rows of blocks over a window: a schedule, the steps of a run, the clips of a film. One canvas holds the
 * blocks, one above it the pointer. <Lanes> in lanes.tsx is the way to use it.
 */
import type { LucideIcon } from "lucide-react";
import { clamp, onFrame } from "./frame";
import {
  box,
  fade,
  fit,
  font,
  type Frame,
  glow,
  hatch,
  INK,
  inkOn,
  label as tag,
  type Paint,
  rgb,
  solid,
  Surface,
  textWidth,
  write,
} from "./paint";
import { place, Window, windowTicks } from "./window";

/** Solid runs, half clear is done, slanted lines wait, an outline is planned, a dashed one is unknown. */
export type LaneState = "run" | "done" | "wait" | "plan" | "fail" | "unknown" | "idle";
export interface LaneRow {
  id: string;
  label: string;
  /** A short value at the right end of the head. */
  note?: string;
  icon?: LucideIcon;
  /** The color of its blocks, and a dot in the head when there is no icon. */
  color?: string;
  height?: number;
  /** A heading. The rows below it fold away until the next heading. */
  group?: boolean;
  /** A track of the view itself, so there is no record to put away. */
  plain?: boolean;
  /** A tint behind the whole row. */
  shade?: string;
  /** Draws behind the blocks, such as a curve of the load. */
  paint?: (c: Paint, space: LaneSpace) => void;
}
export interface LaneItem {
  id: string;
  row: string;
  from: number;
  /** Open while it still runs. */
  to?: number | undefined;
  label?: string;
  /** Stands in where the label does not fit, such as the number of a round. */
  short?: string;
  note?: string;
  color?: string;
  state?: LaneState;
  /** How much of it is done, 0 to 1. */
  progress?: number;
  /** The part of the row it takes: how far above the ground it starts and how high it is, 0 to 1. */
  base?: number;
  share?: number;
  /** The blocks it waits for. Lines join them. */
  after?: readonly string[];
  /** Cannot be moved. */
  fixed?: boolean;
  /** Moves as a whole and cannot be stretched. */
  rigid?: boolean;
  /** Only planned or worked out, so there is no record to put away. */
  plain?: boolean;
  /** The record it is a part of, when that one has several blocks. They go and come back together. */
  record?: string;
}
export interface LaneMark {
  id: string;
  /** A line at one place, or a stretch between two. */
  at?: number;
  from?: number;
  to?: number;
  label?: string;
  color?: string;
  alpha?: number;
}
/** What the paint of a row gets. */
export interface LaneSpace extends Frame {
  y: number;
  rowHeight: number;
  x: (at: number) => number;
}
export interface LaneBox {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface PlacedRow {
  row: LaneRow;
  y: number;
  height: number;
}
export interface LaneMove {
  from: number;
  to: number;
  row: string;
  /** What the owner took hold of. */
  part: "start" | "end" | "all";
}
export interface LanesOptions {
  view: Window;
  rows: readonly PlacedRow[];
  items: readonly LaneItem[];
  marks: readonly LaneMark[];
  picked: ReadonlySet<string>;
  ruler: number;
  pad: number;
  /** `near` draws the lines of the block under the pointer and the picked ones, `all` every line. */
  links: "none" | "near" | "all";
  playhead: (() => number) | undefined;
  /** Draws a block in its own way, such as a clip with its pictures. Return false for the usual look. */
  draw: ((c: Paint, item: LaneItem, place: LaneBox, frame: Frame) => boolean) | undefined;
  snaps: ((item: LaneItem) => readonly number[]) | undefined;
  onHover: (item: LaneItem | null, x: number, y: number) => void;
  onScroll: (y: number) => void;
  /** After each drawing, for what has to stay with a block. */
  onDraw: () => void;
  onPick: (ids: readonly string[]) => void;
  onOpen: ((item: LaneItem) => void) | undefined;
  onSeek: ((at: number, done: boolean) => void) | undefined;
  /** A drag on the free part of a row reads along it instead of panning. ⌥ and the wheel still pan. */
  onScrub: ((at: number, done: boolean, row: LaneRow) => void) | undefined;
  /** Blocks can be moved and stretched. It runs during the drag, and once more with `done`. */
  onMove: ((item: LaneItem, move: LaneMove, done: boolean) => void) | undefined;
}

export function placeRows(rows: readonly LaneRow[], folded: ReadonlySet<string>, height: number): readonly PlacedRow[] {
  const placed: PlacedRow[] = [];
  let y = 0;
  let shut = false;
  for (const row of rows) {
    if (row.group === true) shut = folded.has(row.id);
    else if (shut) continue;
    const own = row.height ?? (row.group === true ? 26 : height);
    placed.push({ row, y, height: own });
    y += own;
  }
  return placed;
}

const EMPTY: LanesOptions = {
  view: new Window({ span: 1, kind: "number" }),
  rows: [],
  items: [],
  marks: [],
  picked: new Set(),
  ruler: 0,
  pad: 0,
  links: "none",
  playhead: undefined,
  draw: undefined,
  snaps: undefined,
  onHover: () => undefined,
  onScroll: () => undefined,
  onDraw: () => undefined,
  onPick: () => undefined,
  onOpen: undefined,
  onSeek: undefined,
  onScrub: undefined,
  onMove: undefined,
};
const QUIET = "var(--color-action-fg)";
interface Point {
  x: number;
  y: number;
}

export class LanesEngine {
  readonly #host: HTMLElement;
  readonly #base: Surface;
  readonly #top: Surface;
  readonly #abort = new AbortController();
  readonly #stop: () => void;
  readonly #byRow = new Map<string, LaneItem[]>();
  readonly #byId = new Map<string, LaneItem>();
  readonly #placed = new Map<string, PlacedRow>();
  #off: (() => void) | undefined;
  #o = EMPTY;
  #total = 0;
  #scroll = 0;
  #hot: string | null = null;
  #drag: "pan" | "seek" | "item" | null = null;
  #moved: { id: string; move: LaneMove } | null = null;
  #snapped: number | null = null;
  /** The block to bring into view once there is a size. */
  #wanted: string | null = null;
  #drawnEnd = 0;
  #drawnSpan = 1;
  #drawnHead = 0;
  #tones = new Map<string, CanvasGradient>();

  /** Draws nothing until the first set(). */
  constructor(host: HTMLElement) {
    this.#host = host;
    this.#base = new Surface(host, (c, frame) => {
      this.#paint(c, frame);
    });
    this.#top = new Surface(host, (c, frame) => {
      this.#over(c, frame);
    });
    this.#listen();
    this.#stop = onFrame(() => {
      const { view, playhead } = this.#o;
      const shift = Math.abs(view.t1 - this.#drawnEnd) / view.span + Math.abs(view.span / this.#drawnSpan - 1);
      if (view.moving && shift * this.#base.width > 0.25) this.#base.dirty();
      if (playhead && playhead() !== this.#drawnHead) this.#top.dirty();
    });
  }
  set(options: LanesOptions): void {
    const before = this.#o;
    this.#o = options;
    if (before.view !== options.view) this.#watch();
    if (before.items !== options.items || before.rows !== options.rows) this.#sort();
    if (this.#drag === null) this.#moved = null;
    this.scrollTo(this.#scroll);
    this.dirty();
  }
  dirty(): void {
    this.#base.dirty();
    this.#top.dirty();
  }
  scrollBy(by: number): void {
    this.scrollTo(this.#scroll + by);
  }
  scrollTo(y: number): void {
    const next = clamp(y, 0, Math.max(0, this.#total - this.#room));
    if (next === this.#scroll) return;
    this.#scroll = next;
    this.#o.onScroll(next);
    this.#base.dirty();
  }
  /** Scrolls to the row of a block. The window stays where it is. */
  scrollToBlock(id: string): void {
    this.scrollToRow(this.#byId.get(id)?.row ?? "");
  }
  /** Also for a control in a head that the keyboard reaches. */
  scrollToRow(id: string): void {
    const row = this.#placed.get(id);
    if (row && row.y < this.#scroll) this.scrollTo(row.y);
    else if (row && row.y + row.height > this.#scroll + this.#room) this.scrollTo(row.y + row.height - this.#room);
  }
  /** Brings a block into view. */
  reveal(id: string): void {
    const item = this.#byId.get(id);
    if (!item) return;
    if (this.#room === 0) {
      this.#wanted = id;
      return;
    }
    this.scrollToBlock(id);
    const { view } = this.#o;
    const end = item.to ?? view.now();
    if (item.from >= view.t0 && end <= view.t1) return;
    const half = Math.max(view.span, (end - item.from) * 1.2) / 2;
    const middle = (item.from + end) / 2;
    view.show(middle - half, middle + half);
  }
  /** Arrow keys walk through the blocks, Enter opens. True when the key was used. */
  key(name: string): boolean {
    const { picked, onPick, onOpen, rows } = this.#o;
    const current = this.#byId.get([...picked].at(-1) ?? "");
    if (name === "Enter" && current && onOpen) {
      onOpen(current);
      return true;
    }
    if (name === "Escape" && picked.size > 0) {
      onPick([]);
      return true;
    }
    if (!name.startsWith("Arrow")) return false;
    const lanes = rows.map(({ row }) => this.#byRow.get(row.id) ?? []).filter((list) => list.length > 0);
    const at = lanes.findIndex((list) => current !== undefined && list.includes(current));
    const lane = lanes[at];
    let next: LaneItem | undefined;
    if (!current || !lane) next = lanes[0]?.at(-1);
    else if (name === "ArrowLeft") next = lane[lane.indexOf(current) - 1];
    else if (name === "ArrowRight") next = lane[lane.indexOf(current) + 1];
    else {
      const other = lanes[at + (name === "ArrowUp" ? -1 : 1)] ?? [];
      const far = (item: LaneItem) => Math.abs(item.from - current.from);
      for (const item of other) if (!next || far(item) < far(next)) next = item;
    }
    if (!next) return false;
    onPick([next.id]);
    this.reveal(next.id);
    return true;
  }
  close(): void {
    this.#abort.abort();
    this.#off?.();
    this.#stop();
    this.#base.close();
    this.#top.close();
  }

  get #room(): number {
    return Math.max(0, this.#base.height - this.#o.ruler);
  }
  readonly #x = (at: number): number => ((at - this.#o.view.t0) / this.#o.view.span) * this.#base.width;
  #at(x: number): number {
    return this.#o.view.t0 + (x / Math.max(1, this.#base.width)) * this.#o.view.span;
  }
  #sort(): void {
    this.#byRow.clear();
    this.#byId.clear();
    this.#placed.clear();
    for (const placed of this.#o.rows) this.#placed.set(placed.row.id, placed);
    const last = this.#o.rows.at(-1);
    this.#total = last ? last.y + last.height : 0;
    for (const item of this.#o.items) {
      this.#byId.set(item.id, item);
      const list = this.#byRow.get(item.row);
      if (list) list.push(item);
      else this.#byRow.set(item.row, [item]);
    }
    for (const list of this.#byRow.values()) list.sort((a, b) => a.from - b.from);
  }
  #rowAt(y: number): PlacedRow | undefined {
    const at = y - this.#o.ruler + this.#scroll;
    return this.#o.rows.find((row) => at >= row.y && at < row.y + row.height);
  }
  /** Where a block is now. While it is dragged that is where the pointer holds it. */
  #placeOf(item: LaneItem): LaneBox | null {
    const move = this.#moved?.id === item.id ? this.#moved.move : null;
    const row = this.#placed.get(move?.row ?? item.row);
    if (!row) return null;
    const { ruler, pad, view } = this.#o;
    const full = row.height - pad * 2;
    const share = item.share ?? 1;
    const x = this.#x(move?.from ?? item.from);
    const end = this.#x(move?.to ?? item.to ?? view.now());
    return {
      x,
      y: ruler - this.#scroll + row.y + pad + full * (1 - share - (item.base ?? 0)),
      width: Math.max(2, end - x),
      height: Math.max(2, full * share),
    };
  }
  #hit({ x, y }: Point): LaneItem | null {
    if (y < this.#o.ruler) return null;
    const row = this.#rowAt(y);
    const list = row && row.row.group !== true ? (this.#byRow.get(row.row.id) ?? []) : [];
    for (const item of [...list].reverse()) {
      const at = this.#placeOf(item);
      if (!at) continue;
      if (x >= at.x - 2 && x <= at.x + at.width + 2 && y >= at.y - 1 && y <= at.y + at.height + 1) return item;
    }
    return null;
  }
  #partAt(item: LaneItem, x: number): LaneMove["part"] {
    const at = this.#placeOf(item);
    if (!at || at.width < 16 || item.rigid === true) return "all";
    return x - at.x < 5 ? "start" : at.x + at.width - x < 5 ? "end" : "all";
  }

  /* Drawing. */
  #paint(c: Paint, frame: Frame): void {
    if (this.#wanted !== null) this.reveal(this.#wanted);
    this.#wanted = null;
    const { view, rows, marks, ruler, links } = this.#o;
    const { width, height, dpr, snap } = frame;
    this.#drawnEnd = view.t1;
    this.#drawnSpan = view.span;
    this.#tones = new Map();
    const hair = 1 / dpr;
    const axis = windowTicks(view, width, 96);
    const shown = rows.filter((row) => {
      const y = ruler - this.#scroll + row.y;
      return y < height && y + row.height > ruler;
    });
    c.lineWidth = hair;
    c.save();
    c.beginPath();
    c.rect(0, ruler, width, height - ruler);
    c.clip();
    for (const { row, y: top, height: own } of shown) {
      const y = ruler - this.#scroll + top;
      const shade = row.group === true ? fade(QUIET, 0.07) : row.shade;
      if (shade !== undefined) {
        c.fillStyle = shade;
        c.fillRect(0, y, width, own);
      }
      c.fillStyle = fade(QUIET, 0.13);
      c.fillRect(0, snap(y + own) - hair, width, hair);
    }
    c.fillStyle = solid(INK.grid);
    for (const at of axis.list) c.fillRect(snap(this.#x(at)), ruler, hair, height - ruler);
    for (const mark of marks) {
      if (mark.from === undefined) continue;
      c.fillStyle = fade(mark.color ?? "var(--color-white)", mark.alpha ?? 0.08);
      const x = this.#x(mark.from);
      c.fillRect(x, ruler, this.#x(mark.to ?? view.t1) - x, height - ruler);
    }
    for (const { row, y, height: rowHeight } of shown)
      row.paint?.(c, { ...frame, y: ruler - this.#scroll + y, rowHeight, x: this.#x });
    if (links !== "none") this.#wires(c, links === "all");
    for (const { row } of shown) if (row.group !== true) this.#blocks(c, row, frame);
    if (view.kind === "time") this.#now(c, frame);
    c.restore();
    this.#bar(c, width);
    if (ruler > 0) this.#ruled(c, frame, axis);
    for (const mark of marks) if (mark.at !== undefined) this.#flag(c, mark, mark.at, frame);
    this.#top.dirty();
    this.#o.onDraw();
  }
  #blocks(c: Paint, row: LaneRow, frame: Frame): void {
    const { view, draw } = this.#o;
    const paint = (item: LaneItem) => {
      const at = this.#placeOf(item);
      if (!at) return;
      c.save();
      if (draw?.(c, item, at, frame) !== true) this.#block(c, item, at, row, frame.dpr);
      c.restore();
    };
    let held: LaneItem | undefined;
    for (const item of this.#byRow.get(row.id) ?? []) {
      if (this.#moved?.id === item.id) held = item;
      else if (item.from <= view.t1 && (item.to ?? view.now()) >= view.t0) paint(item);
    }
    // The block that the pointer holds lies over the others.
    if (held) paint(held);
  }
  #now(c: Paint, { width, height, snap }: Frame): void {
    const x = this.#x(this.#o.view.now());
    if (x <= 0 || x >= width) return;
    c.fillStyle = fade(INK.cursor, 0.08);
    c.fillRect(x - 4, 0, 8, height);
    c.strokeStyle = fade(INK.cursor, 0.85);
    c.setLineDash([2, 3]);
    c.beginPath();
    c.moveTo(snap(x), 0);
    c.lineTo(snap(x), height);
    c.stroke();
    c.setLineDash([]);
  }
  /** The small bar that says how far the rows are scrolled. */
  #bar(c: Paint, width: number): void {
    const room = this.#room;
    if (this.#total <= room + 1) return;
    const track = room - 4;
    c.fillStyle = solid("var(--color-line-strong)");
    const y = this.#o.ruler + 2 + (this.#scroll / this.#total) * track;
    box(c, width - 5, y, 3, Math.max(18, (room / this.#total) * track), 1.5);
    c.fill();
  }
  #ruled(c: Paint, { width, dpr, snap }: Frame, axis: ReturnType<typeof windowTicks>): void {
    const { ruler } = this.#o;
    c.fillStyle = fade(QUIET, 0.055);
    c.fillRect(0, 0, width, ruler);
    c.fillStyle = fade(QUIET, 0.22);
    c.fillRect(0, snap(ruler) - 1 / dpr, width, 1 / dpr);
    font(c);
    for (const at of axis.list) {
      const x = this.#x(at);
      c.fillStyle = solid(INK.tick);
      c.fillRect(snap(x), ruler - 6, 1 / dpr, 6);
      c.fillStyle = solid(INK.axis);
      write(c, axis.format(at), x + 5, ruler / 2);
    }
  }
  #flag(c: Paint, mark: LaneMark, at: number, { width, height, snap }: Frame): void {
    const x = this.#x(at);
    if (x < 0 || x > width) return;
    const color = mark.color ?? INK.tag;
    c.strokeStyle = fade(color, 0.8);
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(snap(x), mark.label === undefined ? this.#o.ruler : 3);
    c.lineTo(snap(x), height);
    c.stroke();
    if (mark.label === undefined) return;
    font(c, 12, 600);
    const wide = textWidth(c, mark.label) + 10;
    const from = clamp(x, 2, width - wide - 2);
    c.fillStyle = solid(color);
    box(c, from, 3, wide, 18, 4);
    c.fill();
    c.fillStyle = inkOn(color);
    write(c, mark.label, from + 5, 12.5);
  }

  #block(c: Paint, item: LaneItem, at: LaneBox, row: LaneRow, dpr: number): void {
    const { picked, links } = this.#o;
    const state = item.state ?? "done";
    const color = state === "fail" ? INK.bad : (item.color ?? row.color ?? "var(--color-series-1)");
    const { x, y, height } = at;
    const width = Math.max(1.5, at.width - 1);
    const radius = Math.min(5, height / 3, width / 2);
    const shape = (inset = 0) => {
      box(c, x + inset, y + inset, width - inset * 2, height - inset * 2, radius);
    };
    const fill = (style: string | CanvasGradient | CanvasPattern) => {
      shape();
      c.fillStyle = style;
      c.fill();
    };
    const rim = (tone: string, alpha: number) => {
      if (width < 4 || height < 5) return;
      shape(0.5);
      c.strokeStyle = fade(tone, alpha);
      c.lineWidth = 1;
      c.stroke();
    };
    let ink = solid(INK.text);
    // A line that joins two blocks must not shine through a third one.
    if (links !== "none" && state !== "idle") fill(solid(INK.well));
    if (state === "run") {
      const done = item.progress ?? 1;
      fill(this.#tone(c, color, at, 0.42, 0.2));
      c.save();
      shape();
      c.clip();
      c.fillStyle = this.#tone(c, color, at, 1, 0.78, 0.24);
      c.fillRect(x, y, width * done, height);
      if (item.to === undefined) this.#head(c, x, y, width, height);
      c.restore();
      if (item.progress === undefined) ink = inkOn(color);
      rim(color, 0.75);
      if (height > 9) {
        shape();
        c.strokeStyle = fade(color, 0.2);
        c.lineWidth = 4;
        c.stroke();
      }
    } else if (state === "done" || state === "fail") {
      fill(state === "fail" ? this.#tone(c, color, at, 0.6, 0.34) : this.#tone(c, color, at, 0.42, 0.2));
      rim(color, state === "fail" ? 1 : 0.62);
    } else if (state === "plan") {
      fill(fade(color, 0.08));
      rim(color, 0.7);
      ink = solid(color);
    } else {
      const tone = state === "wait" ? color : QUIET;
      fill(hatch(c, tone, state === "wait" ? 0.4 : 0.24, dpr));
      if (state === "unknown") c.setLineDash([3, 3]);
      if (state !== "idle") rim(tone, state === "wait" ? 0.6 : 0.45);
      c.setLineDash([]);
      ink = solid(INK.soft);
    }
    if (this.#hot === item.id) fill(fade(INK.tag, 0.16));
    if (picked.has(item.id)) {
      const ring = new Path2D();
      ring.roundRect(x + 0.75, y + 0.75, Math.max(0, width - 1.5), Math.max(0, height - 1.5), radius);
      glow(c, ring, INK.cursor, 1.6, 1.4);
    }
    this.#words(c, item, { x, y, width, height }, state === "run" && item.progress !== undefined ? color : null, ink);
  }
  /** Light at the end of a block that still grows. */
  #head(c: Paint, x: number, y: number, width: number, height: number): void {
    if (width < 4) return;
    const wide = Math.min(26, width);
    const light = c.createLinearGradient(x + width - wide, 0, x + width, 0);
    light.addColorStop(0, fade("var(--color-white)", 0));
    light.addColorStop(1, fade("var(--color-white)", 0.55));
    c.fillStyle = light;
    c.fillRect(x + width - wide, y, wide, height);
    c.fillStyle = solid("var(--color-white)");
    c.fillRect(x + width - 2, y, 2, height);
  }
  /** Blocks of one row and color share one gradient. `lift` mixes white into the upper end. */
  #tone(c: Paint, color: string, { y, height }: LaneBox, top: number, low: number, lift = 0): CanvasGradient {
    const key = `${color}|${String(y)}|${String(height)}|${String(top)}`;
    let light = this.#tones.get(key);
    if (!light) {
      const [red, green, blue] = rgb(color).map((byte) => Math.round(byte + (255 - byte) * lift));
      light = c.createLinearGradient(0, y, 0, y + height);
      light.addColorStop(0, `rgb(${String(red)} ${String(green)} ${String(blue)} / ${String(top)})`);
      light.addColorStop(1, fade(color, low));
      this.#tones.set(key, light);
    }
    return light;
  }
  /** The name, and the note behind or below it. On a progress bar each side of the edge has its own ink. */
  #words(c: Paint, item: LaneItem, at: LaneBox, progress: string | null, ink: string): void {
    const { label, note } = item;
    const left = Math.max(at.x, 0) + 7;
    const room = at.x + at.width - left - 5;
    if (label === undefined || at.height < 13 || room <= (item.short === undefined ? 16 : 5)) return;
    const middle = at.y + at.height / 2;
    const two = note !== undefined && at.height >= 34;
    const put = (from: number, to: number, color: string) => {
      if (to - from < 1) return;
      c.save();
      c.beginPath();
      c.rect(from, at.y, to - from, at.height);
      c.clip();
      font(c, 12, 550);
      c.fillStyle = color;
      const name = fit(c, textWidth(c, label) <= room ? label : (item.short ?? label), room);
      if (name !== "") write(c, name, left, middle + (two ? -7.5 : 0.5));
      const used = textWidth(c, name) + 8;
      font(c, 12, 450);
      const rest = note === undefined || name === "" ? "" : fit(c, note, two ? room : room - used);
      c.globalAlpha = 0.8;
      if (two) write(c, rest, left, middle + 8);
      else if (rest === note) write(c, rest, left + used, middle + 0.5);
      c.restore();
    };
    const end = at.x + at.width - 3;
    if (progress === null) {
      put(at.x, end, ink);
      return;
    }
    const edge = clamp(at.x + at.width * (item.progress ?? 0), at.x, end);
    put(at.x, edge, inkOn(progress));
    put(edge, end, solid(INK.text));
  }
  #wires(c: Paint, all: boolean): void {
    const { items, picked } = this.#o;
    for (const item of items) {
      const target = item.after ? this.#placeOf(item) : null;
      if (!target) continue;
      const own = this.#hot === item.id || picked.has(item.id);
      for (const id of item.after ?? []) {
        const bright = own || picked.has(id) || this.#hot === id;
        const source = this.#byId.get(id);
        const start = source ? this.#placeOf(source) : null;
        if (!start || (!all && !bright)) continue;
        const x0 = start.x + start.width - 1;
        const y0 = start.y + start.height / 2;
        const x1 = target.x;
        const y1 = target.y + target.height / 2;
        const bend = clamp(Math.abs(x1 - x0) / 2, 5, 14);
        c.strokeStyle = bright ? solid(INK.tag) : fade(QUIET, 0.36);
        c.fillStyle = c.strokeStyle;
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(x0, y0);
        c.bezierCurveTo(x0 + bend, y0, x1 - bend, y1, x1 - 3, y1);
        c.stroke();
        c.beginPath();
        c.moveTo(x1, y1);
        c.lineTo(x1 - 5, y1 - 3);
        c.lineTo(x1 - 5, y1 + 3);
        c.fill();
      }
    }
  }

  /** The play head, a snap line and the pointer. */
  #over(c: Paint, { width, height, dpr, snap }: Frame): void {
    const { view, playhead, ruler } = this.#o;
    const line = (at: number, color: string, wide: number) => {
      c.strokeStyle = color;
      c.lineWidth = wide;
      c.beginPath();
      c.moveTo(snap(this.#x(at)), ruler);
      c.lineTo(snap(this.#x(at)), height);
      c.stroke();
    };
    if (this.#snapped !== null) line(this.#snapped, solid(INK.lead), 1);
    if (playhead) {
      this.#drawnHead = playhead();
      const x = this.#x(this.#drawnHead);
      if (x >= -6 && x <= width + 6) {
        const light = c.createLinearGradient(x - 9, 0, x + 9, 0);
        light.addColorStop(0, fade(INK.cursor, 0));
        light.addColorStop(0.5, fade(INK.cursor, 0.26));
        light.addColorStop(1, fade(INK.cursor, 0));
        c.fillStyle = light;
        c.fillRect(x - 9, ruler, 18, height - ruler);
        c.fillStyle = solid(INK.cursor);
        c.fillRect(x - 0.75, ruler - 7, 1.5, height);
        c.beginPath();
        c.moveTo(x - 6, 3);
        c.lineTo(x + 6, 3);
        c.lineTo(x + 6, ruler - 11);
        c.lineTo(x, ruler - 4);
        c.lineTo(x - 6, ruler - 11);
        c.closePath();
        c.fill();
      }
    }
    const at = view.cursor;
    if (at === null || at < view.t0 || at > view.t1 || this.#drag === "seek") return;
    line(at, fade(INK.cursor, 0.75), 1 / dpr);
    if (ruler > 0)
      tag(c, place(view, at), clamp(this.#x(at), 36, width - 36), Math.max(0, (ruler - 18) / 2), { side: "below" });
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
    const pointOf = (event: MouseEvent): Point => {
      const frame = host.getBoundingClientRect();
      return { x: event.clientX - frame.left, y: event.clientY - frame.top };
    };
    // A button that lies on a block has its press for itself.
    const onButton = ({ target }: Event) => target instanceof Element && target.closest("button") !== null;
    host.addEventListener(
      "pointermove",
      (event) => {
        if (this.#drag !== null) return;
        const point = pointOf(event);
        const item = this.#hit(point);
        this.#o.view.point(this.#at(point.x));
        this.#warm(item, point);
        const { onMove, onSeek, ruler } = this.#o;
        const edge = item && onMove && item.fixed !== true && this.#partAt(item, point.x) !== "all";
        host.style.cursor = edge === true ? "ew-resize" : point.y < ruler && onSeek ? "col-resize" : "";
      },
      { signal },
    );
    host.addEventListener(
      "pointerleave",
      () => {
        if (this.#drag !== null) return;
        this.#warm(null, { x: 0, y: 0 });
        this.#o.view.point(null);
      },
      { signal },
    );
    host.addEventListener(
      "dblclick",
      (event) => {
        if (onButton(event)) return;
        const point = pointOf(event);
        const item = this.#hit(point);
        if (item) this.#o.onOpen?.(item);
        else if (point.y > this.#o.ruler) this.#o.view.reset();
      },
      { signal },
    );
    host.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        const { view } = this.#o;
        const pinch = event.ctrlKey || event.metaKey || event.altKey;
        const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY) * 0.8;
        if (!pinch && sideways) view.pan((event.deltaX / this.#base.width) * view.span);
        else if (!pinch && this.#total > this.#room) this.scrollBy(event.deltaY);
        else view.zoom(Math.exp(event.deltaY * (event.ctrlKey ? 0.012 : 0.0028)), this.#at(pointOf(event).x));
      },
      { signal, passive: false },
    );
    host.addEventListener(
      "pointerdown",
      (event) => {
        if (event.button === 0 && !onButton(event)) this.#down(event, pointOf);
      },
      { signal },
    );
  }
  #warm(item: LaneItem | null, { x, y }: Point): void {
    this.#o.onHover(item, x, y);
    if ((item?.id ?? null) === this.#hot) return;
    this.#hot = item?.id ?? null;
    this.#base.dirty();
  }
  /** The part of a block that is on screen, for a control on it. */
  boxOf(id: string): LaneBox | null {
    const item = this.#byId.get(id);
    const at = item ? this.#placeOf(item) : null;
    if (!at) return null;
    const x = Math.max(0, at.x);
    return { ...at, x, width: Math.min(this.#base.width, at.x + at.width) - x };
  }
  rowAt(event: { clientY: number }): LaneRow | undefined {
    const y = event.clientY - this.#host.getBoundingClientRect().top;
    return y < this.#o.ruler ? undefined : this.#rowAt(y)?.row;
  }
  /** The block under the pointer, for a menu. */
  itemAt(event: { clientX: number; clientY: number }): LaneItem | null {
    const frame = this.#host.getBoundingClientRect();
    return this.#hit({ x: event.clientX - frame.left, y: event.clientY - frame.top });
  }

  #down(event: PointerEvent, pointOf: (event: MouseEvent) => Point): void {
    const host = this.#host;
    const { view, picked, onPick, onScrub, onMove, ruler } = this.#o;
    const start = pointOf(event);
    const item = this.#hit(start);
    const lane = item || event.altKey ? undefined : this.#rowAt(start.y)?.row;
    const onRow = (at: number, done: boolean) => {
      if (lane) onScrub?.(at, done, lane);
    };
    const onSeek = start.y < ruler ? this.#o.onSeek : onScrub && lane ? onRow : undefined;
    host.setPointerCapture(event.pointerId);
    view.fling(0);
    const follow = (move: (next: PointerEvent) => void, end: () => void) => {
      host.addEventListener("pointermove", move);
      host.addEventListener(
        "lostpointercapture",
        () => {
          host.removeEventListener("pointermove", move);
          this.#drag = null;
          this.#snapped = null;
          host.style.cursor = "";
          end();
          this.dirty();
        },
        { once: true },
      );
    };
    if (onSeek) {
      this.#drag = "seek";
      let at = this.#at(start.x);
      onSeek(at, false);
      follow(
        (next) => {
          at = this.#at(pointOf(next).x);
          onSeek(at, false);
        },
        () => {
          onSeek(at, true);
        },
      );
      return;
    }
    if (item) {
      if (event.metaKey || event.ctrlKey)
        onPick(picked.has(item.id) ? [...picked].filter((id) => id !== item.id) : [...picked, item.id]);
      else if (!picked.has(item.id)) onPick([item.id]);
    }
    if (item && onMove && item.fixed !== true) {
      this.#grab(item, start, pointOf, follow);
      return;
    }
    this.#drag = "pan";
    let before = event.clientX;
    let when = performance.now();
    let travel = 0;
    let speed = 0;
    follow(
      (next) => {
        const step = next.clientX - before;
        before = next.clientX;
        travel += Math.abs(step);
        if (travel < 3) return;
        const now = performance.now();
        const by = (-step / this.#base.width) * view.span;
        speed = speed * 0.6 + (by / Math.max(1, now - when)) * 1000 * 0.4;
        when = now;
        view.pan(by);
        this.#warm(null, start);
        host.style.cursor = "grabbing";
      },
      () => {
        if (travel > 8 && performance.now() - when < 60) view.fling(speed);
        if (travel < 4 && !item) onPick([]);
      },
    );
  }
  /** Moves a block, or one end of it. It snaps to the ends of others unless ⌘ is held. */
  #grab(
    item: LaneItem,
    start: Point,
    pointOf: (event: MouseEvent) => Point,
    follow: (move: (next: PointerEvent) => void, end: () => void) => void,
  ): void {
    const { items, snaps, onMove, view } = this.#o;
    const part = this.#partAt(item, start.x);
    const from = item.from;
    const to = item.to ?? view.now();
    const grip = this.#at(start.x);
    const ends = snaps?.(item) ?? items.filter((other) => other !== item).flatMap((other) => [other.from, other.to]);
    const near = (at: number): number | null => {
      let best: number | null = null;
      for (const end of ends) {
        if (end === undefined || Math.abs(this.#x(end) - this.#x(at)) > 6) continue;
        if (best === null || Math.abs(end - at) < Math.abs(best - at)) best = end;
      }
      return best;
    };
    this.#drag = "item";
    follow(
      (next) => {
        const point = pointOf(next);
        if (this.#moved?.id !== item.id && Math.abs(point.x - start.x) + Math.abs(point.y - start.y) < 4) return;
        const by = this.#at(point.x) - grip;
        const free = next.metaKey || next.ctrlKey;
        const move: LaneMove = { from, to, row: item.row, part };
        if (part !== "end") move.from += by;
        if (part !== "start") move.to += by;
        const first = free || part === "end" ? null : near(move.from);
        const second = free || part === "start" || first !== null ? null : near(move.to);
        if (first !== null) {
          if (part === "all") move.to += first - move.from;
          move.from = first;
        } else if (second !== null) {
          if (part === "all") move.from += second - move.to;
          move.to = second;
        }
        this.#snapped = first ?? second;
        const row = part === "all" ? this.#rowAt(point.y)?.row : undefined;
        if (row && row.group !== true) move.row = row.id;
        this.#moved = { id: item.id, move };
        this.#warm(null, point);
        onMove?.(item, move, false);
        this.dirty();
      },
      () => {
        const moved = this.#moved;
        if (moved?.id !== item.id) return;
        onMove?.(item, moved.move, true);
        // The new data arrives with the next render. When the caller refused the move, the block goes back.
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (this.#moved !== moved) return;
            this.#moved = null;
            this.dirty();
          });
        });
      },
    );
  }
}
