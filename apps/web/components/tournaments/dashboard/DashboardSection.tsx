import Link from "next/link";
import type { ReactNode } from "react";
import "./dashboard.css";

export interface DashboardSectionProps {
  title: string;
  /** Optional trailing link, e.g. "See all teams". */
  link?: { label: string; href: string };
  children: ReactNode;
}

export function DashboardSection({ title, link, children }: DashboardSectionProps) {
  return (
    <section className="dash-card">
      <header className="dash-card-head">
        <h2 className="dash-card-title">{title}</h2>
        {link ? (
          <Link href={link.href} className="dash-link">
            {link.label}
          </Link>
        ) : null}
      </header>
      {children}
    </section>
  );
}

/** Location text plus a Directions link. No map. */
export function DirectionsRow({ location, directionsHref, title = "Where" }: { location: string; directionsHref?: string; title?: string }) {
  return (
    <DashboardSection title={title}>
      <div className="dash-directions">
        <span>{location}</span>
        {directionsHref ? (
          <a href={directionsHref} className="dash-link" target="_blank" rel="noopener noreferrer">
            Directions<span className="dash-sr"> to {location} (opens in a new tab)</span>
          </a>
        ) : null}
      </div>
    </DashboardSection>
  );
}
