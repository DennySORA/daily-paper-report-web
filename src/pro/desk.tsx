/*
 * The shell of professional panels: views at the top, live readings beside them, the whole window for the work. One
 * panel is a product of its own. Several stand side by side, and each keeps its views, its readings and its action.
 */
import type { LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ComponentType, lazy, Suspense, useEffect, useState } from "react";
import { Link, Tip } from "../ui/controls";
import { useFoldKeys } from "../ui/fold";
import { useKeys } from "../ui/keys";
import { cn } from "../ui/look";
import { snappy } from "../ui/motion";
import { Organizer } from "../ui/organizer";
import { MiddleSwitch } from "../ui/panes";
import { placeAt, usePath, usePlaceKeys } from "../ui/route";
import { SaidContext, useSaying } from "../ui/said";
import { Frame, Ground } from "../ui/shell";
import { useStore } from "../ui/store";
import { TaskDock } from "../ui/task-dock";
import { NoticeBell, NoticeStack } from "../ui/toasts";
import { redoLast, undoLast } from "./history";
import { mood } from "./mood";
import { setPlaces } from "./places";

const SceneCanvas = lazy(() => import("../scenes/scene-canvas"));

export interface DeskView {
  id: string;
  label: string;
  icon: LucideIcon;
  page: ComponentType;
  /** A live number behind the label, such as how many cases wait. It renders nothing when there are none. */
  badge?: ComponentType;
  /** The left part of the strip below, such as the keys of this view. */
  foot?: ComponentType;
}
export interface DeskPanel {
  id: string;
  name: string;
  icon: LucideIcon;
  views: readonly [DeskView, ...DeskView[]];
  /** <Vital> readings for the bar. */
  status: ComponentType;
  /** The one main action, a primary Button of size xs. */
  action?: ComponentType;
}
interface DeskProps {
  /** The name of the product. */
  name: string;
  panels: readonly [DeskPanel, ...DeskPanel[]];
}

export function Desk({ name, panels }: DeskProps) {
  const path = usePath();
  const places = panels.flatMap((panel) =>
    panel.views.map((view, index) => {
      const root = panels.length > 1 ? `/${panel.id}` : "";
      return { panel, view, href: index === 0 ? `${root}/` : `${root}/${view.id}` };
    }),
  );
  const at = Math.max(placeAt(places, path), 0);
  const place = places[at];
  const [seen, setSeen] = useState({ at, from: 1 });
  if (seen.at !== at) setSeen({ at, from: at < seen.at ? -1 : 1 });
  const panel = place?.panel ?? panels[0];
  const view = place?.view ?? panel.views[0];
  const own = places.filter((other) => other.panel === panel);
  usePlaceKeys(own);
  useEffect(() => {
    setPlaces(places.map((other) => [`${other.panel.id}/${other.view.id}`, other.href]));
  });
  useFoldKeys();
  useKeys({
    "mod+z": undoLast,
    "mod+shift+z": redoLast,
  });
  const { activity, successes } = useStore(mood, (state) => state);
  const said = useSaying(own.length > 1 ? view.label : undefined);
  const { status: Status, action: Action } = panel;
  const { page: Page, foot: Foot } = view;
  return (
    <Ground
      className="grid-rows-[48px_minmax(0,1fr)_28px]"
      scene={
        <Suspense>
          <SceneCanvas view={at} activity={activity} successes={successes} />
        </Suspense>
      }
    >
      <header className="relative z-5 flex min-w-0 items-center gap-2 bg-canvas/85 px-2.5">
        <strong className="shrink-0 px-1.5 text-body font-semibold whitespace-nowrap">{name}</strong>
        {panels.length > 1 && (
          <nav
            aria-label="面板"
            className="flex shrink-0 items-center rounded-lg border border-line-strong bg-sunken/70 p-0.5"
          >
            {panels.map((other) => (
              <PanelLink
                key={other.id}
                panel={other}
                current={other === panel}
                named={other === panel && !own.some(({ view: { label } }) => own.length > 1 && label === other.name)}
              />
            ))}
          </nav>
        )}
        {own.length > 1 && (
          <nav aria-label="畫面" className="flex h-full shrink-0 items-stretch">
            {own.map(({ view: other, href }, index) => (
              <ViewLink key={href} view={other} href={href} current={other === view} number={index + 1} />
            ))}
          </nav>
        )}
        <span className="min-w-0 flex-1" />
        {Action && <Action />}
        {/* A reading that does not fit goes into a second line, out of sight, so none is cut in half. The last go first. */}
        <div className="flex h-7 min-w-0 shrink flex-wrap content-start items-center justify-end gap-x-0.5 overflow-clip">
          <Status />
        </div>
        <Organizer />
        <TaskDock />
        <MiddleSwitch />
        <NoticeBell />
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-brand-gradient opacity-50" />
      </header>
      <main id="main-content" className="relative min-h-0 min-w-0">
        <AnimatePresence mode="popLayout" initial={false}>
          <Frame key={`${panel.id}/${view.id}`} from={seen.from}>
            <h1 id="page-title" tabIndex={-1} className="sr-only">
              {view.label}
            </h1>
            <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] p-2 pb-0">
              <SaidContext value={said}>
                <Page />
              </SaidContext>
            </div>
          </Frame>
        </AnimatePresence>
        <NoticeStack />
      </main>
      <footer className="relative flex min-w-0 items-center gap-4 bg-linear-to-t from-canvas/90 to-canvas/40 px-3 text-caption whitespace-nowrap text-fg-tertiary">
        <div className="flex min-w-0 flex-1 items-center gap-3.5 overflow-hidden">{Foot && <Foot />}</div>
      </footer>
    </Ground>
  );
}

/** One view at the top. A line of light slides under the current one. */
function ViewLink({ view, href, current, number }: { view: DeskView; href: string; current: boolean; number: number }) {
  const { icon: Icon, badge: Badge } = view;
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      aria-keyshortcuts={String(number)}
      className={cn(
        "relative isolate flex items-center gap-1.5 px-3.5 text-data font-medium whitespace-nowrap no-underline hover:text-fg focus-visible:-outline-offset-4",
        current ? "text-white" : "text-fg-secondary",
      )}
    >
      {current && (
        <motion.span
          aria-hidden
          layoutId="desk-view"
          transition={snappy}
          className="absolute inset-0 -z-10 bg-[radial-gradient(60%_78%_at_50%_100%,rgb(62_137_255_/_0.38),transparent)] after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-brand-gradient"
        />
      )}
      <Icon
        aria-hidden
        className={cn("size-4", current && "text-brand-cyan drop-shadow-[0_0_5px_rgb(73_207_255_/_0.7)]")}
      />
      {view.label}
      {Badge && <Badge />}
    </Link>
  );
}

/** The current one says its name, unless one of its views beside it says the same word. */
function PanelLink({ panel, current, named }: { panel: DeskPanel; current: boolean; named: boolean }) {
  const Icon = panel.icon;
  return (
    <Tip label={named ? undefined : panel.name} side="bottom">
      <Link
        href={`/${panel.id}/`}
        aria-current={current ? "true" : undefined}
        aria-label={panel.name}
        className={cn(
          "relative isolate flex h-6.5 items-center gap-1.5 rounded-md px-2 text-data font-medium whitespace-nowrap no-underline hover:text-fg",
          current ? "text-white" : "text-fg-secondary",
        )}
      >
        {current && (
          <motion.span
            aria-hidden
            layoutId="desk-panel"
            transition={snappy}
            className="absolute inset-0 -z-10 rounded-md border border-action/50 bg-brand-gradient-soft shadow-[0_0_14px_-5px_rgb(62_137_255_/_0.9)]"
          />
        )}
        <Icon aria-hidden className={cn("size-[15px]", current && "text-brand-cyan")} />
        {named && panel.name}
      </Link>
    </Tip>
  );
}
