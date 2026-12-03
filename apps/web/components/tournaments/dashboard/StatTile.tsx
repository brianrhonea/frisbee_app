import "./dashboard.css";

export interface StatTileProps {
  label: string;
  value: string | number;
  sub?: string;
  /** 'attention' adds a border and tint, and the page should put the reason in `sub`. */
  emphasis?: "attention";
}

export function StatTile({ label, value, sub, emphasis }: StatTileProps) {
  return (
    <div className={`dash-stat${emphasis === "attention" ? " dash-stat-attention" : ""}`}>
      <span className="dash-stat-label">{label}</span>
      <strong className="dash-stat-value">{value}</strong>
      {sub ? <span className="dash-stat-sub">{sub}</span> : null}
    </div>
  );
}
