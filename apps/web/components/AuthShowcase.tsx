"use client";
import { useEffect, useState } from "react";
import { prefersReducedMotion } from "@/lib/motion";

/** One line of the showcase: the accent word sits between [pre] and [post]. */
type Part = { pre: string; accent: string; post: string };

/** The "what you can do" lines on Log in's first step, in play order (the app shows the same four). */
export const showcaseLines: readonly Part[] = [
  { pre: "The ultimate ", accent: "community", post: ", all in one place." },
  { pre: "Chat, plays and stats. Your whole ", accent: "team", post: " in one app." },
  { pre: "Every game, practice and ", accent: "event", post: " on one schedule." },
  { pre: "Find ", accent: "pickup", post: " and other teams near you." },
];

/** How long each line stays, and how long its bar takes to fill. */
export const showcaseMs = 3200;

const plain = (p: Part) => p.pre + p.accent + p.post;
/** Longer lines drop a size so they stay at three lines on a phone. */
const longLine = (p: Part) => plain(p).length > 40;

/**
 * Big rotating lines above Log in's form, with four thin story bars. The current bar fills over
 * [showcaseMs], then the next line rises in and it loops. Tapping a bar jumps to its line, tapping
 * the text goes to the next one. Nothing auto-advances with reduced motion, while [paused] (the
 * identifier field has focus) or while the page is hidden.
 *
 * Screen readers get a visually hidden list of all the lines once; the rotating text is
 * `aria-hidden` and not a live region. All lines share one grid cell (the others are invisible), so the
 * height is that of the tallest at any width or zoom and the form below never moves.
 */
export function AuthShowcase({ paused = false }: { paused?: boolean }) {
  const n = showcaseLines.length;
  const [at, setAt] = useState({ i: 0, tick: 0 });
  const [reduce, setReduce] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    setReduce(prefersReducedMotion());
    const onVisibility = () => setHidden(document.visibilityState === "hidden");
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  const running = !reduce && !paused && !hidden;
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setAt((a) => ({ i: (a.i + 1) % n, tick: a.tick + 1 })), showcaseMs);
    return () => clearTimeout(timer);
  }, [running, at, n]);

  const go = (i: number) => setAt((a) => ({ i, tick: a.tick + 1 }));

  return (
    <div className="auth-showcase">
      <ul className="sr-only">
        {showcaseLines.map((l) => (
          <li key={l.accent}>{plain(l)}</li>
        ))}
      </ul>
      {/* The bars are the keyboard way to move; the text itself is a mouse and touch shortcut. */}
      <div className="auth-showcase-stage" aria-hidden="true" onClick={() => go((at.i + 1) % n)}>
        {showcaseLines.map((l, k) => (
          <p key={l.accent} className={`auth-showcase-line${longLine(l) ? " long" : ""}${k === at.i ? " is-active" : ""}`}>
            {l.pre}
            <em>{l.accent}</em>
            {l.post}
          </p>
        ))}
      </div>
      <div className="auth-showcase-bars">
        {showcaseLines.map((l, k) => {
          const full = k < at.i || (k === at.i && reduce);
          const filling = k === at.i && running;
          return (
            <button
              key={l.accent}
              type="button"
              aria-label={`Show line ${k + 1} of ${n}`}
              aria-current={k === at.i ? "true" : undefined}
              onClick={() => go(k)}
            >
              <span className="auth-showcase-track">
                <i key={`${at.tick}-${running}`} className={full ? "done" : filling ? "on" : undefined} />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
