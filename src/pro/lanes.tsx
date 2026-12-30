/*
 * Rows of blocks over time: a schedule, the steps of a run, cameras, clips. Drag pans, the wheel zooms, a click picks,
 * a double click opens. With onMove blocks can be dragged and stretched, with onSeek the ruler moves the play head.
 */
import { Archive, ChevronRight, Ellipsis, X } from "lucide-react";
import { type ReactNode, type Ref, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Button } from "../ui/controls";
import { cn } from "../ui/look";
import { MenuLine, PointerMenu } from "../ui/menus";
import { type Entry, organize, useCollection } from "../ui/organize";
import { ItemMenu, ItemTools } from "../ui/organizer";
import { useRemembered } from "../ui/remember";
import { clamp } from "./frame";
import { type LaneItem, type LaneMark, type LaneRow, LanesEngine, type LanesOptions, placeRows } from "./lanes-engine";
import type { Window } from "./window";

export interface LanesHandle {
  /** Scrolls and moves the window until the block is on screen. */
  reveal: (id: string) => void;
  /** Only scrolls to its row, for a page that follows the newest block. */
  scrollTo: (id: string) => void;
}
interface LanesProps {
  ref?: Ref<LanesHandle>;
  /** What it shows, in words. */
  label: string;
  /** Makes the blocks records that can be put away. The table of the same records takes the same one. */
  scope?: string;
  /** Makes the rows records too, such as people or automations. Machines and tracks fold under a heading instead. */
  rowScope?: string;
  view: Window;
  rows: readonly LaneRow[];
  items: readonly LaneItem[];
  marks?: readonly LaneMark[];
  /** The width of the names, 0 for none. */
  head?: number;
  /** Beside the ruler, above the names. */
  corner?: ReactNode;
  /** The height of the ruler, 0 for none, and of a row. */
  ruler?: number;
  row?: number;
  /** The room between a block and the edges of its row. */
  pad?: number;
  links?: LanesOptions["links"];
  picked?: ReadonlySet<string>;
  onPick?: (picked: ReadonlySet<string>) => void;
  onOpen?: (item: LaneItem) => void;
  onHover?: (item: LaneItem | null) => void;
  onSeek?: LanesOptions["onSeek"];
  onScrub?: LanesOptions["onScrub"];
  /** False leaves the arrow keys to the view around it. */
  walks?: boolean;
  onMove?: LanesOptions["onMove"];
  /** Where a dragged block catches. The ends of all others unless given. */
  snaps?: LanesOptions["snaps"];
  /** Read on every frame. */
  playhead?: () => number;
  draw?: LanesOptions["draw"];
  /** The facts beside the pointer, such as <Facts …/>. */
  card?: (item: LaneItem) => ReactNode;
  /** The menu of a block and of a right click on it: MenuItem and MenuLine. */
  menu?: (item: LaneItem) => ReactNode;
  /** The same for a row, on its head and beside its blocks. */
  rowMenu?: (row: LaneRow) => ReactNode;
  /** Replaces the usual head of a row. A head with controls of its own also places the ItemTools of the row. */
  renderHead?: (row: LaneRow) => ReactNode;
  className?: string;
}

const NONE: ReadonlySet<string> = new Set();
const NO_MARKS: readonly LaneMark[] = [];
/** A block needs this much room for its button. The others have the right click, the key and the corner. */
const ROOM = { width: 60, height: 24 };

const recordOf = (one: LaneItem): string => one.record ?? one.id;

type Asked = { x: number; y: number } & ({ item: LaneItem } | { row: LaneRow });

export function Lanes(props: LanesProps) {
  const { ref, label, view, rows, marks = NO_MARKS, head = 148, corner, ruler = 24, row = 32 } = props;
  const { scope, rowScope, card, menu, rowMenu, renderHead, className } = props;
  const blocks = useCollection(scope ?? "");
  const lanes = useCollection(rowScope ?? "");
  const isRecord = (one: LaneItem) => scope !== undefined && one.plain !== true;
  const isLane = (one: LaneRow) => rowScope !== undefined && one.group !== true && one.plain !== true;
  const nameOf = (one: LaneItem) => one.label ?? one.note ?? one.short ?? `${label} · ${one.id}`;
  /** One entry for each record, however many of its blocks are chosen. */
  const entries = (list: readonly LaneItem[]): readonly Entry[] => [
    ...new Map(
      list.map((one) => [recordOf(one), { scope: scope ?? "", id: recordOf(one), label: nameOf(one) }]),
    ).values(),
  ];
  const rowEntry = (one: LaneRow): Entry => ({ scope: rowScope ?? "", id: one.id, label: one.label });
  const optionId = useId();
  const hostRef = useRef<HTMLDivElement>(null);
  const headsRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const toolRef = useRef<HTMLButtonElement>(null);
  const engineRef = useRef<LanesEngine>(null);
  const [own, setOwn] = useState(NONE);
  const [shut, setShut] = useRemembered<Record<string, boolean>>(`lanes.${scope ?? label}`, {});
  const [hot, setHot] = useState<LaneItem | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  // A view may follow a single block while several are chosen here.
  const outside = props.picked;
  const local =
    own.size > 0 && (!props.onPick || outside?.size === 0 || (outside?.size === 1 && own.has([...outside][0] ?? "")));
  const wanted = local ? own : (outside ?? own);
  const pick = (ids: readonly string[]) => {
    const next = new Set(ids);
    setOwn(next);
    props.onPick?.(next);
  };
  // The same rows keep the same places, so the engine sorts only after a change.
  const placed = useMemo(() => {
    const kept = rowScope === undefined ? rows : rows.filter((one) => one.plain === true || lanes.visible(one.id));
    return placeRows(kept, new Set(kept.filter(({ id }) => shut[id] === true).map(({ id }) => id)), row);
  }, [rows, rowScope, lanes, shut, row]);
  const items = useMemo(() => {
    if (scope === undefined) return props.items;
    const shown = new Set(placed.map((slot) => slot.row.id));
    return props.items.filter((one) => shown.has(one.row) && blocks.visible(recordOf(one)));
  }, [props.items, scope, blocks, placed]);
  const chosen = items.filter((one) => wanted.has(one.id));
  const picked = new Set(chosen.map(({ id }) => id));
  const last = chosen.find(({ id }) => id === [...wanted].at(-1)) ?? chosen.at(-1);
  const records = chosen.filter(isRecord);
  const ask = (one: LaneItem, x: number, y: number) => {
    if (!picked.has(one.id)) pick([one.id]);
    setAsked({ x, y, item: one });
  };
  const askRow = (one: LaneRow, x: number, y: number) => {
    if (rowMenu || isLane(one)) setAsked({ x, y, row: one });
  };
  const put = () => {
    organize(entries(records), "archive");
    pick([]);
    setHot(null);
    props.onHover?.(null);
  };
  const tooled = asked && "item" in asked ? asked.item : hot && (menu || isRecord(hot)) ? hot : null;

  useImperativeHandle(
    ref,
    () => ({
      reveal: (id) => engineRef.current?.reveal(id),
      scrollTo: (id) => engineRef.current?.scrollToBlock(id),
    }),
    [],
  );
  useEffect(() => {
    if (!hostRef.current) return;
    const engine = new LanesEngine(hostRef.current);
    engineRef.current = engine;
    return () => {
      engineRef.current = null;
      engine.close();
    };
  }, []);
  useEffect(() => {
    engineRef.current?.set({
      view,
      rows: placed,
      items,
      marks,
      picked,
      ruler,
      pad: props.pad ?? 3,
      links: props.links ?? "none",
      playhead: props.playhead,
      draw: props.draw,
      snaps: props.snaps,
      onHover: (item, x, y) => {
        if (item !== hot) {
          setHot(item);
          props.onHover?.(item);
        }
        const [box, host] = [cardRef.current, hostRef.current];
        if (!box || !host) return;
        const left = x + 16 + box.offsetWidth > host.clientWidth ? x - box.offsetWidth - 12 : x + 14;
        const top = clamp(y + 16, 4, Math.max(4, host.clientHeight - box.offsetHeight - 6));
        box.style.transform = `translate(${left.toFixed(0)}px, ${top.toFixed(0)}px)`;
      },
      onScroll: (y) => {
        if (headsRef.current) headsRef.current.style.transform = `translateY(${String(-y)}px)`;
      },
      onDraw: () => {
        const tool = toolRef.current;
        const at = tool && tooled ? engineRef.current?.boxOf(tooled.id) : null;
        if (!tool) return;
        tool.hidden = !at || at.width < ROOM.width || at.height < ROOM.height;
        if (!at) return;
        const y = at.y + Math.min(4, (at.height - 22) / 2);
        tool.style.transform = `translate(${(at.x + at.width - 30).toFixed(0)}px, ${y.toFixed(0)}px)`;
      },
      onPick: pick,
      onOpen: props.onOpen,
      onSeek: props.onSeek,
      onScrub: props.onScrub,
      onMove: props.onMove,
    });
  });
  // What a view shows by itself is no choice of the owner, so the corner keeps its words.
  const byHand = records.some(({ id }) => own.has(id));
  return (
    <div className={cn("relative flex h-full min-h-0 min-w-0", className)}>
      {head > 0 && (
        <div
          style={{ width: head }}
          onWheel={(event) => {
            engineRef.current?.scrollBy(event.deltaY);
          }}
          className="relative z-2 flex shrink-0 flex-col overflow-clip border-r border-line-subtle"
        >
          {ruler > 0 && (
            <div
              style={{ height: ruler }}
              className="flex shrink-0 items-center border-b border-line-subtle px-2.5 text-caption text-fg-secondary"
            >
              {byHand ? (
                <div className="flex min-w-0 flex-1 items-center gap-0.5">
                  <span className="min-w-0 flex-1 truncate" title={records.map(nameOf).join("\n")}>
                    已選 {records.length} 段
                  </span>
                  <Button size="icon-2xs" variant="quiet" icon={Archive} aria-label="封存 (E)" onClick={put} />
                  <Button
                    size="icon-2xs"
                    variant="quiet"
                    icon={X}
                    aria-label="取消選取"
                    onClick={() => {
                      pick([]);
                    }}
                  />
                </div>
              ) : (
                corner
              )}
            </div>
          )}
          <div className="relative min-h-0 flex-1 overflow-clip">
            <div ref={headsRef}>
              {placed.map(({ row: one, y, height }) => (
                <div
                  key={one.id}
                  role="presentation"
                  data-entry=""
                  style={{ top: y, height }}
                  className="absolute inset-x-0 border-b border-line-subtle"
                  onFocusCapture={() => {
                    engineRef.current?.scrollToRow(one.id);
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    askRow(one, event.clientX, event.clientY);
                  }}
                >
                  {one.group === true ? (
                    <button
                      type="button"
                      aria-expanded={shut[one.id] !== true}
                      onClick={() => {
                        setShut({ ...shut, [one.id]: shut[one.id] !== true });
                      }}
                      className="group/head flex size-full items-center gap-1 bg-white/3 px-1.5 text-caption font-semibold whitespace-nowrap text-fg-secondary hover:text-fg focus-visible:-outline-offset-2"
                    >
                      <ChevronRight
                        aria-hidden
                        className="size-3 shrink-0 transition-[rotate] duration-(--duration-base) group-aria-expanded/head:rotate-90"
                      />
                      <span className="truncate">{one.label}</span>
                      <span className="ml-auto pl-1.5 font-normal tabular-nums">{one.note}</span>
                    </button>
                  ) : (
                    (renderHead?.(one) ?? (
                      <>
                        <LaneHead row={one} />
                        {isLane(one) && (
                          <ItemTools {...rowEntry(one)} picks={false}>
                            {rowMenu?.(one)}
                          </ItemTools>
                        )}
                      </>
                    ))
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      <div
        ref={hostRef}
        role="listbox"
        tabIndex={0}
        aria-label={label}
        aria-activedescendant={last ? optionId : undefined}
        aria-multiselectable
        onKeyDown={(event) => {
          const { target, currentTarget, key, metaKey, altKey, ctrlKey } = event;
          if (event.defaultPrevented || event.nativeEvent.isComposing || target !== currentTarget) return;
          if (metaKey || altKey || ctrlKey || (props.walks === false && key.startsWith("Arrow"))) return;
          if (key.toLowerCase() === "e" && records.length > 0) {
            if (!event.repeat) put();
          } else if (engineRef.current?.key(key) !== true) return;
          event.preventDefault();
          event.stopPropagation();
        }}
        onContextMenu={(event) => {
          if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
          event.preventDefault();
          const engine = engineRef.current;
          const item = engine?.itemAt(event);
          const lane = item ? undefined : engine?.rowAt(event);
          if (item && (menu || isRecord(item))) ask(item, event.clientX, event.clientY);
          else if (lane) askRow(lane, event.clientX, event.clientY);
        }}
        className="relative min-w-0 flex-1 touch-none overflow-clip outline-none focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        {last && (
          <span id={optionId} role="option" aria-selected className="sr-only">
            {last.label} {last.note}
          </span>
        )}
        {tooled && (
          <Button
            ref={toolRef}
            hidden
            size="icon-2xs"
            icon={Ellipsis}
            aria-label={`更多操作 ${nameOf(tooled)}`}
            onClick={(event) => {
              const { left, bottom } = event.currentTarget.getBoundingClientRect();
              ask(tooled, left, bottom + 2);
            }}
            className="absolute top-0 left-0 z-5 border-transparent bg-overlay/95"
          />
        )}
        {card && (
          <div
            ref={cardRef}
            hidden={hot === null || asked !== null}
            className="pointer-events-none absolute top-0 left-0 z-10 w-max max-w-80 rounded-md border border-action/45 bg-overlay/95 px-2.5 py-2 text-caption shadow-[0_10px_28px_rgb(0_0_0_/_0.55),0_0_24px_-8px_rgb(62_137_255_/_0.8)]"
          >
            {hot && card(hot)}
          </div>
        )}
      </div>
      <PointerMenu
        at={asked}
        onClose={() => {
          setAsked(null);
          // The keyboard goes on where it was.
          hostRef.current?.focus({ preventScroll: true });
        }}
      >
        {asked && "item" in asked && (
          <>
            {menu?.(asked.item)}
            {menu && isRecord(asked.item) && <MenuLine />}
            {isRecord(asked.item) && <ItemMenu entries={entries(picked.has(asked.item.id) ? records : [asked.item])} />}
          </>
        )}
        {asked && "row" in asked && (
          <>
            {rowMenu?.(asked.row)}
            {rowMenu && isLane(asked.row) && <MenuLine />}
            {isLane(asked.row) && <ItemMenu entries={[rowEntry(asked.row)]} />}
          </>
        )}
      </PointerMenu>
    </div>
  );
}

/** An icon or a color, the name and one short value. */
export function LaneHead({ row }: { row: LaneRow }) {
  const Icon = row.icon;
  return (
    <div className="flex size-full min-w-0 items-center gap-1.5 px-2.5 text-caption whitespace-nowrap">
      {Icon && <Icon aria-hidden className="size-3.5 shrink-0" style={{ color: row.color }} />}
      {!Icon && row.color !== undefined && (
        <i
          aria-hidden
          className="size-[7px] shrink-0 rounded-full bg-current shadow-[0_0_8px_-1px_currentColor]"
          style={{ color: row.color }}
        />
      )}
      <span className="truncate font-medium text-fg" title={row.label}>
        {row.label}
      </span>
      {row.note !== undefined && <span className="ml-auto pl-1.5 text-fg-secondary tabular-nums">{row.note}</span>}
    </div>
  );
}
