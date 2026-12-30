/*
 * A dense table for very many rows: only what is on screen exists. A click picks, Shift extends, ⌘ adds, a drag sweeps,
 * ⌘A takes all, Escape clears, a double click or Enter opens. The head sorts, and its edges change the widths. With a
 * `scope` the rows are records: E puts them away, and the one button of a row comes with the pointer or the keyboard.
 */
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Ellipsis, X } from "lucide-react";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
  type SyntheticEvent,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button, Checkbox, Tip } from "../ui/controls";
import { cn } from "../ui/look";
import { MenuLine, PointerMenu } from "../ui/menus";
import { type Entry, organize, useCollection } from "../ui/organize";
import { ItemMenu } from "../ui/organizer";
import { useRemembered } from "../ui/remember";
import { num } from "./format";
import { clamp } from "./frame";

export interface GridColumn<T extends object> {
  id: string;
  label: string;
  /** In pixels. The owner can change it, and the grid remembers. */
  width: number;
  /** Its share of the room that is left. At least one column needs it. */
  grow?: number;
  align?: "right";
  cell: (row: T) => ReactNode;
  /** What it sorts by. Without it the head does nothing. */
  sort?: (row: T) => number | string;
  /** The first click puts the largest on top. */
  down?: boolean;
  /** More words than fit into the head. */
  tip?: string;
  /** Classes of its cells, such as "machine text-fg-secondary". */
  className?: string;
}
export interface GridHandle {
  reveal: (id: string) => void;
}
export interface GridOrder {
  id: string;
  down: boolean;
}
interface GridProps<T extends object> {
  ref?: Ref<GridHandle>;
  /** Names the remembered widths and order, such as "logs.sources". */
  name: string;
  label: string;
  rows: readonly T[];
  id: (row: T) => string;
  columns: readonly GridColumn<T>[];
  /** Makes the rows records that can be put away. A timeline or a second list of the same records takes the same one. */
  scope?: string;
  /** The name of a row for the undo, the shelf and the screen reader. */
  itemLabel?: (row: T) => string;
  /** Shows what was put away instead, for a tab of its own. */
  archived?: boolean;
  /** The first order. The heads change it. */
  sort?: GridOrder;
  /** For tens of thousands of rows: they come in this order already, and a head asks for another one. */
  order?: GridOrder;
  onOrder?: (order: GridOrder) => void;
  height?: 24 | 26 | 28 | 32 | 36 | 44 | 64;
  picked?: ReadonlySet<string>;
  onPick?: (picked: ReadonlySet<string>) => void;
  /** Only one row at a time. */
  single?: boolean;
  /** A column of boxes in front. */
  check?: boolean;
  /** `list` holds all rows in their present order, to page through them. */
  onOpen?: (row: T, list: readonly T[]) => void;
  onHover?: (row: T | null) => void;
  /** The menu of a row and of a right click, for all picked rows: MenuItem and MenuLine. */
  menu?: (chosen: readonly T[], row: T) => ReactNode;
  /** What can be done with the picked rows, in the foot. Buttons of size 2xs. */
  actions?: (chosen: readonly T[]) => ReactNode;
  /** What a row is counted in, such as 筆 or 台. */
  unit?: string;
  /** Quiet words in the foot while nothing is picked. */
  hint?: ReactNode;
  foot?: boolean;
  empty?: string;
  /** New rows arrive on top. While the owner reads further down, the rows stay where they are. */
  newestFirst?: boolean;
  /** Lights a row up once for each new key, such as a price that changed. */
  flash?: (row: T) => { key: string | number; color: string } | undefined;
  /** Classes of a row, such as "text-fg-tertiary" for one that is switched off. */
  rowClass?: (row: T) => string | undefined;
  className?: string;
}

const NONE: ReadonlySet<string> = new Set();
const EVERY = () => true;
const HEAD = 28;
const TOOLS = 28; // the room at the right end that the button of a row needs
const SPARE = 6; // rows beyond each edge, so a fast wheel shows no gap
const OWN = "button, a, input, select, label, [role=switch], [role=slider]";
const TYPING = "input:not([type=checkbox]), textarea, select, [contenteditable]";
/** False in a menu of the grid: it hangs elsewhere in the page, and yet React hands its events on to the grid. */
const inside = ({ target, currentTarget }: SyntheticEvent<HTMLElement>): boolean =>
  target instanceof Node && currentTarget.contains(target);

interface FollowHandle {
  /** To the row under the pointer, by its place, or to the one the keyboard is on, by its id. */
  follow: (to: number | string | null) => void;
}
interface FollowerProps<T extends object> {
  ref: Ref<FollowHandle>;
  rows: readonly T[];
  id: (row: T) => string;
  name: (row: T) => string;
  /** The row whose menu is open. */
  held: string | null;
  onMenu: ((row: T, button: DOMRect) => void) | undefined;
}
/** The light behind one row, and its one button. It moves without drawing the rows again. */
function Follower<T extends object>({ ref, rows, id, name, held, onMenu }: FollowerProps<T>) {
  const [to, setTo] = useState<number | string | null>(null);
  useImperativeHandle(ref, () => ({ follow: setTo }), []);
  const wanted = held ?? to;
  const at = typeof wanted === "string" ? rows.findIndex((one) => id(one) === wanted) : (wanted ?? -1);
  const row = rows[at];
  if (!row) return null;
  return (
    <div
      data-at={at}
      style={{ transform: `translateY(calc(var(--row) * ${String(at)}))` }}
      className="pointer-events-none absolute inset-x-0 top-0 z-1 flex h-(--row) items-center bg-white/5"
    >
      {onMenu && (
        <Button
          size="icon-2xs"
          variant="quiet"
          icon={Ellipsis}
          aria-label={`更多操作 ${name(row)}`}
          onClick={(event) => {
            onMenu(row, event.currentTarget.getBoundingClientRect());
          }}
          className="pointer-events-auto sticky right-[3px] ml-auto bg-overlay/95"
        />
      )}
    </div>
  );
}

export function Grid<T extends object>(props: GridProps<T>) {
  const { ref, name, label, rows, id, columns, height: row = 28, single = false, check = false, unit = "筆" } = props;
  const { onOpen, onHover, menu, actions, hint, foot = true, empty = "目前沒有資料", newestFirst = false } = props;
  const { scope, itemLabel, archived = false } = props;
  const collection = useCollection(scope ?? "");
  const kept = scope === undefined ? EVERY : archived ? collection.archived : collection.visible;
  const nameOf = (one: T) => itemLabel?.(one) ?? `${label} · ${id(one)}`;
  const entry = (one: T): Entry => ({ scope: scope ?? "", id: id(one), label: nameOf(one) });
  const tools = scope !== undefined || menu !== undefined;
  const [ownOrder, setOwnOrder] = useRemembered(`${name}.sort`, props.sort ?? { id: "", down: false });
  const { order = ownOrder, onOrder: setOrder = setOwnOrder } = props;
  const arranged = props.order !== undefined;
  const [widths, setWidths] = useRemembered<Record<string, number>>(`${name}.widths`, {});
  const [own, setOwn] = useState(NONE);
  const [view, setView] = useState({ first: 0, count: 40 });
  const [asked, setAsked] = useState<{ x: number; y: number; row: T } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const followRef = useRef<FollowHandle>(null);
  const anchorRef = useRef<string | null>(null);
  const focusRef = useRef<string | null>(null);
  // Where the current row was. The one that takes its place is next after it was put away.
  const placeRef = useRef(0);

  const pick = (ids: readonly string[]) => {
    const next = new Set(ids);
    setOwn(next);
    props.onPick?.(next);
  };
  const sorted = useMemo(() => {
    const by = arranged ? undefined : columns.find((column) => column.id === order.id)?.sort;
    const list = kept === EVERY ? rows : rows.filter((one) => kept(id(one)));
    if (!by) return list;
    const sign = order.down ? -1 : 1;
    return list
      .map((one) => ({ one, key: by(one) }))
      .sort((a, b) => (a.key < b.key ? -sign : a.key > b.key ? sign : 0))
      .map(({ one }) => one);
  }, [rows, columns, order, arranged, id, kept]);
  const wanted = props.picked ?? own;
  const chosen = wanted.size > 0 ? sorted.filter((one) => wanted.has(id(one))) : [];
  const picked = new Set(chosen.map(id));
  // What a view shows by itself is no choice of the owner, so it offers nothing in the foot.
  const byHand = chosen.some((one) => own.has(id(one)));
  const placeOf = (key: string | null) => sorted.findIndex((one) => id(one) === key);
  const current = (key: string, at: number) => {
    focusRef.current = key;
    placeRef.current = at;
  };

  const show = (at: number) => {
    const box = scrollRef.current;
    if (!box || at < 0) return;
    const y = at * row;
    if (y < box.scrollTop) box.scrollTop = y;
    else if (y + row + HEAD > box.scrollTop + box.clientHeight) box.scrollTop = y + row + HEAD - box.clientHeight;
  };
  useImperativeHandle(ref, () => ({
    reveal: (key) => {
      show(placeOf(key));
    },
  }));
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const measure = () => {
      const first = Math.floor(box.scrollTop / row);
      const count = Math.ceil(box.clientHeight / row);
      setView((now) => (now.first === first && now.count === count ? now : { first, count }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    box.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      box.removeEventListener("scroll", measure);
    };
  }, [row]);
  const topId = sorted[0] === undefined ? null : id(sorted[0]);
  const lastTopRef = useRef(topId);
  useLayoutEffect(() => {
    const box = scrollRef.current;
    const before = lastTopRef.current;
    lastTopRef.current = topId;
    if (!newestFirst || !box || before === topId || box.scrollTop <= 4) return;
    const moved = sorted.findIndex((one) => id(one) === before);
    if (moved > 0) box.scrollTop += moved * row;
  }, [topId, newestFirst, sorted, id, row]);

  const between = (from: string | null, to: string) => {
    const ids = sorted.map(id);
    const end = ids.indexOf(to);
    const start = from === null ? end : ids.indexOf(from);
    return ids.slice(Math.min(start === -1 ? end : start, end), Math.max(start, end) + 1);
  };
  const rowOf = (target: EventTarget | null): T | undefined => {
    const element = target instanceof Element ? target.closest<HTMLElement>("[data-at]") : null;
    return element ? sorted[Number(element.dataset["at"])] : undefined;
  };
  /** Without the pointer the button stays with the row the keyboard is on. */
  const rest = () => {
    const here = rootRef.current?.contains(document.activeElement) === true;
    followRef.current?.follow(here ? focusRef.current : null);
  };
  const ask = (one: T, x: number, y: number) => {
    if (!picked.has(id(one))) pick([id(one)]);
    setAsked({ x, y, row: one });
  };
  /** Puts the chosen rows away or back. After a single one the next is chosen, so a pile can be worked through. */
  const put = () => {
    const [one] = chosen;
    if (!one || scope === undefined) return;
    const at = sorted.indexOf(one);
    const next = chosen.length === 1 ? (sorted[at + 1] ?? sorted[at - 1]) : undefined;
    organize(chosen.map(entry), archived ? "restore" : "archive");
    if (next) current(id(next), at);
    pick(next ? [id(next)] : []);
    if (next) followRef.current?.follow(id(next));
  };
  const press = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !(event.target instanceof Element) || !inside(event)) return;
    const box = event.target.closest("[data-check]") !== null;
    if (!box && event.target.closest(OWN)) return;
    const one = rowOf(event.target);
    if (!one) {
      if (event.target.closest("[role=columnheader]") === null) pick([]);
      return;
    }
    const key = id(one);
    current(key, sorted.indexOf(one));
    if (!single && event.shiftKey) {
      pick(between(anchorRef.current, key));
      return;
    }
    anchorRef.current = key;
    if (!single && (box || event.metaKey || event.ctrlKey)) {
      pick(picked.has(key) ? [...picked].filter((other) => other !== key) : [...picked, key]);
      return;
    }
    pick([key]);
    if (single) return;
    // A drag sweeps over the rows.
    const scroller = scrollRef.current;
    let last = key;
    const move = (next: globalThis.PointerEvent) => {
      if (!scroller) return;
      const y = next.clientY - scroller.getBoundingClientRect().top - HEAD + scroller.scrollTop;
      const at = clamp(Math.floor(y / row), 0, sorted.length - 1);
      const over = sorted[at];
      if (over === undefined || id(over) === last) return;
      last = id(over);
      current(last, at);
      pick(between(key, last));
      show(at);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener(
      "pointerup",
      () => {
        window.removeEventListener("pointermove", move);
      },
      { once: true },
    );
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!inside(event) || event.defaultPrevented || event.nativeEvent.isComposing) return;
    if (event.target instanceof Element && event.target.closest(TYPING)) return;
    const focused = rowOf(event.target);
    const at = focused ? sorted.indexOf(focused) : placeOf(focusRef.current);
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 12, PageUp: -12, Home: -1e9, End: 1e9 }[event.key];
    const here = sorted[at];
    const plain = !event.metaKey && !event.altKey && !event.ctrlKey;
    if (event.key === "a" && (event.metaKey || event.ctrlKey) && !single) pick(sorted.map(id));
    else if (event.key === "Escape" && picked.size > 0) pick([]);
    else if (event.key.toLowerCase() === "e" && plain && scope !== undefined && chosen.length > 0) {
      if (!event.repeat) put();
    } else if (event.key === "Enter" && here && onOpen && event.target === event.currentTarget) onOpen(here, sorted);
    else if (step !== undefined && !event.metaKey && !event.altKey && sorted.length > 0) {
      // When the current row is gone, the one that took its place is the next.
      const from = at === -1 ? placeRef.current - (step > 0 ? 1 : 0) : at;
      const to = clamp(from + step, 0, sorted.length - 1);
      const next = sorted[to];
      if (next === undefined) return;
      const key = id(next);
      current(key, to);
      event.currentTarget.focus({ preventScroll: true });
      followRef.current?.follow(key);
      if (event.shiftKey && !single) pick(between(anchorRef.current ?? key, key));
      else {
        anchorRef.current = key;
        pick([key]);
      }
      show(to);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const tracks = columns.map(({ id: key, width, grow }) => {
    const saved = widths[key];
    if (saved !== undefined) return `${String(saved)}px`;
    return grow === undefined ? `${String(width)}px` : `minmax(${String(width)}px, ${String(grow)}fr)`;
  });
  const spare = (check ? 30 : 0) + (tools ? TOOLS : 0);
  const least = columns.reduce((sum, column) => sum + (widths[column.id] ?? column.width), spare);
  const first = Math.max(0, view.first - SPARE);
  const shown = sorted.slice(first, view.first + view.count + SPARE);
  return (
    <div
      ref={rootRef}
      role="grid"
      tabIndex={0}
      aria-label={label}
      aria-rowcount={sorted.length}
      aria-multiselectable={!single}
      style={{
        "--cols": `${check ? "30px " : ""}${tracks.join(" ")}${tools ? ` ${String(TOOLS)}px` : ""}`,
        "--row": `${String(row)}px`,
      }}
      onPointerDown={press}
      onPointerOver={(event) => {
        if (!inside(event)) return;
        const one = rowOf(event.target);
        onHover?.(one ?? null);
        if (one) followRef.current?.follow(sorted.indexOf(one));
        else rest();
      }}
      onPointerLeave={() => {
        onHover?.(null);
        rest();
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget) && !event.currentTarget.matches(":hover"))
          followRef.current?.follow(null);
      }}
      onDoubleClick={(event) => {
        const one = event.target instanceof Element && event.target.closest(OWN) ? undefined : rowOf(event.target);
        if (one) onOpen?.(one, sorted);
      }}
      onContextMenu={(event) => {
        const one = inside(event) ? rowOf(event.target) : undefined;
        event.preventDefault();
        if (one && tools) ask(one, event.clientX, event.clientY);
      }}
      onKeyDown={onKeyDown}
      className={cn(
        "relative flex size-full min-h-0 min-w-0 flex-col text-data outline-none select-none focus-visible:outline-2 focus-visible:-outline-offset-2",
        props.className,
      )}
    >
      {/* The last row in view is never cut in half. */}
      <div
        ref={scrollRef}
        style={{
          maxHeight: `calc(round(down, 100% - ${String(HEAD + (foot ? 32 : 0))}px, ${String(row)}px) + ${String(HEAD)}px)`,
        }}
        className="relative min-h-0 flex-1 overflow-auto [overflow-anchor:none]"
      >
        <div style={{ minWidth: least }} className="min-h-full">
          <div
            role="row"
            className="sticky top-0 z-2 grid h-7 grid-cols-(--cols) overflow-x-clip border-b border-line bg-[rgb(14_21_40)] text-caption text-fg-secondary"
          >
            {check && (
              <div role="columnheader" className="grid place-items-center">
                <Checkbox
                  aria-label="全選"
                  checked={chosen.length === 0 ? false : chosen.length === sorted.length ? true : "indeterminate"}
                  onChange={() => {
                    pick(chosen.length === sorted.length ? [] : sorted.map(id));
                  }}
                />
              </div>
            )}
            {columns.map((column) => (
              <Heading
                key={column.id}
                column={column}
                order={order.id === column.id ? (order.down ? "down" : "up") : null}
                onSort={() => {
                  const starts = column.down ?? false;
                  if (order.id !== column.id) setOrder({ id: column.id, down: starts });
                  else if (order.down === starts) setOrder({ id: column.id, down: !starts });
                  else setOrder({ id: "", down: false });
                }}
                onWidth={(width) => {
                  setWidths({ ...widths, [column.id]: Math.max(36, Math.round(width)) });
                }}
                onReset={() => {
                  setWidths(Object.fromEntries(Object.entries(widths).filter(([key]) => key !== column.id)));
                }}
              />
            ))}
          </div>
          <div style={{ height: sorted.length * row }} className="relative">
            {shown.map((one, index) => {
              const key = id(one);
              const at = first + index;
              const on = picked.has(key);
              const lit = props.flash?.(one);
              return (
                <div
                  key={key}
                  role="row"
                  data-at={at}
                  aria-rowindex={at + 1}
                  aria-selected={on}
                  style={{ transform: `translateY(${String(at * row)}px)` }}
                  className={cn(
                    "absolute inset-x-0 grid h-(--row) grid-cols-(--cols) items-center whitespace-nowrap transition-none",
                    at % 2 === 1 && "bg-white/2",
                    on && "row-on",
                    props.rowClass?.(one),
                  )}
                >
                  {lit && (
                    <i
                      key={lit.key}
                      aria-hidden
                      className="row-flash pointer-events-none absolute inset-0"
                      style={{ "--flash": lit.color }}
                    />
                  )}
                  {check && (
                    <div role="gridcell" data-check="" className="grid h-full place-items-center">
                      <Checkbox tabIndex={-1} aria-label="選取" checked={on} readOnly className="pointer-events-none" />
                    </div>
                  )}
                  {columns.map((column) => (
                    <div
                      key={column.id}
                      role="gridcell"
                      className={cn(
                        "min-w-0 truncate px-2",
                        column.align === "right" && "text-right tabular-nums",
                        column.className,
                      )}
                    >
                      {column.cell(one)}
                    </div>
                  ))}
                </div>
              );
            })}
            <Follower
              ref={followRef}
              rows={sorted}
              id={id}
              name={nameOf}
              held={asked && id(asked.row)}
              onMenu={
                tools
                  ? (one, { left, bottom }) => {
                      ask(one, left, bottom + 2);
                    }
                  : undefined
              }
            />
          </div>
        </div>
        {sorted.length === 0 && (
          <div className="absolute inset-x-0 top-7 bottom-0 grid place-content-center text-fg-secondary">{empty}</div>
        )}
      </div>
      {foot && (
        <div className="mt-auto flex h-8 shrink-0 items-center gap-2 border-t border-line-subtle px-2.5 text-caption whitespace-nowrap text-fg-secondary">
          {chosen.length > 0 ? (
            <>
              <b className="font-semibold text-fg tabular-nums">
                已選 {num(chosen.length)} {unit}
              </b>
              {scope !== undefined && byHand && (
                <Button size="2xs" icon={archived ? ArchiveRestore : Archive} onClick={put} aria-keyshortcuts="E">
                  {archived ? "還原" : "封存"}
                </Button>
              )}
              <Button
                size="icon-2xs"
                variant="quiet"
                icon={X}
                aria-label="取消選取"
                onClick={() => {
                  pick([]);
                }}
              />
              <div className="ml-auto flex items-center gap-1.5">{actions?.(chosen)}</div>
            </>
          ) : (
            <>
              <span className="tabular-nums">
                共 {num(sorted.length)} {unit}
              </span>
              <span className="min-w-0 truncate text-fg-tertiary">{hint}</span>
            </>
          )}
        </div>
      )}
      <PointerMenu
        at={asked}
        onClose={() => {
          setAsked(null);
          // The keyboard goes on where it was.
          rootRef.current?.focus({ preventScroll: true });
        }}
      >
        {asked && (
          <>
            {menu?.(chosen, asked.row)}
            {menu && scope !== undefined && <MenuLine />}
            {scope !== undefined && (
              <ItemMenu entries={(picked.has(id(asked.row)) ? chosen : [asked.row]).map(entry)} />
            )}
          </>
        )}
      </PointerMenu>
    </div>
  );
}

interface HeadingProps<T extends object> {
  column: GridColumn<T>;
  order: "up" | "down" | null;
  onSort: () => void;
  onWidth: (width: number) => void;
  onReset: () => void;
}

function Heading<T extends object>({ column, order, onSort, onWidth, onReset }: HeadingProps<T>) {
  const start = (event: PointerEvent<HTMLElement>) => {
    const grip = event.currentTarget;
    const cell = grip.parentElement;
    if (event.button !== 0 || !cell) return;
    event.stopPropagation();
    const by = cell.getBoundingClientRect().width - event.clientX;
    grip.setPointerCapture(event.pointerId);
    const move = (next: globalThis.PointerEvent) => {
      onWidth(next.clientX + by);
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener(
      "lostpointercapture",
      () => {
        grip.removeEventListener("pointermove", move);
      },
      { once: true },
    );
  };
  const words = (
    <button
      type="button"
      tabIndex={-1}
      disabled={column.sort === undefined}
      onClick={onSort}
      className={cn(
        "flex size-full min-w-0 items-center gap-1 px-2 font-medium enabled:hover:bg-white/5 enabled:hover:text-fg",
        column.align === "right" && "justify-end",
        order !== null && "text-fg",
      )}
    >
      <span className="truncate">{column.label}</span>
      {order === "up" && <ArrowUp aria-hidden className="size-3 shrink-0 text-brand-cyan" />}
      {order === "down" && <ArrowDown aria-hidden className="size-3 shrink-0 text-brand-cyan" />}
    </button>
  );
  return (
    <div
      role="columnheader"
      aria-sort={order === null ? "none" : order === "up" ? "ascending" : "descending"}
      className="relative min-w-0 after:absolute after:inset-y-2 after:right-0 after:w-px after:bg-line last:[&>i]:right-0"
    >
      {column.tip === undefined ? words : <Tip label={column.tip}>{words}</Tip>}
      <i
        aria-hidden
        onPointerDown={start}
        onDoubleClick={onReset}
        className="absolute inset-y-0 -right-1 z-1 w-2 cursor-col-resize hover:bg-brand-blue/40"
      />
    </div>
  );
}
