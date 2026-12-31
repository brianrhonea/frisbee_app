"use client";
import { type MouseEvent, type PointerEvent, useRef } from "react";

/** Horizontal travel (px) that counts as a swipe, or a shorter fling at `flingSpeed`. */
export const swipeDistance = 50;
export const swipeFlingMin = 24;
/** px per ms. */
export const swipeFlingSpeed = 0.5;
/** Horizontal travel must beat vertical travel by this much, so a scroll never turns the page. */
export const swipeRatio = 1.5;

/** Whether a finished touch is a swipe: mostly sideways, and far or fast enough. */
export function isSwipe(dx: number, dy: number, ms: number): boolean {
  const ax = Math.abs(dx);
  if (ax <= swipeRatio * Math.abs(dy)) return false;
  return ax >= swipeDistance || (ax >= swipeFlingMin && ax / Math.max(ms, 1) >= swipeFlingSpeed);
}

/**
 * Swipe handlers for an area (Pointer Events; put `touch-action: pan-y` on it so vertical scrolling stays
 * native). Swiping left calls `onNext`, right `onPrev`. Only touch and pen count: a mouse drag does nothing.
 * Nothing is prevented or captured, so taps and clicks on what's inside work as before; the click that
 * can follow a swipe is swallowed (`onClickCapture`) for a few ms.
 */
export function useSwipe({ onPrev, onNext }: { onPrev: () => void; onNext: () => void }) {
  const start = useRef<{ id: number; x: number; y: number; t: number } | null>(null);
  const swipedAt = useRef(0);
  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
      // A second finger cancels: pinching is not a swipe.
      if (start.current && start.current.id !== e.pointerId) {
        start.current = null;
        return;
      }
      if (e.isPrimary === false) return;
      start.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const s = start.current;
      if (!s || s.id !== e.pointerId) return;
      start.current = null;
      const dx = e.clientX - s.x;
      if (!isSwipe(dx, e.clientY - s.y, e.timeStamp - s.t)) return;
      swipedAt.current = Date.now();
      if (dx < 0) onNext();
      else onPrev();
    },
    onPointerCancel() {
      start.current = null;
    },
    onClickCapture(e: MouseEvent<HTMLElement>) {
      if (Date.now() - swipedAt.current < 100) {
        swipedAt.current = 0;
        e.stopPropagation();
        e.preventDefault();
      }
    },
  };
}
