/*
 * Records that belong to each other, such as a job and its steps. The whole stands first and carries the state of all its
 * parts, the parts stand below it on a line, and one arrow folds them away. A part never stands alone in a list, because
 * there nobody sees what it belongs to.
 */
import { ChevronDown } from "lucide-react";
import { setShut, useShut } from "./fold";
import { cn } from "./look";

interface BranchArrowProps {
  /** Names the remembered fold, such as "queue.j1". useShut() holds it while the parts are folded. */
  name: string;
  label: string;
  /** How many parts it has. Without any it only keeps the place, so that all names stand in one line. */
  many: number;
}
/** Stands before the name of the whole. */
export function BranchArrow({ name, label, many }: BranchArrowProps) {
  const shut = useShut().includes(name);
  if (many === 0) return <span aria-hidden className="w-6 shrink-0" />;
  return (
    <button
      type="button"
      aria-expanded={!shut}
      aria-label={`${shut ? "展開" : "收合"}${label}的 ${String(many)} 個步驟`}
      onClick={(event) => {
        event.stopPropagation();
        setShut([name], !shut);
      }}
      className="grid size-6 shrink-0 pressable place-items-center rounded-md text-fg-tertiary hover:bg-white/8 hover:text-fg"
    >
      <ChevronDown
        aria-hidden
        className={cn(
          "size-4 transition-[rotate] duration-(--duration-spring-snappy) ease-(--ease-spring-snappy)",
          shut && "-rotate-90",
        )}
      />
    </button>
  );
}

/** Stands before the name of a part and joins it to the whole above. Its cell needs the class `relative`. */
export function BranchLine({ last }: { last: boolean }) {
  return (
    <span aria-hidden className="w-12 shrink-0">
      <span className="absolute top-0 left-7 h-1/2 w-4 rounded-bl-md border-b border-l border-line-strong" />
      {!last && <span className="absolute top-0 left-7 h-full border-l border-line-strong" />}
    </span>
  );
}
