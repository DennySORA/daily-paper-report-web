/*
 * Scene colors from the token stylesheet, read once when the stage starts.
 * The fallbacks are the edition's values and change together with it.
 */
import { Color } from "three/webgpu";

const TOKENS = {
  canvas: ["--color-canvas", "#070b14"],
  white: ["--color-fg", "#eef3ff"],
  cyan: ["--color-brand-cyan", "#49cfff"],
  blue: ["--color-brand-blue", "#3e89ff"],
  iris: ["--color-brand-iris", "#727dff"],
  violet: ["--color-brand-violet", "#ab7bff"],
  error: ["--color-danger", "#f48792"],
} as const;

export interface Palette extends Record<keyof typeof TOKENS, Color> {
  /** The far field at the horizon and overhead. */
  horizon: Color;
  night: Color;
}

export function readPalette(root: Element = document.documentElement): Palette {
  const style = getComputedStyle(root);
  const read = (key: keyof typeof TOKENS) => {
    const [name, fallback] = TOKENS[key];
    return new Color(style.getPropertyValue(name).trim() || fallback);
  };
  const canvas = read("canvas");
  const blue = read("blue");
  return {
    canvas,
    white: read("white"),
    cyan: read("cyan"),
    blue,
    iris: read("iris"),
    violet: read("violet"),
    error: read("error"),
    horizon: canvas.clone().lerp(blue, 0.035),
    night: canvas.clone().multiplyScalar(0.45),
  };
}
