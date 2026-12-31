"use client";
import type { CoverPresetId, SetTeamCoverRequest } from "@stall10/shared";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { callApi, problem } from "@/lib/client";
import { useAuth } from "../AuthProvider";
import { CoverDesignPicker } from "../ui/CoverDesignPicker";
import { CoverHeader, type CoverHeaderProps } from "../ui/CoverHeader";
import { CoverMenu, type CoverMenuItem } from "../ui/CoverMenu";
import { useTeamHub } from "./TeamContext";

/**
 * A team, group or club's cover header: its effective cover (its chosen design, else the default design for
 * this team; teams hold no photo) for everyone, including signed-out visitors, and for members who may edit
 * the details (manageTeam, as Settings → Details) a "…" menu with "Choose a design" and "Remove cover".
 * The cover changes at once and goes back to what it was if the API refuses.
 *
 * The save is `PUT /v1/teams/:id/cover` with only `{ coverPreset }` (a design id, null to remove), so it
 * can't overwrite anyone's details edit; the server checks the permission.
 *
 * For a member the live team doc is authoritative: the cover just chosen here is shown only until that doc
 * reflects it, so a later change by another admin (or a removal) shows. The listing's `coverPreset`
 * (server-rendered, possibly stale) is only for people with no live doc.
 */
export function TeamCoverHeader({ coverPreset, ...rest }: Omit<CoverHeaderProps, "cover" | "menu"> & { coverPreset?: string | null; children?: ReactNode }) {
  const { teamId, viewer } = useTeamHub();
  const { user } = useAuth();
  // The cover just chosen here (null: removed), until the live doc reflects it.
  const [chosen, setChosen] = useState<{ id: string | null } | null>(null);
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const member = viewer.state === "member" ? viewer : null;
  const canEdit = !!member && !!user && member.can("manageTeam");
  // A member's live doc is authoritative (no coverPreset there means none); others get the listing's.
  const live = member ? (member.team.coverPreset ?? null) : (coverPreset ?? null);
  const reflected = !!chosen && !!member && live === chosen.id;
  const current = chosen && !reflected ? chosen.id : live;
  useEffect(() => {
    if (reflected) setChosen(null);
  }, [reflected]);

  async function save(id: string | null) {
    if (!member || !user || busy) return;
    const before = chosen;
    setChosen({ id });
    setBusy(true);
    setNote(undefined);
    const body: SetTeamCoverRequest = { coverPreset: id as CoverPresetId | null };
    try {
      await callApi(user, `/v1/teams/${encodeURIComponent(teamId)}/cover`, { method: "PUT", body });
    } catch (err) {
      setChosen(before);
      setNote(problem(err, "Couldn't save the cover. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const items = useMemo<CoverMenuItem[]>(
    () => [
      { id: "design", label: "Choose a design", onSelect: () => setPicking(true) },
      ...(current ? [{ id: "remove", label: "Remove cover", onSelect: () => void save(null) }] : []),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- save reads the current state when it runs
    [current, busy, member, user],
  );

  return (
    <>
      <CoverHeader
        {...rest}
        cover={{ coverPreset: current, docId: teamId }}
        menu={canEdit ? <CoverMenu items={items} label="Cover options" status={note} /> : undefined}
      />
      {picking && (
        <CoverDesignPicker
          current={current}
          onClose={() => setPicking(false)}
          onPick={(id) => {
            setPicking(false);
            void save(id);
          }}
        />
      )}
    </>
  );
}
