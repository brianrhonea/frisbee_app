"use client";
import type { CoverPresetId, EditTeamRequest } from "@stall10/shared";
import { type ReactNode, useMemo, useState } from "react";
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
 * `PATCH /v1/teams/:id` is the whole details form (name, city, a team's level), so the save sends the
 * current ones from the live team doc beside `coverPreset`; the server checks the permission.
 */
export function TeamCoverHeader({ coverPreset, ...rest }: Omit<CoverHeaderProps, "cover" | "menu"> & { coverPreset?: string | null; children?: ReactNode }) {
  const { teamId, kind, viewer } = useTeamHub();
  const { user } = useAuth();
  // The cover just chosen here (null: removed); until then the live doc's, else the public listing's.
  const [chosen, setChosen] = useState<{ id: string | null } | null>(null);
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const member = viewer.state === "member" ? viewer : null;
  const canEdit = !!member && !!user && member.can("manageTeam");
  const live = member ? member.team.coverPreset : undefined;
  const current = chosen ? chosen.id : (live ?? coverPreset ?? null);

  async function save(id: string | null) {
    if (!member || !user || busy) return;
    const before = chosen;
    setChosen({ id });
    setBusy(true);
    setNote(undefined);
    const t = member.team;
    // A team's level is required (and can't change); a group has none.
    const body: EditTeamRequest = { name: t.name ?? "", city: t.city ?? "", ...(kind === "team" && { level: (t.level ?? "club") as NonNullable<EditTeamRequest["level"]> }), coverPreset: id as CoverPresetId | null };
    try {
      await callApi(user, `/v1/teams/${encodeURIComponent(teamId)}`, { method: "PATCH", body });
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
