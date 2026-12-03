import { FillBar } from "./FillBar";
import "./dashboard.css";

export interface DivisionRow {
  name: string;
  accepted: number;
  capacity: number;
  applied: number;
  waitlist: number;
  /** Accepted teams still without a full roster. */
  rostersShort: number;
}

export function DivisionsTable({ rows, caption = "Divisions" }: { rows: DivisionRow[]; caption?: string }) {
  return (
    <div className="dash-table-wrap" role="region" aria-label={caption} tabIndex={0}>
      <table className="dash-table">
        <caption className="dash-sr">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Division</th>
            <th scope="col">Accepted</th>
            <th scope="col">Applied</th>
            <th scope="col">Waitlist</th>
            <th scope="col">Rosters short</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <th scope="row">{r.name}</th>
              <td>
                <span>
                  {r.accepted} / {r.capacity}
                </span>
                <FillBar accepted={r.accepted} capacity={r.capacity} label={r.name} hideText />
              </td>
              <td>{r.applied}</td>
              <td>{r.waitlist}</td>
              <td>{r.rostersShort}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
