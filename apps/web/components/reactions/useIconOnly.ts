"use client";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";

/** Below this card width the action buttons drop their words. */
export const iconOnlyBelowPx = 320;
/** From this text scale (the root font size over 16 px) the words drop too. */
export const iconOnlyFromScale = 1.5;

/**
 * Whether the footer in [ref] must drop its words (all four together): the
 * card under 320 px, the text enlarged 1.5 times or more, or the content-sized
 * buttons not fitting the row at their normal size (measured; Like is as wide
 * as its longest reaction name). Once the words were measured not to fit, they
 * stay off until the card is wider than it was then. Measured after every
 * render, when the element resizes and when the window does.
 */
export function useIconOnly(ref: RefObject<HTMLElement | null>): boolean {
  const [iconOnly, setIconOnly] = useState(false);
  const cardRef = useRef<Element | null>(null);
  const tightAt = useRef(0);
  const measure = useRef<() => void>(() => {});
  measure.current = () => {
    const footer = ref.current;
    const el = cardRef.current;
    if (!footer || !el) return;
    const width = el.getBoundingClientRect().width;
    const scale = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
    let off = (width > 0 && width < iconOnlyBelowPx) || scale >= iconOnlyFromScale;
    if (!off) {
      const row = footer.querySelector<HTMLElement>(".post-footer-row");
      if (footer.classList.contains("icon-only")) off = width > 0 && width <= tightAt.current;
      else if (row && row.scrollWidth > row.clientWidth + 1) {
        tightAt.current = width;
        off = true;
      }
    }
    setIconOnly(off);
  };
  useLayoutEffect(() => {
    const footer = ref.current;
    if (!footer) return;
    // The card's width, padding included, is what the spec means (the footer is narrower by the card's padding).
    cardRef.current = footer.closest(".post") ?? footer;
    const onChange = () => measure.current();
    onChange();
    window.addEventListener("resize", onChange);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(onChange);
    observer?.observe(cardRef.current);
    return () => {
      window.removeEventListener("resize", onChange);
      observer?.disconnect();
    };
  }, [ref]);
  // Content changes (a longer word, a new button) need a new look too; setIconOnly bails out when nothing changed.
  useLayoutEffect(() => measure.current());
  return iconOnly;
}
