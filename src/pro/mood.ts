/* What the scene behind a desk knows about the work: quicker while something runs, one ring for a success, red after a failure. */
import type { Activity } from "../scenes/stage";
import { createStore } from "../ui/store";

export const mood = createStore<{ activity: Activity; successes: number }>({ activity: "idle", successes: 0 });

export const setActivity = (activity: Activity): void => {
  if (mood.get().activity !== activity) mood.set({ activity });
};
export const succeed = (): void => {
  mood.set(({ successes }) => ({ successes: successes + 1 }));
};
