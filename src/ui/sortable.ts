/*
 * The owner's own order: the thing itself is dragged, without a handle or a button for it. A short press still opens it,
 * the others make room on the way, and only the drop writes the new order, once. Escape, a pointer outside the list and a
 * window that loses the focus put it back.
 */
import { type MouseEvent, type PointerEvent as Press, useEffect, useRef, useState } from "react";

const START = 6; // pixels. A shaky click is no drag.
const EDGE = 48; // the rim of the scroller that moves it along
const PACE = 18; // pixels a frame at most
/** What keeps its own press inside an item, such as its checkbox and its menu. */
const STILL = "input, textarea, [data-organize], [data-still]";

export interface Sorting {
  /** The ids in the order to show, the one in the hand where it would land. */
  ids: readonly string[];
  /** The one in the hand. Pass it to its Tile, or set data-held on its element. */
  held: string | null;
  /** For the element whose children are the items. Each child carries data-record with its id. */
  list: {
    onPointerDown: (event: Press<HTMLElement>) => void;
    onClickCapture: (event: MouseEvent) => void;
    onDragStart: (event: { preventDefault: () => void }) => void;
  };
}

/** Moves one id by a step, for the entries 往前移 and 往後移 that the keyboard reaches. */
export function movedBy(ids: readonly string[], id: string, step: number): readonly string[] {
  const from = ids.indexOf(id);
  const to = Math.min(ids.length - 1, Math.max(0, from + step));
  return from === -1 ? ids : ids.filter((other) => other !== id).toSpliced(to, 0, id);
}
/** Gives the ids on screen their new order in the whole list. What a filter hides keeps its place. */
export function placed(all: readonly string[], shown: readonly string[]): readonly string[] {
  const moving = new Set(shown);
  let next = 0;
  return all.map((id) => (moving.has(id) ? (shown[next++] ?? id) : id));
}

const scrollerOf = (from: Element): HTMLElement => {
  for (let box = from.parentElement; box; box = box.parentElement)
    if (/auto|scroll/.test(getComputedStyle(box).overflowY)) return box;
  return document.documentElement;
};
/** The places are measured before anything moves, because an item that makes room is a moving target. */
function placeAt(boxes: readonly DOMRect[], x: number, y: number): number {
  const last = boxes.at(-1);
  if (last && y >= last.top && x > last.right) return boxes.length - 1;
  let [found, least] = [-1, Infinity];
  boxes.forEach((box, index) => {
    const dx = Math.max(box.left - x, 0, x - box.right);
    const dy = Math.max(box.top - y, 0, y - box.bottom);
    const far = dx * dx + dy * dy;
    if (far < least) [found, least] = [index, far];
  });
  return found;
}
/** What follows the pointer. A copy, so the item itself keeps its state, its picture and its place in the page. */
function lift(item: HTMLElement, box: DOMRect): HTMLElement {
  const copy = item.cloneNode(true);
  if (!(copy instanceof HTMLElement)) return document.createElement("div");
  const drawn = copy.querySelectorAll("canvas");
  item.querySelectorAll("canvas").forEach((canvas, index) => {
    drawn[index]?.getContext("2d")?.drawImage(canvas, 0, 0);
  });
  for (const one of [copy, ...copy.querySelectorAll("*")])
    for (const name of ["id", "data-item", "data-record", "data-pane"]) one.removeAttribute(name);
  for (const tool of copy.querySelectorAll("[data-organize]")) tool.remove();
  copy.classList.add("in-hand");
  copy.inert = true;
  copy.ariaHidden = "true";
  copy.style.setProperty("--px", "0.5");
  copy.style.setProperty("--py", "0.5");
  Object.assign(copy.style, {
    left: `${String(box.left)}px`,
    top: `${String(box.top)}px`,
    width: `${String(box.width)}px`,
    height: `${String(box.height)}px`,
  });
  document.body.append(copy);
  return copy;
}

/**
 * `ids` is the present order, and `onDrop` gets the new one after a drop that changed something. Turn it off with
 * `enabled` while the list cannot be ordered, not while another order is chosen: a drag then starts the owner's own one.
 */
export function useSortable(ids: readonly string[], onDrop: (ids: readonly string[]) => void, enabled = true): Sorting {
  const [hand, setHand] = useState<{ id: string; ids: readonly string[] } | null>(null);
  const leaveRef = useRef<(() => void) | null>(null);
  const draggedRef = useRef(false);
  const order = ids.join(" ");
  // Another list under the hand, such as a new filter, ends the drag.
  useEffect(
    () => () => {
      leaveRef.current?.();
    },
    [order],
  );

  const onPointerDown = (event: Press<HTMLElement>) => {
    draggedRef.current = false;
    if (!enabled || !event.isPrimary || event.button !== 0) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const { target, currentTarget: list, pointerId, clientX: startX, clientY: startY } = event;
    if (!(target instanceof Element) || target.closest(STILL)) return;
    const elements = new Map(
      [...list.children].flatMap((child) =>
        child instanceof HTMLElement && child.dataset["record"] !== undefined ? [[child.dataset["record"], child]] : [],
      ),
    );
    // A very long list shows only its first items. The others stay behind them.
    const shown = ids.filter((id) => elements.has(id));
    const rest = ids.slice(shown.length);
    const from = shown.findIndex((id) => elements.get(id)?.contains(target) === true);
    const id = shown[from];
    const item = id === undefined ? undefined : elements.get(id);
    if (id === undefined || !item || shown.length < 2) return;

    const boxes = shown.map((one) => elements.get(one)?.getBoundingClientRect() ?? new DOMRect());
    const box = boxes[from] ?? new DOMRect();
    const scroller = scrollerOf(list);
    const bounds = scroller.getBoundingClientRect();
    const startTop = scroller.scrollTop;
    const controller = new AbortController();
    const { signal } = controller;
    let copy: HTMLElement | null = null;
    let [x, y, to, frame] = [startX, startY, from, 0];

    const orderAt = (index: number) => [...shown.filter((one) => one !== id).toSpliced(index, 0, id), ...rest];
    const update = () => {
      if (!copy) return;
      copy.style.translate = `${String(x - startX)}px ${String(y - startY)}px`;
      const area = list.getBoundingClientRect();
      const inside =
        x >= area.left - 8 &&
        x <= area.right + 8 &&
        y >= Math.max(area.top - 8, bounds.top) &&
        y <= Math.min(area.bottom + 8, bounds.bottom);
      const next = inside ? placeAt(boxes, x, y + scroller.scrollTop - startTop) : from;
      if (next === to) return;
      to = next;
      setHand({ id, ids: orderAt(to) });
    };
    const scroll = () => {
      frame = 0;
      const push = Math.max(0, y - bounds.bottom + EDGE) + Math.min(0, y - bounds.top - EDGE);
      if (push === 0 || x < bounds.left || x > bounds.right) return;
      const before = scroller.scrollTop;
      scroller.scrollTop += Math.max(-PACE, Math.min(PACE, push / 3));
      if (scroller.scrollTop === before) return;
      update();
      frame = requestAnimationFrame(scroll);
    };
    const stop = () => {
      leaveRef.current = null;
      controller.abort();
      cancelAnimationFrame(frame);
      list.style.removeProperty("cursor");
      if (list.hasPointerCapture(pointerId)) list.releasePointerCapture(pointerId);
    };
    /** The copy lands where the item stands from now on. */
    const land = (index: number) => {
      const flight = copy;
      const goal = boxes[index];
      if (!flight || !goal) return;
      const scrolled = scroller.scrollTop - startTop;
      const end = `${String(goal.left - box.left)}px ${String(goal.top - scrolled - box.top)}px`;
      const arrive = () => {
        flight.remove();
        setHand(null);
      };
      flight
        .animate([{ translate: flight.style.translate }, { translate: end, scale: 1, rotate: "0deg" }], {
          duration: 200,
          easing: "cubic-bezier(0.05, 0.7, 0.1, 1)",
          fill: "forwards",
        })
        .finished.then(arrive, arrive);
    };
    const cancel = () => {
      stop();
      if (copy) setHand({ id, ids });
      land(from);
    };
    leaveRef.current = cancel;

    window.addEventListener(
      "pointermove",
      (move) => {
        if (move.pointerId !== pointerId) return;
        [x, y] = [move.clientX, move.clientY];
        if (!copy) {
          if (Math.hypot(x - startX, y - startY) < START) return;
          draggedRef.current = true;
          // The list keeps the pointer, even when the item moves to another place in the page.
          list.setPointerCapture(pointerId);
          list.style.cursor = "grabbing";
          window.getSelection()?.removeAllRanges();
          copy = lift(item.firstElementChild instanceof HTMLElement ? item.firstElementChild : item, box);
          setHand({ id, ids });
        }
        update();
        if (frame === 0) frame = requestAnimationFrame(scroll);
      },
      { signal },
    );
    window.addEventListener(
      "pointerup",
      (up) => {
        if (up.pointerId !== pointerId) return;
        stop();
        if (!copy) return;
        land(to);
        if (to !== from) onDrop(orderAt(to));
      },
      { signal },
    );
    window.addEventListener(
      "keydown",
      (key) => {
        if (key.key !== "Escape" || !copy) return;
        // This Escape belongs to the drag, not to the selection or the page.
        key.preventDefault();
        key.stopPropagation();
        cancel();
      },
      { signal, capture: true },
    );
    for (const name of ["blur", "resize", "pointercancel"] as const) window.addEventListener(name, cancel, { signal });
    list.addEventListener("lostpointercapture", cancel, { signal });
  };

  return {
    ids: hand?.ids ?? ids,
    held: hand?.id ?? null,
    list: {
      onPointerDown,
      onClickCapture: (event) => {
        if (!draggedRef.current || event.detail === 0) return;
        event.preventDefault();
        event.stopPropagation();
      },
      // A link or a picture would start the browser's own drag.
      onDragStart: (event) => {
        event.preventDefault();
      },
    },
  };
}
