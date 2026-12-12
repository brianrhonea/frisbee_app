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

/**
 * The reaction button of a post or comment, in place of Like.
 *
 * - A click gives 👍, or removes the reaction you have.
 * - The picker (`role="menu"`) opens on hovering 400 ms, on a long press, and
 *   with Arrow-down or Arrow-up on the button. There is no separate ▾
 *   button: a visually hidden hint tells screen readers about the arrows.
 *   Enter and Space on the button are a click, as for any button.
 * - Reacted, the button shows the emoji and the reaction's name in its tone
 *   (`reaction-tone-<type>`, reactions.css). [compact] is the text-only Like
 *   of a comment's "2h · Like · Reply" line.
 * - `aria-pressed` says whether you reacted and the name says which: "Like",
 *   or "Reaction: Fire".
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

  // A click or tap outside closes it.
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (wrap.current && e.target instanceof Node && !wrap.current.contains(e.target)) setOpen(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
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
          clear(press);
          press.current = setTimeout(() => {
            longPressed.current = true;
            setOpen({ focus: false });
          }, longPressMs);
        }}
        onPointerUp={() => clear(press)}
        onPointerCancel={() => clear(press)}
        onPointerLeave={() => clear(press)}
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
      {open && <ReactionPicker id={menuId} current={value} focusFirst={open.focus} onPick={pick} onClose={close} />}
    </span>
  );
}
