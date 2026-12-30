/* Fields for settings and details. A change takes effect at once, so there is no save button. */
import { Plus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Slider as Range, Switch as Toggle } from "radix-ui";
import { type ComponentProps, type ReactNode, useId, useRef, useState } from "react";
import { Button, Ticker } from "./controls";
import { cn } from "./look";
import { exit, fast, snappy } from "./motion";

const INPUT =
  "h-9 w-full min-w-0 rounded-md border border-line-strong bg-sunken/80 px-3 text-data text-fg transition-[border-color,box-shadow] outline-none hover:border-line-control focus:border-action focus:shadow-[0_0_0_4px_rgb(62_137_255_/_0.18)] disabled:text-fg-disabled";

interface FieldProps {
  label: string;
  /** What the choice changes, in one sentence. */
  help?: string;
  /** Why the value cannot be used. It replaces the help. */
  error?: string | undefined;
  /** Receives the id of the label, for aria-labelledby. */
  children: (labelId: string) => ReactNode;
}

/** The label on the left, the control on the right. Long help wraps and never pushes the control. */
export function Field({ label, help, error, children }: FieldProps) {
  const id = useId();
  return (
    <div className="grid min-h-16 grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] items-center gap-6 py-3">
      <div className="min-w-0">
        <div id={id} className="text-body font-medium">
          {label}
        </div>
        {(error ?? help) !== undefined && (
          <p
            role={error === undefined ? undefined : "alert"}
            className={cn("m-0 text-data text-fg-tertiary", error !== undefined && "text-danger")}
          >
            {error ?? help}
          </p>
        )}
      </div>
      <div className="flex min-w-0 justify-end">{children(id)}</div>
    </div>
  );
}

export function TextInput({ className, ...rest }: ComponentProps<"input">) {
  return <input type="text" autoComplete="off" spellCheck={false} {...rest} className={cn(INPUT, className)} />;
}

interface SwitchProps {
  labelledBy?: string;
  label?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Something is missing first. The help of its Field says what. */
  disabled?: boolean;
}

export function Switch({ labelledBy, label, checked, onChange, disabled = false }: SwitchProps) {
  return (
    <Toggle.Root
      aria-labelledby={labelledBy}
      aria-label={label}
      checked={checked}
      onCheckedChange={onChange}
      disabled={disabled}
      className="group/switch inline-flex h-6 w-10.5 shrink-0 pressable items-center rounded-full border border-line-control bg-sunken px-0.5 hover:border-action hover:brightness-115 data-disabled:cursor-not-allowed data-disabled:opacity-45 data-[state=checked]:border-transparent data-[state=checked]:bg-action-gradient data-[state=checked]:shadow-glow-sm"
    >
      <Toggle.Thumb className="size-4.5 rounded-full bg-fg-secondary shadow-popover transition-[translate,background-color,scale] duration-(--duration-spring-snappy) ease-(--ease-spring-snappy) group-active/switch:scale-x-120 data-[state=checked]:translate-x-4.5 data-[state=checked]:bg-white" />
    </Toggle.Root>
  );
}

interface SliderProps {
  labelledBy: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format: (value: number) => string;
  onChange: (value: number) => void;
  /** The value once the hand rests, for what must not happen at every step. */
  onCommit?: (value: number) => void;
  disabled?: boolean;
}

export function Slider(props: SliderProps) {
  const { labelledBy, value, min, max, step = 1, format, onChange, onCommit, disabled = false } = props;
  const restRef = useRef(0);
  return (
    <div className="flex w-full items-center gap-4">
      <Range.Root
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={([next]) => {
          if (next !== undefined) onChange(next);
        }}
        onValueCommit={([next]) => {
          // Every key press commits. A short rest turns a row of them into one change.
          window.clearTimeout(restRef.current);
          if (next !== undefined && onCommit) restRef.current = window.setTimeout(onCommit, 300, next);
        }}
        disabled={disabled}
        className="group/slider relative flex h-6 flex-1 touch-none items-center select-none data-disabled:opacity-45"
      >
        <Range.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-line">
          <Range.Range className="absolute h-full rounded-full bg-brand-gradient" />
        </Range.Track>
        <Range.Thumb
          aria-labelledby={labelledBy}
          aria-valuetext={format(value)}
          className="block size-4 rounded-full border-2 border-brand-blue bg-fg shadow-popover transition-[scale] duration-(--duration-spring-snappy) ease-(--ease-spring-snappy) hover:scale-120 active:scale-135"
        />
      </Range.Root>
      <Ticker className="min-w-16 text-right text-data text-fg-secondary">{format(value)}</Ticker>
    </div>
  );
}

interface TagInputProps {
  label: string;
  tags: readonly string[];
  /** Tags that exist already, offered while typing. */
  known: readonly string[];
  add: string;
  remove: string;
  onChange: (tags: readonly string[]) => void;
}

/** Tags as chips that spring in and glide together. Enter adds, Backspace in the empty field removes the last one. */
export function TagInput({ label, tags, known, add, remove, onChange }: TagInputProps) {
  const listId = useId();
  const [text, setText] = useState("");
  const commit = (value: string) => {
    const tag = value.trim();
    if (tag !== "" && !tags.includes(tag)) onChange([...tags, tag]);
    setText("");
  };
  return (
    <div
      role="group"
      aria-label={label}
      className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-md border border-line-strong bg-sunken/80 p-1.5 transition-[border-color,box-shadow] focus-within:border-action focus-within:shadow-[0_0_0_4px_rgb(62_137_255_/_0.18)]"
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {tags.map((tag) => (
          <motion.span
            key={tag}
            layout="position"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6, transition: exit }}
            transition={{ ...snappy, opacity: fast }}
            className="inline-flex h-7 max-w-60 items-center gap-1 rounded-full border border-entity/30 bg-entity/12 pr-1 pl-2.5 text-caption font-medium text-entity"
          >
            <span className="truncate">{tag}</span>
            <button
              type="button"
              aria-label={`${remove} ${tag}`}
              onClick={() => {
                onChange(tags.filter((other) => other !== tag));
              }}
              className="grid size-5 pressable place-items-center rounded-full hover:bg-entity/25"
            >
              <X aria-hidden className="size-3" />
            </button>
          </motion.span>
        ))}
      </AnimatePresence>
      <input
        list={listId}
        value={text}
        aria-label={add}
        placeholder={add}
        onChange={(event) => {
          setText(event.target.value);
        }}
        onBlur={() => {
          commit(text);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") {
            event.preventDefault();
            commit(text);
          }
          if (event.key === "Backspace" && text === "") onChange(tags.slice(0, -1));
        }}
        className="h-7 min-w-28 flex-1 border-0 bg-transparent px-1.5 text-data text-fg outline-none"
      />
      <datalist id={listId}>
        {known
          .filter((tag) => !tags.includes(tag))
          .map((tag) => (
            <option key={tag} value={tag} />
          ))}
      </datalist>
      {text.trim() !== "" && (
        <Button
          size="icon-xs"
          variant="quiet"
          icon={Plus}
          aria-label={add}
          onClick={() => {
            commit(text);
          }}
        />
      )}
    </div>
  );
}
