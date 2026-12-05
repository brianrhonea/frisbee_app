"use client";
import { type KeyboardEvent, useRef } from "react";
import { coverGroups, presetThumb } from "@/lib/covers";
import { Dialog } from "../Dialog";
import "./ui.css";

/**
 * "Choose a design": the ready-made covers in the shared order, grouped as Scenes, Sport and Colors. A radio
 * group (one tab stop; the arrow keys, Home and End move; Enter or Space picks) of thumbnails, each named
 * for screen readers; [current] (the design on the cover now, none when a photo is) is marked. Picking one
 * calls [onPick] and closes; Esc, Cancel or a click outside closes without picking.
 */
export function CoverDesignPicker({ current, onPick, onClose }: { current: string | null; onPick: (id: string) => void; onClose: () => void }) {
  const grid = useRef<HTMLDivElement>(null);
  const all = coverGroups.flatMap((g) => g.presets);
  // The one tab stop: the current design, else the first.
  const stop = all.some((p) => p.id === current) ? current : all[0]!.id;

  function onKey(e: KeyboardEvent) {
    const buttons = Array.from(grid.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? []);
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    let next = i;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (i + 1) % buttons.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (i - 1 + buttons.length) % buttons.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = buttons.length - 1;
    else return;
    e.preventDefault();
    buttons[next]?.focus();
  }

  return (
    <Dialog label="Choose a cover design" onClose={onClose} className="card cover-design-dialog" dismissOnBackdrop>
      <h2 className="card-title">Choose a design</h2>
        <div ref={grid} role="radiogroup" aria-label="Cover designs" onKeyDown={onKey}>
          {coverGroups.map((g) => (
            <section key={g.id} className="cover-design-group" aria-labelledby={`cover-group-${g.id}`}>
              <h3 id={`cover-group-${g.id}`} className="cover-design-heading">
                {g.label}
              </h3>
              <div className="cover-design-grid">
                {g.presets.map((p) => {
                  const on = p.id === current;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      aria-label={p.name}
                      tabIndex={p.id === stop ? 0 : -1}
                      className={`cover-design-tile${on ? " on" : ""}`}
                      data-design={p.id}
                      style={{ background: p.fallback }}
                      onClick={() => onPick(p.id)}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- a hosted design thumbnail */}
                      <img src={presetThumb(p.id)} alt="" loading="lazy" decoding="async" onError={(e) => (e.currentTarget.style.display = "none")} />
                      <span className="cover-design-name">{p.name}</span>
                      {on && (
                        <span className="cover-design-check" aria-hidden="true">
                          ✓
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
        <div className="cover-design-foot">
          <button type="button" className="btn btn-small" onClick={onClose}>
            Cancel
          </button>
        </div>
    </Dialog>
  );
}
