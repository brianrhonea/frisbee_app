import { DashboardSection } from "./DashboardSection";
import "./dashboard.css";

export interface KeyDate {
  label: string;
  /** Preformatted date text; the page formats with its own helpers. */
  when: string;
  note?: string;
  /** Marks the next upcoming date. */
  next?: boolean;
  past?: boolean;
}

export function KeyDatesTimeline({ title = "Key dates", dates }: { title?: string; dates: KeyDate[] }) {
  return (
    <DashboardSection title={title}>
      <ol className="dash-timeline">
        {dates.map((d) => (
          <li key={d.label} className={`dash-tl${d.next ? " dash-tl-next" : ""}${d.past ? " dash-tl-past" : ""}`} aria-current={d.next ? "step" : undefined}>
            <span className="dash-tl-dot" aria-hidden="true" />
            <div>
              <strong>
                {d.label}
                {d.next ? <span className="dash-sr"> (next)</span> : null}
              </strong>
              <span className="dash-tl-when">{d.when}</span>
              {d.note ? <span className="dash-tl-note">{d.note}</span> : null}
            </div>
          </li>
        ))}
      </ol>
    </DashboardSection>
  );
}
