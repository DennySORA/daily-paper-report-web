/* What a region shows while it loads, when it holds nothing, and when it failed. */
import { CircleX } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "./look";
import { base, exit } from "./motion";

interface RegionProps {
  /** `ready` shows the children. A failed refresh stays `ready` and puts a Failure above the last rows. */
  state: "loading" | "failed" | "empty" | "ready";
  loading: ReactNode;
  failed?: ReactNode;
  empty: ReactNode;
  children: ReactNode;
}

/** Crossfades between the states of one region, so none of them is forgotten and none pops in. */
export function Region({ state, loading, failed, empty, children }: RegionProps) {
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.div
        key={state}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0, transition: exit }}
        transition={base}
        className="flex min-h-0 flex-1 flex-col"
      >
        {{ loading, failed, empty, ready: children }[state]}
      </motion.div>
    </AnimatePresence>
  );
}

const WIDTHS = ["w-2/5", "w-1/2", "w-1/3", "w-3/5", "w-2/5"] as const;

/** Rows in the shape of the coming list. The label tells assistive technology what is loading. */
export function SkeletonRows({ label, rows = 10 }: { label: string; rows?: number }) {
  return (
    <div role="status" className="animate-fade-in divide-y divide-line-subtle overflow-hidden">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} aria-hidden className="flex h-12 items-center gap-3 px-4">
          <span className="skeleton size-8 animate-shimmer" />
          <span className="flex-1">
            <span className={cn("skeleton block h-3 animate-shimmer", WIDTHS[row % WIDTHS.length])} />
          </span>
          <span className="skeleton h-5 w-16 animate-shimmer rounded-full" />
          <span className="skeleton h-3 w-20 animate-shimmer" />
        </div>
      ))}
    </div>
  );
}

/** Tiles in the shape of the coming pictures. */
export function SkeletonTiles({ label, tiles = 12 }: { label: string; tiles?: number }) {
  return (
    <div
      role="status"
      className="grid animate-fade-in grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3 overflow-hidden p-4"
    >
      <span className="sr-only">{label}</span>
      {Array.from({ length: tiles }, (_, tile) => (
        <div key={tile} aria-hidden className="grid gap-2">
          <span className="skeleton aspect-video animate-shimmer rounded-xl" />
          <span className="skeleton h-3 w-3/5 animate-shimmer" />
        </div>
      ))}
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  body: string;
  /** The next step. */
  children?: ReactNode;
}

/** Says why nothing is here and what to do next, and takes no more room than that. */
export function EmptyState({ title, body, children }: EmptyStateProps) {
  return (
    <div className="grid flex-1 animate-rise-in place-content-center justify-items-center gap-3 px-6 py-5 text-center">
      <div>
        <p className="m-0 text-body font-semibold">{title}</p>
        <p className="mx-auto mt-1 mb-0 max-w-[46ch] text-data text-pretty text-fg-secondary">{body}</p>
      </div>
      {children}
    </div>
  );
}

interface FailureProps {
  title: string;
  body: string;
  code?: string;
  /** The retry. */
  children?: ReactNode;
}

/** A failed part keeps its place while the rest stays usable. */
export function Failure({ title, body, code, children }: FailureProps) {
  return (
    <div
      role="alert"
      className="flex shrink-0 animate-reveal items-center gap-3 border-y border-danger/30 bg-danger/10 px-4 py-2.5 text-data"
    >
      <CircleX aria-hidden className="size-4 shrink-0 text-danger" />
      <span className="min-w-0 flex-1 wrap-anywhere">
        <strong className="font-medium text-fg">{title}</strong>
        <span className="ml-2 text-fg-secondary">{body}</span>
        {code !== undefined && <span className="machine ml-2 text-caption text-fg-secondary">{code}</span>}
      </span>
      {children}
    </div>
  );
}
