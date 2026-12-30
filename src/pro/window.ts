/*
 * The part of an axis that is on screen, and the pointer on it. Every instrument that gets the same Window scrolls,
 * zooms and reads out together. The axis is time by default. Any number works, such as frames, steps or chapters.
 */
import { useState, useSyncExternalStore } from "react";
import { clock, day, num } from "./format";
import { clamp, onFrame } from "./frame";

export interface WindowOptions {
  /** How much is on screen, in milliseconds for time. */
  span: number;
  /** Stays at the end as new data arrives. Panning leaves it, `reset()` returns. On by default for time. */
  follow?: boolean;
  /** The right edge while it does not follow. */
  to?: number;
  /** Hard limits of the axis. */
  min?: number;
  max?: number;
  minSpan?: number;
  maxSpan?: number;
  /** The share of the span that stays free right of the newest value, or an absolute room for a plan. */
  lead?: number;
  ahead?: number;
  /** `time` labels the axis with clock and date, `number` with `format`. */
  kind?: "time" | "number";
  format?: (value: number) => string;
  /** The end of the data. The clock by default. A replay passes its own. */
  now?: () => number;
}
type Reason = "view" | "cursor";

export class Window {
  readonly kind: "time" | "number";
  readonly format: (value: number) => string;
  readonly now: () => number;
  span: number;
  /** The right edge. */
  t1: number;
  follow: boolean;
  /** Where the pointer is on the axis, in any instrument that shares this window. */
  cursor: number | null = null;
  /** True while a frame would look different from the last one. */
  moving = false;
  #home: { span: number; follow: boolean; t1: number };
  #limits: { min: number; max: number; minSpan: number; maxSpan: number };
  readonly #lead: number;
  readonly #ahead: number;
  readonly #listeners = new Set<(reason: Reason) => void>();
  #target: number;
  #anchor = 1;
  #speed = 0;
  #stop: (() => void) | undefined;

  constructor(options: WindowOptions) {
    const { span, kind = "time", min = -Infinity, max = Infinity, lead = 0.02, ahead } = options;
    this.kind = kind;
    this.format = options.format ?? ((value) => num(value));
    this.now = options.now ?? (() => Date.now());
    this.span = span;
    this.#target = span;
    this.#lead = lead;
    this.#ahead = ahead ?? Infinity;
    this.#limits = { min, max, minSpan: options.minSpan ?? span / 300, maxSpan: options.maxSpan ?? span * 50 };
    this.follow = options.follow ?? kind === "time";
    this.t1 = this.follow ? this.#edge() : (options.to ?? Math.min(max, this.now()));
    this.#home = { span, follow: this.follow, t1: this.t1 };
  }
  get t0(): number {
    return this.t1 - this.span;
  }
  /** How far behind the newest value the window is. 0 while it follows. */
  get behind(): number {
    return this.follow ? 0 : Math.max(0, this.now() - this.t1);
  }
  /** Zooms around a place on the axis. A factor below 1 shows less. */
  zoom(factor: number, at: number): void {
    const { min, max, minSpan, maxSpan } = this.#limits;
    this.#target = clamp(this.#target * factor, minSpan, Math.min(maxSpan, max - min));
    if (!this.follow) this.#anchor = clamp((at - this.t0) / this.span, 0, 1);
    this.#say("view");
  }
  pan(by: number): void {
    if (by === 0) return;
    this.follow = false;
    this.t1 += by;
    this.#limit();
    this.#say("view");
  }
  /** Keeps gliding after a quick drag, in units per second. */
  fling(speed: number): void {
    this.#speed = speed;
  }
  show(from: number, to: number): void {
    const { minSpan, maxSpan } = this.#limits;
    this.follow = false;
    this.#speed = 0;
    this.#target = clamp(to - from, minSpan, maxSpan);
    const start = (from + to - this.#target) / 2;
    // The place that rests while the span changes. So both edges glide there, and neither meets a limit on the way.
    const rest = (start - this.t0) / (this.span - this.#target);
    if (Number.isFinite(rest)) this.#anchor = rest;
    else this.t1 = start + this.span;
    this.#say("view");
  }
  /** Another span with the same right edge, for the buttons 5 分, 1 小時, 1 天. */
  zoomTo(span: number): void {
    this.#anchor = 1;
    this.#target = clamp(span, this.#limits.minSpan, this.#limits.maxSpan);
    this.#home.span = this.#target; // reset() returns to the span that was chosen last
    this.#say("view");
  }
  reset(): void {
    this.#speed = 0;
    this.#target = this.#home.span;
    if (this.#home.follow) this.follow = true;
    else {
      this.span = this.#home.span;
      this.t1 = this.#home.t1;
    }
    this.#say("view");
  }
  /** The axis itself changes, such as a text that grows. `move` says where a place of the old axis is on the new one. */
  resize(max: number, move: (at: number) => number = (at) => at): void {
    const { min, max: before } = this.#limits;
    const whole = this.#target >= (before - min) * 0.999;
    const from = whole ? min : move(this.t0);
    const to = this.t1 >= before - 1e-6 ? max : move(this.t1);
    this.#limits = { ...this.#limits, max, maxSpan: max - min };
    this.#home = { ...this.#home, span: max - min, t1: max };
    this.#speed = 0;
    this.span = this.#target = clamp(to - from, this.#limits.minSpan, max - min);
    this.t1 = from + this.span;
    this.#limit();
    this.#say("view");
  }
  point(at: number | null): void {
    if (this.cursor === at) return;
    this.cursor = at;
    this.#say("cursor");
  }
  /** Runs while anything listens, so an unmounted page costs nothing. */
  listen(listener: (reason: Reason) => void): () => void {
    this.#listeners.add(listener);
    this.#stop ??= onFrame((_, delta) => {
      this.#tick(delta);
    });
    return () => {
      this.#listeners.delete(listener);
      if (this.#listeners.size > 0) return;
      this.#stop?.();
      this.#stop = undefined;
    };
  }

  #edge(): number {
    return this.now() + Math.min(this.#lead * this.span, this.#ahead);
  }
  #say(reason: Reason): void {
    for (const listener of this.#listeners) listener(reason);
  }
  #limit(): void {
    const { min, max } = this.#limits;
    if (this.t1 > max) {
      this.t1 = max;
      this.#speed = 0;
    }
    if (this.t0 < min) {
      this.t1 = Math.min(max, min + this.span);
      this.#speed = 0;
    }
    if (this.#home.follow && !this.follow && this.t1 > this.#edge()) {
      this.follow = true;
      this.#speed = 0;
    }
  }
  #tick(delta: number): void {
    const place = this.cursor === null ? null : (this.cursor - this.t0) / this.span;
    let changed = false;
    const left = this.#target - this.span;
    if (left !== 0) {
      const next = Math.abs(left) > this.span * 0.0005 ? this.span + left * (1 - Math.exp(-delta * 30)) : this.#target;
      if (!this.follow) this.t1 = this.t0 + this.span * this.#anchor + next * (1 - this.#anchor);
      this.span = next;
      this.#limit();
      changed = true;
    }
    if (this.#speed !== 0) {
      this.t1 += this.#speed * delta;
      this.#speed *= Math.exp(-delta * 5);
      if (Math.abs(this.#speed) < this.span * 0.004) this.#speed = 0;
      this.#limit();
      changed = true;
    }
    if (this.follow) this.t1 = this.#edge();
    this.moving = changed || this.follow;
    if (changed) this.#say("view");
    // The pointer rests while the window changes under it, so it is somewhere else on the axis now.
    if (place !== null && changed) this.point(this.t0 + place * this.span);
    else if (this.cursor !== null && this.cursor < this.t0) this.point(null);
  }
}

/** One window for the life of a page. Give the same one to every instrument that belongs together. */
export function useWindow(options: WindowOptions | (() => WindowOptions)): Window {
  const [view] = useState(() => new Window(typeof options === "function" ? options() : options));
  return view;
}
/** The place under the pointer, or null. The component renders again as it moves, so keep it small. */
export const useCursor = (view: Window): number | null =>
  useSyncExternalStore(
    (listener) => view.listen(listener),
    () => view.cursor,
  );
/** How far back the window looks, in whole seconds, or 0 while it is live. */
export const useBehind = (view: Window): number =>
  useSyncExternalStore(
    (listener) => view.listen(listener),
    () => Math.round(view.behind / 1000),
  );

/* Ticks. */
export interface Ticks {
  step: number;
  list: number[];
  format: (at: number) => string;
}
/** Round values between two numbers, about `count` of them. */
export function ticks(from: number, to: number, count: number, format?: (value: number) => string): Ticks {
  const raw = (to - from) / Math.max(1, count);
  const fallback = format ?? ((value: number) => num(value));
  if (!(raw > 0) || !Number.isFinite(raw)) return { step: 1, list: [from], format: fallback };
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((factor) => factor * power >= raw) ?? 10) * power;
  const list: number[] = [];
  for (let value = Math.ceil(from / step - 1e-9) * step; value <= to + step * 1e-6; value += step)
    list.push(Math.abs(value) < step * 1e-6 ? 0 : value);
  return { step, list, format: fallback };
}
const DAY = 86_400_000;
const STEPS = [
  1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10_800, 21_600, 43_200, 86_400, 172_800, 604_800,
  2_592_000,
].map((seconds) => seconds * 1000);
/** Whole minutes, hours or days in local time. */
export function timeTicks(from: number, to: number, count: number): Ticks {
  const step = STEPS.find((size) => (to - from) / size <= count) ?? DAY * 30;
  const zone = -new Date().getTimezoneOffset() * 60_000;
  const list: number[] = [];
  for (let at = Math.ceil((from + zone) / step) * step - zone; at <= to; at += step) list.push(at);
  const format = (at: number) => (step >= DAY || (at + zone) % DAY === 0 ? day(at) : clock(at, step < 60_000));
  return { step, list, format };
}
/** The ticks of a window, one for about every `room` pixels. */
export function windowTicks(view: Window, width: number, room = 92): Ticks {
  const count = Math.max(2, width / room);
  return view.kind === "time" ? timeTicks(view.t0, view.t1, count) : ticks(view.t0, view.t1, count, view.format);
}
/** The place under the pointer in words, exact enough for the zoom. */
export function place(view: Window, at: number): string {
  if (view.kind === "number") return view.format(at);
  if (view.span > 3 * DAY) return `${day(at)} ${clock(at, false)}`;
  return view.span < 20_000
    ? `${clock(at)}.${String(Math.floor(((at % 1000) + 1000) % 1000)).padStart(3, "0")}`
    : clock(at);
}

/* Data. */
/** Numbers over an axis, in columns. `at` only grows. It drops the oldest values, so it can run for days. */
export class Columns {
  readonly t: number[] = [];
  readonly #values: Record<string, number[]> = {};
  readonly #names: readonly string[];
  readonly #capacity: number;

  constructor(names: readonly string[] = ["value"], capacity = 24_000) {
    this.#names = names;
    this.#capacity = capacity;
    for (const name of names) this.#values[name] = [];
  }
  get length(): number {
    return this.t.length;
  }
  get end(): number {
    return this.t.at(-1) ?? 0;
  }
  /** One reading. The values follow the order of the names. NaN breaks the line: nobody measured. */
  push(at: number, ...values: readonly number[]): void {
    this.t.push(at);
    this.#names.forEach((name, index) => {
      this.#values[name]?.push(values[index] ?? Number.NaN);
    });
    if (this.t.length <= this.#capacity * 1.25) return;
    const extra = this.t.length - this.#capacity;
    this.t.splice(0, extra);
    for (const name of this.#names) this.#values[name]?.splice(0, extra);
  }
  column(name = this.#names[0] ?? ""): readonly number[] {
    return this.#values[name] ?? [];
  }
  last(name?: string): number {
    return this.column(name).at(-1) ?? Number.NaN;
  }
  /** The index of the last reading at or before `at`, or -1. */
  index(at: number): number {
    let low = 0;
    let high = this.t.length - 1;
    if (high < 0 || at < (this.t[0] ?? 0)) return -1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if ((this.t[middle] ?? 0) <= at) low = middle;
      else high = middle - 1;
    }
    return low;
  }
  /** The value at any place, between two readings on the line that joins them. NaN outside. */
  at(at: number, name?: string): number {
    const index = this.index(at);
    if (index < 0) return Number.NaN;
    const values = this.column(name);
    const from = values[index] ?? Number.NaN;
    const to = values[index + 1];
    const start = this.t[index] ?? 0;
    const end = this.t[index + 1];
    if (to === undefined || end === undefined || Number.isNaN(to)) return from;
    return from + (to - from) * ((at - start) / (end - start || 1));
  }
}
