/*
 * Putting records away: the one menu that each of them carries, and the shelf that brings them back. A record is a thing
 * the owner made or received, such as a file, a job, a run or a note. Structure is none: a panel, a section, a filter, a
 * meter or a line of a log folds or scrolls, and never carries these tools.
 */
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  ListChecks,
  type LucideIcon,
  Trash2,
  X,
} from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { Button, Checkbox, Ticker } from "./controls";
import { TextInput } from "./forms";
import { useKeys } from "./keys";
import { cn } from "./look";
import { Menu, MenuItem, MenuLine, PointerMenu, Popover } from "./menus";
import {
  type Entry,
  itemShortcut,
  archivedEntries,
  archiveSelection,
  entryKey,
  organize,
  selectItems,
  toggleItem,
  useBook,
  useCollection,
  useSelectionState,
} from "./organize";
import { usePath } from "./route";

interface ItemMenuProps {
  entries: readonly Entry[];
  /** The record has a body that folds to its name. */
  folds?: boolean;
  /** Offers the choice across several lists. Leave it out where the list has a selection of its own. */
  picks?: boolean;
}
/** Archive first, delete last. A view puts its own entries for the record above them. */
export function ItemMenu({ entries, folds = false, picks = false }: ItemMenuProps) {
  const first = entries[0];
  const { away, shut, chosen } = useSelectionState(entries);
  if (!first) return null;
  return (
    <>
      <MenuItem
        icon={away ? ArchiveRestore : Archive}
        hint="E"
        onSelect={() => {
          organize(entries, away ? "restore" : "archive");
        }}
      >
        {away ? "還原" : "封存"}
      </MenuItem>
      {folds && (
        <MenuItem
          icon={shut ? ChevronDown : ChevronRight}
          onSelect={() => {
            organize(entries, shut ? "unfold" : "fold");
          }}
        >
          {shut ? "展開" : "折疊"}
        </MenuItem>
      )}
      {picks && entries.length === 1 && (
        <MenuItem
          icon={ListChecks}
          onSelect={() => {
            toggleItem(first);
          }}
        >
          {chosen ? "取消選取" : "加入多選"}
        </MenuItem>
      )}
      <MenuLine />
      <MenuItem
        icon={Trash2}
        danger
        onSelect={() => {
          organize(entries, "delete");
        }}
      >
        刪除
      </MenuItem>
    </>
  );
}

/** One click for everything that is over, in the head of its list. It says how many, and it is gone when there are none. */
export function ArchiveAll({ entries, children }: { entries: readonly Entry[]; children: ReactNode }) {
  if (entries.length === 0) return null;
  return (
    <Button
      size="sm"
      variant="quiet"
      icon={Archive}
      onClick={() => {
        organize(entries, "archive");
      }}
    >
      {children}
      <Ticker className="text-fg-tertiary">{String(entries.length)}</Ticker>
    </Button>
  );
}

const PLACE = {
  /** Over the right end of a row with one line. */
  end: "absolute top-1/2 right-1.5 -translate-y-1/2 bg-overlay/95 ring-1 ring-white/8",
  /** Over the upper right corner of a card or a record with several lines. */
  corner: "absolute top-1.5 right-1.5 bg-overlay/95 ring-1 ring-white/8",
  /** Among the other controls of the record, where it would cover one of them. */
  flow: "",
};
type Spot = { x: number; y: number } | null;
/**
 * Where the owner asked for the menu with a right click on the record, undefined before the first time. A view with a
 * menu of its own, a record inside this one and a text field answer for themselves. That is why it listens last.
 */
function useAsked(tools: RefObject<HTMLElement | null>) {
  const [asked, setAsked] = useState<Spot>();
  useEffect(() => {
    const listen = (event: MouseEvent) => {
      const record = tools.current?.closest("[data-entry]");
      if (event.defaultPrevented || !record || !(event.target instanceof Element)) return;
      if (event.target.closest("[data-entry], input, textarea, [contenteditable]") !== record) return;
      event.preventDefault();
      setAsked({ x: event.clientX, y: event.clientY });
    };
    document.addEventListener("contextmenu", listen);
    return () => {
      document.removeEventListener("contextmenu", listen);
    };
  }, [tools]);
  return [asked, setAsked] as const;
}

interface ItemToolsProps extends Entry {
  at?: keyof typeof PLACE;
  folds?: boolean;
  /** False where the list has a selection of its own. */
  picks?: boolean;
  /** More entries of this record, such as rename or pin. They stand above the shared ones. */
  children?: ReactNode;
}
/**
 * The one button of a record. Put `data-entry` on its row or card: there it rests out of sight, takes no room, and comes
 * with the pointer, the keyboard and the current record. It stays outside the button or link that opens the record. A
 * right click on the record opens the same menu.
 */
export function ItemTools({ scope, id, label, at = "end", folds = false, picks = true, children }: ItemToolsProps) {
  const entry = { scope, id, label };
  const list = useCollection(scope);
  const selecting = useBook().selecting && picks;
  const toolsRef = useRef<HTMLSpanElement>(null);
  const [asked, setAsked] = useAsked(toolsRef);
  const actions = (
    <>
      {children !== undefined && (
        <>
          {children}
          <MenuLine />
        </>
      )}
      <ItemMenu entries={[entry]} folds={folds} picks={picks} />
    </>
  );
  return (
    <span
      ref={toolsRef}
      role="presentation"
      data-organize={selecting ? "pick" : ""}
      data-key={id}
      className={cn("z-5 inline-grid size-6.5 shrink-0 place-items-center rounded-md", PLACE[at])}
      onKeyDown={(event) => {
        itemShortcut(event, entry);
      }}
      onPointerDown={(event) => {
        event.stopPropagation();
      }}
      onClick={(event) => {
        event.stopPropagation();
      }}
    >
      {selecting ? (
        <Checkbox
          aria-label={`選取 ${label}`}
          checked={list.selected(id)}
          onChange={() => {
            toggleItem(entry);
          }}
        />
      ) : (
        <Menu trigger={<Button variant="quiet" size="icon-2xs" icon={Ellipsis} aria-label={`更多操作 ${label}`} />}>
          {actions}
        </Menu>
      )}
      {asked !== undefined && (
        <PointerMenu
          at={asked}
          onClose={() => {
            setAsked(null);
          }}
        >
          {actions}
        </PointerMenu>
      )}
    </span>
  );
}

/** Let the focused control in a card act on its record without turning the card into a button. */
export function ItemKeys({ entry, children }: { entry: Entry; children: ReactNode }) {
  return (
    <div
      className="contents"
      role="presentation"
      onKeyDown={(event) => {
        itemShortcut(event, entry);
      }}
    >
      {children}
    </div>
  );
}

interface ItemProps extends Entry {
  as?: "div" | "li" | "article";
  /**
   * Where its button floats: over the end of one line, or in the corner of a record with several. With "flow" the
   * children place <ItemTools at="flow"> themselves, beside controls that stand in that corner.
   */
  at?: keyof typeof PLACE;
  /** False for a record of one line, which has nothing to fold. */
  folds?: boolean;
  className?: string;
  body?: string;
  children: ReactNode;
}

/** A record with a body of its own: it archives, folds to its name and carries its one button. */
export function Item(props: ItemProps) {
  const { scope, id, label, as: Root = "div", at = "corner", folds = true, className, body, children } = props;
  const list = useCollection(scope);
  if (!list.visible(id)) return null;
  const entry = { scope, id, label };
  const shut = folds && list.folded(id);
  return (
    <Root
      data-entry=""
      className={cn("min-w-0", className, list.selected(id) && "bg-selection/70")}
      onKeyDown={(event) => {
        itemShortcut(event, entry);
      }}
    >
      {shut ? <FoldedItem {...entry} /> : <div className={cn("min-w-0", body)}>{children}</div>}
      {(shut || at !== "flow") && <ItemTools {...entry} at={shut ? "end" : at} folds={folds} />}
    </Root>
  );
}

export function FoldedItem({ scope, id, label }: Entry) {
  return (
    <button
      type="button"
      title={label}
      aria-label={`展開 ${label}`}
      aria-expanded={false}
      className="flex w-full min-w-0 items-center gap-1 rounded-md px-1 py-1 text-left text-caption text-fg-secondary hover:bg-white/5 hover:text-fg"
      onClick={(event) => {
        event.stopPropagation();
        organize([{ scope, id, label }], "unfold");
      }}
    >
      <ChevronRight aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate">{label}</span>
    </button>
  );
}

function Shelf({ items }: { items: readonly Entry[] }) {
  const [limit, setLimit] = useState(80);
  const [checked, setChecked] = useState(() => new Set<string>());
  const [filter, setFilter] = useState("");
  const query = filter.trim().toLowerCase();
  const matches = query.length > 0 ? items.filter((one) => one.label.toLowerCase().includes(query)) : items;
  const chosen = matches.filter((one) => checked.has(entryKey(one)));
  useKeys(
    {
      e: (event) => {
        if (!event.repeat) run("restore");
      },
    },
    chosen.length > 0,
    "dialog",
  );
  const change = (entry: Entry) => {
    const next = new Set(checked);
    if (!next.delete(entryKey(entry))) next.add(entryKey(entry));
    setChecked(next);
  };
  const run = (action: "restore" | "delete") => {
    organize(chosen, action);
    setChecked(new Set());
  };
  return (
    <>
      <div data-archive-shelf className="flex min-h-8 items-center gap-2">
        <strong className="mr-auto text-body">已封存 · {items.length}</strong>
        {matches.length > 0 && (
          <Button
            size="xs"
            variant="quiet"
            onClick={() => {
              setChecked(chosen.length === matches.length ? new Set() : new Set(matches.map(entryKey)));
            }}
          >
            {chosen.length === matches.length ? "取消全選" : "全選"}
          </Button>
        )}
        {chosen.length > 0 && (
          <>
            <Button
              icon={ArchiveRestore}
              size="xs"
              onClick={() => {
                run("restore");
              }}
            >
              還原 {chosen.length} 筆
            </Button>
            <Button
              size="icon-xs"
              variant="quiet"
              icon={Trash2}
              aria-label="刪除所選"
              onClick={() => {
                run("delete");
              }}
            />
          </>
        )}
      </div>
      {(items.length > 6 || filter.length > 0) && (
        <TextInput
          type="search"
          className="mt-2 h-8"
          aria-label="搜尋已封存"
          placeholder="搜尋已封存"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
            setChecked(new Set());
            setLimit(80);
          }}
        />
      )}
      {matches.length === 0 ? (
        <p className="py-5 text-center text-fg-secondary">
          {items.length === 0 ? "目前沒有封存的項目" : "沒有符合的項目"}
        </p>
      ) : (
        <ul className="mt-2 max-h-[60vh] divide-y divide-line-subtle overflow-y-auto">
          {matches.slice(0, limit).map((entry) => (
            <li
              key={entryKey(entry)}
              data-entry=""
              className="flex min-w-0 animate-row-in items-center gap-2 py-1.5 pr-9"
            >
              <Checkbox
                aria-label={`選取 ${entry.label}`}
                checked={checked.has(entryKey(entry))}
                onChange={() => {
                  change(entry);
                }}
              />
              <span className="min-w-0 flex-1 truncate" title={entry.label}>
                {entry.label}
              </span>
              <Button
                size="xs"
                variant="quiet"
                icon={ArchiveRestore}
                aria-label={`還原 ${entry.label}`}
                onClick={() => {
                  organize([entry], "restore");
                }}
              >
                還原
              </Button>
              <ItemTools {...entry} picks={false} />
            </li>
          ))}
          {limit < matches.length && (
            <li>
              <Button
                size="xs"
                onClick={() => {
                  setLimit(limit + 80);
                }}
              >
                顯示更多
              </Button>
            </li>
          )}
        </ul>
      )}
    </>
  );
}

/** In the bar while records are chosen or put away, and gone otherwise. */
export function Organizer() {
  const { values, picked, selecting } = useBook();
  const path = usePath();
  useEffect(
    () => () => {
      selectItems(false);
    },
    [path],
  );
  const items = archivedEntries(values);
  const entries = [...picked.values()];
  const first = entries[0];
  const { away: restore } = useSelectionState(entries);
  useKeys(
    {
      e: (event) => {
        if (first && !event.repeat) archiveSelection(first);
      },
    },
    !!first,
  );
  useKeys(
    {
      escape: () => {
        selectItems(false);
      },
    },
    selecting,
  );
  if (!selecting && items.length === 0) return null;
  const Icon: LucideIcon = restore ? ArchiveRestore : Archive;
  return (
    <div className="flex shrink-0 animate-fade-in items-center gap-1">
      {selecting && (
        <>
          <Button
            size="xs"
            icon={Icon}
            aria-keyshortcuts="e"
            disabled={!first}
            onClick={() => {
              if (first) archiveSelection(first);
            }}
          >
            {restore ? "還原" : "封存"} {entries.length} 筆
          </Button>
          {first && (
            <Menu trigger={<Button size="icon-xs" variant="quiet" icon={Ellipsis} aria-label="所選項目操作" />}>
              <ItemMenu entries={entries} />
            </Menu>
          )}
          <Button
            size="icon-xs"
            variant="quiet"
            icon={X}
            aria-label="取消多選"
            onClick={() => {
              selectItems(false);
            }}
          />
        </>
      )}
      {items.length > 0 && (
        <Popover
          label="已封存"
          className="w-[28rem]"
          trigger={
            <Button size="xs" variant="quiet" icon={Archive} aria-label="已封存">
              已封存 <span className="machine text-action-fg">{items.length}</span>
            </Button>
          }
        >
          <Shelf items={items} />
        </Popover>
      )}
    </div>
  );
}
