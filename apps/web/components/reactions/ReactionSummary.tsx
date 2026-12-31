"use client";
import { reactionEmoji, reactionLabel, type ReactionSummary as Summary } from "@stall10/shared";
import { useState } from "react";
import { ReactorsDialog } from "./ReactorsDialog";
import "./reactions.css";

/** What the counts line says: "You", "You and 3 others", or the total. */
export function reactionCountText(total: number, mine: boolean): string {
  if (!mine) return String(total);
  const others = total - 1;
  return others <= 0 ? "You" : `You and ${others} ${others === 1 ? "other" : "others"}`;
}

/**
 * The emoji stack and the count: "👍🔥❤️ You and 11 others" (the left of a
 * post's counts line) or, as the `pill` of a comment, its top emoji and the
 * total. With [listPath] (the item's API path, "/v1/posts/abc") it is a
 * button that opens the list of who reacted (members only); without, plain
 * text. Nothing when no one reacted yet.
 */
export function ReactionSummary({
  summary,
  listPath,
  mine = false,
  variant = "line",
}: {
  summary: Summary;
  listPath?: string;
  /** The reader has reacted: the count reads "You and N others". */
  mine?: boolean;
  variant?: "line" | "pill";
}) {
  const [open, setOpen] = useState(false);
  if (summary.total <= 0) return null;
  const pill = variant === "pill";
  const parts = summary.top.map((t) => `${reactionLabel[t]} ${summary.counts[t] ?? 0}`).join(", ");
  const shownTop = pill ? summary.top.slice(0, 1) : summary.top;
  const faces = (
    <>
      <span className="reaction-faces" aria-hidden="true">
        {shownTop.map((t) => (
          <span key={t}>{reactionEmoji[t]}</span>
        ))}
      </span>
      <span aria-hidden="true">{pill ? summary.total : reactionCountText(summary.total, mine)}</span>
    </>
  );
  // The accessible name starts with the visible text (WCAG 2.5.3): "You and 3 others, 12 reactions (…)", or "12 reactions (…)".
  const counted = `${summary.total} ${summary.total === 1 ? "reaction" : "reactions"} (${parts})`;
  const name = mine && !pill ? `${reactionCountText(summary.total, true)}, ${counted}` : `${counted}${mine ? ", including yours" : ""}`;
  const cls = `reaction-summary${pill ? " reaction-pill" : ""}`;
  if (!listPath) {
    return (
      <span className={cls} role="img" aria-label={name}>
        {faces}
      </span>
    );
  }
  return (
    <>
      <button type="button" className={`${cls} reaction-summary-button`} aria-haspopup="dialog" aria-label={`${name}. See who reacted`} onClick={() => setOpen(true)}>
        {faces}
      </button>
      {open && <ReactorsDialog path={listPath} summary={summary} onClose={() => setOpen(false)} />}
    </>
  );
}
