"use client";
// "Seen by N" under a member's newest message in a group, and the card it
// opens: who has seen that message. A popover above the button on wide
// screens, a sheet from the bottom on phones (thread.css).
import { type CSSProperties, useState } from "react";
import { Dialog } from "./Dialog";
import { PersonFace } from "./thread";
import "./thread.css";

export const seenLabel = (seen: number, members: number) => (seen >= members ? "Seen by everyone" : `Seen by ${seen}`);

export function SeenByButton({ label, onOpen }: { label: string; onOpen: (at: CSSProperties) => void }) {
  return (
    <button
      type="button"
      className="text-btn small conv-seen"
      aria-haspopup="dialog"
      aria-live="off"
      onClick={(e) => {
        // Safari doesn't focus a clicked button, and the card gives focus back to what had it.
        e.currentTarget.focus();
        const r = e.currentTarget.getBoundingClientRect();
        // Without a classic scrollbar, which a fixed box's edges don't include.
        const { clientWidth, clientHeight } = document.documentElement;
        onOpen({ "--seen-right": `${clientWidth - r.right}px`, "--seen-bottom": `${clientHeight - r.top + 8}px` } as CSSProperties);
      }}
    >
      {label}
    </button>
  );
}

export function SeenByCard({ label, people, at, onClose }: { label: string; people: { uid: string; name: string }[]; at: CSSProperties; onClose: () => void }) {
  const [style] = useState(at);
  return (
    <Dialog label={label} onClose={onClose} className="seen-card" dialogClassName="seen-dialog" style={style} dismissOnBackdrop>
      <div className="seen-head">
        <h3>{label}</h3>
        <button type="button" className="text-btn" onClick={onClose}>
          Close
        </button>
      </div>
      <ul className="seen-list">
        {people.map((p) => (
          <li key={p.uid}>
            <PersonFace uid={p.uid} name={p.name} size={36} />
            <span>{p.name}</span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
