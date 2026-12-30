/*
 * Tells the element under the pointer where the pointer is. The stylesheet draws the light and the lean from that,
 * for everything with data-lit, so no component needs a handler of its own.
 */
export function trackPointer(root: HTMLElement): () => void {
  let lit: HTMLElement | null = null;
  const leave = () => {
    lit?.style.removeProperty("--px");
    lit?.style.removeProperty("--py");
    lit = null;
  };
  const move = (event: PointerEvent) => {
    const next = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-lit]") : null;
    if (next !== lit) leave();
    if (!next) return;
    lit = next;
    const box = next.getBoundingClientRect();
    next.style.setProperty("--px", ((event.clientX - box.left) / box.width).toFixed(3));
    next.style.setProperty("--py", ((event.clientY - box.top) / box.height).toFixed(3));
  };
  root.addEventListener("pointermove", move, { passive: true });
  root.addEventListener("pointerleave", leave);
  return () => {
    leave();
    root.removeEventListener("pointermove", move);
    root.removeEventListener("pointerleave", leave);
  };
}
