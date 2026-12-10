"use client";
import { type ReactionType, reactionEmoji, reactionLabel, reactionTypes } from "@stall10/shared";
import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import "./reactions.css";

/**
 * The six reactions as a menu (`role="menu"`) that opens above the reaction
 * button. Arrow keys move along it and wrap, Home and End jump, Enter picks,
 * Escape closes (the button takes focus back), Tab leaves it. [focusFirst]
 * puts focus in it on opening (keyboard and the ▾ button); opened by
 * hovering or a long press it leaves focus where it was.
 */
export function ReactionPicker({
  current,
  focusFirst,
  onPick,
  onClose,
  id,
}: {
  current: ReactionType | null;
  focusFirst: boolean;
  onPick: (type: ReactionType) => void;
  onClose: (returnFocus: boolean) => void;
  id?: string;
}) {
  const items = useRef<Array<HTMLButtonElement | null>>([]);
  const box = useRef<HTMLDivElement>(null);
  // Opens to the right of the button; where that runs off the screen (a button at the right edge) it opens to the left.
  const [toLeft, setToLeft] = useState(false);
  useLayoutEffect(() => {
    const r = box.current?.getBoundingClientRect();
    if (r && r.right > document.documentElement.clientWidth - 8) setToLeft(true);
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
    <div ref={box} id={id} className={`reaction-picker${toLeft ? " to-left" : ""}`} role="menu" aria-label="Choose a reaction" onKeyDown={onKeyDown}>
      {reactionTypes.map((t, i) => (
        <button
          key={t}
          ref={(el) => {
            items.current[i] = el;
          }}
          type="button"
          role="menuitemradio"
          aria-checked={current === t}
          aria-label={reactionLabel[t]}
          title={reactionLabel[t]}
          tabIndex={-1}
          className={`reaction-choice${current === t ? " on" : ""}`}
          onClick={() => onPick(t)}
        >
          <span aria-hidden="true">{reactionEmoji[t]}</span>
        </button>
      ))}
    </div>
  );
}
