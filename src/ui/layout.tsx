/*
 * Page, panels and their sizes. These parts own height, scrolling and smallest widths, so a view made of them cannot
 * overflow the window: the page fills what the shell leaves, and each panel scrolls its own body.
 */
import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { Button, Ticker } from "./controls";
import { cn, PANEL, PANEL_RAISED } from "./look";
import { bouncy, exit, fast } from "./motion";
import { FoldSlot, Panes } from "./panes";
import { SaidContext, useSaid, useSaying } from "./said";

interface PageProps {
  /** The name of the page, always in sight: 專案列表, 成品, 設定. Never a sentence or the state of things. */
  title: string;
  /** The state of things in a few words, counted from the data. It stands small beside the name. */
  note?: string;
  /** Right of the title. One primary action, the rest quiet. */
  actions?: ReactNode;
  /** The page's own tabs. */
  tabs?: ReactNode;
  /** `fill` fits the window and lets the panels scroll. `flow` scrolls as one document, for a home page or settings. */
  layout?: "fill" | "flow";
  className?: string;
  children: ReactNode;
}

/** The frame of every view. The shell focuses the title after a change of place. */
export function Page({ title, note, actions, tabs, layout = "fill", className, children }: PageProps) {
  const said = useSaying(title);
  return (
    <section aria-labelledby="page-title" className="relative flex h-full min-h-0 flex-col">
      <header className="flex min-h-13 shrink-0 animate-rise-in items-center gap-3 px-5 pt-2">
        <div className="flex min-w-0 flex-1 items-baseline gap-3">
          <h1
            id="page-title"
            tabIndex={-1}
            title={title}
            className="m-0 max-w-1/2 shrink-0 animate-fade-in truncate text-page outline-none"
          >
            {title}
          </h1>
          {note !== undefined && (
            <p title={note} className="m-0 min-w-0 flex-1 truncate text-data text-fg-secondary">
              {note}
            </p>
          )}
        </div>
        {actions !== undefined && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </header>
      {tabs !== undefined && (
        <div className="shrink-0 animate-rise-in px-3 pb-2" style={{ "--i": 1 }}>
          {tabs}
        </div>
      )}
      <div
        className={cn(
          "min-h-0 flex-1 px-5 pb-5",
          layout === "fill" ? "grid grid-rows-[minmax(0,1fr)] gap-3" : "scroll-fade overflow-y-auto",
          className,
        )}
      >
        <SaidContext value={said}>{children}</SaidContext>
      </div>
    </section>
  );
}

interface PanelProps {
  /** Out of sight while the page or the tab above says the same. */
  title?: string;
  /** Next to the title: a chip, or a short text that gives way before the title does. */
  meta?: ReactNode;
  /** Tools at the right end of the head. */
  tools?: ReactNode;
  /** Stays under the scrolling body. */
  foot?: ReactNode;
  /** The main region and at most one more per view. */
  raised?: boolean;
  /** Real work runs inside: light runs around the edge. */
  busy?: boolean;
  /** The position among the panels that arrive together. */
  index?: number;
  /** False when the content brings its own scroller, such as DataTable. */
  scroll?: boolean;
  className?: string;
  /** Classes of the body, such as its padding. */
  body?: string;
  children: ReactNode;
}

/** One region: a head that stays, one scrolling body, an optional foot. It never grows past its cell. */
export function Panel({
  title,
  meta,
  tools,
  foot,
  raised = false,
  busy = false,
  index = 0,
  scroll = true,
  className,
  body = "p-4",
  children,
}: PanelProps) {
  const said = useSaid(title ?? "");
  // Without a word or a tool the head would be an empty band.
  const bare = said && meta === undefined && tools === undefined;
  return (
    <div
      data-lit=""
      style={{ "--i": index + 2 }}
      className={cn(raised ? PANEL_RAISED : PANEL, "animate-rise-in", className)}
    >
      {busy && <span aria-hidden className="busy-edge pointer-events-none absolute! inset-0 z-2 rounded-[inherit]" />}
      {bare && <h2 className="sr-only">{title}</h2>}
      {title !== undefined && !bare && (
        <header className="flex h-11 shrink-0 items-center gap-2 border-b border-line-subtle px-4">
          <h2 className={cn("m-0 truncate text-data font-semibold", said && "sr-only")} title={title}>
            {title}
          </h2>
          {typeof meta === "string" ? (
            <span title={meta} className="min-w-0 shrink-999 truncate text-caption text-fg-tertiary">
              {meta}
            </span>
          ) : (
            meta
          )}
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            {tools}
            <FoldSlot />
          </div>
        </header>
      )}
      {scroll ? <div className={cn("min-h-0 flex-1 scroll-fade-end overflow-y-auto", body)}>{children}</div> : children}
      {foot !== undefined && (
        <footer className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-t border-line-subtle px-4 py-2">
          {foot}
        </footer>
      )}
    </div>
  );
}

/** Tools above a collection. What does not fit moves to a second line instead of out of the panel. */
export function Toolbar({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("flex min-h-13 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2", className)}
    >
      {children}
    </div>
  );
}

/** Equal columns. Each is at least `min` wide, and the row holds as many as fit. */
export function Columns({ min, className, children }: { min: number; className?: string; children: ReactNode }) {
  return (
    <div
      style={{ "--min": `${String(min)}px` }}
      className={cn("grid grid-cols-[repeat(auto-fit,minmax(min(100%,var(--min)),1fr))] gap-3", className)}
    >
      {children}
    </div>
  );
}

interface SelectionBarProps {
  count: number;
  total: number;
  onClear: () => void;
  /** The actions, the main one first. */
  children: ReactNode;
}

/** What can be done with the picked items. It rises over the lower edge of the view while anything is picked. */
export function SelectionBar({ count, total, onClear, children }: SelectionBarProps) {
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          role="group"
          aria-label="批次操作"
          initial={{ opacity: 0, y: 72, scale: 0.94, x: "-50%" }}
          animate={{ opacity: 1, y: 0, scale: 1, x: "-50%" }}
          exit={{ opacity: 0, y: 32, x: "-50%", transition: exit }}
          transition={{ ...bouncy, opacity: fast }}
          className="absolute bottom-9 left-1/2 z-30 flex items-center gap-2 rounded-2xl border border-white/10 material-popover p-2 pl-4"
        >
          <span className="mr-2 flex items-baseline gap-1 text-data whitespace-nowrap">
            已選 <Ticker className="font-semibold text-brand-cyan">{String(count)}</Ticker>
            <span className="text-fg-tertiary">/ {total}</span>
          </span>
          {children}
          <Button size="icon-sm" variant="quiet" icon={X} aria-label="清除選取" onClick={onClear} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** A path on one line. The folders shorten first, and the file name with its ending stays readable. */
export function PathText({ path, className }: { path: string; className?: string }) {
  const cut = path.lastIndexOf("/") + 1;
  return (
    <span title={path} className={cn("flex min-w-0 font-mono whitespace-nowrap", className)}>
      <span className="min-w-6 shrink truncate text-fg-tertiary">{path.slice(0, cut)}</span>
      <span className="max-w-[80%] shrink-0 truncate">{path.slice(cut)}</span>
    </span>
  );
}

interface SplitProps {
  /** Names the remembered size and fold, such as "queue.log". */
  name: string;
  /** Where the second region sits. Details belong at the end. */
  at?: "start" | "end" | "bottom";
  /** Its first size, its smallest and its largest one, in pixels. Details take 298, 264 and 374. */
  size: number;
  min?: number;
  max?: number;
  /** What the main region always keeps. */
  rest?: number;
  /** The name of the second region, such as 記錄. */
  label: string;
  /** What its strip still tells while it is folded, such as how many filters are on. */
  mark?: ReactNode;
  side: ReactNode;
  children: ReactNode;
}

/** The main region and one beside it that folds, with an edge to drag between them. For more regions take Panes. */
export function Split(props: SplitProps) {
  const { name, at = "end", size, min = 280, max, rest = 420, label, mark, side, children } = props;
  const main = { id: "main", label: "", min: rest, content: children };
  const second = { id: "side", label, size, min, ...(max === undefined ? {} : { max }), mark, content: side };
  return (
    <Panes
      name={name}
      axis={at === "bottom" ? "y" : "x"}
      gap={12}
      panes={at === "start" ? [second, main] : [main, second]}
    />
  );
}
