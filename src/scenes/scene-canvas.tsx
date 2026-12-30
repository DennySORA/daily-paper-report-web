/*
 * The living background: one canvas behind every page. It takes no room on a page. Load it with lazy() inside Suspense,
 * so first paint never waits for three.
 */
import { useEffect, useRef } from "react";
import { ambient } from "./ambient";
import { type Activity, Stage } from "./stage";

interface SceneCanvasProps {
  /** The index of the current place. The camera eases to a viewpoint of its own for each. */
  view?: number;
  activity?: Activity;
  /** The number of finished actions. Each increase sends one pulse through the scene. */
  successes?: number;
  /** How bright it is, 0 to 1. */
  light?: number;
}

export default function SceneCanvas({ view = 0, activity = "idle", successes = 0, light = 1 }: SceneCanvasProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage>(null);
  useEffect(() => {
    if (!boxRef.current) return;
    const live = new Stage(boxRef.current, ambient);
    stageRef.current = live;
    return () => {
      stageRef.current = null;
      live.dispose();
    };
  }, []);
  useEffect(() => {
    stageRef.current?.setView(view);
  }, [view]);
  useEffect(() => {
    stageRef.current?.setActivity(activity);
  }, [activity]);
  useEffect(() => {
    if (successes > 0) stageRef.current?.succeed();
  }, [successes]);
  return (
    <div
      ref={boxRef}
      aria-hidden
      style={{ opacity: light }}
      className="absolute inset-0 transition-opacity duration-(--duration-slow)"
    />
  );
}
