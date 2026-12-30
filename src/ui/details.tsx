/* Item details: a dialog that grows out of the activated item and shrinks back to it. */
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Dialog } from "radix-ui";
import { type ReactNode, useCallback, useEffect, useRef } from "react";
import { Button, Tip } from "./controls";
import { cn, DIALOG, SCRIM, TOOL_BUTTON } from "./look";
import { base, enter, exit } from "./motion";
import { FoldLayer } from "./panes";

/** Radix writes an inline pointer-events value, so a closing layer needs the important modifier. */
const CLOSING = "data-[state=closed]:pointer-events-none!";

const openerOf = (item: string) => document.querySelector<HTMLElement>(`[data-item="${CSS.escape(item)}"]`);

/** Points the dialog at the item it belongs to. */
function aim(dialog: HTMLElement, item: string) {
  const opener = openerOf(item);
  opener?.scrollIntoView({ block: "nearest" });
  const box = (opener?.closest("tr, li") ?? opener)?.getBoundingClientRect();
  if (!box) return;
  const x = box.left + box.width / 2 - window.innerWidth / 2;
  const y = box.top + box.height / 2 - window.innerHeight / 2;
  dialog.style.transformOrigin = `calc(50% + ${x.toFixed(0)}px) calc(50% + ${y.toFixed(0)}px)`;
}

interface DetailsDialogProps {
  /** The opened item, or null. Another item changes the open dialog in place. */
  item: string | null;
  onClose: () => void;
  /** Classes for another width, such as "max-w-5xl". */
  className?: string;
  closeLabel?: string;
  children: ReactNode;
}

/** Motion owns presence. The primitive owns the focus trap, Escape and modality. */
export function DetailsDialog({ item, onClose, className, children, closeLabel = "關閉" }: DetailsDialogProps) {
  const lastRef = useRef<string | null>(null);
  useEffect(() => {
    // The primitive would return focus only after the exit, and only to its own trigger.
    if (item === null && lastRef.current !== null)
      (openerOf(lastRef.current) ?? document.getElementById("page-title"))?.focus({ preventScroll: true });
    lastRef.current = item;
  }, [item]);
  const surface = useCallback(
    (dialog: HTMLDivElement | null) => {
      if (dialog && item !== null) aim(dialog, item);
    },
    [item],
  );
  return (
    <Dialog.Root
      open={item !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AnimatePresence>
        {item !== null && (
          <Dialog.Portal key="details" forceMount>
            <Dialog.Overlay asChild>
              <motion.div
                className={cn(SCRIM, CLOSING)}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: exit }}
                transition={base}
              />
            </Dialog.Overlay>
            <Dialog.Content
              asChild
              onOpenAutoFocus={(event) => {
                // The dialog itself takes focus, so no control looks chosen and Tab starts at the top.
                event.preventDefault();
                if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true });
              }}
              onKeyDown={(event) => {
                // An open name tip is the top layer and takes Escape for itself. One press must still close the dialog.
                if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
                if (document.querySelector("[data-tip]")) onClose();
              }}
              onInteractOutside={(event) => {
                // Notices lie above the dialog. Answering one leaves it open.
                if (event.target instanceof Element && event.target.closest("[data-notices]")) event.preventDefault();
              }}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
              }}
            >
              <motion.div
                ref={surface}
                className={cn(DIALOG, "max-w-4xl", className, CLOSING)}
                initial={{ opacity: 0, scale: 0.88 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94, transition: exit }}
                transition={enter}
              >
                <FoldLayer>{children}</FoldLayer>
                <Tip label={closeLabel}>
                  <Dialog.Close
                    aria-label={closeLabel}
                    className={cn(TOOL_BUTTON, "absolute top-4 right-4 size-8 [&_svg]:size-4")}
                  >
                    <X aria-hidden />
                  </Dialog.Close>
                </Tip>
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

interface DetailsHeaderProps {
  name: string;
  /** One line under the name, such as a PathText. */
  note?: ReactNode;
  /** A Badge for its state, or for the kind of a file when the name does not tell it. */
  status?: ReactNode;
  children?: ReactNode;
}

/** Names the dialog. `status` follows the name, children sit on the right. */
export function DetailsHeader({ name, note, status, children }: DetailsHeaderProps) {
  return (
    <header className="flex shrink-0 items-center gap-3 px-6 pt-5 pr-16 pb-4">
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <Dialog.Title className="machine m-0 min-w-0 truncate text-section font-semibold" title={name}>
            {name}
          </Dialog.Title>
          <span className="shrink-0">{status}</span>
        </div>
        {note !== undefined && (
          <Dialog.Description asChild>
            <div className="truncate text-data text-fg-secondary">{note}</div>
          </Dialog.Description>
        )}
      </div>
      {children}
    </header>
  );
}

interface DetailsFooterProps {
  /** The items in the order on screen, and the opened one. */
  ids: readonly string[];
  item: string;
  onStep: (id: string) => void;
  /** The actions of the item. */
  children?: ReactNode;
}

/** Steps through the list with buttons or the arrow keys, without closing the dialog. */
export function DetailsFooter({ ids, item, onStep, children }: DetailsFooterProps) {
  const at = ids.indexOf(item);
  const before = ids[at - 1];
  const after = at === -1 ? undefined : ids[at + 1];
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest("input, textarea, [role=slider], [role=tablist]"))
        return;
      const next = { ArrowLeft: before, ArrowRight: after }[event.key];
      if (next !== undefined) onStep(next);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [before, after, onStep]);
  return (
    <footer className="flex shrink-0 items-center gap-2 border-t border-line-subtle px-6 py-4">
      <Button
        size="icon-sm"
        variant="quiet"
        icon={ChevronLeft}
        className="-ml-2"
        aria-label="上一個"
        disabled={before === undefined}
        onClick={() => {
          if (before !== undefined) onStep(before);
        }}
      />
      <Button
        size="icon-sm"
        variant="quiet"
        icon={ChevronRight}
        aria-label="下一個"
        disabled={after === undefined}
        onClick={() => {
          if (after !== undefined) onStep(after);
        }}
      />
      {at !== -1 && (
        <span className="machine text-caption text-fg-tertiary">
          {at + 1} / {ids.length}
        </span>
      )}
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </footer>
  );
}
