import { useId, type ReactNode } from "react";
import { ActionButton, type ActionSpec } from "./ActionButton";
import { DashStatusPill } from "./Pills";
import "./dashboard.css";

export interface ApplicationRow {
  variant: "application";
  team: string;
  detail?: string;
  /** false hides Accept and shows `reason` instead (for example the division is full). */
  canAccept: boolean;
  reason?: string;
  onAccept?: () => void;
  onWaitlist?: () => void;
  onDecline?: () => void;
  /** A decision is on its way: all three are disabled (aria-disabled, never fire) so a double click decides once. */
  busy?: boolean;
}
export interface ScoreRow {
  variant: "score";
  kind: "scoresDiffer" | "noScore";
  title: string;
  detail?: string;
  primary?: ActionSpec;
  secondary?: ActionSpec;
}
export type NeedsYouRowProps = ApplicationRow | ScoreRow;

/** Renders an <li>; wrap rows in NeedsYouList. */
export function NeedsYouRow(props: NeedsYouRowProps) {
  const reasonId = useId();
  if (props.variant === "application") {
    const showReason = !props.canAccept && !!props.reason;
    return (
      <li className="dash-needs">
        <div className="dash-needs-main">
          <strong>{props.team}</strong>
          {props.detail ? <span className="dash-team-sub">{props.detail}</span> : null}
          {showReason ? (
            <span id={reasonId} className="dash-needs-reason">
              {props.reason}
            </span>
          ) : null}
        </div>
        <div className="dash-needs-actions">
          {props.canAccept ? (
            <ActionButton action={{ label: "Accept", onClick: props.onAccept, disabled: props.busy }} variant="primary">
              Accept<span className="dash-sr"> {props.team}</span>
            </ActionButton>
          ) : null}
          <ActionButton action={{ label: "Waitlist", onClick: props.onWaitlist, disabled: props.busy }} describedBy={showReason ? reasonId : undefined}>
            Waitlist<span className="dash-sr"> {props.team}</span>
          </ActionButton>
          <ActionButton action={{ label: "Decline", onClick: props.onDecline, disabled: props.busy }}>
            Decline<span className="dash-sr"> {props.team}</span>
          </ActionButton>
        </div>
      </li>
    );
  }
  return (
    <li className="dash-needs">
      <div className="dash-needs-main">
        <DashStatusPill tone="attention" icon="alert">
          {props.kind === "scoresDiffer" ? "Scores differ" : "No score yet"}
        </DashStatusPill>
        <strong>{props.title}</strong>
        {props.detail ? <span className="dash-team-sub">{props.detail}</span> : null}
        {props.primary?.disabled && props.primary.reason ? (
          <span id={reasonId} className="dash-needs-reason">
            {props.primary.reason}
          </span>
        ) : null}
      </div>
      <div className="dash-needs-actions">
        {props.primary ? <ActionButton action={props.primary} variant="primary" describedBy={props.primary.disabled && props.primary.reason ? reasonId : undefined} /> : null}
        {props.secondary ? <ActionButton action={props.secondary} /> : null}
      </div>
    </li>
  );
}

export function NeedsYouList({ children, label = "Needs you" }: { children: ReactNode; label?: string }) {
  return (
    <ul className="dash-needs-list" aria-label={label}>
      {children}
    </ul>
  );
}
