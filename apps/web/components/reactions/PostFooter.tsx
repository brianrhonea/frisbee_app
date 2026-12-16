"use client";
import type { ReactionSummary as Summary, ReactionType } from "@stall10/shared";
import { type ReactNode, useRef } from "react";
import { NavIcon } from "../NavIcons";
import { ReactionButton } from "./ReactionButton";
import { ReactionSummary } from "./ReactionSummary";
import "./reactions.css";
import { useIconOnly } from "./useIconOnly";

export { iconOnlyBelowPx, iconOnlyFromScale } from "./useIconOnly";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The footer of a post, the one shape for player posts and team posts (the
 * Facebook / LinkedIn pattern):
 *
 * 1. The counts line, only when there is something to count. Left: the emoji
 *    stack and "You and N others" (or the total), opening who reacted.
 *    Right: "4 comments · 2 reposts", each hidden at zero; comments opens
 *    the comments, as the Comment button does.
 * 2. A `--line` divider.
 * 3. Content-sized action buttons, spread across the row: Like (when [like] is given), Comment (when
 *    [onComment] is), then [actions] (Repost, Send). Words drop to icons
 *    when the card is narrow or the text large; every button keeps its name
 *    for screen readers. Targets are at least 48 px.
 */
export function PostFooter({
  summary,
  listPath,
  like,
  commentCount = 0,
  onComment,
  commentsOpen,
  commentsDialog = false,
  repostCount = 0,
  actions,
  notice,
}: {
  summary: Summary;
  /** The post's API path, for who reacted (members); without, the totals are plain text. */
  listPath?: string;
  /** The Like button's state (members); without it there is no Like. */
  like?: { value: ReactionType | null; ready: boolean; onChange: (next: ReactionType | null) => void };
  commentCount?: number;
  /** Opens the comments (members); without it there is no Comment button, and the count is text. It gets the button that was used, so focus can go back to it. */
  onComment?: (opener?: HTMLElement) => void;
  /** Whether the comments are open inline (aria-expanded); leave it out when they open in a dialog. */
  commentsOpen?: boolean;
  /** The comments open in a dialog (a sheet): both buttons say so (aria-haspopup="dialog"). */
  commentsDialog?: boolean;
  repostCount?: number;
  /** More buttons after Comment (Repost, Send); [iconOnly] says whether to leave the words out. */
  actions?: (iconOnly: boolean) => ReactNode;
  /** Under the row: errors, the sign-up prompt. */
  notice?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const iconOnly = useIconOnly(root);
  const counted = summary.total > 0 || commentCount > 0 || repostCount > 0;
  const commentsText = commentCount > 0 ? plural(commentCount, "comment", "comments") : null;
  const repostsText = repostCount > 0 ? plural(repostCount, "repost", "reposts") : null;
  if (!counted && !like && !onComment && !actions && !notice) return null;
  return (
    <div ref={root} className={`post-footer${iconOnly ? " icon-only" : ""}`}>
      {counted && (
        <div className="post-counts">
          <span className="post-counts-reactions">
            <ReactionSummary summary={summary} listPath={listPath} mine={like?.value != null} />
          </span>
          <span className="post-counts-more">
            {commentsText &&
              (onComment ? (
                <button type="button" className="post-count-link" aria-expanded={commentsOpen} aria-haspopup={commentsDialog ? "dialog" : undefined} onClick={(e) => onComment(e.currentTarget)}>
                  {commentsText}
                </button>
              ) : (
                <span>{commentsText}</span>
              ))}
            {commentsText && repostsText && <span aria-hidden="true"> · </span>}
            {repostsText && <span>{repostsText}</span>}
          </span>
        </div>
      )}
      <hr className="post-footer-rule" />
      <div className="post-footer-row">
        {like && <ReactionButton value={like.value} disabled={!like.ready} onChange={like.onChange} iconOnly={iconOnly} />}
        {onComment && (
          <button type="button" className="post-action" aria-label="Comment" aria-expanded={commentsOpen} aria-haspopup={commentsDialog ? "dialog" : undefined} onClick={(e) => onComment(e.currentTarget)}>
            <NavIcon name="comment" size={20} />
            {!iconOnly && <span className="post-action-label" aria-hidden="true">Comment</span>}
          </button>
        )}
        {actions?.(iconOnly)}
      </div>
      {notice}
    </div>
  );
}
