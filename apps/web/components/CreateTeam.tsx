"use client";
import { competitionLevels, type CreateTeamRequest, divisions, type JoinByCodeResponse } from "@stall10/shared";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import { callApi } from "@/lib/client";
import { postWithId } from "@/lib/createOnce";
import { useClientId } from "@/lib/useClientId";
import { useAuth } from "./AuthProvider";
import { ClubAgeNote } from "./ClubAge";
import "./member.css";

const kindCopy = {
  team: { title: "Create a team", name: "Team name", hint: "A club, college or league team with a roster, schedule and playbook." },
  community: { title: "Start a pickup community", name: "Community name", hint: "A pickup game or league anyone can find and join." },
  organization: { title: "Start a school or club community", name: "Community name", hint: "A school or club with teams of its own." },
} as const;
type Kind = keyof typeof kindCopy;
/** The chooser's names for each kind. */
const kindLabels: Record<Kind, string> = { team: "Team", community: "Pickup community", organization: "School or club" };
const divisionLabels: Record<string, string> = { mixed: "Mixed", open: "Open", women: "Women", masters: "Masters" };
const levelLabels: Record<string, string> = { club: "Club", college: "College", youth: "Youth", league: "League", pickup: "Pickup" };

/** `POST /v1/teams`: a new team, group or community, owned by the signed-in member. */
export function CreateTeam() {
  const { user } = useAuth();
  const router = useRouter();
  const raw = useSearchParams().get("kind");
  const kind: Kind = raw === "community" || raw === "organization" ? raw : "team";
  const copy = kindCopy[kind];
  const [name, setName] = useState("");
  const [division, setDivision] = useState<string>("mixed");
  const [level, setLevel] = useState<string>("club");
  const [city, setCity] = useState("");
  const [description, setDescription] = useState("");
  const [approval, setApproval] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The team's id: made once, sent on every try. The API answers a replay by the same person with the same id
  // (201), so a 409 here is a real name clash and is never treated as done. `submitting` is the synchronous guard
  // behind `busy`, which stays on once the team is made because the page changes next.
  const newTeamId = useClientId();
  const submitting = useRef(false);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!user || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    const body: CreateTeamRequest = {
      name: name.trim(),
      // Communities and schools/clubs have no division or level (hasDivision).
      ...(kind === "team" && { division: division as CreateTeamRequest["division"], level: level as CreateTeamRequest["level"] }),
      city: city.trim(),
      kind,
      ...(kind !== "team" && { description: description.trim(), requiresApproval: approval }),
    };
    try {
      const res = await postWithId(user, "/v1/teams", body, newTeamId.current, { conflictIsSuccess: false });
      router.push(`/teams/${encodeURIComponent(res.id)}`);
    } catch (err) {
      setError((err as Error).message);
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <>
    {/* What they're starting: the same three ?kind= pages the Teams tab links to. */}
    <nav aria-label="What are you starting?">
      <ul className="create-kinds">
        {(Object.keys(kindCopy) as Kind[]).map((k) => (
          <li key={k}>
            <Link
              className="create-kind"
              href={k === "team" ? "/teams/new" : `/teams/new?kind=${k}`}
              replace
              aria-current={k === kind ? "page" : undefined}
            >
              <b>{kindLabels[k]}</b>
              <small>{kindCopy[k].hint}</small>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
    <form className="card settings-form" onSubmit={(e) => void create(e)}>
      <h2 className="card-title">{copy.title}</h2>
      <p className="muted small">{copy.hint}</p>
      <label>
        {copy.name}
        <input value={name} required maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} />
      </label>
      {kind === "team" && (
      <div className="form-row">
        <label>
          Division
          <select value={division} onChange={(e) => setDivision(e.target.value)}>
            {divisions.map((d) => (
              <option key={d} value={d}>
                {divisionLabels[d]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Level
          <select value={level} onChange={(e) => setLevel(e.target.value)}>
            {competitionLevels.map((l) => (
              <option key={l} value={l}>
                {levelLabels[l]}
              </option>
            ))}
          </select>
        </label>
      </div>
      )}
      {kind === "team" && <p className="muted small">Division and level can&apos;t be changed later.</p>}
      {kind === "team" && level === "club" && <ClubAgeNote />}
      <label>
        City <small className="muted">(optional)</small>
        <input value={city} maxLength={80} onChange={(e) => setCity(e.target.value)} />
      </label>
      {kind !== "team" && (
        <>
          <label>
            Description <small className="muted">(optional)</small>
            <textarea value={description} rows={3} maxLength={1000} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label className="switch-row">
            <input type="checkbox" checked={approval} onChange={(e) => setApproval(e.target.checked)} /> Approve who joins (private)
          </label>
        </>
      )}
      <div className="form-actions">
        {error && (
          <span className="form-error" role="alert">
            {error}
          </span>
        )}
        <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
          {busy ? "Creating…" : "Create"}
        </button>
      </div>
    </form>
    </>
  );
}

/**
 * Join with an invite code or link (`POST /v1/teams/join`), then open the
 * team, or hand its id to [onJoined]. [onCancel] adds a Cancel button.
 */
export function JoinWithCode({
  initial = "",
  auto = false,
  note,
  onJoined,
  onCancel,
}: {
  initial?: string;
  auto?: boolean;
  /** Shown under the title, e.g. the club age rule for a club team's link. */
  note?: string;
  onJoined?: (teamId: string) => void;
  onCancel?: () => void;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const [code, setCode] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function join(e?: FormEvent) {
    e?.preventDefault();
    if (!user || !code.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await callApi<JoinByCodeResponse>(user, "/v1/teams/join", { method: "POST", body: { code: code.trim() } });
      if (onJoined) onJoined(res.teamId);
      else router.push(`/teams/${encodeURIComponent(res.teamId)}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form className="card settings-form" onSubmit={(e) => void join(e)}>
      <h2 className="card-title">{auto ? "Join on the web" : "Join with a code"}</h2>
      {note && <p className="muted small">{note}</p>}
      {!auto && (
        <label>
          Invite code
          <input value={code} maxLength={64} autoComplete="off" onChange={(e) => setCode(e.target.value)} />
        </label>
      )}
      <div className="form-actions">
        {error && (
          <span className="form-error" role="alert">
            {error}
          </span>
        )}
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={busy || !code.trim()}>
          {busy ? "Joining…" : "Join"}
        </button>
      </div>
    </form>
  );
}
