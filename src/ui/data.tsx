/* Tables, meters, logs and property groups. Text stays sharp: rows never blur, glow or lift. */
import { ArrowDown, ChevronDown } from "lucide-react";
import { motion } from "motion/react";
import { type ComponentProps, type ReactNode, type Ref, useCallback, useEffect, useId, useRef, useState } from "react";
import { setShut, useShut } from "./fold";
import { useInspection } from "./lists";
import { cn } from "./look";
import { snappy } from "./motion";
import { type Entry, itemShortcut, useCollection } from "./organize";
import { ItemTools } from "./organizer";

/** Scroll positions by place, kept while the app is open. */
const PLACES = new Map<string, number>();

export interface Column {
  id: string;
  label: ReactNode;
  /** In pixels. Leave it out for the one column that takes the rest. */
  width?: number;
  align?: "right";
  sortable?: boolean;
}
export interface Sort {
  column: string;
  down: boolean;
}

interface DataTableProps {
  label: string;
  /** Names the list, for example the tab. Coming back to it shows the same rows. */
  place: string;
  columns: readonly Column[];
  sort?: Sort;
  onSort?: (sort: Sort) => void;
  /** For details beside the table: a row on which the pointer rests, or that the keyboard reaches. */
  onInspect?: (id: string) => void;
  /** From useGrowing(), for a very long list. */
  end?: Ref<HTMLDivElement>;
  /** Rows, or groups of rows in several tbody elements. */
  children: ReactNode;
}

const REST = 260; // pixels that the flexible column always keeps

/**
 * The only scroller of its panel. Widths come from the columns, so a filter never shifts them, and in a window that is
 * too narrow for all of them the table scrolls sideways inside the panel instead of squeezing the names.
 */
export function DataTable({ label, place, columns, sort, onSort, onInspect, end, children }: DataTableProps) {
  const watch = useInspection(onInspect);
  const restore = useCallback(
    (box: HTMLDivElement | null) => {
      if (!box) return;
      box.scrollTop = PLACES.get(place) ?? 0;
      // The owner already knows these rows, so they skip the entrance.
      box.toggleAttribute("data-restored", box.scrollTop > 0);
      return () => {
        PLACES.set(place, box.scrollTop);
      };
    },
    [place],
  );
  const least = columns.reduce((sum, column) => sum + (column.width ?? REST), 0);
  return (
    <motion.div
      ref={restore}
      layoutScroll
      {...watch}
      role="region"
      aria-label={label}
      tabIndex={0}
      className="min-h-0 flex-1 scroll-fade-end overflow-auto focus-visible:-outline-offset-2"
    >
      <table
        style={{ minWidth: least }}
        className="w-full table-fixed border-separate border-spacing-0 text-left text-data"
      >
        <colgroup>
          {columns.map(({ id, width }) => (
            <col key={id} style={{ width }} />
          ))}
          <col style={{ width: 1 }} />
        </colgroup>
        <thead>
          <tr>
            {columns.map((column) => (
              <HeadCell key={column.id} column={column} sort={sort} onSort={onSort} />
            ))}
            <td className="sticky top-0 z-10 border-b border-line bg-canvas p-0" />
          </tr>
        </thead>
        {children}
      </table>
      <div ref={end} aria-hidden />
    </motion.div>
  );
}

interface HeadCellProps {
  column: Column;
  sort: Sort | undefined;
  onSort: ((sort: Sort) => void) | undefined;
}

function HeadCell({ column: { id, label, align, sortable = false }, sort, onSort }: HeadCellProps) {
  const active = sort?.column === id;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.down ? "descending" : "ascending") : undefined}
      className={cn(
        "sticky top-0 z-10 h-9 border-b border-line bg-canvas px-3 text-caption font-medium whitespace-nowrap text-fg-tertiary first:pl-4 nth-last-2:pr-10",
        align === "right" && "text-right",
      )}
    >
      {sortable && onSort ? (
        <button
          type="button"
          onClick={() => {
            onSort({ column: id, down: active ? !sort.down : true });
          }}
          className={cn("inline-flex pressable items-center gap-1 rounded-sm hover:text-fg", active && "text-fg")}
        >
          {label}
          <ArrowDown
            aria-hidden
            className={cn(
              "size-3 text-brand-cyan opacity-0 transition-[rotate,opacity] duration-(--duration-spring-snappy) ease-(--ease-spring-snappy)",
              active && "opacity-100",
              active && !sort.down && "rotate-180",
            )}
          />
        </button>
      ) : (
        label
      )}
    </th>
  );
}

/** Single-line cells center on the row and shorten with an ellipsis. For two or more lines pass "py-2 whitespace-normal". */
export function Td({ className, ...rest }: ComponentProps<"td">) {
  return (
    <td
      {...rest}
      className={cn(
        "h-12 truncate border-b border-line-subtle px-3 align-middle group-last:border-b-0 first:pl-4 first:group-data-selected:shadow-[inset_3px_0_0_var(--color-action)] nth-last-2:pr-10",
        className,
      )}
    />
  );
}

interface RowProps {
  /** The record of the row. The row then archives with E and carries the one button of a record at its right end. */
  entry?: Entry;
  /** More entries of the record for that button, such as rename. */
  menu?: ReactNode;
  /** Position in the list. It staggers the first appearance. */
  index: number;
  selected?: boolean;
  /** Its details stand beside the table. */
  current?: boolean;
  /** Changes with the filter or the order, so a polling render measures nothing. */
  version?: string;
  onOpen: () => void;
  children: ReactNode;
}

/**
 * The whole row opens the details. Put one <button type="button" data-item={id}> around the name,
 * without its own handler. It carries the keyboard, and DetailsDialog finds the row through it.
 * A cell with its own control stops the click.
 */
export function Row(props: RowProps) {
  const { entry, menu, index, selected = false, current = false, version, onOpen, children } = props;
  const { visible, archived } = useCollection(entry?.scope ?? "");
  // The view decides whether it shows what was put away. What was deleted is gone from every view.
  if (entry && !visible(entry.id) && !archived(entry.id)) return null;
  return (
    <motion.tr
      layout="position"
      layoutDependency={version}
      transition={snappy}
      style={{ "--i": index }}
      data-entry=""
      data-record={entry?.id}
      data-current={current ? "" : undefined}
      data-selected={selected ? "" : undefined}
      onKeyDown={(event) => {
        // A batch has the key for itself.
        if (entry && !selected) itemShortcut(event, entry);
      }}
      onClick={() => {
        // Dragging over text to copy it is not a click on the row.
        if (window.getSelection()?.isCollapsed ?? true) onOpen();
      }}
      className="group animate-row-in cursor-pointer hover:bg-brand-blue/8 in-data-restored:animate-none has-[[data-item]:focus-visible]:outline-2 has-[[data-item]:focus-visible]:-outline-offset-2 has-[[data-item]:focus-visible]:outline-focus data-current:bg-brand-blue/12 data-selected:bg-selection/80 [&_[data-item]]:transition-colors [&_[data-item]]:outline-none hover:[&_[data-item]]:text-brand-cyan"
    >
      {children}
      <td className="border-b border-line-subtle p-0 group-last:border-b-0">
        {entry && <ItemTools {...entry}>{menu}</ItemTools>}
      </td>
    </motion.tr>
  );
}

interface MeterProps {
  label: string;
  value: number;
  /** Real work moves it, so light runs through it. */
  running?: boolean;
  /** The position of its row. The fill then starts with the row. */
  index?: number;
  tone?: "brand" | "success" | "danger";
}

/** A share from 0 to 1. The gradient spans the track, so the color tells the level. */
export function Meter({ label, value, running = false, index = 0, tone = "brand" }: MeterProps) {
  const percent = `${String(Math.round(value * 1000) / 10)}%`;
  return (
    <span
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={value}
      aria-valuetext={percent}
      className="relative block h-1.5 min-w-16 overflow-hidden rounded-full bg-line"
    >
      <span
        style={{ "--value": percent, "--i": index }}
        className={cn(
          "absolute inset-0 bg-brand-gradient transition-[clip-path] duration-(--duration-slow) ease-linear [clip-path:inset(0_calc(100%_-_var(--value))_0_0_round_999px)]",
          tone === "success" && "bg-success bg-none",
          tone === "danger" && "bg-danger bg-none",
          running
            ? "animate-progress in-data-restored:animate-shimmer"
            : "animate-fill-in in-data-restored:animate-none",
        )}
      />
    </span>
  );
}

export interface LogLine {
  id: number;
  at: string;
  level: "info" | "warning" | "error";
  text: string;
}
const LEVEL = { info: "text-info", warning: "text-warning", error: "text-danger" } as const;

interface LogLinesProps {
  label: string;
  lines: readonly LogLine[];
  levels: Record<LogLine["level"], string>;
  /** The word on the button that returns to the newest line. */
  latest: string;
}

/** A log that follows the newest line until the owner scrolls up, and keeps long lines inside. Only its top fades. */
export function LogLines({ label, lines, levels, latest }: LogLinesProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [follows, setFollows] = useState(true);
  useEffect(() => {
    const box = boxRef.current;
    if (box && follows) box.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
  }, [lines, follows]);
  return (
    <div className="relative grid min-h-0 flex-1">
      <div
        ref={boxRef}
        role="log"
        aria-label={label}
        onWheel={(event) => {
          const box = event.currentTarget;
          setFollows(event.deltaY > 0 && box.scrollHeight - box.scrollTop - box.clientHeight < 48);
        }}
        className="min-h-0 scroll-fade overflow-y-auto py-2 [--fade-bottom:0px]! focus-visible:-outline-offset-2"
      >
        {lines.map((line, index) => (
          <div
            key={line.id}
            style={{ "--i": index }}
            className="grid animate-row-in grid-cols-[4.5rem_2.5rem_minmax(0,1fr)] gap-3 px-4 py-1 text-data"
          >
            <span className="machine text-fg-tertiary">{line.at}</span>
            <span className={LEVEL[line.level]}>{levels[line.level]}</span>
            <span className="wrap-anywhere">{line.text}</span>
          </div>
        ))}
      </div>
      {!follows && (
        <button
          type="button"
          onClick={() => {
            setFollows(true);
          }}
          className="absolute bottom-3 left-1/2 flex h-7 -translate-x-1/2 pressable animate-pop-in items-center gap-1.5 rounded-full border border-white/10 material-popover px-3 text-caption"
        >
          <ArrowDown aria-hidden className="size-3.5" />
          {latest}
        </button>
      )}
    </div>
  );
}

/** A group that folds to its name and stays folded for every item that shows it. Folded content leaves the tab order. */
export function PropertySection({
  title,
  defaultOpen = true,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const key = `section.${title}`;
  const turned = useShut().includes(key);
  const open = defaultOpen !== turned;
  const id = useId();
  return (
    <section>
      <h3 className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            setShut([key], !turned);
          }}
          className="flex h-9 w-full pressable items-center gap-2 text-data font-semibold text-fg-secondary hover:text-fg"
        >
          <ChevronDown
            aria-hidden
            className={cn(
              "size-3.5 transition-[rotate] duration-(--duration-spring-snappy) ease-(--ease-spring-snappy)",
              !open && "-rotate-90",
            )}
          />
          {title}
        </button>
      </h3>
      <div
        id={id}
        inert={!open}
        className={cn(
          "grid transition-[grid-template-rows] duration-(--duration-spring-smooth) ease-(--ease-spring-smooth)",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="-mx-1 min-h-0 overflow-hidden px-1">{children}</div>
      </div>
    </section>
  );
}

/** Names and values. A long value wraps in its own column. */
export function Properties({
  rows,
  columns = 1,
}: {
  rows: readonly (readonly [name: string, value: ReactNode])[];
  columns?: 1 | 2;
}) {
  return (
    <dl className={cn("m-0 grid gap-x-10 text-data", columns === 2 && "grid-cols-2")}>
      {rows.map(([name, value], index) => (
        <div
          key={name}
          style={{ "--i": index }}
          className="grid min-h-9 animate-row-in grid-cols-[6rem_minmax(0,1fr)] items-center gap-3 border-b border-line-subtle/70 py-1"
        >
          <dt className="text-fg-tertiary">{name}</dt>
          <dd className="machine m-0 min-w-0">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
