/*
 * The stylesheet's motion values as Motion transitions. Import these names and write no duration, easing or spring in
 * a component. The fallbacks serve a document without the stylesheet.
 */
type Curve = "standard" | "enter" | "exit";
type Duration = "fast" | "base" | "slow" | "exit";
type Spring = "smooth" | "snappy" | "bouncy";
type Bezier = [number, number, number, number];

const TIMING: Record<Duration, number> = { fast: 120, base: 180, slow: 240, exit: 140 };
const CURVE: Record<Curve, Bezier> = {
  standard: [0.2, 0, 0, 1],
  enter: [0.05, 0.7, 0.1, 1],
  exit: [0.3, 0, 0.8, 0.15],
};
const SPRING: Record<Spring, readonly [milliseconds: number, bounce: number]> = {
  smooth: [350, 0],
  snappy: [265, 0.12],
  bouncy: [373, 0.28],
};

/** Reads a token from the document, or from an element of an owned ShadowRoot. */
function token(name: string, root?: Element): string {
  if (typeof document === "undefined") return "";
  return getComputedStyle(root ?? document.documentElement)
    .getPropertyValue(name)
    .trim();
}

function milliseconds(raw: string, fallback: number): number {
  const match = /^(\d*\.?\d+)(ms|s)$/.exec(raw);
  return match ? Number(match[1]) * (match[2] === "s" ? 1000 : 1) : fallback;
}

/** A plain fade or color change. */
export function timed(duration: Duration, curve: Curve, root?: Element) {
  const points =
    /^cubic-bezier\((.+)\)$/
      .exec(token(`--ease-${curve}`, root))?.[1]
      ?.split(",")
      .map(Number) ?? [];
  const [a, b, c, d] = points;
  const ease: Bezier =
    a !== undefined && b !== undefined && c !== undefined && d !== undefined ? [a, b, c, d] : CURVE[curve];
  return { duration: milliseconds(token(`--duration-${duration}`, root), TIMING[duration]) / 1000, ease };
}

/** Everything that moves. A real spring carries its velocity into a new target. */
export function spring(name: Spring, root?: Element) {
  const [visual, bounce] = SPRING[name];
  const raw = token(`--bounce-spring-${name}`, root);
  return {
    type: "spring" as const,
    visualDuration: milliseconds(token(`--visual-spring-${name}`, root), visual) / 1000,
    bounce: raw === "" ? bounce : Number(raw),
  };
}

export const fast = timed("fast", "standard");
export const base = timed("base", "enter");
export const exit = timed("exit", "exit");
/** For what makes room for something else, such as the page before this one. Most of it is gone within 60 ms. */
export const leave = timed("fast", "enter");
export const smooth = spring("smooth");
export const snappy = spring("snappy");
export const bouncy = spring("bouncy");
/** Entrances: movement rides the spring, opacity has its own short fade. */
export const enter = { ...smooth, opacity: fast };
