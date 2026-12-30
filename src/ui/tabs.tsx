/* Choices whose marker slides: a segmented control for a filter or a view, tabs for the parts of a page. */
import type { LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import { type KeyboardEvent, type ReactNode, useId, useState } from "react";
import { cn } from "./look";
import { enter, snappy } from "./motion";
import { SaidContext, useSaying } from "./said";

interface Choice<T extends string> {
  id: T;
  label: string;
  icon?: LucideIcon;
}

/** Filters one collection. Native radios bring the arrow keys and the single tab stop. The thumb slides under every label. */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  size = "md",
}: {
  label: string;
  options: readonly Choice<T>[];
  value: T;
  onChange: (id: T) => void;
  /** `sm` for the head of a dense pane. */
  size?: "md" | "sm";
}) {
  const groupId = useId();
  const small = size === "sm";
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "isolate inline-flex shrink-0 border border-line-strong bg-sunken/80 p-px",
        small ? "rounded-[6px]" : "rounded-lg p-0.5",
      )}
    >
      {options.map((option) => (
        <label
          key={option.id}
          className={cn(
            "relative inline-flex pressable cursor-pointer items-center text-caption whitespace-nowrap text-fg-tertiary hover:text-fg-secondary has-checked:text-fg has-focus-visible:outline-2 has-focus-visible:outline-focus",
            small ? "h-5 rounded-sm px-2" : "h-7 rounded-md px-3",
          )}
        >
          <input
            type="radio"
            name={groupId}
            className="sr-only"
            checked={option.id === value}
            onChange={() => {
              onChange(option.id);
            }}
          />
          {option.id === value && (
            <motion.span
              layoutId={groupId}
              transition={snappy}
              style={{ borderRadius: small ? 5 : 8 }}
              className="absolute inset-0 border border-action/45 bg-brand-gradient-soft shadow-[inset_0_1px_0_rgb(255_255_255_/_0.08),0_0_14px_-5px_rgb(62_137_255_/_0.9)]"
            />
          )}
          <span className="relative z-10 inline-flex items-center gap-1.5 [&_svg]:size-3.5">
            {option.icon && <option.icon aria-hidden />}
            {option.label}
          </span>
        </label>
      ))}
    </div>
  );
}

export interface Tab<T extends string> {
  id: T;
  label: string;
  icon: LucideIcon;
  count?: number;
}
interface TabsProps<T extends string> {
  /** Joins the strip with its TabPanel. Unique on the page. */
  name: string;
  label: string;
  tabs: readonly Tab<T>[];
  value: T;
  onChange: (id: T) => void;
  /** `page` sits on the shell under the page header. `panel` sits inside a panel or a dialog. */
  variant?: "page" | "panel";
}

/** One marker slides between the tabs. Bold text reserves its width, so nothing shifts. */
export function Tabs<T extends string>({ name, label, tabs, value, onChange, variant = "page" }: TabsProps<T>) {
  const page = variant === "page";
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const at = tabs.findIndex((tab) => tab.id === value);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    const next = to === undefined ? undefined : tabs[(to + tabs.length) % tabs.length];
    if (!next) return;
    event.preventDefault();
    onChange(next.id);
    document.getElementById(`${name}-tab-${next.id}`)?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        "flex shrink-0 items-center",
        page ? "h-10 gap-1 px-2" : "h-9 gap-5 border-b border-line-subtle px-6",
      )}
    >
      {tabs.map(({ id, label: text, icon: Icon, count }) => {
        const selected = id === value;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            id={`${name}-tab-${id}`}
            aria-selected={selected}
            aria-controls={`${name}-panel-${id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => {
              onChange(id);
            }}
            onKeyDown={onKeyDown}
            className={cn(
              "relative inline-flex pressable items-center gap-2 text-data text-fg-secondary hover:text-fg focus-visible:-outline-offset-2",
              page ? "h-8 rounded-md px-3 hover:bg-raised/70 [&_svg]:size-4" : "h-9 [&_svg]:size-3.5",
              selected && "font-semibold text-fg [&_svg]:text-action-fg",
            )}
          >
            <Icon aria-hidden />
            <span className="grid">
              <span aria-hidden className="invisible col-start-1 row-start-1 font-semibold">
                {text}
              </span>
              <span className="col-start-1 row-start-1">{text}</span>
            </span>
            {count !== undefined && (
              <span className="machine min-w-5 rounded-full bg-overlay px-1.5 text-center text-caption font-medium text-fg-secondary">
                {count}
              </span>
            )}
            {selected && (
              <motion.span
                layoutId={`${name}-marker`}
                transition={snappy}
                className={cn(
                  "absolute h-0.5 rounded-full bg-brand-gradient",
                  page ? "inset-x-3 -bottom-1" : "inset-x-0 bottom-0",
                )}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

/** The view of one tab. It comes in from the side of the chosen tab. The old view leaves at once. */
export function TabPanel<T extends string>({
  name,
  tabs,
  value,
  className,
  children,
}: {
  name: string;
  tabs: readonly Tab<T>[];
  value: T;
  className?: string;
  children: ReactNode;
}) {
  const at = tabs.findIndex((tab) => tab.id === value);
  const said = useSaying(tabs[at]?.label);
  const [seen, setSeen] = useState({ at, from: 0 });
  if (seen.at !== at) setSeen({ at, from: Math.sign(at - seen.at) });
  return (
    <motion.div
      key={value}
      role="tabpanel"
      id={`${name}-panel-${value}`}
      aria-labelledby={`${name}-tab-${value}`}
      className={cn("min-h-0", className)}
      initial={seen.from === 0 ? false : { opacity: 0, x: seen.from * 16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={enter}
    >
      <SaidContext value={said}>{children}</SaidContext>
    </motion.div>
  );
}
