"use client";
import { reactionEmoji, reactionLabel, type ReactionSummary as Summary } from "@stall10/shared";
import "./reactions.css";

/**
 * "👍🔥❤️ 12": the top reactions and everyone's total. With [onOpen] it is a
 * button (it opens the list of who reacted); without, plain text. Nothing
 * when no one reacted yet.
 */
export function ReactionSummary({ summary, onOpen }: { summary: Summary; onOpen?: () => void }) {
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
  if (!onOpen) {
    return (
      <span className="reaction-summary" role="img" aria-label={name}>
        {faces}
      </span>
    );
  }
  return (
    <button type="button" className="reaction-summary reaction-summary-button" aria-label={`${name}. See who reacted`} onClick={onOpen}>
      {faces}
    </button>
  );
}
