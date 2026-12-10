"use client";
import { defaultReaction, type ReactionType, reactionEmoji, reactionLabel } from "@stall10/shared";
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
 * - The picker (`role="menu"`) opens on hovering 400 ms, with the ▾ button,
 *   on a long press, and with Arrow-down or Arrow-up on the button. Enter
 *   and Space on the button are a click, as for any button.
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
  subject = "post",
}: {
  value: ReactionType | null;
  /** The new reaction, or null to remove it. */
  onChange: (next: ReactionType | null) => void;
  disabled?: boolean;
  /** The text-link look of a comment's actions. */
  compact?: boolean;
  /** What is reacted to, for the names ("post", "comment"). */
  subject?: string;
}) {
  const menuId = useId();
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
    if (t !== value) onChange(t);
  };

  const label = value ? `Reaction: ${reactionLabel[value]}` : reactionLabel[defaultReaction];
  const title = value ? `Remove your ${reactionLabel[value]} reaction` : `Like this ${subject}. Hold or use ▾ for more reactions`;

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
        className={compact ? (value ? "on" : "") : `post-action reaction-main${value ? " on" : ""}`}
        aria-pressed={value !== null}
        aria-label={label}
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
        {value ? (
          <>
            <span aria-hidden="true">{reactionEmoji[value]}</span> <span aria-hidden="true">{reactionLabel[value]}</span>
          </>
        ) : (
          <>
            {!compact && <NavIcon name="heart" size={18} />} <span aria-hidden="true">{reactionLabel[defaultReaction]}</span>
          </>
        )}
      </button>
      <button
        type="button"
        className={compact ? "reaction-more" : "post-action reaction-more"}
        aria-label={`More reactions for this ${subject}`}
        aria-haspopup="menu"
        aria-expanded={open !== null}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        onClick={() => (open ? close(false) : setOpen({ focus: true }))}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            e.preventDefault();
            close(true);
          }
        }}
      >
        <span aria-hidden="true">▾</span>
      </button>
      {open && <ReactionPicker id={menuId} current={value} focusFirst={open.focus} onPick={pick} onClose={close} />}
    </span>
  );
}
