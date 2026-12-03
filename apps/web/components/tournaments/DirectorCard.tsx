"use client";
// The tournament director, the event's main contact (TournamentDirectorCard in the app): a member links to
// their profile and can be messaged; anyone else shows the email and phone the host gave. Visitors see the
// name only. Shared by the Overview and the registration dashboard.
import Link from "next/link";
import type { TournamentState } from "./useTournament";

export function DirectorCard({ s }: { s: TournamentState }) {
  const d = s.t?.director;
  if (!d?.name) return null;
  return (
    <section className="card">
      <h2 className="card-title">Tournament director</h2>
      <p className="muted small">Questions about the event or logistics? Ask them.</p>
      <div className="row-card">
        <span>
          {d.uid && !s.visitor ? <Link href={`/players/${encodeURIComponent(d.uid)}`}>{d.name}</Link> : <b>{d.name}</b>}
          {!s.visitor && (d.email || d.phone) && (
            <>
              <br />
              <small className="muted">
                {d.email && <a href={`mailto:${d.email}`}>{d.email}</a>}
                {d.email && d.phone && " · "}
                {d.phone && <a href={`tel:${d.phone.replace(/[^+\d]/g, "")}`}>{d.phone}</a>}
              </small>
            </>
          )}
        </span>
        {d.uid && !s.visitor && d.uid !== s.uid && (
          <Link className="btn btn-small" href={`/messages?to=${encodeURIComponent(d.uid)}`}>
            Message
          </Link>
        )}
      </div>
    </section>
  );
}
