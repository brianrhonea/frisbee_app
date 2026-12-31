import type { ReactNode } from "react";
import { DashboardSection } from "./DashboardSection";
import "./dashboard.css";

export type ChecklistState = "done" | "current" | "todo";

export interface ChecklistItem {
  label: string;
  /** Right-hand detail, e.g. "14 players". */
  detail?: string;
  state: ChecklistState;
}

const stateText: Record<ChecklistState, string> = { done: "Done", current: "Next", todo: "To do" };
const glyph: Record<ChecklistState, string> = { done: "✓", current: "→", todo: "○" };

/** Items carry a glyph and a screen-reader state word, so state is never colour only. */
export function ChecklistCard({ title, items, children }: { title: string; items: ChecklistItem[]; children?: ReactNode }) {
  return (
    <DashboardSection title={title}>
      <ul className="dash-checklist">
        {items.map((it) => (
          <li key={it.label} className={`dash-check dash-check-${it.state}`}>
            <span className="dash-check-mark" aria-hidden="true">
              {glyph[it.state]}
            </span>
            <span className="dash-check-label">
              {it.label}
              <span className="dash-sr">: {stateText[it.state]}</span>
            </span>
            {it.detail ? <span className="dash-check-detail">{it.detail}</span> : null}
          </li>
        ))}
      </ul>
      {children ? <div className="dash-check-actions">{children}</div> : null}
    </DashboardSection>
  );
}
