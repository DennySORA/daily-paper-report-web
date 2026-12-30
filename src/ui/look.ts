/*
 * cn() and the class recipes that several parts share. Class lists stay complete literals, because Tailwind only
 * finds literals.
 */
import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** Lets components pass the stylesheet's custom properties without an assertion. */
declare module "react" {
  interface CSSProperties {
    "--i"?: number | undefined;
    "--d"?: number | undefined;
    "--from"?: number | undefined;
    "--min"?: string | undefined;
    "--value"?: string | undefined;
    "--wait"?: string | undefined;
    "--cols"?: string | undefined;
    "--row"?: string | undefined;
    "--flash"?: string | undefined;
  }
}

/*
 * tailwind-merge must know the edition's scales and utilities. Without them text-data counts
 * as a color and shadow-raised never replaces shadow-edge. Leave the color names out: raised
 * and overlay are colors and shadows. Register a new utility here in the same change.
 */
const twMerge = extendTailwindMerge<
  "material" | "pressable" | "tilt" | "scroll-fade" | "text-gradient" | "border-gradient"
>({
  extend: {
    theme: {
      text: ["title", "page", "section", "reading", "body", "data", "caption", "metric"],
      radius: ["sm", "md", "lg", "xl", "2xl", "full"],
      shadow: ["edge", "raised", "overlay", "popover", "window", "glow-sm", "glow"],
      breakpoint: ["lg", "xl"],
      animate: [
        "fade-in",
        "fade-out",
        "pop-in",
        "dialog-in",
        "dialog-out",
        "sheet-in",
        "sheet-out",
        "toast-in",
        "toast-out",
        "reveal",
        "rise-in",
        "row-in",
        "fill-in",
        "draw-in",
        "grow-up",
        "progress",
        "run-out",
        "spin",
        "shimmer",
        "glow-pulse",
      ],
      ease: ["standard", "enter", "exit", "spring-smooth", "spring-snappy", "spring-bouncy"],
    },
    classGroups: {
      "bg-image": [{ bg: ["brand-gradient", "brand-gradient-soft", "action-gradient"] }],
      material: [{ material: ["sidebar", "popover", "sheet", "hud"] }],
      pressable: ["pressable"],
      tilt: ["tilt"],
      "scroll-fade": ["scroll-fade", "scroll-fade-end"],
      "text-gradient": ["text-brand-gradient"],
      "border-gradient": ["border-brand-gradient"],
    },
    conflictingClassGroups: {
      // These two own their whole transition list.
      pressable: ["transition", "duration", "ease"],
      tilt: ["transition", "duration", "ease"],
      "text-gradient": ["text-color"],
    },
  },
});

export const cn = (...inputs: ClassValue[]): string => twMerge(clsx(inputs));

/** A content panel. The border turns brand blue while keyboard focus is inside. */
export const PANEL =
  "panel flex flex-col overflow-hidden transition-[border-color] duration-(--duration-base) ease-standard has-[:focus-visible]:border-brand-blue/55";
/** The main region and at most one more per view. */
export const PANEL_RAISED = cn(PANEL, "panel-raised");

/** A tool in a strip, a header or a card. */
export const TOOL_BUTTON =
  "pressable inline-flex size-7 shrink-0 items-center justify-center rounded-md text-fg-secondary hover:bg-raised hover:text-fg active:bg-sunken disabled:cursor-not-allowed disabled:text-fg-disabled disabled:hover:bg-transparent [&_svg]:size-3.5";
/** Add to TOOL_BUTTON while a toggle is on, with aria-pressed. */
export const TOOL_BUTTON_ON =
  "bg-brand-gradient-soft text-fg ring-1 ring-brand-blue/50 ring-inset [&_svg]:text-brand-cyan";

/** One reading in the top bar: a tone icon, a word and a machine value. */
export const STATUS_READING =
  "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-line-subtle bg-raised/60 px-2.5 text-caption whitespace-nowrap text-fg-secondary [&_svg]:size-3.5";

const BUTTON =
  "pressable inline-flex shrink-0 items-center justify-center gap-2 rounded-md border font-medium whitespace-nowrap select-none disabled:cursor-not-allowed disabled:border-line-subtle disabled:bg-raised disabled:bg-none disabled:text-fg-disabled disabled:shadow-none disabled:brightness-100 aria-busy:cursor-progress aria-disabled:not-aria-busy:cursor-not-allowed aria-disabled:not-aria-busy:border-line-subtle aria-disabled:not-aria-busy:bg-raised aria-disabled:not-aria-busy:bg-none aria-disabled:not-aria-busy:text-fg-tertiary aria-disabled:not-aria-busy:shadow-none aria-disabled:not-aria-busy:brightness-100 [&_svg]:size-4 [&_svg]:shrink-0";
export type ButtonVariant = "primary" | "secondary" | "quiet" | "danger" | "danger-confirm";
/** `xs` and `2xs` are for the dense panes of a desk, the others for pages and dialogs. */
export type ButtonSize = "md" | "sm" | "xs" | "2xs" | "icon" | "icon-sm" | "icon-xs" | "icon-2xs";
const BUTTON_VARIANT: Record<ButtonVariant, string> = {
  primary:
    "border-transparent bg-action-gradient font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255_/_0.18),0_1px_2px_rgb(0_0_0_/_0.35)] hover:shadow-glow-sm hover:brightness-105 focus-visible:shadow-glow-sm active:brightness-95 aria-busy:animate-shimmer",
  secondary:
    "border-line-strong bg-raised text-fg shadow-edge hover:border-action/60 hover:bg-overlay active:bg-sunken",
  quiet:
    "border-transparent bg-transparent text-fg-secondary hover:bg-raised hover:text-fg active:bg-sunken disabled:border-transparent disabled:bg-transparent",
  danger: "border-danger/40 bg-danger/10 text-danger hover:border-danger/70 hover:bg-danger/15 active:bg-danger/20",
  "danger-confirm":
    "border-danger-fill bg-danger-fill font-semibold text-on-accent enabled:hover:brightness-105 enabled:active:brightness-95",
};
const BUTTON_SIZE: Record<ButtonSize, string> = {
  md: "min-h-10 px-3.5 text-body",
  sm: "min-h-8 px-3 text-data",
  xs: "h-6.5 gap-1.5 px-2.5 text-data [&_svg]:size-[15px]",
  "2xs": "h-5.5 gap-1.5 rounded-sm px-2 text-caption [&_svg]:size-3.5",
  icon: "size-10 p-0",
  "icon-sm": "size-8 p-0",
  "icon-xs": "size-6 p-0 [&_svg]:size-3.5",
  "icon-2xs": "size-5.5 rounded-sm p-0 [&_svg]:size-3.5",
};
/** The classes of Button, also for a link that looks like one. */
export const buttonLook = (variant: ButtonVariant = "secondary", size: ButtonSize = "md"): string =>
  cn(BUTTON, BUTTON_VARIANT[variant], BUTTON_SIZE[size]);

export const SCRIM = "fixed inset-0 z-40 bg-[rgb(2_4_10_/_0.66)] backdrop-blur-[6px]";
export const DIALOG =
  "material-sheet fixed top-1/2 left-1/2 z-50 flex max-h-[min(88vh,52rem)] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-[rgb(255_255_255_/_0.08)] text-fg outline-none before:absolute before:inset-x-8 before:top-0 before:h-px before:bg-brand-gradient before:opacity-70";
export const SHEET =
  "material-sheet fixed inset-y-0 right-0 z-50 flex w-[min(44rem,60vw)] flex-col border-l border-[rgb(255_255_255_/_0.08)] text-fg outline-none";

export type Tone = "neutral" | "action" | "info" | "entity" | "file" | "success" | "warning" | "danger";
export const TONE: Record<Tone, string> = {
  neutral: "border-line bg-raised text-fg-secondary",
  action: "border-action/30 bg-action/12 text-action-fg",
  info: "border-info/30 bg-info/12 text-info",
  entity: "border-entity/30 bg-entity/12 text-entity",
  file: "border-file/30 bg-file/12 text-file",
  success: "border-success/30 bg-success/12 text-success",
  warning: "border-warning/30 bg-warning/12 text-warning",
  danger: "border-danger/30 bg-danger/12 text-danger",
};
