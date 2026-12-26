"use client";
import type { PlayDoc } from "@stall10/shared";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLiveDoc } from "@/lib/live";
import { cleanPlay } from "@/lib/playDoc";
import { useTeamHub } from "../TeamContext";
import { MembersOnlySection } from "../TeamNav";
import { PlayEditor } from "./PlayEditor";
import { ErrorNote } from "@/components/StatusViews";

/**
 * One play (/teams/:id/plays/:playId), or "new" (a blank field; ?board=1
 * opens it with the pen). Every member can open it and draw, place pieces,
 * add steps and play it back; only admins who manage the team can save.
 * A play saved before as a whiteboard opens here like any other.
 */
export function PlayPage({ playId }: { playId: string }) {
  const { teamId, kind, viewer } = useTeamHub();
  const isNew = playId === "new";
  const board = useSearchParams().get("board") === "1";
  const member = viewer.state === "member";
  const live = useLiveDoc<PlayDoc>(member && !isNew ? `teams/${teamId}/plays/${playId}` : null);
  // A play with a bad drawing or step still opens, minus the bad entries.
  const play = { ...live, data: live.data ? cleanPlay<{ id: string }>(live.data) : live.data };
  const canSave = member && viewer.can("manageTeam");
  const back = (
    <Link href={`/teams/${encodeURIComponent(teamId)}/playbook`} className="text-btn">
      ← Playbook
    </Link>
  );

  if (kind !== "team") return <p className="empty">Communities don&apos;t have a playbook.</p>;
  if (!member) return <MembersOnlySection what="playbook" />;
  if (isNew) {
    return (
      <div className="stack">
        {back}
        <PlayEditor key={board ? "board" : "new"} teamId={teamId} id={null} canSave={canSave} board={board || !canSave} />
      </div>
    );
  }
  if (play.error) return <ErrorNote>{play.error}</ErrorNote>;
  if (play.data === undefined) return <p className="muted" aria-busy="true">Loading…</p>;
  if (play.data === null) return <p className="empty">{live.data ? "That play can't be shown." : "That play was deleted."} {back}</p>;
  return (
    <div className="stack">
      {back}
      {/* Keyed by id: later snapshots (our own saves) don't reset the drawing. */}
      <PlayEditor key={play.data.id} teamId={teamId} id={play.data.id} initial={play.data} canSave={canSave} />
    </div>
  );
}
