"use client";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { Dialog } from "../Dialog";
import { Button } from "./Button";
import "./ui.css";

/**
 * "Are you sure?" (the app's ConfirmDialog): a modal built on Dialog, so the
 * page behind is inert, focus stays inside (the browser's own trap for
 * showModal), Esc cancels and focus returns to what opened it. The
 * destructive variant paints the confirm button red and puts the first focus
 * on Cancel, so an Enter never deletes by accident. Messages keep their line
 * breaks.
 */
export interface ConfirmDialogProps {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** Saving: the confirm button shows its spinner and ignores clicks. */
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ title, message, confirmLabel = "Confirm", cancelLabel = "Cancel", destructive = false, busy = false, onConfirm, onCancel }: ConfirmDialogProps) {
  const titleId = useId();
  const first = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    (destructive ? first : confirm).current?.focus();
  }, [destructive]);
  return (
    <Dialog label={title} onClose={onCancel} className="card confirm-dialog" dismissOnBackdrop>
      <h2 id={titleId} className="card-title">
        {title}
      </h2>
      {message ? <div className="confirm-message">{message}</div> : null}
      <div className="confirm-actions">
        <button ref={first} type="button" className="btn" onClick={onCancel}>
          {cancelLabel}
        </button>
        <Button ref={confirm} variant={destructive ? "destructive" : "primary"} loading={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}

/** What [useConfirm] takes: a message, or the full set. */
export type ConfirmOptions = string | { title?: string; message?: ReactNode; confirmLabel?: string; cancelLabel?: string; destructive?: boolean };

type Ask = (options: ConfirmOptions) => Promise<boolean>;
const Ctx = createContext<Ask | null>(null);
type Notify = (message: string) => void;
const NoticeCtx = createContext<Notify | null>(null);

/**
 * Mounted once in the layout. `const confirm = useConfirm()` then
 * `if (!(await confirm("Delete this?"))) return;` replaces window.confirm.
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<{ options: Exclude<ConfirmOptions, string>; resolve: (ok: boolean) => void } | null>(null);
  const ask = useCallback<Ask>(
    (options) =>
      new Promise<boolean>((resolve) => {
        // A second question while one is open answers the first with "no".
        setOpen((prev) => {
          prev?.resolve(false);
          return { options: typeof options === "string" ? { message: options } : options, resolve };
        });
      }),
    [],
  );
  function done(ok: boolean) {
    open?.resolve(ok);
    setOpen(null);
  }
  // Notices (replace window.alert): shown at the bottom, announced at once (role="alert"), gone after 8 s or on Dismiss.
  const [notices, setNotices] = useState<{ id: number; message: string }[]>([]);
  const nextNotice = useRef(0);
  const notify = useCallback<Notify>((message) => {
    const id = ++nextNotice.current;
    setNotices((prev) => [...prev.slice(-2), { id, message }]);
    window.setTimeout(() => setNotices((prev) => prev.filter((n) => n.id !== id)), 8000);
  }, []);
  const o = open?.options;
  return (
    <Ctx.Provider value={ask}>
      <NoticeCtx.Provider value={notify}>
      {children}
      {notices.length > 0 ? (
        <div className="ui-notices">
          {notices.map((n) => (
            <div key={n.id} className="ui-notice" role="alert">
              <span>{n.message}</span>
              <button type="button" className="ui-notice-close" aria-label="Dismiss" onClick={() => setNotices((prev) => prev.filter((x) => x.id !== n.id))}>
                <span aria-hidden="true">×</span>
              </button>
            </div>
          ))}
        </div>
      ) : null}
      {open && o ? (
        <ConfirmDialog
          title={o.title ?? "Are you sure?"}
          message={o.message || undefined}
          confirmLabel={o.confirmLabel}
          cancelLabel={o.cancelLabel}
          destructive={o.destructive}
          onConfirm={() => done(true)}
          onCancel={() => done(false)}
        />
      ) : null}
      </NoticeCtx.Provider>
    </Ctx.Provider>
  );
}

/** Where there is no provider (an isolated test), the browser's own confirm. */
const fallback: Ask = async (options) => window.confirm(typeof options === "string" ? options : String(options.message ?? options.title ?? ""));

export function useConfirm(): Ask {
  return useContext(Ctx) ?? fallback;
}

/**
 * `const notify = useNotify()` then `notify("Couldn't change that. Try again.")` shows a failure or a notice in the page
 * (a toast announced with role="alert") instead of window.alert. It outlives the screen that raised it, so it also
 * carries "saved, but..." notices that are followed by navigation. With no provider (an isolated test) it logs.
 */
const quiet: Notify = (message) => console.warn(message);
export function useNotify(): Notify {
  return useContext(NoticeCtx) ?? quiet;
}
