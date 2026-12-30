/*
 * Narrowing a collection in the one row above it: a search field, a button for each question, and one that clears them
 * all. The answers open on demand, so no column of filters stands between the menu and the things themselves.
 */
import { Check, ChevronDown, type LucideIcon, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, Ticker } from "./controls";
import { TextInput } from "./forms";
import { useKeys } from "./keys";
import { buttonLook, cn } from "./look";
import { Popover } from "./menus";

/** A number that something carries, such as how many filters are on. Nothing at zero. */
export function CountMark({ value, label }: { value: number; label: string }) {
  if (value === 0) return null;
  return (
    <span
      title={`${String(value)} ${label}`}
      className="grid h-5 min-w-5 animate-pop-in place-items-center rounded-full bg-brand-gradient px-1.5 text-caption font-semibold text-white"
    >
      <Ticker>{String(value)}</Ticker>
    </span>
  );
}

interface SearchFieldProps {
  /** What it looks through, such as 搜尋檔名或標籤. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

/** Filters while the owner types. / goes there, and Escape empties it first and leaves it then. */
export function SearchField({ label, value, onChange, className }: SearchFieldProps) {
  const fieldRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  // Somebody else changed it, such as the button that clears everything.
  if (seen !== value) {
    setSeen(value);
    setText(value);
  }
  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => {
      onChange(text);
    }, 120);
    return () => {
      clearTimeout(timer);
    };
  }, [text, value, onChange]);
  useKeys({
    "/": () => {
      fieldRef.current?.focus();
      fieldRef.current?.select();
    },
  });
  return (
    <div className={cn("group/search relative min-w-40 flex-1", className)}>
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-tertiary transition-colors group-focus-within/search:text-brand-cyan"
      />
      <TextInput
        ref={fieldRef}
        aria-label={label}
        aria-keyshortcuts="/"
        placeholder={label}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (text === "") event.currentTarget.blur();
          else setText("");
        }}
        className="h-8 pr-8 pl-8.5"
      />
      {text === "" ? (
        <kbd
          aria-hidden
          className="pointer-events-none absolute top-1/2 right-2 grid h-5 min-w-5 -translate-y-1/2 place-items-center rounded-sm border border-line-strong text-caption text-fg-tertiary group-focus-within/search:hidden"
        >
          /
        </kbd>
      ) : (
        <Button
          size="icon-xs"
          variant="quiet"
          icon={X}
          aria-label="清除搜尋"
          onClick={() => {
            setText("");
            fieldRef.current?.focus();
          }}
          className="absolute top-1/2 right-1.5 -translate-y-1/2"
        />
      )}
    </div>
  );
}

export interface FilterOption {
  id: string;
  label: string;
  icon?: LucideIcon;
  /** How many items it would show together with the filters of the other questions. */
  count: number;
}
interface FilterMenuProps {
  /** The question, such as 標籤. */
  title: string;
  options: readonly FilterOption[];
  /** The options that are on. None means all. */
  value: readonly string[];
  onChange: (next: readonly string[]) => void;
}

/** One question. Several answers can be on, a second click takes one back, and one without an item rests. */
export function FilterMenu({ title, options, value, onChange }: FilterMenuProps) {
  const most = Math.max(1, ...options.map((option) => option.count));
  const [only] = value;
  // One answer says itself. More of them are counted.
  const said = value.length === 1 ? options.find(({ id }) => id === only)?.label : undefined;
  return (
    <Popover
      label={title}
      align="start"
      className="w-60 p-1.5"
      trigger={
        <button
          type="button"
          className={cn(
            buttonLook("secondary", "sm"),
            "gap-1.5 font-normal text-fg-secondary aria-expanded:border-action/70",
            value.length > 0 && "border-action/55 bg-action/12 text-fg",
          )}
        >
          <span className="max-w-32 truncate">{said ?? title}</span>
          {value.length > 1 && <CountMark value={value.length} label="個條件" />}
          <ChevronDown aria-hidden className="size-3.5! text-fg-tertiary" />
        </button>
      }
    >
      <ul className="m-0 grid max-h-[50vh] list-none gap-px overflow-y-auto p-0">
        {options.map(({ id, label, icon: Icon, count }) => {
          const on = value.includes(id);
          return (
            <li key={id}>
              <button
                type="button"
                aria-pressed={on}
                disabled={count === 0 && !on}
                onClick={() => {
                  onChange(on ? value.filter((other) => other !== id) : [...value, id]);
                }}
                className="group/option relative isolate flex h-8 w-full pressable items-center gap-2 overflow-hidden rounded-md px-2 text-left text-data text-fg-secondary hover:bg-white/5 hover:text-fg disabled:cursor-not-allowed disabled:text-fg-disabled disabled:hover:bg-transparent aria-pressed:text-fg"
              >
                <span
                  aria-hidden
                  style={{ scale: `${String(count / most)} 1` }}
                  className={cn(
                    "absolute inset-y-1 left-0 -z-10 w-full origin-left rounded-sm bg-action/10 transition-[scale,background-color] duration-(--duration-spring-smooth) ease-(--ease-spring-smooth)",
                    on && "bg-action/28",
                  )}
                />
                <span
                  aria-hidden
                  className={cn(
                    "grid size-4 shrink-0 place-items-center rounded-sm border border-line-strong bg-sunken/70 text-white transition-colors group-hover/option:border-action/60 [&_svg]:size-3",
                    on && "border-transparent bg-action-gradient",
                  )}
                >
                  {on && <Check className="animate-pop-in" />}
                </span>
                {Icon && <Icon aria-hidden className="size-3.5 shrink-0" />}
                <span className="min-w-0 flex-1 truncate" title={label}>
                  {label}
                </span>
                <Ticker className="text-caption text-fg-tertiary">{String(count)}</Ticker>
              </button>
            </li>
          );
        })}
      </ul>
    </Popover>
  );
}

/** Beside the questions while one of them is answered. */
export function ClearFilters({ active, onClear }: { active: number; onClear: () => void }) {
  if (active === 0) return null;
  return (
    <Button size="sm" variant="quiet" icon={X} className="animate-fade-in px-2" onClick={onClear}>
      清除
    </Button>
  );
}
