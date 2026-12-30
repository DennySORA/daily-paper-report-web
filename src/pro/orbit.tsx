/*
 * 3D inside a pane, for the few facts that need three axes: load per core over time, connections between two sides and
 * a port. Drag turns, Shift moves, the wheel comes closer, a double click returns. Load the page part that uses it with
 * lazy(), because it brings three with it.
 */
import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "../ui/look";
import { clamp } from "./frame";
import { OrbitEngine, type OrbitSpace, type OrbitSubject, type OrbitView } from "./orbit-engine";

interface OrbitProps {
  /** What it shows, in words. */
  label: string;
  /** Where the camera stands. Another value glides there. Keep the object the same while nothing should move. */
  view: OrbitView;
  /** Builds the subject once. Keep the function the same, or everything is built again. */
  build: (space: OrbitSpace) => OrbitSubject;
  onPick?: (hit: number | null) => void;
  /** The facts beside the pointer, for what `hit` of the subject returned. */
  card?: (hit: number) => ReactNode;
  className?: string;
}

export function Orbit({ label, view, build, onPick, card, className }: OrbitProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<OrbitEngine>(null);
  const viewRef = useRef(view);
  const pickRef = useRef(onPick);
  const [hot, setHot] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    pickRef.current = onPick;
  });
  useEffect(() => {
    if (!hostRef.current) return;
    const engine = new OrbitEngine(hostRef.current, viewRef.current, {
      build,
      onHover: (hit, x, y) => {
        setHot(hit);
        const [box, host] = [cardRef.current, hostRef.current];
        if (!box || !host) return;
        const left = clamp(x + 14, 4, Math.max(4, host.clientWidth - box.offsetWidth - 4));
        const top = clamp(y + 12, 4, Math.max(4, host.clientHeight - box.offsetHeight - 4));
        box.style.transform = `translate(${left.toFixed(0)}px, ${top.toFixed(0)}px)`;
      },
      onPick: (hit) => pickRef.current?.(hit),
      onFail: () => {
        setFailed(true);
      },
    });
    engineRef.current = engine;
    return () => {
      engineRef.current = null;
      engine.close();
    };
  }, [build]);
  useEffect(() => {
    if (viewRef.current === view) return;
    viewRef.current = view;
    engineRef.current?.go(view);
  }, [view]);
  return (
    <div
      ref={hostRef}
      role="img"
      aria-label={label}
      className={cn(
        "well size-full bg-[radial-gradient(58%_44%_at_50%_78%,rgb(62_137_255_/_0.2),transparent_74%),radial-gradient(40%_36%_at_82%_92%,rgb(171_123_255_/_0.16),transparent_76%)]",
        className,
      )}
    >
      {failed && (
        <p className="m-0 grid h-full place-content-center text-data text-fg-secondary">這台電腦現在畫不出 3D</p>
      )}
      {card && (
        <div
          ref={cardRef}
          hidden={hot === null}
          className="pointer-events-none absolute top-0 left-0 z-10 w-max max-w-80 rounded-md border border-action/45 bg-overlay/95 px-2.5 py-2 text-caption shadow-popover"
        >
          {hot !== null && card(hot)}
        </div>
      )}
    </div>
  );
}
