/*
 * What every instrument draws with: the colors of the stylesheet on a canvas, light along a line, text whose digits
 * keep their width, and a surface that follows its box. Instruments write no color of their own.
 */
import { clamp, onFrame } from "./frame";

export type Paint = CanvasRenderingContext2D;
export type Rgb = readonly [red: number, green: number, blue: number];

/* Colors. Every name is a token of index.css, so a canvas and the page around it never differ. */
export const INK = {
  grid: "var(--color-plot-grid)",
  zero: "var(--color-plot-zero)",
  tick: "var(--color-plot-tick)",
  axis: "var(--color-fg-tertiary)",
  text: "var(--color-fg)",
  soft: "var(--color-fg-secondary)",
  dark: "var(--color-on-accent)",
  well: "var(--color-well)",
  cursor: "var(--color-playhead)",
  tag: "var(--color-plot-tag)",
  lead: "var(--color-brand-cyan)",
  bad: "var(--color-danger)",
  warn: "var(--color-warning)",
  good: "var(--color-success)",
} as const;

const SOLID = new Map<string, string>();
/** The value behind var(--…). Any other CSS color passes through. */
export function solid(color: string): string {
  if (!color.startsWith("var(")) return color;
  let value = SOLID.get(color);
  if (value === undefined) {
    value = getComputedStyle(document.documentElement).getPropertyValue(color.slice(4, -1)).trim();
    SOLID.set(color, value);
  }
  return value;
}

let probe: Paint | null = null;
const RGB = new Map<string, Rgb>();
export function rgb(color: string): Rgb {
  const known = RGB.get(color);
  if (known) return known;
  probe ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!probe) return [255, 255, 255];
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = solid(color);
  probe.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0] = probe.getImageData(0, 0, 1, 1).data;
  const value: Rgb = [red, green, blue];
  RGB.set(color, value);
  return value;
}

const FADED = new Map<string, string>();
/** The color with another opacity. */
export function fade(color: string, alpha: number): string {
  const key = `${color}|${String(alpha)}`;
  let value = FADED.get(key);
  if (value === undefined) {
    value = `rgb(${rgb(color).join(" ")} / ${String(alpha)})`;
    if (FADED.size > 4000) FADED.clear();
    FADED.set(key, value);
  }
  return value;
}
/** Dark text on a bright color, bright text on a dark one. */
export function inkOn(color: string): string {
  const [red, green, blue] = rgb(color);
  return red * 0.299 + green * 0.587 + blue * 0.114 > 118 ? solid(INK.dark) : solid(INK.text);
}

/* A scale of color. It mixes in OKLab, so equal steps of the value look like equal steps of light. */
type Lab = readonly [number, number, number];
function linear(byte: number): number {
  const value = byte / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}
function toLab(color: string): Lab {
  const [red, green, blue] = rgb(color);
  const r = linear(red);
  const g = linear(green);
  const b = linear(blue);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function toRgb([light, a, b]: Lab): number[] {
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((value) =>
    Math.round(255 * clamp(value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055, 0, 1)),
  );
}

export interface Ramp {
  /** 256 colors as RGBA bytes, for an ImageData. */
  bytes: Uint8ClampedArray;
  /** The color of a value from 0 to 1. */
  at: (value: number, alpha?: number) => string;
}
export function ramp(stops: readonly string[]): Ramp {
  const points = stops.map(toLab);
  const bytes = new Uint8ClampedArray(256 * 4);
  for (let index = 0; index < 256; index += 1) {
    const place = (index / 255) * (points.length - 1);
    const from = Math.min(Math.floor(place), points.length - 2);
    const a = points[from] ?? [0, 0, 0];
    const b = points[from + 1] ?? a;
    const share = place - from;
    const [r = 0, g = 0, bl = 0] = toRgb([
      a[0] + (b[0] - a[0]) * share,
      a[1] + (b[1] - a[1]) * share,
      a[2] + (b[2] - a[2]) * share,
    ]);
    bytes.set([r, g, bl, 255], index * 4);
  }
  return {
    bytes,
    at: (value, alpha = 1) => {
      const index = Math.round(clamp(value, 0, 1) * 255) * 4;
      return `rgb(${[...bytes.subarray(index, index + 3)].join(" ")} / ${String(alpha)})`;
    },
  };
}
const RAMPS = new Map<string, Ramp>();
/** `heat` for how much of something, from the ground over blue and cyan to white. `dusk` is its violet sister. */
export function scaleOf(name: "heat" | "dusk"): Ramp {
  let made = RAMPS.get(name);
  if (!made) {
    made = ramp(Array.from({ length: 6 }, (_, index) => `var(--color-${name}-${String(index)})`));
    RAMPS.set(name, made);
  }
  return made;
}

/* Light. */
const STOPS = [
  [0, "var(--color-brand-cyan)"],
  [0.36, "var(--color-brand-blue)"],
  [0.68, "var(--color-brand-iris)"],
  [1, "var(--color-brand-violet)"],
] as const;
/** The brand gradient from cyan at the first point to violet at the second. Only for what leads: now, chosen, running. */
export function brand(c: Paint, x0: number, y0: number, x1: number, y1: number, alpha = 1): CanvasGradient {
  const light = c.createLinearGradient(x0, y0, x1, y1);
  for (const [at, color] of STOPS) light.addColorStop(at, fade(color, alpha));
  return light;
}
/** A fill that fades from top to bottom. */
export function fall(c: Paint, color: string, y0: number, y1: number, from = 0.4, to = 0): CanvasGradient {
  const light = c.createLinearGradient(0, y0, 0, y1);
  light.addColorStop(0, fade(color, from));
  light.addColorStop(0.55, fade(color, from * 0.36 + to * 0.64));
  light.addColorStop(1, fade(color, to));
  return light;
}
/** Strokes with two wide faint lines below, which costs far less than a shadow. `pen` is a color or a gradient. */
export function glow(c: Paint, path: Path2D, pen: string | CanvasGradient, width = 1.6, strength = 1): void {
  const alpha = c.globalAlpha;
  c.strokeStyle = typeof pen === "string" ? solid(pen) : pen;
  c.lineJoin = "round";
  c.lineCap = "round";
  for (const [share, wide] of [
    [0.1 * strength, 5.5],
    [0.2 * strength, 2.6],
    [1, 1],
  ] as const) {
    c.globalAlpha = alpha * share;
    c.lineWidth = width * wide;
    c.stroke(path);
  }
  c.globalAlpha = alpha;
}
/** A point that shines. */
export function spot(c: Paint, x: number, y: number, color: string, radius = 2.6): void {
  if (!Number.isFinite(x + y)) return;
  const light = c.createRadialGradient(x, y, 0, x, y, radius * 5);
  light.addColorStop(0, fade(color, 0.55));
  light.addColorStop(1, fade(color, 0));
  for (const [size, fill] of [
    [radius * 5, light],
    [radius, solid(color)],
    [radius * 0.42, fade("var(--color-white)", 0.85)],
  ] as const) {
    c.fillStyle = fill;
    c.beginPath();
    c.arc(x, y, size, 0, Math.PI * 2);
    c.fill();
  }
}
const HATCH = new Map<string, CanvasPattern | null>();
/** Slanted lines: something waits, or nobody knows. */
export function hatch(c: Paint, color: string, alpha: number, dpr: number): CanvasPattern | string {
  const key = `${color}|${String(alpha)}|${String(dpr)}`;
  let made = HATCH.get(key);
  if (made === undefined) {
    const size = 7 * dpr;
    const tile = document.createElement("canvas");
    tile.width = size;
    tile.height = size;
    const pen = tile.getContext("2d");
    if (pen) {
      pen.strokeStyle = fade(color, alpha);
      pen.lineWidth = 1.6 * dpr;
      pen.beginPath();
      for (const shift of [-size, 0, size]) {
        pen.moveTo(shift - 2, size + 2);
        pen.lineTo(shift + size + 2, -2);
      }
      pen.stroke();
    }
    made = c.createPattern(tile, "repeat");
    made?.setTransform(new DOMMatrix().scale(1 / dpr));
    HATCH.set(key, made);
  }
  return made ?? fade(color, alpha * 0.5);
}
/** Starts a path for a rounded box. */
export function box(c: Paint, x: number, y: number, width: number, height: number, radius: number | number[]): void {
  c.beginPath();
  c.roundRect(x, y, Math.max(0, width), Math.max(0, height), radius);
}

/* Text. A canvas has no tabular numerals, so each digit gets a cell of its own. */
export function font(c: Paint, size = 12, weight = 450, machine = false): void {
  c.font = `${String(weight)} ${String(size)}px ${solid(machine ? "var(--font-mono)" : "var(--font-sans)")}`;
}
const WIDTHS = new Map<string, number>();
function signWidth(c: Paint, sign: string): number {
  const key = c.font + sign;
  let width = WIDTHS.get(key);
  if (width === undefined) {
    width = c.measureText(sign).width;
    if (WIDTHS.size > 6000) WIDTHS.clear();
    WIDTHS.set(key, width);
  }
  return width;
}
const isDigit = (sign: string) => sign >= "0" && sign <= "9";
export function textWidth(c: Paint, text: string): number {
  const cell = signWidth(c, "0");
  let width = 0;
  for (const sign of text) width += isDigit(sign) ? cell : signWidth(c, sign);
  return width;
}
type Align = "left" | "center" | "right";
export function write(c: Paint, text: string, x: number, y: number, align: Align = "left"): number {
  c.textAlign = "left";
  const cell = signWidth(c, "0");
  const width = textWidth(c, text);
  let at = align === "right" ? x - width : align === "center" ? x - width / 2 : x;
  for (const sign of text) {
    const own = signWidth(c, sign);
    const digit = isDigit(sign);
    c.fillText(sign, digit ? at + (cell - own) / 2 : at, y);
    at += digit ? cell : own;
  }
  return width;
}
/** Shortens with an ellipsis. Nothing at all is better than one letter. */
export function fit(c: Paint, text: string, room: number): string {
  const width = textWidth(c, text);
  if (width <= room) return text;
  if (room < 30) return "";
  let count = Math.floor((text.length * room) / width);
  while (count > 0 && textWidth(c, `${text.slice(0, count)}…`) > room) count -= 1;
  return count > 0 ? `${text.slice(0, count)}…` : "";
}
interface LabelOptions {
  ground?: string;
  ink?: string;
  /** Which side of the point the label lies on. `right` has a small tip that touches the axis. */
  side?: "left" | "right" | "below";
  width?: number;
}
/** A bright label with a value, for axes and marks. */
export function label(c: Paint, text: string, x: number, y: number, options: LabelOptions = {}): void {
  const { ground = INK.tag, ink = INK.dark, side = "right" } = options;
  font(c, 12, 600);
  const width = options.width ?? textWidth(c, text) + 12;
  const height = 18;
  c.fillStyle = solid(ground);
  c.beginPath();
  if (side === "right") {
    c.moveTo(x, y);
    c.lineTo(x + 5, y - 5);
    c.lineTo(x + 5, y + 5);
    c.closePath();
    c.roundRect(x + 4, y - height / 2, width - 4, height, 4);
  } else if (side === "below") c.roundRect(x - width / 2, y, width, height, 4);
  else c.roundRect(x - width, y - height / 2, width, height, 4);
  c.fill();
  c.fillStyle = solid(ink);
  c.textBaseline = "middle";
  if (side === "right") write(c, text, x + 8, y + 0.5);
  else if (side === "below") write(c, text, x, y + height / 2 + 0.5, "center");
  else write(c, text, x - 6, y + 0.5, "right");
}

/* The surface. */
export interface Frame {
  width: number;
  height: number;
  dpr: number;
  /** Seconds since the page opened and since the last frame. */
  time: number;
  delta: number;
  /** The nearest place where a one-pixel line is sharp. */
  snap: (at: number) => number;
}
export type Draw = (c: Paint, frame: Frame) => void;

/** A canvas that fills its box, sharp on every display. It draws after `dirty()`, or each frame while `live`. */
export class Surface {
  width = 0;
  height = 0;
  dpr = 1;
  live = false;
  readonly canvas = document.createElement("canvas");
  #draw: Draw;
  #stale = true;
  readonly #paint: Paint | null;
  readonly #observer: ResizeObserver;
  readonly #stop: () => void;

  constructor(host: HTMLElement, draw: Draw) {
    this.#draw = draw;
    this.canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
    host.append(this.canvas);
    this.#paint = this.canvas.getContext("2d", { colorSpace: "display-p3" });
    this.#observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      this.width = width;
      this.height = height;
      if (width === 0 || height === 0) return;
      this.dpr = window.devicePixelRatio;
      this.canvas.width = Math.round(width * this.dpr);
      this.canvas.height = Math.round(height * this.dpr);
      this.#render(performance.now() / 1000, 0);
    });
    this.#observer.observe(host);
    this.#stop = onFrame((time, delta) => {
      if (this.live || this.#stale) this.#render(time, delta);
    });
  }
  use(draw: Draw): void {
    this.#draw = draw;
    this.#stale = true;
  }
  dirty(): void {
    this.#stale = true;
  }
  close(): void {
    this.#stop();
    this.#observer.disconnect();
    this.canvas.remove();
  }
  readonly snap = (at: number): number => (Math.round(at * this.dpr) + 0.5) / this.dpr;

  #render(time: number, delta: number): void {
    const c = this.#paint;
    if (!c || this.width === 0 || this.height === 0) return;
    this.#stale = false;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.width, this.height);
    c.globalAlpha = 1;
    c.textBaseline = "middle";
    this.#draw(c, { width: this.width, height: this.height, dpr: this.dpr, time, delta, snap: this.snap });
  }
}
