/* Name tips, buttons, links, chips and changing values. Every text comes in through props. */
import { Check, CircleX, Copy, LoaderCircle, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Tooltip } from "radix-ui";
import { type ComponentProps, type ReactElement, type ReactNode, useEffect, useState } from "react";
import { copyText } from "./clipboard";
import { buttonLook, type ButtonSize, type ButtonVariant, cn, TONE, TOOL_BUTTON, type Tone } from "./look";
import { fast, snappy } from "./motion";
import { address, navigate } from "./route";

interface TipProps {
  /** Undefined while the control shows its own name. */
  label: string | undefined;
  side?: "top" | "right" | "bottom" | "left";
  /** Holds the tip open, for example while it says what a copy did. */
  open?: boolean;
  children: ReactElement;
}

/** The name of an icon-only control, after 300 ms or at once on keyboard focus. Shell holds the provider. */
export function Tip({ label, side = "top", open = false, children }: TipProps) {
  const [wanted, setWanted] = useState(false);
  return (
    <Tooltip.Root open={label !== undefined && (open || wanted)} onOpenChange={setWanted}>
      <Tooltip.Trigger
        asChild
        onFocus={(event) => {
          // Focus that a script moved after a click does not ask for the name.
          if (!event.currentTarget.matches(":focus-visible")) event.preventDefault();
        }}
      >
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          data-tip=""
          side={side}
          sideOffset={8}
          collisionPadding={8}
          className="z-70 animate-fade-in rounded-md border border-line-strong bg-overlay px-2 py-1 text-caption text-fg shadow-popover data-[state=closed]:animate-fade-out"
        >
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/** A changing word or icon rolls through its slot. Only the current one takes part in sizing. */
export function Swap({ id, className, children }: { id: string | number; className?: string; children: ReactNode }) {
  return (
    <span className="relative inline-flex">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={id}
          className={cn("inline-flex items-center gap-1", className)}
          initial={{ opacity: 0, y: "0.6em" }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: "-0.6em", transition: fast }}
          transition={{ ...snappy, opacity: fast }}
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

const DIGITS = Array.from({ length: 10 }, (_, digit) => digit);

/** A number whose digits roll to the new value, and from zero on first sight. Pass it formatted, such as "1,284". */
export function Ticker({ children, className }: { children: string; className?: string }) {
  const signs = Array.from(children);
  return (
    <span className={cn("machine", className)}>
      <span className="sr-only">{children}</span>
      <span aria-hidden className="ticker">
        {signs.map((sign, index) => {
          const digit = /\d/.test(sign) ? Number(sign) : undefined;
          // Counted from the right, so a new leading digit does not remount the others.
          return (
            // eslint-disable-next-line @eslint-react/no-array-index-key -- the place of a digit is its identity
            <span key={signs.length - index}>
              {digit === undefined ? (
                sign
              ) : (
                <span style={{ "--d": digit }}>
                  {DIGITS.map((value) => (
                    <i key={value} className="not-italic">
                      {value}
                    </i>
                  ))}
                </span>
              )}
            </span>
          );
        })}
      </span>
    </span>
  );
}

type ButtonProps = ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  pending?: boolean;
  /** Why it can do nothing now. The button keeps its focus, and its tip says this. */
  blocked?: string | undefined;
};

/** One primary per task area. A pending button keeps its width and focus and ignores repeats. Without children its aria-label is also its tip. */
export function Button(props: ButtonProps) {
  const { variant, size, icon: Icon, pending = false, blocked, className, children, onClick, ...rest } = props;
  const rests = pending || blocked !== undefined;
  const button = (
    <button
      type="button"
      {...rest}
      className={cn(buttonLook(variant, size), className)}
      aria-busy={pending}
      aria-disabled={rests}
      onClick={(event) => {
        // Preventing the click also stops Enter in a field from sending the form again.
        if (rests) event.preventDefault();
        else onClick?.(event);
      }}
    >
      {Icon && (
        <Swap id={pending ? "pending" : "idle"}>
          {pending ? <LoaderCircle aria-hidden className="animate-spin" /> : <Icon aria-hidden />}
        </Swap>
      )}
      {children}
    </button>
  );
  const name = children === undefined ? rest["aria-label"] : undefined;
  // Named by the prop, not by its value: a button that becomes blocked stays the same element and keeps its focus.
  return name !== undefined || "blocked" in props ? <Tip label={blocked ?? name}>{button}</Tip> : button;
}

interface CopyButtonProps {
  value: string;
  label: string;
  copied: string;
  refused: string;
}

/** Copies a value and answers in place, with an icon and in words. */
export function CopyButton({ value, label, copied, refused }: CopyButtonProps) {
  const [answer, setAnswer] = useState<"none" | "asked" | "copied" | "refused">("none");
  const words = { none: undefined, asked: undefined, copied, refused }[answer];
  useEffect(() => {
    if (words === undefined) return;
    const timer = setTimeout(() => {
      setAnswer("none");
    }, 1400);
    return () => {
      clearTimeout(timer);
    };
  }, [words]);
  return (
    <>
      <Tip label={words ?? label} open={answer !== "none"}>
        <button
          type="button"
          aria-label={label}
          className={TOOL_BUTTON}
          onClick={() => {
            setAnswer("asked");
            copyText(value).then(
              () => {
                setAnswer("copied");
              },
              () => {
                setAnswer("refused");
              },
            );
          }}
        >
          <Swap id={words ?? label}>
            {words === undefined && <Copy aria-hidden />}
            {answer === "copied" && <Check aria-hidden className="text-success" />}
            {answer === "refused" && <CircleX aria-hidden className="text-danger" />}
          </Swap>
        </button>
      </Tip>
      <span role="status" className="sr-only">
        {words}
      </span>
    </>
  );
}

// align-top makes the chip fill its line box, so it centers exactly in a table cell.
const CHIP =
  "inline-flex max-w-full items-center rounded-full border px-2 py-px align-top text-caption font-medium whitespace-nowrap transition-colors [&_svg]:size-3.5";

/** A type or a tag. */
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cn(CHIP, TONE[tone])}>{children}</span>;
}

/** A state: tone, icon and word come from the product's one state table. The word rolls on change. */
/** On what came since the owner was last here, see ui/news.ts. */
export function NewMark() {
  return (
    <span
      title="上次看過之後才加入"
      className="shrink-0 rounded-full bg-brand-cyan/16 px-1.5 text-caption leading-4.5 font-semibold text-brand-cyan"
    >
      新
    </span>
  );
}

export function StatusChip({
  tone,
  icon: Icon,
  label,
  busy = false,
}: {
  tone: Tone;
  icon: LucideIcon;
  label: string;
  busy?: boolean;
}) {
  return (
    <span className={cn(CHIP, "pl-1.5", TONE[tone])}>
      <Swap id={label}>
        <Icon aria-hidden className={cn(busy && "animate-spin")} />
        {label}
      </Swap>
    </span>
  );
}

/** The stylesheet draws the box. Pass "indeterminate" for a partial selection. */
export function Checkbox({
  checked,
  className,
  ...rest
}: Omit<ComponentProps<"input">, "checked" | "type"> & { checked: boolean | "indeterminate" }) {
  return (
    <input
      type="checkbox"
      {...rest}
      className={cn("grid", className)}
      checked={checked === true}
      ref={(box) => {
        if (box) box.indeterminate = checked === "indeterminate";
      }}
    />
  );
}

/** A link inside the product. A modified click still opens a new tab. */
export function Link({ href = "/", onClick, children, ...rest }: ComponentProps<"a">) {
  return (
    <a
      href={address(href)}
      {...rest}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        navigate(href);
      }}
    >
      {children}
    </a>
  );
}
