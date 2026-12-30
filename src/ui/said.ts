/* What the page or a tab says above a region already, so that no head below repeats it. */
import { createContext, use, useMemo } from "react";

export const SaidContext = createContext<readonly string[]>([]);
/** The value for everything below a place or a tab: the labels around it and its own one while that is visible. */
export function useSaying(label: string | undefined): readonly string[] {
  const around = use(SaidContext);
  return useMemo(() => (label === undefined ? around : [...around, label]), [around, label]);
}
/** True when the screen says these words already. A head then keeps its title for screen readers only. */
export const useSaid = (title: string): boolean => use(SaidContext).includes(title);
