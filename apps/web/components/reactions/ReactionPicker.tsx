"use client";
import { type ReactionType, reactionEmoji, reactionLabel, reactionTypes } from "@stall10/shared";
import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import "./reactions.css";

export interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export interface Placement {
  /** Sideways shift from the button's left edge, in px. */
  dx: number;
  /** Opens under the button, there being no room above. */
  below: boolean;
}
/** Space kept between the picker and the edge of what shows. */
const edge = 8;
/** The gap between the button and the picker (matches reactions.css). */
const gap = 8;

/**
 * The area the picker may use: the window, cut down by every ancestor that
 * clips what overflows it (a card with `overflow: hidden`).
 */
export function visibleBounds(from: Element): Rect {
  const b: Rect = { left: 0, top: 0, right: document.documentElement.clientWidth, bottom: window.innerHeight };
  for (let el = from.parentElement; el && el !== document.body; el = el.parentElement) {
    const cs = getComputedStyle(el);
    if ([cs.overflow, cs.overflowX, cs.overflowY].some((o) => o && o !== "visible")) {
      const r = el.getBoundingClientRect();
      b.left = Math.max(b.left, r.left);
      b.top = Math.max(b.top, r.top);
      b.right = Math.min(b.right, r.right);
      b.bottom = Math.min(b.bottom, r.bottom);
    }
  }
  // The shell's sticky top bar and fixed bottom tab bar sit above the picker's layer: keep clear of them.
  const bar = document.querySelector(".top-bar");
  if (bar) b.top = Math.max(b.top, bar.getBoundingClientRect().bottom);
  const tabs = document.querySelector(".tab-bar");
  if (tabs && getComputedStyle(tabs).position === "fixed") b.bottom = Math.min(b.bottom, tabs.getBoundingClientRect().top);
  return b;
}

/**
 * Where a picker the size of [box] goes by [anchor] (all in viewport px): its
 * left edge on the button's, moved left or right until both edges are inside
 * [bounds]; above the button, or below it when the top has no room and the
 * bottom does.
 */
export function placePicker(anchor: Rect, box: Rect, bounds: Rect): Placement {
  const w = box.right - box.left;
  const h = box.bottom - box.top;
  const min = bounds.left + edge;
  const max = bounds.right - edge - w;
  const left = max < min ? min : Math.min(Math.max(anchor.left, min), max);
  const roomAbove = anchor.top - gap - h >= bounds.top + edge;
  const roomBelow = anchor.bottom + gap + h <= bounds.bottom - edge;
  return { dx: Math.round(left - anchor.left), below: !roomAbove && roomBelow };
}

/**
 * The six reactions as a menu (`role="menu"`) that opens above the reaction
 * button (below it when there is no room above), kept inside the window and
 * any clipping card, and placed again when the window resizes. Arrow keys
 * move along it and wrap, Home and End jump, Enter picks, Escape closes (the
 * button takes focus back), Tab leaves it. [focusFirst] puts focus in it on
 * opening (keyboard); opened by hovering or a long press it leaves focus
 * where it was.
 */
export function ReactionPicker({
  current,
  focusFirst,
  hot = null,
  onPick,
  onClose,
  id,
}: {
  current: ReactionType | null;
  focusFirst: boolean;
  /** The emoji a held finger is over while sliding across the picker: highlighted and enlarged. */
  hot?: ReactionType | null;
  onPick: (type: ReactionType) => void;
  onClose: (returnFocus: boolean) => void;
  id?: string;
}) {
  const items = useRef<Array<HTMLButtonElement | null>>([]);
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Placement>({ dx: 0, below: false });
  useLayoutEffect(() => {
    const measure = () => {
      const el = box.current;
      const anchor = el?.parentElement;
      if (!el || !anchor) return;
      const next = placePicker(anchor.getBoundingClientRect(), el.getBoundingClientRect(), visibleBounds(anchor));
      setPlace((p) => (p.dx === next.dx && p.below === next.below ? p : next));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    if (!focusFirst) return;
    const at = current ? reactionTypes.indexOf(current) : 0;
    items.current[Math.max(0, at)]?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on opening only.
  }, []);

  function move(to: number) {
    const n = reactionTypes.length;
    items.current[((to % n) + n) % n]?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const at = items.current.findIndex((b) => b === document.activeElement);
    switch (e.key) {
      case "ArrowRight":
      case "ArrowDown":
        e.preventDefault();
        move(at + 1);
        break;
      case "ArrowLeft":
      case "ArrowUp":
        e.preventDefault();
        move(at < 0 ? reactionTypes.length - 1 : at - 1);
        break;
      case "Home":
        e.preventDefault();
        move(0);
        break;
      case "End":
        e.preventDefault();
        move(reactionTypes.length - 1);
        break;
      case "Enter":
        // Enter on a button clicks on keydown; this does the same without waiting for the click.
        if (at >= 0) {
          e.preventDefault();
          onPick(reactionTypes[at]!);
        }
        break;
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        onClose(true);
        break;
      case "Tab":
        onClose(false);
        break;
    }
  }

  return (
    <div
      ref={box}
      id={id}
      className={`reaction-menu${place.below ? " below" : ""}`}
      style={place.dx ? { left: place.dx } : undefined}
      role="menu"
      aria-label="Choose a reaction"
      onKeyDown={onKeyDown}
    >
      {reactionTypes.map((t, i) => (
        <button
          key={t}
          ref={(el) => {
            items.current[i] = el;
          }}
          type="button"
          role="menuitemradio"
          aria-checked={current === t}
          aria-label={current === t ? `${reactionLabel[t]}, your reaction, choose again to remove` : reactionLabel[t]}
          title={current === t ? `${reactionLabel[t]}, choose again to remove` : reactionLabel[t]}
          tabIndex={-1}
          data-reaction={t}
          className={`reaction-choice${current === t ? " on" : ""}${hot === t ? " hot" : ""}`}
          onClick={() => onPick(t)}
        >
          <span aria-hidden="true">{reactionEmoji[t]}</span>
        </button>
      ))}
    </div>
  );
}
