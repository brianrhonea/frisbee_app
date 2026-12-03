import "./dashboard.css";

export interface RoundProgressProps {
  /** e.g. "Pool play". */
  round: string;
  done: number;
  total: number;
}

export function RoundProgress({ round, done, total }: RoundProgressProps) {
  const t = Math.max(0, total);
  const d = Math.max(0, Math.min(done, t));
  const pct = t > 0 ? Math.round((d / t) * 100) : 0;
  const text = `${d} of ${t} games final`;
  return (
    <div className="dash-round">
      <div className="dash-round-head">
        <strong>{round}</strong>
        <span className="dash-team-sub">{text}</span>
      </div>
      <div className="dash-fill-track" role="progressbar" aria-label={`${round} progress`} aria-valuemin={0} aria-valuemax={t} aria-valuenow={d} aria-valuetext={text}>
        <div className="dash-fill-bar" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
