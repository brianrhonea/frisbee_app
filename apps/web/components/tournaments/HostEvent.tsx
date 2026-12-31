"use client";
// Host an event (HostEventScreen): what to host — tournament, league or hat
// tournament, as three cards — then who hosts it (one "Host as" row that
// opens a picker over the teams, groups and schools or clubs the viewer has
// Manage events on), then Continue to the form.
import { type HostedType, hostedTypeLabels } from "@stall10/shared";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { Dialog } from "@/components/Dialog";
import type { TeamDoc } from "@/components/team/TeamContext";
import { StatusPill } from "@/components/ui/StatusPill";
import { divisionLabels, levelLabels } from "@/lib/site";
import { useMyTeams } from "../useMyTeams";
import { canOn } from "./useTournament";
import "./tournaments.css";
import "./host_event.css";
import { ErrorNote } from "@/components/StatusViews";

/** The kinds of event, in the app's order, with what each is (typeBlurb). */
export const hostTypes: Array<{ type: HostedType; blurb: string; icon: string }> = [
  { type: "tournament", blurb: "One or two days. Teams apply, you seed pools and brackets.", icon: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" },
  { type: "league", blurb: "A weekly season with standings and optional playoffs.", icon: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" },
  { type: "hat", blurb: "Players sign up alone and you draft balanced teams.", icon: "M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" },
];

/** The localStorage key that remembers the last host picked. */
export const hostAsKey = "stall10.hostAs";

/** One place that can host: a team, a school or club, a community, or an official organizer. */
export interface HostOption {
  id: string;
  name: string;
  kind: "team" | "community" | "organization";
  official: boolean;
  /** The second line: "Club team · Open", "School or club", "Pickup community", "Official event". */
  subtitle: string;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "?";

/** The line under a host's name (the app mirrors it). */
export function hostSubtitle(t: { kind?: string; official?: boolean; level?: string; division?: string }): string {
  if (t.official) return "Official event";
  if (t.kind === "organization") return "School or club";
  if (t.kind === "community") return "Pickup community";
  const level = t.level ? levelLabels[t.level] : undefined;
  const division = t.division ? (divisionLabels[t.division] ?? t.division) : undefined;
  return [level ? `${level} team` : "Team", division].filter(Boolean).join(" · ");
}

const groups = [
  { key: "team", title: "Teams" },
  { key: "organization", title: "Schools and clubs" },
  { key: "community", title: "Communities" },
] as const;

/** The default host: the first official one, else the first team (the list is sorted by name), else the first. */
export function defaultHost(hosts: HostOption[]): HostOption | undefined {
  return hosts.find((h) => h.official) ?? hosts.find((h) => h.kind === "team") ?? hosts[0];
}

function readRemembered(): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(hostAsKey);
  } catch {
    return null;
  }
}

/** Who can host: the teams, groups and schools or clubs the viewer has Manage events on (HostEventScreen). */
export function HostEvent({ initialType }: { initialType?: string } = {}) {
  const { user } = useAuth();
  const mine = useMyTeams<TeamDoc & { official?: boolean; level?: string; division?: string }>(user?.uid);
  if (mine.error) return <ErrorNote>{mine.error}</ErrorNote>;
  if (!mine.data) return <p className="muted" aria-busy="true">Loading…</p>;
  const hosts: HostOption[] = mine.data
    .filter((t) => canOn(t, user?.uid, "manageEvents"))
    .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""))
    .map((t) => ({ id: t.id, name: t.name || "Team", kind: t.kind ?? "team", official: !!t.official, subtitle: hostSubtitle(t) }));
  return <HostPicker hosts={hosts} initialType={initialType} />;
}

/** The page itself, given the hosts (also shown, with synthetic hosts, on /dev/host-event). */
export function HostPicker({ hosts, initialType }: { hosts: HostOption[]; initialType?: string }) {
  const [type, setType] = useState<HostedType>(hostTypes.some((x) => x.type === initialType) ? (initialType as HostedType) : "league");
  const [chosen, setChosen] = useState<string | null>(readRemembered);
  const [picking, setPicking] = useState(false);
  if (hosts.length === 0) {
    return (
      <div className="stack host-event">
        <TypeCards type={type} onChange={setType} />
        <div className="card">
          <h2 className="card-title">Host as</h2>
          <p className="muted">
            Events are run by a team, group or school or club, so they have organizers, a page and followers. Ask to manage
            events on one you&apos;re in, or start one.
          </p>
          <div className="home-actions">
            <Link className="btn btn-primary btn-small" href="/teams/new">
              Start a team or group
            </Link>
          </div>
        </div>
      </div>
    );
  }
  const host = hosts.find((h) => h.id === chosen) ?? defaultHost(hosts)!;
  const pick = (id: string) => {
    setChosen(id);
    setPicking(false);
    try {
      window.localStorage.setItem(hostAsKey, id);
    } catch {
      /* storage may be blocked: the choice still holds for this visit */
    }
  };
  return (
    <div className="stack host-event">
      <TypeCards type={type} onChange={setType} />
      <section className="host-as-section" aria-labelledby="host-as-title">
        <h2 className="host-event-title" id="host-as-title">
          Host as
        </h2>
        <button type="button" className="host-as" aria-haspopup="dialog" onClick={() => setPicking(true)}>
          <HostMark host={host} />
          <span className="host-row-text">
            <b>{host.name}</b>
            <small>{host.subtitle}</small>
          </span>
          <span className="host-as-change">Change</span>
        </button>
        <p className="muted small">You can host as any team, school, club or community where you manage events.</p>
      </section>
      <div className="host-continue">
        <Link className="btn btn-primary" href={`/tournaments/new?host=${encodeURIComponent(host.id)}&type=${type}`}>
          Continue
        </Link>
      </div>
      {picking ? (
        <Dialog label="Host as" onClose={() => setPicking(false)} className="host-sheet" dismissOnBackdrop>
          <HostSheet hosts={hosts} selected={host.id} onPick={pick} onClose={() => setPicking(false)} />
        </Dialog>
      ) : null}
    </div>
  );
}

function HostMark({ host }: { host: HostOption }) {
  return (
    <span className={`host-mark host-mark-${host.official ? "official" : host.kind}`} aria-hidden>
      {initials(host.name)}
    </span>
  );
}

/** The three kinds of event as one radio group of equal cards. */
function TypeCards({ type, onChange }: { type: HostedType; onChange: (t: HostedType) => void }) {
  return (
    <fieldset className="host-types-set">
      <legend className="host-event-title">What are you hosting?</legend>
      <div className="host-types">
        {hostTypes.map((x) => (
          <label key={x.type} className={`host-type${type === x.type ? " on" : ""}`}>
            <input className="sr-only" type="radio" name="host-type" value={x.type} checked={type === x.type} onChange={() => onChange(x.type)} />
            <span className="host-type-icon" aria-hidden>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d={x.icon} />
              </svg>
            </span>
            <span className="host-type-text">
              <b>{hostedTypeLabels[x.type]}</b>
              <small>{x.blurb}</small>
            </span>
            <span className="host-radio" aria-hidden />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The sheet's content: the hosts as a radio list, official ones first. Arrow keys move the choice; a click or Space or Enter picks it and closes. */
function HostSheet({ hosts, selected, onPick, onClose }: { hosts: HostOption[]; selected: string; onPick: (id: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const arrowed = useRef(false);
  const [current, setCurrent] = useState(selected);
  useEffect(() => {
    box.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
  }, []);
  const official = hosts.filter((h) => h.official);
  const row = (h: HostOption) => (
    <label key={h.id} className={`host-pick${current === h.id ? " on" : ""}`}>
      <input
        className="sr-only"
        type="radio"
        name="host-as"
        value={h.id}
        checked={current === h.id}
        onChange={() => setCurrent(h.id)}
        onKeyDown={(e) => {
          arrowed.current = e.key.startsWith("Arrow");
          if (e.key === "Enter") {
            e.preventDefault();
            onPick(h.id);
          }
        }}
        onClick={() => {
          // An arrow key moves a radio and clicks it: that is a move, not the pick.
          if (arrowed.current) {
            arrowed.current = false;
            return;
          }
          onPick(h.id);
        }}
      />
      <HostMark host={h} />
      <span className="host-row-text">
        <b>{h.name}</b>
        <small>{h.subtitle}</small>
      </span>
      <span className="host-radio" aria-hidden />
    </label>
  );
  return (
    <div className="host-sheet-body" ref={box}>
      <div className="host-sheet-head">
        <h2 className="host-event-title">Host as</h2>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div role="radiogroup" aria-label="Host as" className="host-sheet-list">
        {official.length > 0 ? (
          <div className="host-staff" role="group" aria-label="Hylite staff">
            <div className="host-staff-head">
              <span>
                <b>HYLITE STAFF</b>
                <small>Official event · verified badge</small>
              </span>
              <StatusPill tone="accent" icon="check">
                Verified
              </StatusPill>
            </div>
            {official.map(row)}
          </div>
        ) : null}
        {groups.map((g) => {
          const list = hosts.filter((h) => !h.official && h.kind === g.key);
          if (list.length === 0) return null;
          return (
            <div key={g.key} className="host-group" role="group" aria-label={g.title}>
              <h3 className="host-group-title">{g.title}</h3>
              {list.map(row)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
