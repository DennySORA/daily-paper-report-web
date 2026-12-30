/* Where every view of a desk lives, so that a panel can open another one, on its own or beside other panels. */
import { navigate } from "../ui/route";

const hrefs = new Map<string, string>();

/** The desk hands in all its views, each as "panel/view" with its address. */
export function setPlaces(places: readonly (readonly [id: string, href: string])[]): void {
  hrefs.clear();
  for (const [id, href] of places) hrefs.set(id, href);
}
/** Such as openView("logs", "scan"). */
export function openView(panel: string, view: string): void {
  const href = hrefs.get(`${panel}/${view}`);
  if (href !== undefined) navigate(href);
}
