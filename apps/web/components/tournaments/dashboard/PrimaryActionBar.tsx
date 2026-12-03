import { useId } from "react";
import { ActionButton, type ActionSpec } from "./ActionButton";
import "./dashboard.css";

export type PrimaryActionState = "apply" | "notEligible" | "reserve" | "signUp" | "respond" | "logIn" | "none";

export interface PrimaryActionBarProps {
  state: PrimaryActionState;
  /** The action for apply, reserve, signUp, respond and logIn (label is the button text). */
  action?: ActionSpec;
  /** notEligible: one reason per line, shown at full contrast. */
  reasons?: string[];
  secondary?: ActionSpec;
  /** More than one other option (a mixed event offers both Sign up and Reserve): each as a secondary button, after `secondary`. */
  secondaries?: ActionSpec[];
  caption?: string;
}

/** The single primary action under the event info, on every tab. */
export function PrimaryActionBar({ state, action, reasons = [], secondary, secondaries = [], caption }: PrimaryActionBarProps) {
  const id = useId();
  const more = [...(secondary ? [secondary] : []), ...secondaries];
  if (state === "none" && !caption && more.length === 0) return null;
  const captionId = `${id}-caption`;
  const reasonsId = `${id}-reasons`;
  const hasAction = state !== "none" && state !== "notEligible" && !!action;
  return (
    <section className={`dash-action-bar${state === "notEligible" ? " dash-not-eligible" : ""}`} aria-label="Registration">
      {state === "notEligible" ? (
        <div id={reasonsId}>
          <p className="dash-not-eligible-title">Not able to register for this event</p>
          {reasons.length > 0 ? (
            <ul className="dash-reasons">
              {reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <div className="dash-action-row">
        {state === "notEligible" ? (
          <ActionButton
            action={{ label: action?.label ?? "Apply with a team", disabled: true }}
            variant="primary"
            className="dash-action-main"
            describedBy={reasonsId}
          />
        ) : hasAction ? (
          <ActionButton action={action} variant="primary" className="dash-action-main" describedBy={caption ? captionId : undefined} />
        ) : null}
        {more.map((a) => (
          <ActionButton key={a.label} action={a} variant="secondary" className="dash-action-secondary" />
        ))}
      </div>
      {caption ? (
        <p id={captionId} className="dash-caption">
          {caption}
        </p>
      ) : null}
    </section>
  );
}
