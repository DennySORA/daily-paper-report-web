/*
 * Choosing a folder: a floating list that walks through the folders which the backend names. It opens where the owner was
 * last, and arrows, Enter and Backspace are enough to use it.
 */
import { ArrowUp, ChevronRight, Folder as FolderIcon, FolderOpen } from "lucide-react";
import { motion } from "motion/react";
import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { Button } from "./controls";
import { DetailsDialog, DetailsHeader } from "./details";
import { TextInput } from "./forms";
import { useKeys } from "./keys";
import { PathText } from "./layout";
import { enter } from "./motion";
import { useRemembered } from "./remember";
import { Failure, SkeletonRows } from "./states";

export interface Folder {
  path: string;
  /** Null where the way up ends. */
  parent: string | null;
  folders: readonly { name: string; path: string }[];
  /** How many files lie in it, when the backend says so. */
  files?: number;
}
/** From the backend. Null asks for the place to start, and an Error says in words why a folder cannot be read. */
export type ListFolder = (path: string | null) => Promise<Folder>;

interface FolderPickerProps {
  /** The `data-item` of the button that opened it, or null while it is closed. */
  item: string | null;
  /** Names the remembered place, such as "settings.folder". */
  name: string;
  title: string;
  list: ListFolder;
  onPick: (path: string) => void;
  onClose: () => void;
}

export function FolderPicker({ item, title, name, list, onPick, onClose }: FolderPickerProps) {
  return (
    <DetailsDialog item={item} onClose={onClose} className="h-[min(76vh,34rem)] max-w-2xl">
      <DetailsHeader name={title} />
      <Browser
        name={name}
        list={list}
        onPick={(path) => {
          onPick(path);
          onClose();
        }}
      />
    </DetailsDialog>
  );
}

const wordsOf = (reason: unknown) => (reason instanceof Error ? reason.message : "讀不到這個資料夾");

function Browser({ name, list, onPick }: Pick<FolderPickerProps, "name" | "list" | "onPick">) {
  const [last, setLast] = useRemembered(`${name}.last`, "");
  const [folder, setFolder] = useState<Folder | null>(null);
  /** Which way the list moves: into a folder or back out of it. */
  const [way, setWay] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const listRef = useRef<HTMLDivElement>(null);
  const askedRef = useRef(0);

  /** Only the newest question counts, so a slow disk never takes the owner back. */
  const load = useCallback(
    async (path: string | null) => {
      askedRef.current += 1;
      const asked = askedRef.current;
      try {
        const next = await list(path);
        if (asked !== askedRef.current) return true;
        setFolder(next);
        setLast(next.path);
        setError(null);
      } catch (reason) {
        if (asked !== askedRef.current) return true;
        setError(wordsOf(reason));
        return false;
      } finally {
        if (asked === askedRef.current) setBusy(false);
      }
      return true;
    },
    [list, setLast],
  );
  const firstRef = useRef(last);
  useEffect(() => {
    const first = firstRef.current;
    // The remembered folder may be gone by now.
    void load(first === "" ? null : first).then((there) => (there || first === "" ? undefined : load(null)));
  }, [load]);

  const go = (path: string | null, direction: number) => {
    setBusy(true);
    setWay(direction);
    void load(path);
  };
  const up = () => {
    if (folder && folder.parent !== null) go(folder.parent, -1);
  };
  const pick = () => {
    if (folder && !busy) onPick(folder.path);
  };
  useKeys({ "mod+enter": pick }, true, "dialog");
  // The way back marks the folder that the owner came from.
  const cameRef = useRef<string | null>(null);
  useEffect(() => {
    if (!folder) return;
    const rows = [...(listRef.current?.querySelectorAll<HTMLElement>("[role=option]") ?? [])];
    const from = rows.find(({ dataset }) => dataset["path"] === cameRef.current);
    (from ?? rows[0] ?? listRef.current)?.focus();
    cameRef.current = folder.path;
  }, [folder]);
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=option]")];
    const at = rows.findIndex((row) => row === document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key];
    if (to !== undefined) rows[Math.min(Math.max(to, 0), rows.length - 1)]?.focus();
    else if (event.key === "ArrowRight") rows[at]?.click();
    else if (event.key === "ArrowLeft" || event.key === "Backspace") up();
    else return;
    event.preventDefault();
  };
  return (
    <>
      <div className="flex shrink-0 items-center gap-2 px-6 pb-3">
        <Button
          size="icon-sm"
          icon={ArrowUp}
          aria-label="上一層"
          disabled={(folder?.parent ?? null) === null}
          onClick={up}
        />
        <TextInput
          aria-label="路徑"
          className="font-mono"
          value={typed ?? folder?.path ?? ""}
          onChange={(event) => {
            setTyped(event.target.value);
          }}
          onBlur={() => {
            setTyped(null);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.metaKey || event.ctrlKey) return;
            event.preventDefault();
            go(event.currentTarget.value.trim().replace(/(?<=.)\/+$/u, ""), 1);
          }}
        />
      </div>
      {error !== null && <Failure title="打不開" body={error} />}
      <div
        ref={listRef}
        role="listbox"
        aria-label="資料夾"
        aria-busy={busy}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto border-y border-line-subtle bg-sunken/40 outline-none"
      >
        {folder === null && busy && <SkeletonRows label="正在讀取資料夾" rows={6} />}
        {folder && (
          <motion.div
            key={folder.path}
            initial={way === 0 ? false : { opacity: 0, x: way * 24 }}
            animate={{ opacity: busy ? 0.55 : 1, x: 0 }}
            transition={enter}
            className="grid p-2"
          >
            {folder.folders.length === 0 && (
              <p className="m-0 px-3 py-2.5 text-data text-fg-secondary">裡面沒有別的資料夾</p>
            )}
            {folder.folders.map((one) => (
              <button
                key={one.path}
                type="button"
                role="option"
                aria-selected={false}
                data-path={one.path}
                onClick={() => {
                  go(one.path, 1);
                }}
                className="group/folder flex h-9 min-w-0 pressable items-center gap-2.5 rounded-md px-3 text-left text-data text-fg-secondary outline-none hover:bg-white/5 hover:text-fg focus:bg-brand-gradient-soft focus:text-fg"
              >
                <FolderIcon aria-hidden className="size-4 shrink-0 text-action-fg" />
                <span className="min-w-0 flex-1 truncate" title={one.name}>
                  {one.name}
                </span>
                <ChevronRight
                  aria-hidden
                  className="size-4 shrink-0 text-fg-tertiary opacity-0 transition-opacity group-hover/folder:opacity-100 group-focus/folder:opacity-100"
                />
              </button>
            ))}
          </motion.div>
        )}
      </div>
      <footer className="flex shrink-0 items-center gap-3 px-6 py-4">
        <span className="min-w-0 flex-1 truncate text-data text-fg-secondary">
          {folder?.files !== undefined && `這裡有 ${folder.files.toLocaleString("zh-TW")} 個檔案`}
        </span>
        <Button variant="primary" aria-keyshortcuts="Meta+Enter" disabled={!folder || busy} onClick={pick}>
          選這個資料夾
        </Button>
      </footer>
    </>
  );
}

interface FolderFieldProps {
  labelledBy: string;
  /** Null until the owner chose one. */
  path: string | null;
  /** Names the remembered place of the picker, and the picker itself on the page. */
  name: string;
  title: string;
  list: ListFolder;
  onPick: (path: string) => void;
}

/** The chosen folder and the button that opens the picker, for a Field. */
export function FolderField({ labelledBy, path, name, title, list, onPick }: FolderFieldProps) {
  const [open, setOpen] = useState(false);
  return (
    <div role="group" aria-labelledby={labelledBy} className="flex w-full min-w-0 items-center justify-end gap-2">
      {path === null ? (
        <span className="text-data text-fg-tertiary">還沒有選</span>
      ) : (
        <PathText path={path} className="flex-1 justify-end text-data" />
      )}
      <Button
        size="sm"
        icon={FolderOpen}
        data-item={name}
        onClick={() => {
          setOpen(true);
        }}
      >
        選擇
      </Button>
      <FolderPicker
        item={open ? name : null}
        name={name}
        title={title}
        list={list}
        onPick={onPick}
        onClose={() => {
          setOpen(false);
        }}
      />
    </div>
  );
}
