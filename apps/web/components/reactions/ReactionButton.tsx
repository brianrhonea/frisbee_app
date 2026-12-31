"use client";
import { defaultReaction, type ReactionType, reactionEmoji, reactionLabel, reactionTypes } from "@stall10/shared";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { NavIcon } from "../NavIcons";
import { ReactionPicker } from "./ReactionPicker";
import "./reactions.css";

/** Hovering this long over the button opens the picker. */
export const hoverOpenMs = 400;
/** Holding a finger this long on the button opens the picker. */
export const longPressMs = 500;
/** The pointer may leave for this long (to reach the picker) before it closes again. */
const hoverCloseMs = 250;
/** A finger sliding over the bar may be this far above or below it (px; the app's _slack). */
export const dragSlack = 8;

/**
 * The reaction button of a post or comment, in place of Like.
 *
 * - A click gives 👍, or removes the reaction you have.
 * - The picker (`role="menu"`) opens on hovering 400 ms, on a long press, and
 *   with Arrow-down or Arrow-up on the button. There is no separate ▾
 *   button: a visually hidden hint tells screen readers about the arrows, and a
 *   "More reactions" button, invisible until focused, opens it for touch screen readers.
 *   Enter and Space on the button are a click, as for any button.
 * - Reacted, the button shows the emoji and the reaction's name in its tone
 *   (`reaction-tone-<type>`, reactions.css). [compact] is the text-only Like
 *   of a comment's "2h · Like · Reply" line.
 * - `aria-pressed` says whether you reacted and the name says which: "Like",
 *   or "Reaction: Fire".
 *
 * - Touch (and pen), the LinkedIn way: hold to open the picker. Lift without
 *   having slid onto it and it stays open, so you can tap an emoji (WCAG
 *   2.5.7: no drag needed); a tap outside or Escape closes it. Slide over it
 *   without lifting and the emoji under the finger is highlighted (a tick
 *   buzzes where the device can); lifting on one reacts with it (the one you
 *   have removes it), lifting anywhere else closes it with no change. The
 *   hit zone has 8 px of vertical slack and snaps to the nearest emoji across
 *   the gaps. Scrolling is blocked for that one gesture only (a non-passive
 *   touchmove), so a scroll that starts before the hold still scrolls.
 *
 * The caller owns the state ([value], [onChange]), see useReaction.
 */
export function ReactionButton({
  value,
  onChange,
  disabled = false,
  compact = false,
  iconOnly = false,
  subject = "post",
}: {
  value: ReactionType | null;
  /** The new reaction, or null to remove it. */
  onChange: (next: ReactionType | null) => void;
  disabled?: boolean;
  /** The text-link look of a comment's actions. */
  compact?: boolean;
  /** The footer button with the emoji only (a narrow card or large text); the name stays in aria-label. */
  iconOnly?: boolean;
  /** What is reacted to, for the names ("post", "comment"). */
  subject?: string;
}) {
  const menuId = useId();
  const hintId = useId();
  const [open, setOpen] = useState<null | { focus: boolean }>(null);
  const button = useRef<HTMLButtonElement>(null);
  const wrap = useRef<HTMLSpanElement>(null);
  const hover = useRef<ReturnType<typeof setTimeout> | null>(null);
  const press = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  /** A held touch is sliding over the picker (set when the long press fires, cleared when the finger lifts). */
  const dragging = useRef(false);
  /** The emoji under the finger while sliding. */
  const [hot, setHot] = useState<ReactionType | null>(null);
  const hotRef = useRef<ReactionType | null>(null);
  /** The finger has been over the bar during this hold: only then does lifting decide (react, or close). */
  const slid = useRef(false);

  const clear = (t: typeof hover) => {
    if (t.current) clearTimeout(t.current);
    t.current = null;
  };
  useEffect(
    () => () => {
      clear(hover);
      clear(press);
    },
    [],
  );

  const close = useCallback((returnFocus: boolean) => {
    clear(hover);
    setOpen(null);
    if (returnFocus) button.current?.focus();
  }, []);

  // While a held touch slides over the picker the page must not scroll. React's touchmove is passive, so this one is native.
  useEffect(() => {
    const el = button.current;
    if (!el) return;
    const block = (e: TouchEvent) => {
      if (dragging.current && e.cancelable) e.preventDefault();
    };
    el.addEventListener("touchmove", block, { passive: false });
    return () => el.removeEventListener("touchmove", block);
  }, []);

  /** The reaction of the picker's emoji at a point of the window, if there is one of this button's picker. */
  const typeAt = (x: number, y: number): ReactionType | null => {
    const known = (t: string | undefined) => (t && (reactionTypes as readonly string[]).includes(t) ? (t as ReactionType) : null);
    const el = typeof document.elementFromPoint === "function" ? document.elementFromPoint(x, y) : null;
    const item = el?.closest<HTMLElement>("[data-reaction]");
    if (item && wrap.current?.contains(item)) return known(item.dataset.reaction);
    // Not exactly on one: within the bar's width and 8 px above or below it (a finger is not that exact), the nearest emoji across the gaps.
    const menu = wrap.current?.querySelector<HTMLElement>('[role="menu"]');
    if (!menu) return null;
    const m = menu.getBoundingClientRect();
    if (m.width === 0 || x < m.left || x > m.right || y < m.top - dragSlack || y > m.bottom + dragSlack) return null;
    let best: { t: ReactionType | null; d: number } = { t: null, d: Infinity };
    for (const c of menu.querySelectorAll<HTMLElement>("[data-reaction]")) {
      const r = c.getBoundingClientRect();
      const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      if (d < best.d) best = { t: known(c.dataset.reaction), d };
    }
    return best.t;
  };
  const track = (t: ReactionType | null) => {
    if (t) slid.current = true;
    if (hotRef.current === t) return;
    hotRef.current = t;
    setHot(t);
    if (t) navigator.vibrate?.(10);
  };
  const endDrag = (x: number, y: number, cancelled: boolean) => {
    if (!dragging.current) return;
    dragging.current = false;
    // The click that ends a long press is swallowed; if the browser sends none, do not swallow the next real one.
    setTimeout(() => (longPressed.current = false), 500);
    const t = cancelled ? null : typeAt(x, y);
    hotRef.current = null;
    setHot(null);
    // Lifted without having slid onto the bar: it stays open for a tap (a cancelled gesture is the browser's, so it closes).
    if (!slid.current && !cancelled) return;
    // Slid, then lifted on an emoji: react with it. Anywhere else (the button, the gap, outside): close, no change.
    if (t) pick(t);
    else close(false);
  };

  // A click or tap outside closes it, and so does Escape (a picker left open by a touch has no focus to hear it).
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (wrap.current && e.target instanceof Node && !wrap.current.contains(e.target)) setOpen(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const pick = (t: ReactionType) => {
    close(true);
    // Choosing the reaction you already have removes it (as on the app).
    onChange(t === value ? null : t);
  };

  const label = value ? `Reaction: ${reactionLabel[value]}` : reactionLabel[defaultReaction];
  const title = value ? `Remove your ${reactionLabel[value]} reaction` : `Like this ${subject}. Hold for more reactions`;
  const shown = reactionLabel[value ?? defaultReaction];

  return (
    <span
      ref={wrap}
      className={`reaction-wrap${compact ? " compact" : ""}`}
      onPointerEnter={(e) => {
        if (e.pointerType !== "mouse" || disabled || open) return;
        clear(hover);
        hover.current = setTimeout(() => setOpen({ focus: false }), hoverOpenMs);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "mouse") return;
        clear(hover);
        // Leaving it for the picker is fine; leaving both closes the picker unless it has focus.
        if (open && !open.focus) hover.current = setTimeout(() => setOpen(null), hoverCloseMs);
      }}
    >
      <button
        ref={button}
        type="button"
        className={`${compact ? "reaction-text" : "post-action reaction-main"}${value ? ` on reaction-tone-${value}` : ""}`}
        aria-pressed={value !== null}
        aria-label={label}
        aria-describedby={hintId}
        aria-haspopup="menu"
        aria-expanded={open !== null}
        aria-controls={open ? menuId : undefined}
        title={title}
        disabled={disabled}
        onClick={() => {
          // A long press already opened the picker: the click that ends it does not react.
          if (longPressed.current) {
            longPressed.current = false;
            return;
          }
          clear(hover);
          setOpen(null);
          onChange(value ? null : defaultReaction);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen({ focus: true });
          } else if (e.key === "Escape" && open) {
            e.preventDefault();
            setOpen(null);
          }
        }}
        onPointerDown={(e) => {
          if (e.pointerType === "mouse" || disabled) return;
          longPressed.current = false;
          dragging.current = false;
          slid.current = false;
          clear(press);
          press.current = setTimeout(() => {
            longPressed.current = true;
            dragging.current = true;
            setOpen({ focus: false });
          }, longPressMs);
        }}
        onPointerMove={(e) => {
          if (dragging.current) track(typeAt(e.clientX, e.clientY));
        }}
        onPointerUp={(e) => {
          clear(press);
          endDrag(e.clientX, e.clientY, false);
        }}
        onPointerCancel={(e) => {
          clear(press);
          endDrag(e.clientX, e.clientY, true);
        }}
        // Before the hold fires, leaving the button is a scroll or a change of mind; once it has, the finger is meant to leave.
        onPointerLeave={() => {
          if (!dragging.current) clear(press);
        }}
        onContextMenu={(e) => {
          // A long press on a touch screen also asks for the browser's menu.
          if (longPressed.current) e.preventDefault();
        }}
      >
        {compact ? (
          <span aria-hidden="true">{shown}</span>
        ) : (
          <>
            {value ? <span aria-hidden="true">{reactionEmoji[value]}</span> : <NavIcon name="thumb" size={20} />}
            {!iconOnly && (
              <span className="post-action-label like-label" aria-hidden="true">
                <span className="label-now">{shown}</span>
                {/* Hidden copies of every name keep the button as wide as the longest, so a pick never moves the row. */}
                {reactionTypes.map((t) => (
                  <span key={t} className="label-sizer" data-label={reactionLabel[t]} />
                ))}
              </span>
            )}
          </>
        )}
      </button>
      <span id={hintId} className="sr-only">
        Press down arrow for more reactions
      </span>
      {/* The way to the picker without arrows or a long press (touch screen readers): invisible until it has focus. */}
      <button
        type="button"
        className="reaction-more"
        aria-haspopup="menu"
        aria-expanded={open !== null}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        onClick={() => {
          clear(hover);
          setOpen({ focus: true });
        }}
      >
        More reactions
      </button>
      {open && <ReactionPicker id={menuId} current={value} focusFirst={open.focus} hot={hot} onPick={pick} onClose={close} />}
    </span>
  );
}
