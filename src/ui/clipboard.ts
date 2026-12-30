/* Text to the clipboard. A page that is opened from another machine over plain http has no `navigator.clipboard`. */
import { notify } from "./notices";

const copyByEvent = (text: string): boolean => {
  const allow = (event: Event) => {
    event.preventDefault();
  };
  const give = (event: ClipboardEvent) => {
    event.clipboardData?.setData("text/plain", text);
    event.preventDefault();
    event.stopImmediatePropagation(); // an editor on the page would put its own selection there
  };
  document.addEventListener("beforecopy", allow, true); // Chrome copies without a selection only then
  document.addEventListener("copy", give, true);
  // The typings call it old. It is the only way on such a page, and it moves neither focus nor selection.
  const page: { readonly execCommand?: (command: string) => boolean } = document;
  const copied = page.execCommand?.("copy") === true;
  document.removeEventListener("beforecopy", allow, true);
  document.removeEventListener("copy", give, true);
  return copied;
};

/** Call it in the click itself. It rejects when the browser refuses, so say that too. */
export async function copyText(text: string): Promise<void> {
  const browser: { readonly clipboard?: Clipboard } = navigator; // the typings say that it is always there
  if (browser.clipboard !== undefined) await browser.clipboard.writeText(text);
  else if (!copyByEvent(text)) throw new Error("The browser did not copy.");
}
/** The same with its answer in a notice, for menu items and other places without room for one. */
export function copyAndTell(text: string, done: string): void {
  copyText(text).then(
    () => {
      notify({ tone: "success", title: done });
    },
    () => {
      notify({ tone: "danger", title: "瀏覽器不讓這一頁複製", ...(text.length <= 120 && { body: text }) });
    },
  );
}
