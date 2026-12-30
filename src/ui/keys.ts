/* Keys of a view, and how they are written on this system. */
import { useEffect, useRef } from "react";

const MAC = navigator.userAgent.includes("Mac");
const FIELD =
  "input:not([type=radio], [type=checkbox]), textarea, select, [contenteditable]:not([contenteditable=false])";
/** Where a key belongs to something else. The keys of an open dialog may start in one of its fields when they use ⌘. */
const BUSY = { page: `${FIELD}, [role=dialog], [role=menu]`, dialog: `${FIELD}, [role=menu]`, field: "[role=menu]" };
/** Whether Tab brought the focus to where it is. The browser shows its ring after any key, so that says nothing. */
let tabbed = false;
const reach = (event: Event): void => {
  tabbed = event instanceof KeyboardEvent && (tabbed || event.key === "Tab");
};
window.addEventListener("keydown", reach, true);
window.addEventListener("pointerdown", reach, true);
/** A control that Tab reached keeps the keys that work it. After a click they belong to the view again. */
const holds = (control: Element, name: string): boolean =>
  tabbed &&
  (control.matches("button, a") ? /^(enter|space)$/ : control.matches("input") ? /^(space|arrow)/ : /^$/).test(name);

const nameOf = (event: KeyboardEvent): string =>
  [
    event.metaKey || event.ctrlKey ? "mod" : "",
    event.altKey ? "alt" : "",
    event.shiftKey && event.key.length > 1 ? "shift" : "",
    event.shiftKey && event.key.length === 1 && (event.metaKey || event.ctrlKey) ? "shift" : "",
    event.key === " " ? "space" : event.key.toLowerCase(),
  ]
    .filter(Boolean)
    .join("+");

/**
 * Such as { j: next, space: play, "mod+a": all }. Keys rest while a field, a menu or a dialog has the focus.
 * A part inside a dialog passes "dialog" to have keys of its own.
 */
export function useKeys(
  keys: Readonly<Record<string, (event: KeyboardEvent) => void>>,
  active = true,
  place: "page" | "dialog" = "page",
): void {
  const keysRef = useRef(keys);
  useEffect(() => {
    keysRef.current = keys;
  });
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const name = nameOf(event);
      const busy = place === "dialog" && (event.metaKey || event.ctrlKey) ? BUSY.field : BUSY[place];
      if (event.target instanceof Element && (event.target.closest(busy) || holds(event.target, name))) return;
      const run = keysRef.current[name];
      if (!run) return;
      event.preventDefault();
      run(event);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [active, place]);
}

const SIGNS: Record<string, string> = {
  mod: MAC ? "⌘" : "Ctrl+",
  shift: MAC ? "⇧" : "Shift+",
  alt: MAC ? "⌥" : "Alt+",
  space: "空白鍵",
  enter: "↩",
  escape: "esc",
  backspace: "⌫",
  arrowleft: "←",
  arrowright: "→",
  arrowup: "↑",
  arrowdown: "↓",
};
/** "mod+shift+z" as ⇧⌘Z. */
export function keyWords(keys: string): string {
  const parts = keys.split("+");
  const order = MAC ? ["alt", "shift", "mod"] : ["mod", "shift", "alt"];
  const holds = order.filter((part) => parts.includes(part));
  const rest = parts.filter((part) => !order.includes(part));
  return [...holds, ...rest].map((part) => SIGNS[part] ?? part.toUpperCase()).join("");
}
