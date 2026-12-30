/* Numbers, sizes, rates and times as words. Digits are never spaced out, so a value can be pasted anywhere. */
const FORMATS = new Map<number, Intl.NumberFormat>();

/** 1,284 or 12.50 */
export function num(value: number, digits = 0): string {
  let format = FORMATS.get(digits);
  if (!format) {
    format = new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
    FORMATS.set(digits, format);
  }
  return format.format(value);
}
/** +3.20 or −3.20 */
export const signed = (value: number, digits = 2): string =>
  (value > 0 ? "+" : value < 0 ? "−" : "") + num(Math.abs(value), digits);
/** The value is already in percent: 42 gives 42%. */
export const percent = (value: number, digits = 0): string => `${num(value, digits)}%`;

function scaled(value: number, units: readonly string[], digits: number, space: string, whole: number): string {
  let at = 0;
  let rest = value;
  while (Math.abs(rest) >= 1000 && at < units.length - 1) {
    rest /= 1000;
    at += 1;
  }
  return `${num(rest, at <= whole || Math.abs(rest) >= 100 ? 0 : digits)}${space}${units[at] ?? ""}`;
}
/** 12.4k, 3.1M */
export const short = (value: number, digits = 1): string => scaled(value, ["", "k", "M", "G", "T"], digits, "", 0);
/** 12.4 GB */
export const bytes = (value: number, digits = 1): string =>
  scaled(value, ["B", "KB", "MB", "GB", "TB"], digits, " ", 1);
/** 940 Mbps, from bits per second */
export const bits = (value: number, digits = 1): string =>
  scaled(value, ["bps", "Kbps", "Mbps", "Gbps"], digits, " ", 0);

const two = (value: number): string => String(Math.floor(value)).padStart(2, "0");

/** 14:03:27 */
export function clock(at: number, seconds = true): string {
  const date = new Date(at);
  return `${two(date.getHours())}:${two(date.getMinutes())}${seconds ? `:${two(date.getSeconds())}` : ""}`;
}
/** 14:03:27.214 */
export const stamp = (at: number): string => `${clock(at)}.${String(new Date(at).getMilliseconds()).padStart(3, "0")}`;
/** 12/26 */
export function day(at: number): string {
  const date = new Date(at);
  return `${String(date.getMonth() + 1)}/${String(date.getDate())}`;
}
/** 1:02:03 or 2:03 */
export function duration(seconds: number): string {
  const all = Math.max(0, Math.round(seconds));
  const hours = Math.floor(all / 3600);
  const minutes = Math.floor(all / 60) % 60;
  return hours > 0 ? `${String(hours)}:${two(minutes)}:${two(all % 60)}` : `${String(minutes)}:${two(all % 60)}`;
}
/** 41 秒, 12 分, 3 小時 5 分, 2 天 7 小時 */
export function span(seconds: number): string {
  const all = Math.max(0, Math.round(seconds));
  const part = (value: number, unit: string) => (value > 0 ? ` ${String(value)} ${unit}` : "");
  if (all < 60) return `${String(all)} 秒`;
  if (all < 3600) return `${String(Math.floor(all / 60))} 分`;
  if (all < 86_400) return `${String(Math.floor(all / 3600))} 小時${part(Math.floor(all / 60) % 60, "分")}`;
  return `${String(Math.floor(all / 86_400))} 天${part(Math.floor(all / 3600) % 24, "小時")}`;
}
/** 剛剛, 12 分前 */
export function ago(at: number, now: number): string {
  const seconds = (now - at) / 1000;
  return seconds < 5 ? "剛剛" : `${span(seconds).replace(/小時 \d+ 分$/u, "小時")}前`;
}
