/* What the notices look like: cards at the top right, and a bell that keeps the past ones. The shell shows both. */
import { Bell, CircleAlert, CircleCheck, CircleX, Info, type LucideIcon, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { DropdownMenu } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { Tip } from "./controls";
import { cn, TONE, TOOL_BUTTON } from "./look";
import { base, bouncy, exit, fast, snappy } from "./motion";
import { answer, clearNotices, dismiss, hideNotices, type Notice, useNotices } from "./notices";

const NOTICE_ICON: Record<Notice["tone"], LucideIcon> = {
  success: CircleCheck,
  info: Info,
  warning: CircleAlert,
  danger: CircleX,
};

function NoticeBody({ notice }: { notice: Notice }) {
  const Icon = NOTICE_ICON[notice.tone];
  return (
    <>
      <span className={cn("grid size-7 shrink-0 place-items-center rounded-full border", TONE[notice.tone])}>
        <Icon aria-hidden className="size-4" />
      </span>
      <span className="grid min-w-0 flex-1">
        <span className="text-data font-medium wrap-anywhere text-fg">{notice.title}</span>
        {notice.body !== undefined && (
          <span className="line-clamp-3 text-caption wrap-anywhere text-fg-secondary">{notice.body}</span>
        )}
      </span>
    </>
  );
}

const STAY = 7000;

/** Success and info leave by themselves, and a line shows the time left. The pointer on the card holds it. */
const enNotice: Record<string, string> = {
  已移出收藏: "Removed from saved items",
  已加入收藏: "Saved",
  已加入比較: "Added to comparison",
  已移出比較: "Removed from comparison",
  已標示為已讀: "Marked as read",
  已標示為未讀: "Marked as unread",
  "瀏覽器無法儲存，原本的內容已保留": "Could not save. Your previous items are unchanged.",
  瀏覽器不讓這一頁複製: "Clipboard unavailable",
  "無法更新，仍顯示先前的日報": "Unable to refresh. Showing the last available report.",
  重試: "Retry",
  復原: "Undo",
};
function NoticeCard({ notice, english }: { notice: Notice; english: boolean }) {
  const close = english ? "Dismiss" : "關閉通知";
  const title = english ? (enNotice[notice.title] ?? notice.title) : notice.title;
  const [held, setHeld] = useState(false);
  const leftRef = useRef(STAY);
  const stays = notice.tone === "warning" || notice.tone === "danger";
  useEffect(() => {
    if (stays || held) return;
    const start = performance.now();
    const timer = setTimeout(() => {
      dismiss(notice.id);
    }, leftRef.current);
    return () => {
      clearTimeout(timer);
      leftRef.current -= performance.now() - start;
    };
  }, [stays, held, notice.id]);
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, x: 64, scale: 0.9 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 40, scale: 0.96, transition: exit }}
      transition={{ ...bouncy, opacity: fast, layout: snappy }}
      onPointerEnter={() => {
        setHeld(true);
      }}
      onPointerLeave={() => {
        setHeld(false);
      }}
      className="pointer-events-auto relative flex items-center gap-2.5 overflow-hidden rounded-xl border border-white/8 material-popover px-3 py-2.5 in-data-scroll-locked:bg-overlay in-data-scroll-locked:backdrop-blur-none"
    >
      <NoticeBody notice={{ ...notice, title }} />
      {notice.action && (
        <button
          type="button"
          onClick={() => {
            answer(notice);
          }}
          className="h-7 shrink-0 pressable rounded-md border border-action/40 bg-action/15 px-2.5 text-caption font-medium text-action-fg hover:bg-action/30 hover:text-fg"
        >
          {english ? (enNotice[notice.action.label] ?? notice.action.label) : notice.action.label}
        </button>
      )}
      <Tip label={close}>
        <button
          type="button"
          className={TOOL_BUTTON}
          aria-label={`${close} ${title}`}
          onClick={() => {
            dismiss(notice.id);
          }}
        >
          <X aria-hidden />
        </button>
      </Tip>
      {!stays && (
        <span
          aria-hidden
          style={{ animationDuration: `${String(STAY)}ms`, animationPlayState: held ? "paused" : "running" }}
          className="absolute inset-x-0 bottom-0 h-0.5 origin-left animate-run-out bg-brand-gradient opacity-70"
        />
      )}
    </motion.div>
  );
}

/**
 * Lies above dialogs, because a result often arrives while one is open. An open dialog locks the page,
 * and the cards turn solid then. aria-live keeps them readable behind the dialog's modality.
 */
export function NoticeStack({ english = false }: { english?: boolean } = {}) {
  const { shown } = useNotices();
  return (
    <div
      data-notices
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute right-5 bottom-9 z-60 grid w-96 gap-2"
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {shown.map((notice) => (
          <NoticeCard key={notice.id} notice={notice} english={english} />
        ))}
      </AnimatePresence>
    </div>
  );
}

const PAST = "flex animate-row-in items-center gap-2.5 rounded-lg px-2 py-2";

/** The bell at the right end of the top bar, with the past notices. Only one that has an answer can be pressed. */
export function NoticeBell() {
  const { history } = useNotices();
  const [open, setOpen] = useState(false);
  const onOpenChange = (next: boolean) => {
    if (next) hideNotices();
    setOpen(next);
  };
  return (
    <DropdownMenu.Root open={open} onOpenChange={onOpenChange} modal={false}>
      <Tip label="通知">
        <DropdownMenu.Trigger
          aria-label={`通知 ${String(history.length)}`}
          className={cn(
            TOOL_BUTTON,
            "relative ml-1 aria-expanded:bg-brand-gradient-soft aria-expanded:text-fg [&_svg]:size-4",
          )}
        >
          <motion.span
            key={history.length}
            className="grid"
            initial={false}
            animate={history.length > 0 ? { rotate: [0, 18, -14, 9, -5, 0] } : {}}
            transition={{ duration: 0.7 }}
          >
            <Bell aria-hidden />
          </motion.span>
          {history.length > 0 && (
            <motion.span
              key={`count-${String(history.length)}`}
              initial={{ scale: 0.3 }}
              animate={{ scale: 1 }}
              transition={bouncy}
              className="machine absolute -top-1 -right-1 min-w-4 rounded-full bg-action-gradient px-1 text-center text-caption leading-4 text-white"
            >
              {history.length}
            </motion.span>
          )}
        </DropdownMenu.Trigger>
      </Tip>
      <AnimatePresence>
        {open && (
          <DropdownMenu.Portal forceMount>
            <DropdownMenu.Content asChild align="end" sideOffset={8} collisionPadding={12}>
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, transition: exit }}
                transition={{ ...snappy, opacity: base }}
                className="z-50 max-h-[min(70vh,32rem)] w-96 origin-(--radix-dropdown-menu-content-transform-origin) overflow-y-auto rounded-xl border border-white/8 material-popover p-1"
              >
                {history.length === 0 && (
                  <p className="m-0 px-3 py-6 text-center text-data text-fg-secondary">目前沒有通知</p>
                )}
                {history.map((notice, index) =>
                  notice.action ? (
                    <DropdownMenu.Item
                      key={notice.id}
                      onSelect={() => {
                        answer(notice);
                      }}
                      style={{ "--i": index }}
                      className={cn(PAST, "outline-none data-highlighted:bg-brand-gradient-soft")}
                    >
                      <NoticeBody notice={notice} />
                      <span className="ml-auto shrink-0 pr-1 text-caption text-action-fg">{notice.action.label}</span>
                    </DropdownMenu.Item>
                  ) : (
                    <DropdownMenu.Label key={notice.id} style={{ "--i": index }} className={PAST}>
                      <NoticeBody notice={notice} />
                    </DropdownMenu.Label>
                  ),
                )}
                {history.length > 0 && (
                  <DropdownMenu.Item
                    onSelect={clearNotices}
                    className="mt-1 rounded-lg px-2 py-1.5 text-center text-data text-fg-secondary outline-none data-highlighted:bg-raised data-highlighted:text-fg"
                  >
                    全部清除
                  </DropdownMenu.Item>
                )}
              </motion.div>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        )}
      </AnimatePresence>
    </DropdownMenu.Root>
  );
}
