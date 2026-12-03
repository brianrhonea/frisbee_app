import Link from "next/link";
import { useId } from "react";
import type { StatusTone } from "@/components/ui/StatusPill";
import { ActionButton, type ActionSpec } from "./ActionButton";
import { DashStatusPill } from "./Pills";
import "./dashboard.css";

export interface TeamLink {
  label: string;
  href?: string;
  onClick?: () => void;
}

export interface RegistrationTeamStrip {
  variant: "registration";
  team: string;
  status: string;
  statusTone?: StatusTone;
  subtitle?: string;
  /** Captains chat, Roster, Withdraw. */
  links: TeamLink[];
}
export interface LiveTeamStrip {
  variant: "live";
  team: string;
  /** e.g. "vs Flyers · 10:30 AM · Field 3". Omit when no game is next. */
  next?: string;
  /** Report score: when disabled, `reason` is shown and announced. */
  reportScore?: ActionSpec;
  /** Captains chat, Our games. */
  links: TeamLink[];
}
export type TeamStripProps = RegistrationTeamStrip | LiveTeamStrip;

function LinkRow({ links }: { links: TeamLink[] }) {
  return (
    <div className="dash-team-links">
      {links.map((l) =>
        l.href ? (
          <Link key={l.label} href={l.href} className="dash-link dash-tap">
            {l.label}
          </Link>
        ) : (
          <button key={l.label} type="button" className="dash-link dash-tap dash-linkbtn" onClick={l.onClick}>
            {l.label}
          </button>
        ),
      )}
    </div>
  );
}

export function TeamStrip(props: TeamStripProps) {
  const reasonId = useId();
  if (props.variant === "registration") {
    return (
      <section className="dash-card dash-team" aria-label={`Your team: ${props.team}`}>
        <div className="dash-team-head">
          <div>
            <span className="dash-eyebrow">Your team</span>
            <strong className="dash-team-name">{props.team}</strong>
            {props.subtitle ? <span className="dash-team-sub">{props.subtitle}</span> : null}
          </div>
          <DashStatusPill tone={props.statusTone ?? "attention"}>{props.status}</DashStatusPill>
        </div>
        <LinkRow links={props.links} />
      </section>
    );
  }
  const rs = props.reportScore;
  const showReason = !!rs?.disabled && !!rs.reason;
  return (
    <section className="dash-card dash-team" aria-label={`Your team: ${props.team}`}>
      <div className="dash-team-head">
        <div>
          <span className="dash-eyebrow">Your team · {props.team}</span>
          <strong className="dash-team-name">{props.next ? `Next: ${props.next}` : "No game coming up"}</strong>
        </div>
        {rs ? <ActionButton action={rs} variant="primary" describedBy={showReason ? reasonId : undefined} /> : null}
      </div>
      {showReason ? (
        <p id={reasonId} className="dash-caption">
          {rs?.reason}
        </p>
      ) : null}
      <LinkRow links={props.links} />
    </section>
  );
}
