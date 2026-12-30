/*
 * An opened work, large, in the place of its collection. The menu at the left and the details at the right stay, so
 * nothing covers the page and nothing has to be closed. For a small thing with a few facts take DetailsDialog instead.
 */
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "./controls";
import { useKeys } from "./keys";
import { cn, PANEL_RAISED } from "./look";
import { enter, exit } from "./motion";

interface ViewerProps {
  /** The opened item, or null. Take it from the address, so that back, reload and a bookmark work. */
  item: string | null;
  /** Where the way back leads, such as 素材庫. */
  back: string;
  name: string;
  /** Beside the name, such as a Badge with its kind. */
  status?: ReactNode;
  /** The items in the order on screen. The arrow keys and the two buttons step through them. */
  ids: readonly string[];
  onStep: (id: string) => void;
  onClose: () => void;
  /** What can be done with it, at the right end of its bar. */
  actions?: ReactNode;
  /** The work itself. It gets all the room that is left. */
  children: ReactNode;
}

/** Lay it over the collection inside a relative box. The collection stays as it was, with its place and its selection. */
export function Viewer({ item, back, name, status, ids, onStep, onClose, actions, children }: ViewerProps) {
  const at = item === null ? -1 : ids.indexOf(item);
  const [before, after] = [ids[at - 1], at === -1 ? undefined : ids[at + 1]];
  const step = (id: string | undefined) => () => {
    if (id !== undefined) onStep(id);
  };
  const barRef = useRef<HTMLElement>(null);
  const lastRef = useRef<string | null>(null);
  useEffect(() => {
    const last = lastRef.current;
    lastRef.current = item;
    if (item !== null && last === null) barRef.current?.querySelector("button")?.focus({ preventScroll: true });
    if (item !== null || last === null) return;
    // Back where the owner was, also after stepping to one further down.
    const opener = document.querySelector<HTMLElement>(`[data-item="${CSS.escape(last)}"]`);
    opener?.scrollIntoView({ block: "nearest" });
    opener?.focus({ preventScroll: true });
  }, [item]);
  useKeys({ escape: onClose, arrowleft: step(before), arrowright: step(after) }, item !== null);
  return (
    <AnimatePresence>
      {item !== null && (
        <motion.section
          aria-label={name}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: exit }}
          transition={enter}
          className={cn(PANEL_RAISED, "absolute inset-0 z-10 bg-surface")}
        >
          <header ref={barRef} className="flex h-12 shrink-0 items-center gap-2 border-b border-line-subtle pr-3 pl-2">
            <Button size="sm" variant="quiet" icon={ArrowLeft} aria-keyshortcuts="Escape" onClick={onClose}>
              回{back}
            </Button>
            <span aria-hidden className="h-4 w-px bg-line" />
            <h2 className="m-0 min-w-0 truncate pl-1 text-body font-semibold" title={name}>
              {name}
            </h2>
            {status}
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {actions}
              <Button
                size="icon-sm"
                variant="quiet"
                icon={ChevronLeft}
                aria-label="上一個（←）"
                disabled={before === undefined}
                onClick={step(before)}
              />
              <span className="machine min-w-14 text-center text-caption text-fg-tertiary">
                {at === -1 ? "—" : `${String(at + 1)} / ${String(ids.length)}`}
              </span>
              <Button
                size="icon-sm"
                variant="quiet"
                icon={ChevronRight}
                aria-label="下一個（→）"
                disabled={after === undefined}
                onClick={step(after)}
              />
            </div>
          </header>
          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden">
            {children}
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
