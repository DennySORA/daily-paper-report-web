/*
 * What folds away. Only the middle of a view always stays: every region around it carries a button in its head, leaves a
 * strip that brings it back, and is still folded tomorrow. The keys [ and ] fold one side, and \ leaves only the middle.
 */
import { createContext, type RefObject, useEffect } from "react";
import { useKeys } from "./keys";
import { read, write } from "./remember";
import { createStore, useStore } from "./store";

/** Where a region lies, seen from the middle. */
export type FoldSide = "start" | "end" | "top" | "bottom";
export interface Fold {
  /** Remembered under this name, such as "logs.found.facets". */
  id: string;
  label: string;
  at: FoldSide;
}

/** What the keys reach together: the page, or one dialog that lies over it. */
type Layer = Element | null;
const layerOf = (inside: EventTarget | null | undefined): Layer =>
  inside instanceof Element ? inside.closest("[role=dialog]") : null;

const KEY = "folds";
/** The places of the app, which fold to their icons. */
export const PLACES = "shell.places";
const folds = createStore<{
  shut: readonly string[];
  /** The regions around the middle that are on screen now. */
  around: readonly (Fold & { layer: Layer })[];
  /** What stood open before only the middle was left. */
  last: readonly string[];
}>({ shut: read<readonly string[]>(KEY, []), around: [], last: [] });

/** Folds regions or brings them back, from anywhere: setShut(["agents.work.side"], false) before the page points there. */
export function setShut(ids: readonly string[], shut: boolean): void {
  const { shut: before } = folds.get();
  if (ids.every((id) => before.includes(id) === shut)) return;
  folds.set((now) => {
    const others = now.shut.filter((id) => !ids.includes(id));
    return { shut: shut ? [...others, ...ids] : others };
  });
  write(KEY, folds.get().shut);
}
export const useShut = (): readonly string[] => useStore(folds, ({ shut }) => shut);

/** Puts a region within reach of the keys and of the switch in the bar while it is on screen. */
export function useAround({ id, label, at }: Fold, direct = true, cellRef?: RefObject<Element | null>): void {
  useEffect(() => {
    if (!direct) return;
    const fold = { id, label, at, layer: layerOf(cellRef?.current) };
    folds.set(({ around }) => ({ around: [...around, fold] }));
    return () => {
      folds.set(({ around }) => ({ around: around.filter((other) => other !== fold) }));
    };
  }, [id, label, at, direct, cellRef]);
}

/** Folds one side of the view, or brings it back. The places of the app answer only when the view has nothing there. */
function foldSide(side: FoldSide, layer: Layer): void {
  const { around, shut } = folds.get();
  const all = around.filter((fold) => fold.at === side && fold.layer === layer).map(({ id }) => id);
  const own = all.filter((id) => id !== PLACES);
  const ids = own.length > 0 ? own : all;
  setShut(
    ids,
    ids.some((id) => !shut.includes(id)),
  );
}
/** Leaves only the middle, or brings back what stood around it before. */
export function onlyMiddle(layer: Layer = null): void {
  const { around, shut, last } = folds.get();
  const ids = around.filter((fold) => fold.layer === layer).map(({ id }) => id);
  const open = ids.filter((id) => !shut.includes(id));
  if (open.length > 0) {
    folds.set({ last: [...last.filter((id) => !ids.includes(id)), ...open] });
    setShut(open, true);
  } else {
    const back = ids.filter((id) => last.includes(id));
    setShut(back.length > 0 ? back : ids, false);
  }
}
/** Whether anything stands around the middle of the page now. */
export const useMiddle = (): "alone" | "surrounded" | "whole" =>
  useStore(folds, ({ around, shut }) => {
    const page = around.filter(({ layer }) => layer === null);
    if (page.length === 0) return "whole";
    return page.every(({ id }) => shut.includes(id)) ? "alone" : "surrounded";
  });

export const FOLD_KEYS: Readonly<Partial<Record<FoldSide, string>>> = { start: "[", end: "]" };
/** The keys belong to the layer in which they are pressed, so a dialog never folds the page under it. */
export function useFoldKeys(): void {
  useKeys(
    {
      "[": ({ target }) => {
        foldSide("start", layerOf(target));
      },
      "]": ({ target }) => {
        foldSide("end", layerOf(target));
      },
      "\\": ({ target }) => {
        onlyMiddle(layerOf(target));
      },
    },
    true,
    "dialog",
  );
}

/** The regions around a head, the nearest first. Each takes the first head it is offered for its button. */
export interface FoldRegion {
  shut: boolean;
  offer: (slot: HTMLElement) => () => void;
}
export const FoldContext = createContext<readonly FoldRegion[]>([]);
