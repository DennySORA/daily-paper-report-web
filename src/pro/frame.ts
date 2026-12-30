/* One animation loop for every canvas and moving value. It stops by itself when nothing listens. */
type Run = (time: number, delta: number) => void;

const runs = new Set<Run>();
let last = 0;
let request = 0;

function beat(now: number) {
  const delta = Math.min(0.1, (now - last) / 1000);
  last = now;
  for (const run of runs) run(now / 1000, delta);
  request = runs.size > 0 ? requestAnimationFrame(beat) : 0;
}

/** Calls back once a frame with the seconds since the start and since the frame before. Returns the way to stop. */
export function onFrame(run: Run): () => void {
  runs.add(run);
  if (request === 0) {
    last = performance.now();
    request = requestAnimationFrame(beat);
  }
  return () => {
    runs.delete(run);
  };
}

export const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
export const mix = (from: number, to: number, share: number): number => from + (to - from) * share;
