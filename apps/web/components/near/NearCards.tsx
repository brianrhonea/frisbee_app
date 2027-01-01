"use client";
// The cards of "Near you" and their Join / Ask to join / Follow buttons (the site's existing calls).
import type { NearbyAthlete, NearbyListing } from "@stall10/shared";
import Link from "next/link";
import { listingDetails } from "@/lib/site";
import { joinPathOf } from "../TeamFinder";
import { Avatar, TeamLogo } from "../ui/Avatar";
import { buttonClass } from "../ui/buttonClass";
import { CoverStrip } from "../ui/CoverStrip";
import { pinIcon } from "./icons";

/** Where a card's button is: on its way, done (until the next load) or refused. */
export interface ActionState {
  busy?: boolean;
  done?: "Joined" | "Requested" | "Following";
  error?: string;
}

export interface Actions {
  state: Record<string, ActionState>;
  join: (id: string, name: string, path: string, done: "Joined" | "Requested") => void;
  follow: (type: "team" | "user", id: string, name: string) => void;
}

function ActionButton({ label, name, quiet = false, state, onClick }: { label: string; name: string; quiet?: boolean; state: ActionState; onClick: () => void }) {
  const text = state.done ?? label;
  const off = !!state.done || !!state.busy;
  return (
    <div className="near-action">
      <button
        type="button"
        className={buttonClass({ variant: quiet || state.done ? "secondary" : "primary", className: "near-button" })}
        aria-label={`${text}: ${name}`}
        aria-disabled={off || undefined}
        aria-busy={state.busy || undefined}
        onClick={() => {
          if (!off) onClick();
        }}
      >
        {text}
      </button>
      {state.error && (
        <p className="form-error small" role="alert">
          {state.error}
        </p>
      )}
    </div>
  );
}

function PlaceLine({ place, miles }: { place: string; miles: number | null }) {
  return (
    <span className="near-place">
      {pinIcon()}
      <span>{miles === null ? place : `${place} · ${miles} mi`}</span>
    </span>
  );
}

export function ListingCard({ item, actions }: { item: NearbyListing; actions: Actions }) {
  const { listing: t } = item;
  const kind = t.kind ?? "team";
  const name = t.name || (kind === "team" ? "Team" : "Community");
  // Already asked before this load: "Requested", until something is done here.
  const state: ActionState = actions.state[t.id] ?? (item.requested ? { done: "Requested" } : {});
  // A team is followed; a community or school is joined, or asked when it approves who joins.
  const join = kind === "team" ? null : joinPathOf(t);
  return (
    <div className="near-card near-card-listing">
      <CoverStrip cover={{ coverPreset: t.coverPreset, docId: t.id }} />
      <div className="near-card-body">
        <span className={`near-card-mark near-card-mark-${kind}`} aria-hidden="true">
          <TeamLogo name={name} kind={kind} size={44} />
        </span>
        <Link className="near-card-link" href={`/teams/${encodeURIComponent(t.id)}`}>
          {name}
        </Link>
        <span className="near-card-sub">{listingDetails(t)}</span>
        <PlaceLine place={item.place} miles={item.miles} />
        {join ? (
          <ActionButton label={join.label} name={name} quiet={join.path === "join-requests"} state={state} onClick={() => actions.join(t.id, name, join.path, join.done as "Joined" | "Requested")} />
        ) : (
          <ActionButton label="Follow" name={name} state={state} onClick={() => actions.follow("team", t.id, name)} />
        )}
      </div>
    </div>
  );
}

export function AthleteCard({ athlete, actions }: { athlete: NearbyAthlete; actions: Actions }) {
  const name = athlete.name || "Player";
  return (
    <div className="near-card near-card-athlete">
      <div className="near-card-body">
        <Avatar name={name} url={athlete.photoUrl} size={64} />
        <Link className="near-card-link" href={`/players/${encodeURIComponent(athlete.uid)}`}>
          {name}
        </Link>
        <PlaceLine place={athlete.place} miles={null} />
        <ActionButton label="Follow" name={name} state={actions.state[athlete.uid] ?? {}} onClick={() => actions.follow("user", athlete.uid, name)} />
      </div>
    </div>
  );
}
