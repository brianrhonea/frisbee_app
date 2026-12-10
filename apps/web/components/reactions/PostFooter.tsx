"use client";
import type { ReactionSummary as Summary, ReactionType } from "@stall10/shared";
import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { NavIcon } from "../NavIcons";
import { ReactionButton } from "./ReactionButton";
import { ReactionSummary } from "./ReactionSummary";
import "./reactions.css";

/** Below this card width the action buttons drop their words. */
export const iconOnlyBelowPx = 320;
/** Below this card width the icon sits over its word, so four words fit across; at or above it they sit side by side. */
export const stackedBelowPx = 480;
/** From this text scale (the root font size over 16 px) the words drop too. */
export const iconOnlyFromScale = 1.5;

/**
 * Whether the footer in [ref] is too narrow for words: the card under 320 px,
 * or the text enlarged 1.5 times or more. Measured on mount, when the
 * element resizes and when the window does.
 */
export function useFooterLayout(ref: RefObject<HTMLElement | null>): { iconOnly: boolean; stacked: boolean } {
  const [layout, setLayout] = useState({ iconOnly: false, stacked: false });
  useLayoutEffect(() => {
    const footer = ref.current;
    if (!footer) return;
    // The card's width, padding included, is what the spec means (the footer is narrower by the card's padding).
    const el = footer.closest(".post") ?? footer;
    const measure = () => {
      const width = el.getBoundingClientRect().width;
      const scale = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
      const next = { iconOnly: (width > 0 && width < iconOnlyBelowPx) || scale >= iconOnlyFromScale, stacked: width > 0 && width < stackedBelowPx };
      setLayout((cur) => (cur.iconOnly === next.iconOnly && cur.stacked === next.stacked ? cur : next));
    };
    measure();
    window.addEventListener("resize", measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(el);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [ref]);
  return layout;
}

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
 * 3. Equal-width action buttons: Like (when [like] is given), Comment (when
 *    [onComment] is), then [actions] (Repost, Send). Words drop to icons
 *    when the card is narrow or the text large; every button keeps its name
 *    for screen readers. Targets are at least 44 px.
 */
export function PostFooter({
  summary,
  listPath,
  like,
  commentCount = 0,
  onComment,
  commentsOpen,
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
  /** Opens the comments (members); without it there is no Comment button, and the count is text. */
  onComment?: () => void;
  commentsOpen?: boolean;
  repostCount?: number;
  /** More buttons after Comment (Repost, Send); [iconOnly] says whether to leave the words out. */
  actions?: (iconOnly: boolean) => ReactNode;
  /** Under the row: errors, the sign-up prompt. */
  notice?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const { iconOnly, stacked } = useFooterLayout(root);
  const counted = summary.total > 0 || commentCount > 0 || repostCount > 0;
  const commentsText = commentCount > 0 ? plural(commentCount, "comment", "comments") : null;
  const repostsText = repostCount > 0 ? plural(repostCount, "repost", "reposts") : null;
  if (!counted && !like && !onComment && !actions && !notice) return null;
  return (
    <div ref={root} className={`post-footer${iconOnly ? " icon-only" : stacked ? " stacked" : ""}`}>
      {counted && (
        <div className="post-counts">
          <span className="post-counts-reactions">
            <ReactionSummary summary={summary} listPath={listPath} mine={like?.value != null} />
          </span>
          <span className="post-counts-more">
            {commentsText &&
              (onComment ? (
                <button type="button" className="post-count-link" aria-expanded={commentsOpen} onClick={onComment}>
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
          <button type="button" className="post-action" aria-label="Comment" aria-expanded={commentsOpen} onClick={onComment}>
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
