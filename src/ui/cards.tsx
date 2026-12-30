/*
 * Cards for things with a picture: the way a collection shows itself. They fill the middle of a view, lean toward the
 * pointer, open where they stand, and are dragged as a whole into the owner's order.
 */
import { ChevronDown, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type MouseEvent, type ReactNode, type Ref, useCallback, useState } from "react";
import { Checkbox, Link, NewMark, Ticker } from "./controls";
import { setShut, useShut } from "./fold";
import { useInspection } from "./lists";
import { cn } from "./look";
import { enter, exit, smooth } from "./motion";
import { itemShortcut, useCollection } from "./organize";
import { ItemTools } from "./organizer";
import type { Sorting } from "./sortable";

/** Scroll positions by place, kept while the app is open. */
const PLACES = new Map<string, number>();

interface TileGridProps {
  /** Names the list, such as the category and the view. Coming back to it shows the same tiles. */
  place: string;
  /** The smallest width of a tile. The grid fits as many columns as the panel allows. */
  min?: number;
  /** For details beside the grid: the tile on which the pointer rests, or that the keyboard reaches. */
  onInspect?: (id: string) => void;
  /** From useGrowing(), for a very long list. */
  end?: Ref<HTMLDivElement>;
  className?: string;
  /** One or more TileGroup. */
  children: ReactNode;
}

/** The scroller of a collection of tiles. The arrow keys walk through all of its groups. */
export function TileGrid({ place, min = 208, onInspect, end, className, children }: TileGridProps) {
  const watch = useInspection(onInspect);
  const restore = useCallback(
    (box: HTMLDivElement | null) => {
      if (!box) return;
      box.scrollTop = PLACES.get(place) ?? 0;
      return () => {
        PLACES.set(place, box.scrollTop);
      };
    },
    [place],
  );
  return (
    <motion.div
      ref={restore}
      layoutScroll
      role="presentation"
      {...watch}
      style={{ "--min": `${String(min)}px` }}
      className={cn("min-h-0 flex-1 scroll-fade overflow-y-auto overscroll-contain px-4 py-3", className)}
    >
      {children}
      <div ref={end} aria-hidden />
    </motion.div>
  );
}

interface TileGroupProps {
  /** What the group holds, such as 已釘選. */
  label: string;
  /** Shows the name and the number as a line that folds the group. A collection without groups leaves it out. */
  head?: {
    icon?: LucideIcon;
    count: number;
    /** Names the remembered fold. */
    name: string;
  };
  /** From useSortable(), where the owner orders the tiles by hand. */
  sorting?: Sorting;
  children: ReactNode;
}

/** Tiles that belong together. Those that stay glide to their new place, others leave or arrive. */
export function TileGroup({ label, head, sorting, children }: TileGroupProps) {
  const shut = useShut().includes(head?.name ?? "");
  const Icon = head?.icon;
  return (
    <section aria-label={label} className="not-first:mt-4">
      {head && (
        <h2 className="m-0 mb-2 flex items-center gap-3">
          <button
            type="button"
            aria-expanded={!shut}
            onClick={() => {
              setShut([head.name], !shut);
            }}
            className="flex h-7 shrink-0 pressable items-center gap-2 rounded-md px-1 text-data font-semibold text-fg-secondary hover:text-fg"
          >
            <ChevronDown
              aria-hidden
              className={cn(
                "size-3.5 transition-[rotate] duration-(--duration-spring-snappy) ease-(--ease-spring-snappy)",
                shut && "-rotate-90",
              )}
            />
            {Icon && <Icon aria-hidden className="size-3.5 text-brand-cyan" />}
            {label}
            <Ticker className="font-normal text-fg-tertiary">{String(head.count)}</Ticker>
          </button>
          <span aria-hidden className="h-px flex-1 bg-line-subtle" />
        </h2>
      )}
      {!shut && (
        <ul
          aria-label={label}
          {...sorting?.list}
          className="m-0 grid list-none auto-rows-max grid-cols-[repeat(auto-fill,minmax(min(100%,var(--min)),1fr))] gap-3 p-0"
        >
          <AnimatePresence mode="popLayout">{children}</AnimatePresence>
        </ul>
      )}
    </section>
  );
}

/** The line under a tile's name: words that shorten on the left, one short value on the right. */
export function TileNote({ children, value }: { children: ReactNode; value?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2 text-caption text-fg-tertiary">
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {value !== undefined && <span className="machine max-w-1/2 shrink-0 truncate">{value}</span>}
    </span>
  );
}

interface TileProps {
  /** The collection it belongs to. It names the record for the archive. */
  scope: string;
  id: string;
  name: string;
  /** Its own address. A click opens it here, a middle click or ⌘ in a new tab. */
  href: string;
  /** Position in the grid. It staggers the first appearance. */
  index: number;
  /** Changes with the filter and the order, so only then do tiles glide to new places. */
  version: string;
  /** Its details stand beside the grid. */
  current?: boolean;
  /** Chosen for a batch. */
  selected?: boolean;
  /** It is in the owner's hand, so its place shows the empty frame. */
  held?: boolean;
  /** It came since the owner was last here, see ui/news.ts. */
  fresh?: boolean;
  /** The picture: an img, a canvas or a drawn svg. It fills a 16:9 frame. */
  media: ReactNode;
  /** Small facts over the picture, such as a length. */
  hud?: ReactNode;
  /** More entries for its one button, such as pin or rename. */
  menu?: ReactNode;
  /** The checkbox, Shift and a click, and the space bar choose it for a batch. */
  onPick?: (id: string, range: boolean) => void;
  /** One or two lines under the name. */
  children: ReactNode;
}

/** The whole tile opens the item. `media-<id>` joins its picture with <Media> in the opened one. */
export function Tile(props: TileProps) {
  const { scope, id, name, href, index, version, current = false, selected = false, held = false } = props;
  const { fresh = false, media, hud, menu, onPick, children } = props;
  // On its way back from the opened item the picture passes over its neighbors.
  const [flying, setFlying] = useState(false);
  const list = useCollection(scope);
  if (!list.visible(id) && !list.archived(id)) return null;
  const choose = (event: MouseEvent) => {
    if (!onPick || !event.shiftKey) return;
    event.preventDefault();
    onPick(id, true);
  };
  return (
    <motion.li
      data-record={id}
      data-held={held ? "" : undefined}
      onKeyDown={(event) => {
        if (event.key === " " && onPick && event.target instanceof HTMLAnchorElement) {
          event.preventDefault();
          onPick(id, event.shiftKey);
        } else if (!selected) itemShortcut(event, { scope, id, label: name });
      }}
      layout="position"
      layoutDependency={version}
      initial={{ opacity: 0, y: 28, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9, transition: exit }}
      transition={{ ...enter, delay: Math.min(index, 14) * 0.03, layout: smooth }}
      className={cn("min-w-0", flying && "relative z-10")}
    >
      <div
        data-lit=""
        data-entry=""
        data-current={current ? "" : undefined}
        data-selected={selected ? "" : undefined}
        className="group/tile relative tilt rounded-xl border border-line-subtle bg-panel select-none hover:border-line-strong hover:shadow-overlay data-current:border-brand-cyan/70 data-selected:border-action/70 data-selected:bg-brand-gradient-soft"
      >
        <Link
          href={href}
          data-item={id}
          draggable={false}
          onClick={choose}
          className="block w-full rounded-xl p-1.5 text-left text-fg no-underline focus-visible:outline-offset-2"
        >
          <span className="relative block aspect-video rounded-lg bg-stage">
            <motion.span
              layoutId={`media-${id}`}
              layoutDependency={version}
              transition={smooth}
              style={{ borderRadius: 12 }}
              onLayoutAnimationStart={() => {
                setFlying(true);
              }}
              onLayoutAnimationComplete={() => {
                setFlying(false);
              }}
              className="absolute inset-0 overflow-hidden"
            >
              <span className="block size-full transition-[scale] duration-(--duration-spring-smooth) ease-(--ease-spring-smooth) group-hover/tile:scale-108 [&>*]:size-full [&>*]:object-cover">
                {media}
              </span>
            </motion.span>
            {hud !== undefined && (
              <span className="absolute right-1.5 bottom-1.5 max-w-[calc(100%-0.75rem)] truncate rounded-md material-hud px-1.5 text-caption text-fg">
                {hud}
              </span>
            )}
          </span>
          <span className="block px-1.5 pt-2 pb-1">
            <span className="flex min-w-0 items-center gap-1.5">
              {fresh && <NewMark />}
              <span className="truncate text-data font-medium" title={name}>
                {name}
              </span>
            </span>
            {children}
          </span>
        </Link>
        <ItemTools scope={scope} id={id} label={name} at="corner" picks={onPick === undefined}>
          {menu}
        </ItemTools>
        {onPick && (
          <Checkbox
            aria-label={`選取 ${name}`}
            checked={selected}
            readOnly
            data-still=""
            onClick={(event) => {
              onPick(id, event.shiftKey);
            }}
            className="absolute! top-3 left-3 z-4 bg-sunken/80 opacity-0 transition-opacity group-hover/tile:opacity-100 group-data-selected/tile:opacity-100 focus-visible:opacity-100 in-data-picking:opacity-100"
          />
        )}
      </div>
    </motion.li>
  );
}

/** The same picture in the opened item. It flies in from the tile and back again. */
export function Media({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  return (
    <motion.div
      layoutId={`media-${id}`}
      transition={smooth}
      style={{ borderRadius: 12 }}
      className={cn("relative aspect-video overflow-hidden bg-stage [&>*]:size-full [&>*]:object-cover", className)}
    >
      {children}
    </motion.div>
  );
}
