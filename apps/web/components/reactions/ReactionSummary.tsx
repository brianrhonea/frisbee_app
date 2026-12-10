"use client";
import { reactionEmoji, reactionLabel, type ReactionSummary as Summary } from "@stall10/shared";
import { useState } from "react";
import { ReactorsDialog } from "./ReactorsDialog";
import "./reactions.css";

/**
 * "👍🔥❤️ 12": the top reactions and everyone's total. With [listPath] (the
 * item's API path, "/v1/posts/abc") it is a button that opens the list of who
 * reacted (members only); without, plain text. Nothing when no one reacted yet.
 */
export function ReactionSummary({ summary, listPath }: { summary: Summary; listPath?: string }) {
  const [open, setOpen] = useState(false);
  if (summary.total <= 0) return null;
  const parts = summary.top.map((t) => `${reactionLabel[t]} ${summary.counts[t] ?? 0}`).join(", ");
  const faces = (
    <>
      <span className="reaction-faces" aria-hidden="true">
        {summary.top.map((t) => (
          <span key={t}>{reactionEmoji[t]}</span>
        ))}
      </span>
      <span aria-hidden="true">{summary.total}</span>
    </>
  );
  const name = `${summary.total} ${summary.total === 1 ? "reaction" : "reactions"} (${parts})`;
  if (!listPath) {
    return (
      <span className="reaction-summary" role="img" aria-label={name}>
        {faces}
      </span>
    );
  }
  return (
    <>
      <button type="button" className="reaction-summary reaction-summary-button" aria-haspopup="dialog" aria-label={`${name}. See who reacted`} onClick={() => setOpen(true)}>
        {faces}
      </button>
      {open && <ReactorsDialog path={listPath} summary={summary} onClose={() => setOpen(false)} />}
    </>
  );
}
