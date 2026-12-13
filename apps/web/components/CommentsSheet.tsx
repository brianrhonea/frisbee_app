"use client";
import { useEffect, useState } from "react";
import { useOnline } from "@/lib/online";
import { Comments } from "./Comments";
import { TeamPostComments } from "./team/TeamPostComments";
import { Dialog } from "./Dialog";
import "./comments_sheet.css";

/**
 * How far the on-screen keyboard covers the bottom of the window, in px (0 with none, or where the
 * window shrinks for it). Phones keep the layout viewport and slide the visual one over it.
 */
function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    // Pinch-zoom shrinks the visual viewport too, and is not a keyboard: leave the sheet where it is.
    const update = () => setInset(vv.scale > 1 ? 0 : Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}

/**
 * A post's comments over the page (the Home feed): a bottom sheet on a phone (under 600 px), a centred
 * dialog on a wider screen (comments_sheet.css). A modal <dialog> named "Comments": focus stays inside,
 * Esc and a click on the backdrop close it, and focus goes back to what opened it. Inside is the
 * [Comments] thread, the same one the card shows inline elsewhere, with the writing box fixed at the
 * bottom (above the on-screen keyboard on a phone). A failed load offers "Try again".
 */
export function CommentsSheet({
  postId,
  postAuthorId,
  onClose,
  onCount,
  team,
}: {
  postId: string;
  postAuthorId?: string;
  onClose: () => void;
  /** The thread's exact number of comments, as it changes. */
  onCount?: (count: number) => void;
  /** A team post's thread (Home): its team, and whether the viewer may delete anyone's comment. No replies or edits there. */
  team?: { teamId: string; moderator: boolean };
}) {
  const [attempt, setAttempt] = useState(0);
  const keyboard = useKeyboardInset();
  const online = useOnline();
  return (
    <Dialog label="Comments" onClose={onClose} className="comments-sheet" dismissOnBackdrop>
      <div className="comments-sheet-card" data-kb={keyboard ? "up" : undefined} style={keyboard ? ({ "--kb": `${keyboard}px` } as React.CSSProperties) : undefined}>
        <header className="comments-sheet-head">
          <h2>Comments</h2>
          <button type="button" className="icon-btn" aria-label="Close comments" onClick={onClose}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>
        {!online && (
          <p className="comments-offline" role="status">
            You&apos;re offline. Comments may be out of date, and new ones send when you&apos;re back online.
          </p>
        )}
        {team ? (
          <TeamPostComments key={attempt} teamId={team.teamId} postId={postId} moderator={team.moderator} layout="sheet" onRetry={() => setAttempt((a) => a + 1)} />
        ) : (
          <Comments key={attempt} postId={postId} postAuthorId={postAuthorId} layout="sheet" onCount={onCount} onRetry={() => setAttempt((a) => a + 1)} />
        )}
      </div>
    </Dialog>
  );
}
