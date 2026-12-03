import "./dashboard.css";

export interface FillBarProps {
  accepted: number;
  capacity: number;
  /** Name of what is filling, e.g. "Club Women"; used for the aria label. */
  label: string;
  /** Hide the "7 of 12 spots" text (a table shows its own numbers). */
  hideText?: boolean;
}

export function FillBar({ accepted, capacity, label, hideText }: FillBarProps) {
  const max = Math.max(0, capacity);
  const now = Math.max(0, Math.min(accepted, max));
  const full = max > 0 && accepted >= max;
  const pct = max > 0 ? Math.round((now / max) * 100) : 0;
  return (
    <div className={`dash-fill${full ? " dash-fill-full" : ""}`}>
      <div
        className="dash-fill-track"
        role="progressbar"
        aria-label={`${label} spots`}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={now}
        aria-valuetext={`${now} of ${max} spots${full ? ", full" : ""}`}
      >
        <div className="dash-fill-bar" style={{ width: `${pct}%` }} />
      </div>
      {hideText ? null : <span className="dash-fill-text">{full ? "Full · waitlist" : `${now} of ${max} spots`}</span>}
    </div>
  );
}
