/*
 * The application shell: scene, glass sidebar, status strip, page transitions and notices. A desk of professional panels
 * has its places at the top instead, see pro/desk.tsx.
 */
import { ChevronDown, type LucideIcon, PanelLeft } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Tooltip } from "radix-ui";
import { type ElementType, type ReactNode, useEffect, useRef, useState } from "react";
import { Link, Ticker, Tip } from "./controls";
import { redoLast, undoLast } from "../pro/history";
import { PLACES, setShut, useAround, useFoldKeys, useShut } from "./fold";
import { useKeys } from "./keys";
import { cn, STATUS_READING, TONE, type Tone } from "./look";
import { fast, leave, smooth, snappy } from "./motion";
import { Organizer } from "./organizer";
import { MiddleSwitch } from "./panes";
import { trackPointer } from "./pointer";
import { placeAt, usePlaceKeys } from "./route";
import { NoticeBell, NoticeStack } from "./toasts";

const BACKDROP = { backgroundImage: "var(--gradient-space)" };
const STOPS = [
  ["cyan", 0],
  ["blue", 0.36],
  ["iris", 0.68],
  ["violet", 1],
] as const;

/** Strokes the current icon. Never hide this svg with display none, because that can disable the gradient. */
function BrandStroke() {
  return (
    <svg aria-hidden width="0" height="0" className="absolute size-0 overflow-hidden">
      <linearGradient id="brand-gradient" gradientUnits="userSpaceOnUse" x1="2" y1="2" x2="22" y2="22">
        {STOPS.map(([stop, offset]) => (
          <stop key={stop} offset={offset} style={{ stopColor: `var(--color-brand-${stop})` }} />
        ))}
      </linearGradient>
    </svg>
  );
}

/** The head over entries of the menu that belong together. */
export interface PlaceGroup {
  label: string;
  icon: LucideIcon;
  /** What the head still tells while the group is folded. */
  count?: number;
}
export interface Place {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Live, such as how many jobs wait. */
  count?: number;
  /** How many of them came since the owner was last there, see ui/news.ts. */
  news?: number;
  /** Work runs there right now. */
  live?: boolean;
  /** Neighbors with the same group stand under one head. Each group folds by itself and stays as the owner left it. */
  group?: PlaceGroup;
  /** Stays at the foot of the menu while the rest scrolls, such as 設定. */
  foot?: boolean;
  /**
   * The same word for places that are one page with other content, such as the categories of a collection. Going from one
   * to another keeps the page with its search, its order and its selection.
   */
  view?: string;
}

/** What every shell stands on: the scene, the light under the pointer and the tips. */
export function Ground({ scene, className, children }: { scene?: ReactNode; className: string; children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [lit, setLit] = useState(false);
  useEffect(() => {
    // The first shader compile can hold a frame, so the scene waits until the page has arrived.
    const timer = setTimeout(() => {
      setLit(true);
    }, 500);
    const release = rootRef.current ? trackPointer(rootRef.current) : undefined;
    return () => {
      clearTimeout(timer);
      release?.();
    };
  }, []);
  return (
    <Tooltip.Provider delayDuration={300} disableHoverableContent>
      <div ref={rootRef} className={cn("relative grid h-dvh overflow-clip text-fg", className)}>
        <div aria-hidden className="pointer-events-none fixed inset-0 bg-canvas" style={BACKDROP}>
          {lit && scene}
        </div>
        <BrandStroke />
        {children}
      </div>
    </Tooltip.Provider>
  );
}

interface ShellProps {
  /** The current pathname. */
  path: string;
  places: readonly Place[];
  /** Another router's link, for { href, className, aria-current, children }. */
  link?: ElementType;
  /** The name of the product, one line above the places. */
  name: string;
  /** The live readings in the strip above every page. The bell sits at its right end. */
  status: ReactNode;
  /** The lazy scene. */
  scene?: ReactNode;
  children: ReactNode;
}

export function Shell({ path, places, link = Link, name, status, scene, children }: ShellProps) {
  const at = placeAt(places, path);
  // A page comes from below when its place is further down in the sidebar, otherwise from above.
  const [seen, setSeen] = useState({ path, at, from: 1 });
  if (seen.path !== path) setSeen({ path, at, from: at < seen.at ? -1 : 1 });
  usePlaceKeys(places);
  useFoldKeys();
  useKeys({ "mod+z": undoLast, "mod+shift+z": redoLast });
  return (
    <Ground scene={scene} className="grid-cols-[auto_minmax(0,1fr)]">
      <SideNav at={at} places={places} link={link} name={name} />
      <div className="grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)]">
        <header className="relative flex h-12 items-center gap-2 border-b border-line-subtle bg-canvas/85 px-5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">{status}</div>
          <Organizer />
          <MiddleSwitch />
          <NoticeBell />
          <span aria-hidden className="absolute inset-x-0 -bottom-px h-px bg-brand-gradient opacity-40" />
        </header>
        <main id="main-content" className="relative min-h-0 min-w-0">
          <AnimatePresence mode="popLayout" initial={false}>
            <Frame key={places[at]?.view ?? path} from={seen.from}>
              {children}
            </Frame>
          </AnimatePresence>
          <NoticeStack />
        </main>
      </div>
    </Ground>
  );
}

/** One page on its way in or out. The new page answers input at once. */
export function Frame({ from, ref, children }: { from: number; ref?: React.Ref<HTMLDivElement>; children: ReactNode }) {
  const frameRef = useRef<HTMLDivElement>(null);
  // The first page neither waits for another one to leave nor takes the focus from the browser.
  const [follows] = useState(() => document.querySelector("[data-page]") !== null);
  useEffect(() => {
    if (follows) frameRef.current?.querySelector<HTMLElement>("#page-title")?.focus({ preventScroll: true });
  }, [follows]);
  return (
    <motion.div
      ref={ref}
      data-page=""
      style={{ "--from": from, "--wait": follows ? "30ms" : "0ms" }}
      className="h-full"
      exit={{ opacity: 0, y: from * -36, transition: leave }}
      transition={smooth}
    >
      <div ref={frameRef} className="h-full">
        {children}
      </div>
    </motion.div>
  );
}

interface Entry {
  place: Place;
  index: number;
}
/** Neighbors of one group share a section. */
function sectionsOf(entries: readonly Entry[]): { group: PlaceGroup | undefined; entries: Entry[] }[] {
  const sections: { group: PlaceGroup | undefined; entries: Entry[] }[] = [];
  for (const entry of entries) {
    const last = sections.at(-1);
    if (last && last.group?.label === entry.place.group?.label) last.entries.push(entry);
    else sections.push({ group: entry.place.group, entries: [entry] });
  }
  return sections;
}
const foldOf = (group: string) => `${PLACES}.${group}`;
const ROW =
  "relative isolate flex h-10 w-full shrink-0 pressable items-center gap-3 rounded-lg px-[11px] text-body whitespace-nowrap no-underline focus-visible:-outline-offset-2";

function SideNav({
  at,
  places,
  link: Anchor = "a",
  name,
}: Pick<ShellProps, "places" | "link" | "name"> & { at: number }) {
  const shut = useShut();
  const rail = shut.includes(PLACES);
  useAround({ id: PLACES, label: "側欄", at: "start" });
  const [hovered, setHovered] = useState<string | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const home = places[at]?.group?.label;
  useEffect(() => {
    const show = () => {
      navRef.current?.querySelector("[aria-current=page]")?.scrollIntoView({ block: "nearest" });
    };
    // Whoever arrives at a place sees it in the menu. The owner can fold its group again afterwards.
    if (home !== undefined) setShut([foldOf(home)], false);
    show();
    const timer = setTimeout(show, 400);
    return () => {
      clearTimeout(timer);
    };
  }, [at, home]);
  const text = cn("truncate transition-opacity duration-(--duration-slow)", rail && "opacity-0");
  const entries = places.map((place, index) => ({ place, index }));
  const row = ({ place, index }: Entry) => (
    <PlaceRow
      key={place.href}
      place={place}
      index={index}
      current={index === at}
      hovered={hovered === place.href}
      onHover={setHovered}
      link={Anchor}
      rail={rail}
      text={text}
    />
  );
  return (
    <aside
      className={cn(
        "relative z-30 flex h-full min-h-0 flex-col overflow-hidden material-sidebar transition-[width] duration-(--duration-slow) ease-standard",
        rail ? "w-16" : "w-58",
      )}
    >
      <div
        className={cn(
          "flex shrink-0 items-center overflow-hidden px-[23px] transition-[height,opacity] duration-(--duration-slow) ease-standard",
          rail ? "h-0 opacity-0" : "h-12",
        )}
      >
        <strong className="truncate text-body font-semibold" title={name}>
          {name}
        </strong>
      </div>
      <nav
        ref={navRef}
        aria-label="主要導覽"
        onPointerLeave={() => {
          setHovered(null);
        }}
        className="flex min-h-0 flex-1 scroll-fade flex-col gap-1 overflow-x-hidden overflow-y-auto px-3 pt-2"
      >
        {sectionsOf(entries.filter(({ place }) => place.foot !== true)).map(({ group, entries: own }, index) => {
          if (!group) return own.map(row);
          const key = foldOf(group.label);
          // The rail has no heads, so there every entry shows.
          const open = rail || !shut.includes(key);
          return (
            <section key={group.label} aria-label={group.label} className="shrink-0">
              {rail ? (
                index > 0 && <hr className="mx-2 my-2 border-line-subtle" />
              ) : (
                <GroupHead
                  group={group}
                  open={open}
                  current={own.some((entry) => entry.index === at)}
                  live={own.some(({ place }) => place.live === true)}
                  news={own[0]?.place.news ?? 0}
                  onToggle={() => {
                    setShut([key], open);
                  }}
                />
              )}
              <div
                inert={!open}
                className={cn(
                  "grid overflow-clip transition-[grid-template-rows] duration-(--duration-spring-smooth) ease-(--ease-spring-smooth)",
                  open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                )}
              >
                <div
                  className={cn(
                    "flex min-h-0 flex-col gap-1 border-l border-transparent transition-[margin,padding] duration-(--duration-slow) ease-standard",
                    !rail && "ml-[15px] border-line-subtle pt-1 pl-1.5",
                  )}
                >
                  {own.map(row)}
                </div>
              </div>
            </section>
          );
        })}
      </nav>
      <div className="grid shrink-0 gap-1 border-t border-line-subtle p-3 pt-2">
        {entries.filter(({ place }) => place.foot === true).map(row)}
        <Tip side="right" label={rail ? "展開側欄" : undefined}>
          <button
            type="button"
            aria-expanded={!rail}
            aria-label={rail ? "展開側欄" : "收合側欄"}
            onClick={() => {
              setShut([PLACES], !rail);
            }}
            className={cn(ROW, "text-fg-secondary hover:bg-white/6 hover:text-fg")}
          >
            <PanelLeft aria-hidden className="size-[18px] shrink-0" />
            <span className={text}>收合側欄</span>
          </button>
        </Tip>
      </div>
    </aside>
  );
}

interface GroupHeadProps {
  group: PlaceGroup;
  open: boolean;
  /** The current place is one of its entries. */
  current: boolean;
  live: boolean;
  news: number;
  onToggle: () => void;
}
/** Folded it still says how much lies in it, that work runs there, and that the owner is in there. */
function GroupHead({ group: { label, icon: Icon, count }, open, current, live, news, onToggle }: GroupHeadProps) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className={cn(ROW, "text-left hover:bg-white/6 hover:text-fg", current ? "text-fg" : "text-fg-secondary")}
    >
      <span className="relative grid shrink-0">
        <Icon aria-hidden className={cn("size-[18px]", current && !open && "text-brand-cyan")} />
        {live && !open && <i aria-hidden className="live-dot absolute! -top-1 -right-1 text-brand-cyan" />}
      </span>
      <span className="flex-1 truncate">{label}</span>
      {!open && <News value={news} />}
      {!open && count !== undefined && count > 0 && (
        <Ticker className="text-caption text-fg-tertiary">{String(count)}</Ticker>
      )}
      <ChevronDown
        aria-hidden
        className={cn(
          "size-3.5 shrink-0 text-fg-tertiary transition-[rotate] duration-(--duration-spring-snappy) ease-(--ease-spring-snappy)",
          !open && "-rotate-90",
        )}
      />
    </button>
  );
}

function News({ value, className }: { value: number; className?: string }) {
  if (value === 0) return null;
  return (
    <span
      title={`上次看過之後加入 ${String(value)} 個`}
      className={cn("text-caption font-medium text-brand-cyan", className)}
    >
      <Ticker>{`+${String(value)}`}</Ticker>
    </span>
  );
}

interface PlaceRowProps {
  place: Place;
  /** Its number on the keyboard, counted from 0. */
  index: number;
  current: boolean;
  hovered: boolean;
  onHover: (href: string) => void;
  link: ElementType;
  rail: boolean;
  text: string;
}
function PlaceRow({ place, index, current, hovered, onHover, link: Anchor, rail, text }: PlaceRowProps) {
  const { href, label, icon: Icon, count, news = 0, live = false } = place;
  return (
    <Tip side="right" label={rail ? label : undefined}>
      <Anchor
        href={href}
        aria-current={current ? "page" : undefined}
        aria-keyshortcuts={index < 9 ? String(index + 1) : undefined}
        style={{ "--i": index }}
        onPointerEnter={() => {
          onHover(href);
        }}
        className={cn(ROW, "animate-rise-in", current ? "font-medium text-fg" : "text-fg-secondary hover:text-fg")}
      >
        {hovered && !current && (
          <motion.span
            layoutId="place-hover"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ ...snappy, opacity: fast }}
            className="absolute inset-0 -z-10 rounded-lg bg-white/6"
          />
        )}
        {current && (
          <motion.span
            layoutId="place-marker"
            transition={snappy}
            className="absolute inset-0 -z-10 rounded-lg border border-action/30 bg-brand-gradient-soft shadow-[inset_0_1px_0_rgb(255_255_255_/_0.06),0_6px_20px_-8px_rgb(62_137_255_/_0.55)] before:absolute before:inset-y-2 before:-left-px before:w-[3px] before:rounded-full before:bg-linear-to-b before:from-brand-cyan before:via-brand-blue before:to-brand-violet before:shadow-glow-sm"
          />
        )}
        <span className="relative grid shrink-0">
          <Icon
            aria-hidden
            className={cn(
              "size-[18px]",
              current && "[stroke:url(#brand-gradient)_var(--color-brand-cyan)] text-brand-cyan",
            )}
          />
          {live && <i aria-hidden className="live-dot absolute! -top-1 -right-1 text-brand-cyan" />}
        </span>
        <span className={cn(text, "flex-1")}>{label}</span>
        <News value={news} className={text} />
        {count !== undefined && count > 0 && (
          <Ticker className={cn(text, "text-caption text-fg-tertiary")}>{String(count)}</Ticker>
        )}
      </Anchor>
    </Tip>
  );
}

interface ReadingProps {
  icon: LucideIcon;
  label: string;
  /** The number rolls when it changes. */
  value?: string;
  tone?: Tone;
  live?: boolean;
}

/** One live fact in the top bar: an icon, a word and a number. */
export function Reading({ icon: Icon, label, value, tone, live = false }: ReadingProps) {
  return (
    <span className={cn(STATUS_READING, tone && TONE[tone])}>
      {live ? <i aria-hidden className="live-dot" /> : <Icon aria-hidden />}
      {label}
      {value !== undefined && <Ticker className="text-fg">{value}</Ticker>}
    </span>
  );
}
