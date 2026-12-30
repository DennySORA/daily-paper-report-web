/* Menus and choices that grow from their trigger. Radix owns focus and keys, Motion owns presence. */
import { Check, ChevronDown, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { DropdownMenu, Popover as Pop } from "radix-ui";
import { type ReactElement, type ReactNode, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "./look";
import { exit, fast, snappy } from "./motion";

const SURFACE =
  "z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-(--radix-dropdown-menu-trigger-width) origin-(--radix-dropdown-menu-content-transform-origin) overflow-y-auto rounded-xl border border-white/8 material-popover p-1";
const ITEM =
  "flex min-h-8 cursor-default items-center gap-2.5 rounded-lg px-2.5 text-data text-fg-secondary outline-none select-none data-disabled:text-fg-disabled data-highlighted:bg-brand-gradient-soft data-highlighted:text-fg [&_svg]:size-4 [&_svg]:shrink-0";

interface MenuProps {
  /** One button. It opens the menu. */
  trigger: ReactElement;
  align?: "start" | "end";
  children: ReactNode;
}

export function Menu({ trigger, align = "end", children }: MenuProps) {
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu.Root open={open} onOpenChange={setOpen} modal={false}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <AnimatePresence>
        {open && (
          <DropdownMenu.Portal forceMount>
            <DropdownMenu.Content asChild align={align} sideOffset={6} collisionPadding={12}>
              <motion.div
                className={SURFACE}
                initial={{ opacity: 0, y: -8, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97, transition: exit }}
                transition={{ ...snappy, opacity: fast }}
              >
                {children}
              </motion.div>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        )}
      </AnimatePresence>
    </DropdownMenu.Root>
  );
}

interface PointerMenuProps {
  /** Where the right click was, or null while the menu is closed. */
  at: { x: number; y: number } | null;
  onClose: () => void;
  children: ReactNode;
}

/** The same menu where the pointer is: a right click on a row, a block or a point. */
export function PointerMenu({ at, onClose, children }: PointerMenuProps) {
  // The menu leaves from where it was.
  const [last, setLast] = useState(at);
  if (at !== null && at !== last) setLast(at);
  return (
    <DropdownMenu.Root
      open={at !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      modal={false}
    >
      {/* In the body, because a card that leans or a row that glides would take a fixed place along. */}
      {createPortal(
        <DropdownMenu.Trigger asChild>
          <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: last?.x, top: last?.y }} />
        </DropdownMenu.Trigger>,
        document.body,
      )}
      <AnimatePresence>
        {at !== null && (
          <DropdownMenu.Portal key={`${String(at.x)} ${String(at.y)}`} forceMount>
            <DropdownMenu.Content asChild align="start" sideOffset={2} collisionPadding={12}>
              <motion.div
                className={SURFACE}
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, transition: exit }}
                transition={{ ...snappy, opacity: fast }}
              >
                {children}
              </motion.div>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        )}
      </AnimatePresence>
    </DropdownMenu.Root>
  );
}

interface PopoverProps {
  /** One button. It opens the popover. */
  trigger: ReactElement;
  /** What it is about, for the screen reader. */
  label: string;
  /** For surfaces that open when work starts elsewhere. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "center" | "end";
  className?: string;
  children: ReactNode;
}

/** A small surface beside its button, for facts or a few settings. What needs room opens as a dialog. */
export function Popover({
  trigger,
  label,
  align = "end",
  className,
  children,
  open: controlled,
  onOpenChange,
}: PopoverProps) {
  const [internal, setInternal] = useState(false);
  const open = controlled ?? internal;
  return (
    <Pop.Root open={open} onOpenChange={onOpenChange ?? setInternal}>
      <Pop.Trigger asChild>{trigger}</Pop.Trigger>
      <AnimatePresence>
        {open && (
          <Pop.Portal forceMount>
            <Pop.Content asChild align={align} sideOffset={6} collisionPadding={12} aria-label={label}>
              <motion.div
                className={cn(
                  "z-50 w-64 origin-(--radix-popover-content-transform-origin) rounded-xl border border-white/8 material-popover p-3 text-data text-fg outline-none",
                  className,
                )}
                initial={{ opacity: 0, y: -8, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97, transition: exit }}
                transition={{ ...snappy, opacity: fast }}
              >
                {children}
              </motion.div>
            </Pop.Content>
          </Pop.Portal>
        )}
      </AnimatePresence>
    </Pop.Root>
  );
}

interface MenuItemProps {
  icon?: LucideIcon;
  /** Shown at the right end, such as a shortcut or a count. */
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
  children: ReactNode;
}

export function MenuItem({ icon: Icon, hint, danger = false, disabled = false, onSelect, children }: MenuItemProps) {
  return (
    <DropdownMenu.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(ITEM, danger && "text-danger data-highlighted:bg-danger/15 data-highlighted:text-danger")}
    >
      {Icon && <Icon aria-hidden />}
      <span className="flex-1 whitespace-nowrap">{children}</span>
      {hint !== undefined && <span className="machine ml-6 text-caption text-fg-tertiary">{hint}</span>}
    </DropdownMenu.Item>
  );
}

export function MenuLine() {
  return <DropdownMenu.Separator className="mx-2 my-1 h-px bg-line-subtle" />;
}

interface SelectProps<T extends string> {
  label: string;
  /** Shown in front of the value, such as 排序. */
  prefix?: string;
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
}

/** One choice out of a list that is too long for a segmented control. */
export function Select<T extends string>({ label, prefix, options, value, onChange, className }: SelectProps<T>) {
  return (
    <Menu
      align="start"
      trigger={
        <button
          type="button"
          aria-label={label}
          className={cn(
            "inline-flex h-8 pressable items-center gap-2 rounded-md border border-line-strong bg-raised/80 px-3 text-data whitespace-nowrap hover:border-action/60 hover:bg-overlay aria-expanded:border-action/70",
            className,
          )}
        >
          {prefix !== undefined && <span className="text-fg-tertiary">{prefix}</span>}
          <span className="flex-1 truncate text-left">{options.find((option) => option.id === value)?.label}</span>
          <ChevronDown aria-hidden className="size-3.5 text-fg-tertiary" />
        </button>
      }
    >
      <DropdownMenu.RadioGroup
        value={value}
        onValueChange={(next) => {
          const chosen = options.find((option) => option.id === next);
          if (chosen) onChange(chosen.id);
        }}
      >
        {options.map((option) => (
          <DropdownMenu.RadioItem key={option.id} value={option.id} className={ITEM}>
            <span className="flex-1 whitespace-nowrap">{option.label}</span>
            <DropdownMenu.ItemIndicator>
              <Check aria-hidden className="text-brand-cyan" />
            </DropdownMenu.ItemIndicator>
          </DropdownMenu.RadioItem>
        ))}
      </DropdownMenu.RadioGroup>
    </Menu>
  );
}
