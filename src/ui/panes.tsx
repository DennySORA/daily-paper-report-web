/*
 * Regions side by side or stacked, with edges to drag. One is the middle and always stays. Everything around it folds to
 * a strip at its place, without a word from the page.
 */
import {
  FoldHorizontal,
  type LucideIcon,
  PanelBottomClose,
  PanelBottomOpen,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  PanelTopClose,
  PanelTopOpen,
  UnfoldHorizontal,
} from "lucide-react";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  use,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Tip } from "./controls";
import {
  type Fold,
  FOLD_KEYS,
  FoldContext,
  type FoldRegion,
  type FoldSide,
  onlyMiddle,
  setShut,
  useAround,
  useMiddle,
  useShut,
} from "./fold";
import { buttonLook, cn, PANEL, TOOL_BUTTON } from "./look";
import { useRemembered } from "./remember";
import { SaidContext } from "./said";

/** What stays of a folded region. */
const STRIP = { x: 36, y: 34 };
interface SideLook {
  close: LucideIcon;
  open: LucideIcon;
  /** The way the strip points when the pointer is over it. */
  way: string;
  strip: string;
  tip: "top" | "right" | "bottom" | "left";
}
const UPRIGHT = "inset-y-0 w-9 px-0 pt-2.5";
const FLAT = "inset-x-0 h-8.5 flex-row px-2.5";
const LOOK: Record<FoldSide, SideLook> = {
  start: {
    close: PanelLeftClose,
    open: PanelLeftOpen,
    way: "group-hover/strip:translate-x-0.5",
    strip: cn(UPRIGHT, "left-0"),
    tip: "right",
  },
  end: {
    close: PanelRightClose,
    open: PanelRightOpen,
    way: "group-hover/strip:-translate-x-0.5",
    strip: cn(UPRIGHT, "right-0"),
    tip: "left",
  },
  top: {
    close: PanelTopClose,
    open: PanelTopOpen,
    way: "group-hover/strip:translate-y-0.5",
    strip: cn(FLAT, "top-0"),
    tip: "bottom",
  },
  bottom: {
    close: PanelBottomClose,
    open: PanelBottomOpen,
    way: "group-hover/strip:-translate-y-0.5",
    strip: cn(FLAT, "bottom-0"),
    tip: "top",
  },
};

export interface PaneSpec {
  id: string;
  /** The name of the region, such as 程序. Its edge, its button and its strip say it. */
  label: string;
  /** Its first size in pixels. The first pane without one is the middle, which takes the rest and never folds. */
  size?: number;
  /** How far it can shrink and grow. */
  min?: number;
  max?: number;
  /** The share of the rest, for a pane without a size. */
  grow?: number;
  /** What the strip still tells while the region is folded, such as how many filters are on. */
  mark?: ReactNode;
  content: ReactNode;
}
interface PanesProps {
  /** Names the remembered sizes and folds, such as "monitoring.live". */
  name: string;
  /** Side by side, or one above the other. */
  axis?: "x" | "y";
  panes: readonly PaneSpec[];
  /** Between the panes: 8 px in a desk, 12 on a page. */
  gap?: number;
  className?: string;
}

/**
 * Drag an edge, use the arrow keys on it, double-click it for the first size. Past half its smallest size a region folds,
 * as it does with the button in its head and with Enter on its edge. Sizes and folds are remembered.
 */
export function Panes({ name, axis = "x", panes, gap = 8, className }: PanesProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useRemembered<Record<string, number>>(`${name}.panes`, {});
  const [dragged, setDragged] = useState<{ id: string; size: number } | null>(null);
  const folded = useShut();
  const middle = Math.max(
    panes.findIndex((pane) => pane.size === undefined),
    0,
  );
  const keyOf = (pane: PaneSpec) => `${name}.${pane.id}`;
  const isShut = (pane: PaneSpec) => pane !== panes[middle] && folded.includes(keyOf(pane));
  const sizeOf = (pane: PaneSpec) => (dragged?.id === pane.id ? dragged.size : (saved[pane.id] ?? pane.size ?? 0));

  const template = panes
    .map((pane) => {
      const { min = 160, size, grow = 1 } = pane;
      const strip = String(STRIP[axis]);
      if (isShut(pane)) return `minmax(${strip}px, ${size === undefined ? "0fr" : `${strip}px`})`;
      if (size === undefined) return `minmax(${String(min)}px, ${String(grow)}fr)`;
      return `minmax(${String(Math.min(min, sizeOf(pane)))}px, ${String(sizeOf(pane))}px)`;
    })
    .join(` ${String(gap)}px `);

  /** The pane that an edge resizes, and which way. */
  const target = (index: number): { pane: PaneSpec; sign: number } | null => {
    const before = panes[index - 1];
    const after = panes[index];
    if (before?.size !== undefined && !isShut(before)) return { pane: before, sign: 1 };
    return after?.size === undefined || isShut(after) ? null : { pane: after, sign: -1 };
  };
  const shown = (id: string) => {
    const box = boxRef.current?.querySelector(`:scope > [data-pane="${id}"]`)?.getBoundingClientRect();
    return box ? (axis === "x" ? box.width : box.height) : 0;
  };
  const limit = ({ min = 160, max = 2400 }: PaneSpec, size: number) => Math.round(Math.min(Math.max(size, min), max));
  const start = (event: PointerEvent<HTMLElement>, { pane, sign }: { pane: PaneSpec; sign: number }) => {
    if (event.button !== 0) return;
    const edge = event.currentTarget;
    const from = axis === "x" ? event.clientX : event.clientY;
    const before = shown(pane.id);
    let next = before;
    let away = false;
    edge.setPointerCapture(event.pointerId);
    const move = (to: globalThis.PointerEvent) => {
      const raw = before + ((axis === "x" ? to.clientX : to.clientY) - from) * sign;
      if (pane !== panes[middle] && raw < (pane.min ?? 160) / 2) {
        away = true;
        edge.releasePointerCapture(to.pointerId);
        return;
      }
      // It catches at its first size.
      next = limit(pane, pane.size !== undefined && Math.abs(raw - pane.size) < 7 ? pane.size : raw);
      setDragged({ id: pane.id, size: next });
    };
    edge.addEventListener("pointermove", move);
    edge.addEventListener(
      "lostpointercapture",
      () => {
        edge.removeEventListener("pointermove", move);
        // A region that was dragged away comes back in the size it had.
        if (away) setShut([keyOf(pane)], true);
        else setSaved({ ...saved, [pane.id]: next });
        setDragged(null);
      },
      { once: true },
    );
  };
  const onKeyDown = (event: KeyboardEvent, { pane, sign }: { pane: PaneSpec; sign: number }) => {
    const step = { ArrowLeft: -16, ArrowUp: -16, ArrowRight: 16, ArrowDown: 16 }[event.key];
    if (event.key === "Enter" && pane !== panes[middle]) setShut([keyOf(pane)], true);
    else if (step !== undefined) setSaved({ ...saved, [pane.id]: limit(pane, shown(pane.id) + step * sign) });
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const sides = axis === "x" ? (["start", "end"] as const) : (["top", "bottom"] as const);
  return (
    <div
      ref={boxRef}
      style={
        axis === "x"
          ? { gridTemplateColumns: template, gridTemplateRows: "minmax(0, 1fr)" }
          : { gridTemplateRows: template, gridTemplateColumns: "minmax(0, 1fr)" }
      }
      className={cn(
        "grid size-full min-h-0 min-w-0",
        dragged === null &&
          "transition-[grid-template-columns,grid-template-rows] duration-(--duration-spring-smooth) ease-(--ease-spring-smooth)",
        className,
      )}
    >
      {panes.flatMap((pane, index) => {
        const edge = index > 0 ? target(index) : null;
        const line = edge ? (
          <div
            key={`${pane.id}-edge`}
            role="slider"
            tabIndex={0}
            aria-label={`調整${edge.pane.label}的大小`}
            aria-orientation={axis === "x" ? "horizontal" : "vertical"}
            aria-valuemin={edge.pane.min ?? 160}
            aria-valuemax={edge.pane.max ?? 2400}
            aria-valuenow={Math.round(sizeOf(edge.pane))}
            onPointerDown={(event) => {
              start(event, edge);
            }}
            onKeyDown={(event) => {
              onKeyDown(event, edge);
            }}
            onDoubleClick={() => {
              setSaved(Object.fromEntries(Object.entries(saved).filter(([id]) => id !== edge.pane.id)));
            }}
            className={cn(
              "group/edge relative z-10 grid touch-none place-items-center outline-none",
              axis === "x" ? "cursor-col-resize" : "cursor-row-resize",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "col-start-1 row-start-1 rounded-full bg-line-strong transition-opacity duration-(--duration-base) group-hover/edge:opacity-0",
                axis === "x" ? "h-7 w-[3px]" : "h-[3px] w-7",
              )}
            />
            <span
              aria-hidden
              className={cn(
                "col-start-1 row-start-1 rounded-full bg-linear-to-b from-brand-cyan via-brand-blue to-brand-violet opacity-0 shadow-glow-sm transition-[opacity,scale] duration-(--duration-base) group-hover/edge:opacity-100 group-focus-visible/edge:opacity-100 group-active/edge:scale-110 group-active/edge:opacity-100",
                axis === "x" ? "h-16 w-[3px]" : "h-[3px] w-16",
              )}
            />
          </div>
        ) : (
          <span key={`${pane.id}-edge`} />
        );
        const cell =
          index === middle ? (
            <div
              key={pane.id}
              data-pane={pane.id}
              className="grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]"
            >
              {pane.content}
            </div>
          ) : (
            <Region
              key={pane.id}
              pane={pane}
              id={keyOf(pane)}
              label={pane.label}
              at={index < middle ? sides[0] : sides[1]}
              shut={isShut(pane)}
            />
          );
        return index > 0 ? [line, cell] : [cell];
      })}
    </div>
  );
}

const inOrder = (a: Node, b: Node): number =>
  a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;

/** A region beside the middle. Its button goes into the first head inside it, or into its corner when it has none. */
function Region({ pane, id, label, at, shut }: Fold & { pane: PaneSpec; shut: boolean }) {
  const outer = use(FoldContext);
  const cellRef = useRef<HTMLDivElement>(null);
  const pressedRef = useRef(false);
  const [slots, setSlots] = useState<readonly HTMLElement[]>([]);
  useAround({ id, label, at }, outer.length === 0, cellRef);
  const offer = useCallback((slot: HTMLElement) => {
    setSlots((now) => [...now, slot].sort(inOrder));
    return () => {
      setSlots((now) => now.filter((other) => other !== slot));
    };
  }, []);
  const regions = useMemo(() => [{ shut, offer }, ...outer], [shut, offer, outer]);
  useLayoutEffect(() => {
    const cell = cellRef.current;
    if (!cell || !shut) return;
    // The way has only just begun, so this is still the open size. The content keeps it and slides under the edge.
    const { width, height } = cell.getBoundingClientRect();
    const [now, strip] = at === "start" || at === "end" ? [width, STRIP.x] : [height, STRIP.y];
    cell.style.setProperty("--kept", `${String(Math.round(now > strip + 1 ? now : (pane.size ?? now)))}px`);
  }, [shut, at, pane.size]);
  useLayoutEffect(() => {
    if (!pressedRef.current) return;
    pressedRef.current = false;
    // The control that was pressed is gone, so its counterpart takes the focus: the strip, or the button in the head.
    const place = shut ? ":scope > " : "";
    cellRef.current?.querySelector<HTMLElement>(`${place}[data-fold="${id}"]`)?.focus({ preventScroll: true });
  }, [shut, id]);

  const { close: Close, open: Open, way, strip, tip } = LOOK[at];
  const keys = outer.length === 0 ? FOLD_KEYS[at] : undefined;
  const words = (verb: string) => `${verb}${label}${keys === undefined ? "" : `（${keys}）`}`;
  const change = () => {
    pressedRef.current = true;
    setShut([id], !shut);
  };
  const button = (
    <Tip label={words("收合")} side="bottom">
      <button
        type="button"
        data-fold={id}
        aria-expanded
        aria-label={`收合${label}`}
        aria-keyshortcuts={keys}
        onClick={change}
        // The button of an outer region stands further out.
        style={{ order: -outer.length }}
        className={cn(buttonLook("secondary", "icon-xs"), "[&_svg]:text-action-fg")}
      >
        <Close aria-hidden />
      </button>
    </Tip>
  );
  const [slot] = slots;
  return (
    <div ref={cellRef} data-pane={pane.id} data-at={at} data-shut={shut ? "" : undefined} className="fold">
      <div inert={shut} className="fold-body">
        <FoldContext value={regions}>{pane.content}</FoldContext>
        {slot ? createPortal(button, slot) : <span className="absolute top-1.5 right-1.5 z-10 flex">{button}</span>}
      </div>
      {shut && (
        <Tip label={keys === undefined ? undefined : words("展開")} side={tip}>
          <button
            type="button"
            data-fold={id}
            data-lit=""
            aria-expanded={false}
            aria-label={`展開${label}`}
            aria-keyshortcuts={keys}
            onClick={change}
            className={cn(
              PANEL,
              "group/strip absolute animate-fade-in cursor-pointer items-center gap-2 text-data font-medium text-fg-secondary select-none hover:border-action/45 hover:text-fg active:bg-raised",
              strip,
            )}
          >
            <Open
              aria-hidden
              className={cn(
                "size-4 shrink-0 text-action-fg transition-[translate] duration-(--duration-spring-snappy) ease-(--ease-spring-snappy)",
                way,
              )}
            />
            <span
              className={at === "start" || at === "end" ? "tracking-widest [writing-mode:vertical-rl]" : "truncate"}
            >
              {label}
            </span>
            {pane.mark}
          </button>
        </Tip>
      )}
    </div>
  );
}

/** Stands at the right end of a head. The regions that begin with this head put their fold buttons here. */
export function FoldSlot() {
  const regions = use(FoldContext);
  const slotRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const slot = slotRef.current;
    if (!slot) return;
    // A head inside a folded region is out of sight for every region around that one.
    const hidden = regions.findIndex(({ shut }) => shut);
    const near = hidden < 0 ? regions : regions.slice(0, hidden + 1);
    const leave = near.map(({ offer }) => offer(slot));
    return () => {
      for (const go of leave) go();
    };
  }, [regions]);
  return <span ref={slotRef} className="flex shrink-0 items-center gap-1 empty:hidden" />;
}

const NONE: readonly FoldRegion[] = [];
const SILENT: readonly string[] = [];
/** Around the content of a dialog. It covers the page, so what folds or is said there does not count in here. */
export function FoldLayer({ children }: { children: ReactNode }) {
  return (
    <FoldContext value={NONE}>
      <SaidContext value={SILENT}>{children}</SaidContext>
    </FoldContext>
  );
}

/** The switch in the bar: only the middle, or everything as it was. */
export function MiddleSwitch() {
  const middle = useMiddle();
  if (middle === "whole") return null;
  const alone = middle === "alone";
  const Icon = alone ? FoldHorizontal : UnfoldHorizontal;
  return (
    <Tip label={`${alone ? "展開四周" : "只留中間"}（\\）`} side="bottom">
      <button
        type="button"
        aria-label="只留中間"
        aria-pressed={alone}
        aria-keyshortcuts="\"
        onClick={() => {
          onlyMiddle();
        }}
        className={cn(TOOL_BUTTON, "[&_svg]:size-4", alone && "text-brand-cyan")}
      >
        <Icon aria-hidden />
      </button>
    </Tip>
  );
}
