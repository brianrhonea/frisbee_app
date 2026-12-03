import type { ReactNode } from "react";
import "./dashboard.css";

/** A dashboard card: a title and an optional trailing link-button (the page's tabs are state, not routes). */
export function DashCard({ title, label, action, children }: { title: string; label?: string; action?: { label: string; onClick: () => void }; children: ReactNode }) {
  return (
    <section className="dash-card" aria-label={label ?? title}>
      <header className="dash-card-head">
        <h2 className="dash-card-title">{title}</h2>
        {action ? (
          <button type="button" className="dash-link dash-linkbtn dash-tap" onClick={action.onClick}>
            {action.label}
          </button>
        ) : null}
      </header>
      {children}
    </section>
  );
}
