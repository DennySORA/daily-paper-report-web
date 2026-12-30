/* One region of a desk: a dense head with its tools, a body, and a button that lets it grow over the whole view. */
import { ChevronDown, Maximize2, Minimize2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "../ui/controls";
import { setShut, useShut } from "../ui/fold";
import { useKeys } from "../ui/keys";
import { cn, PANEL } from "../ui/look";
import { FoldSlot } from "../ui/panes";
import { useSaid } from "../ui/said";

interface PaneProps {
  /** Out of sight while the tab above says the same. The note and the tools then lead the head. */
  title: string;
  /** Quiet words after the title. They give way before the title does. */
  note?: ReactNode;
  /** Controls of size sm, xs and 2xs at the right end of the head. */
  tools?: ReactNode;
  /** The position among the panes that arrive together. */
  index?: number;
  /** False hides the button that lets the pane grow over the whole view. */
  grows?: boolean;
  /** Folds to its head, remembered under this name. For panes that stand in one column and size to their content. */
  fold?: string;
  className?: string;
  /** Classes of the body, such as "p-3" or "overflow-y-auto". The body takes the height that is left. */
  body?: string;
  children: ReactNode;
}

/** One region of a desk. A double click on its head, or the button there, lets it take the whole view, and Escape gives it back. */
export function Pane(props: PaneProps) {
  const { title, note, tools, index = 0, grows = true, fold, className, body, children } = props;
  const said = useSaid(title);
  // Without a word or a tool the head would be an empty band.
  const bare = said && note === undefined && tools === undefined && fold === undefined && !grows;
  const [large, setLarge] = useState(false);
  const [grown, setGrown] = useState(false);
  const folded = useShut();
  const shut = fold !== undefined && folded.includes(fold);
  const resize = () => {
    setGrown(true);
    setLarge(!large);
  };
  useKeys({ escape: resize }, large);
  return (
    <section
      data-lit=""
      aria-label={title}
      style={{ "--i": index + 1 }}
      className={cn(
        PANEL,
        grown ? "animate-fade-in" : "animate-rise-in",
        className,
        large && "fixed inset-x-2 top-14 bottom-7 z-40 h-auto animate-dialog-in bg-surface shadow-window",
      )}
    >
      {bare ? (
        <h2 className="sr-only">{title}</h2>
      ) : (
        <header
          role="presentation"
          onDoubleClick={(event) => {
            if (grows && !(event.target instanceof Element && event.target.closest("button, a, input, label")))
              resize();
          }}
          className="flex h-9.5 shrink-0 items-center gap-2 pr-1.5 pl-3"
        >
          <h2 className={cn("m-0 truncate text-data font-semibold", said && "sr-only")} title={title}>
            {title}
          </h2>
          {note !== undefined && (
            <div className="min-w-0 shrink-999 truncate text-caption text-fg-tertiary tabular-nums">{note}</div>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {tools}
            {fold !== undefined && (
              <Button
                size="icon-xs"
                variant="quiet"
                aria-label={shut ? `展開${title}` : `收合${title}`}
                aria-expanded={!shut}
                onClick={() => {
                  setShut([fold], !shut);
                }}
              >
                <ChevronDown
                  aria-hidden
                  className={cn(
                    "transition-[rotate] duration-(--duration-spring-snappy) ease-(--ease-spring-snappy)",
                    shut && "-rotate-90",
                  )}
                />
              </Button>
            )}
            {grows && (
              <Button
                size="icon-xs"
                variant="quiet"
                icon={large ? Minimize2 : Maximize2}
                aria-label={large ? "縮回原位" : "放大這一塊"}
                onClick={resize}
              />
            )}
            {!large && <FoldSlot />}
          </div>
        </header>
      )}
      {!shut && <div className={cn("relative min-h-0 min-w-0 flex-1", body)}>{children}</div>}
    </section>
  );
}
