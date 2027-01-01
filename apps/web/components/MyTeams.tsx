"use client";
import { JoinWithCode } from "./CreateTeam";
import Link from "next/link";
import { useState } from "react";
import { type Doc } from "@/lib/live";
import { useAuth } from "./AuthProvider";
import { roleLabel } from "./ProfileDashboard";
import { TeamCard } from "./TeamCard";
import { useMyTeams } from "./useMyTeams";
import "./member.css";
import { ErrorNote } from "@/components/StatusViews";

interface MyTeam {
  name?: string;
  kind?: "team" | "community" | "organization";
  division?: string;
  level?: string;
  city?: string;
  members?: Record<string, string>;
  orgId?: string;
  orgName?: string;
  orgLinked?: boolean;
  /** The chosen cover design (the team doc is complete, so none chosen means the default design). */
  coverPreset?: string | null;
  linkedTeams?: Record<string, { name?: string; division?: string }>;
}

/** Roles that help run a team: their pill stands out (the app's TeamRole.canEdit). */
const runsTeam = new Set(["owner", "coach", "captain"]);

const byName = (a: { name?: string }, b: { name?: string }) => (a.name ?? "").localeCompare(b.name ?? "");

/**
 * The signed-in member's teams, as the app's Teams tab: their teams, then
 * each community with its teams under it. A team one of their communities
 * lists sits only under the community.
 */
export function MyTeams() {
  const { user } = useAuth();
  const live = useMyTeams<MyTeam>(user?.uid);

  if (user === undefined) return null;
  if (!user) {
    return (
      <div className="card">
        <p>
          Sign up free to create a team or join one, and see your teams&apos; schedules, chat and posts in one place.
          To look at a team without joining, find it below.
        </p>
        <div className="home-actions">
          <Link className="btn btn-primary btn-small" href="/sign-up?next=/teams">
            Sign up free
          </Link>
          <Link className="btn btn-small" href="/sign-in?next=/teams">
            Log in
          </Link>
        </div>
      </div>
    );
  }
  if (live.error) return <ErrorNote>Couldn&apos;t load your teams. Try again.</ErrorNote>;
  if (!live.data) return <p className="muted" aria-busy="true">Loading your teams…</p>;

  const all = live.data;
  const mine = new Set(all.map((t) => t.id));
  const communities = all.filter((t) => t.kind && t.kind !== "team").sort(byName);
  const viaCommunity = (t: Doc<MyTeam>) =>
    t.orgLinked === true && communities.some((c) => c.id === t.orgId && Object.entries(c.linkedTeams ?? {}).some(([id, l]) => id === t.id && l));
  const teams = all.filter((t) => (t.kind ?? "team") === "team" && !viaCommunity(t)).sort(byName);
  const card = (t: Doc<MyTeam>) => {
    const role = t.members?.[user.uid] ?? "player";
    return (
      <li key={t.id}>
        <TeamCard
          id={t.id}
          name={t.name ?? (t.kind && t.kind !== "team" ? "Community" : "Team")}
          kind={t.kind}
          division={t.division}
          level={t.level}
          city={t.city}
          members={Object.keys(t.members ?? {}).length}
          role={roleLabel(role, t.kind)}
          runs={runsTeam.has(role)}
          partOf={t.orgLinked ? t.orgName : undefined}
          cover={{ coverPreset: t.coverPreset, docId: t.id }}
          teams={Object.entries(t.linkedTeams ?? {})
            .filter(([, l]) => l)
            .map(([id, l]) => ({ id, name: l.name ?? "Team", division: l.division, mine: mine.has(id) }))
            .sort(byName)}
        />
      </li>
    );
  };

  if (all.length === 0) {
    return (
      <div className="stack">
        <div className="card">
          <p className="muted small">
            No teams yet. <Link href="/explore">Find a team or community</Link>, or start one below.
          </p>
        </div>
        <StartOrJoin />
      </div>
    );
  }
  return (
    <div className="stack">
      <StartOrJoin />
      {teams.length > 0 && (
        <section className="teams-section">
          <h2 className="card-title">Your teams</h2>
          <ul className="team-card-list">{teams.map(card)}</ul>
        </section>
      )}
      {communities.length > 0 && (
        <section className="teams-section">
          <h2 className="card-title">Communities</h2>
          <ul className="team-card-list">{communities.map(card)}</ul>
        </section>
      )}
    </div>
  );
}

/** Start a team, group or community, or join one with a code. */
function StartOrJoin() {
  const [joining, setJoining] = useState(false);
  return (
    <div className="stack">
      <div className="home-actions">
        <Link className="btn btn-primary btn-small" href="/teams/new">
          Create a team
        </Link>
      </div>
      <div className="home-actions teams-secondary">
        <Link className="btn btn-small btn-quiet" href="/teams/new?kind=community">
          Start a group
        </Link>
        <Link className="btn btn-small btn-quiet" href="/teams/new?kind=organization">
          Start a school or club
        </Link>
        <button type="button" className="btn btn-small btn-quiet" onClick={() => setJoining(!joining)} aria-expanded={joining}>
          Join with a code
        </button>
      </div>
      {joining && <JoinWithCode />}
    </div>
  );
}
