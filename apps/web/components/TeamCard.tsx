"use client";
import Link from "next/link";
import { useId, useState } from "react";
import type { CoverSource } from "@/lib/covers";
import { divisionLabels, listingDetails } from "@/lib/site";
import { TeamLogo } from "./ui/Avatar";
import { CoverStrip } from "./ui/CoverStrip";
import { StatusPill } from "./ui/StatusPill";
import "./team_card.css";

const svg = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
const pin = (
  <svg {...svg}>
    <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
    <circle cx="12" cy="10" r="2.5" />
  </svg>
);
const people = (
  <svg {...svg}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5c2.2.8 3.5 2.8 3.5 5.5" />
  </svg>
);

export interface TeamCardProps {
  id: string;
  name: string;
  kind?: "team" | "community" | "organization";
  division?: string;
  level?: string;
  city?: string;
  /** How many are on it; 0 shows no count. */
  members: number;
  /** "Owner", "Captain", "Member". */
  role: string;
  /** The member helps run it: the role stands out. */
  runs: boolean;
  /** The community a team is part of. */
  partOf?: string;
  cover: CoverSource;
  /** A community's linked teams, folded behind an "N teams" button. */
  teams?: { id: string; name: string; division?: string; mine: boolean }[];
}

/**
 * One of the member's teams or communities on the Teams page (the app's TeamCard): its cover, its initials over
 * the cover's edge, the member's role, the whole name, then what and where it is and how many are on it.
 *
 * The top of the card is one link, named by the team. A community's teams sit inside the card, folded behind an
 * "N teams" button. Nothing is written on the artwork.
 */
export function TeamCard({ id, name, kind = "team", division, level, city, members, role, runs, partOf, cover, teams = [] }: TeamCardProps) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  return (
    <div className="cover-card team-card">
      <div className="team-card-head">
        <CoverStrip cover={cover} />
        <div className="team-card-body">
          <div className="team-card-top">
            <span className={`team-card-mark team-card-mark-${kind}`} aria-hidden="true">
              <TeamLogo name={name} kind={kind} size={56} />
            </span>
            <StatusPill tone={runs ? "accent" : "neutral"}>{role}</StatusPill>
          </div>
          <Link className="cover-card-link team-card-name" href={`/teams/${encodeURIComponent(id)}`}>
            {name}
          </Link>
          <div className="team-card-facts">
            <span>{listingDetails({ kind, division, level })}</span>
            {city ? (
              <span className="team-card-fact">
                {pin}
                {city}
              </span>
            ) : null}
            {members > 0 ? (
              <span className="team-card-fact">
                {people}
                {`${members} ${members === 1 ? "member" : "members"}`}
              </span>
            ) : null}
            {partOf ? <span>Part of {partOf}</span> : null}
          </div>
        </div>
      </div>
      {teams.length > 0 && (
        <>
          <button type="button" className="team-card-toggle" aria-expanded={open} aria-controls={listId} aria-label={`${teams.length} ${teams.length === 1 ? "team" : "teams"} in ${name}`} onClick={() => setOpen(!open)}>
            {`${teams.length} ${teams.length === 1 ? "team" : "teams"}`}
            <svg {...svg} width={20} height={20}>
              <path d={open ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
            </svg>
          </button>
          <ul className="team-card-teams" id={listId} hidden={!open}>
            {teams.map((t) => (
              <li key={t.id}>
                <Link href={`/teams/${encodeURIComponent(t.id)}`}>
                  <span aria-hidden="true">
                    <TeamLogo name={t.name} size={32} />
                  </span>
                  <span className="team-card-team">
                    <span className="team-card-team-name">
                      <b>{t.name}</b>
                      <small>{divisionLabels[t.division ?? ""]}</small>
                    </span>
                    {t.mine ? (
                      <small className="team-card-mine">
                        <svg {...svg} strokeWidth={3}>
                          <path d="M5 12l5 5L20 7" />
                        </svg>
                        You&apos;re on it
                      </small>
                    ) : null}
                  </span>
                  <svg {...svg} width={20} height={20}>
                    <path d="M9 6l6 6-6 6" />
                  </svg>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
