"use client";
import { type PlayDoc, playCategoryLabels } from "@stall10/shared";
import Link from "next/link";
import { useLiveQuery } from "@/lib/live";
import { cleanPlays } from "@/lib/playDoc";
import { LiveList } from "../../StatusViews";
import { PlayField } from "./PlayField";
import "./playbook.css";

/**
 * A team's playbook: one list of plays by category. Admins add a play;
 * every member can open a blank field to draw on. A play saved before
 * as a whiteboard is listed here like the rest.
 */
export function Playbook({ teamId, editor }: { teamId: string; editor: boolean }) {
  const plays = useLiveQuery<PlayDoc>(`teams/${teamId}/plays`, [], "plays");
  const base = `/teams/${encodeURIComponent(teamId)}/plays`;
  return (
    <>
      <div className="playbook-bar">
        <h2 className="card-title">Playbook</h2>
        <div className="playbook-bar-actions">
          <Link href={`${base}/new?board=1`} className="btn btn-small">
            Blank field
          </Link>
          {editor && (
            <Link href={`${base}/new`} className="btn btn-primary btn-small">
              New play
            </Link>
          )}
        </div>
      </div>
      <PlayList teamId={teamId} editor={editor} live={{ data: cleanPlays<{ id: string }>(plays.data), error: plays.error }} />
    </>
  );
}

type Rows = { data?: Array<PlayDoc & { id: string }>; error: string | null };

/** Plays in category sections, each with its count and a grid of plays (a play saved as a whiteboard too). */
function PlayList({ teamId, editor, live }: { teamId: string; editor: boolean; live: Rows }) {
  const base = `/teams/${encodeURIComponent(teamId)}/plays`;
  return (
    <LiveList live={live} empty={editor ? "No plays yet. Draw your first one." : "No plays yet."}>
      {(rows) => {
        const sorted = rows.slice().sort((a, b) => (a.category ?? "").localeCompare(b.category ?? "") || (a.name ?? "").localeCompare(b.name ?? ""));
        const sections = [...new Set(sorted.map((p) => p.category ?? "offense"))];
        return (
          <div className="playbook-sections">
            {sections.map((cat) => {
              const plays = sorted.filter((p) => (p.category ?? "offense") === cat);
              return (
                <section key={cat} className="playbook-section">
                  <h2 className="playbook-section-head">
                    {playCategoryLabels[cat] ?? "Plays"}
                    <span className="muted">
                      {plays.length} {plays.length === 1 ? "play" : "plays"}
                    </span>
                  </h2>
                  <div className="play-grid">
                    {plays.map((p) => (
                      <Link key={p.id} href={`${base}/${encodeURIComponent(p.id)}`} className="card play-card">
                        <PlayField elements={p.elements ?? []} arrows={p.arrows ?? []} drawings={p.drawings ?? []} label={`${p.name || "Untitled play"} diagram`} />
                        <h3>{p.name || "Untitled play"}</h3>
                        <p className="muted small">
                          {playCategoryLabels[p.category ?? "offense"] ?? "Play"}
                          {p.steps?.length ? ` · ${p.steps.length + 1} steps` : ""}
                        </p>
                        {p.notes && <p className="small play-notes">{p.notes}</p>}
                      </Link>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        );
      }}
    </LiveList>
  );
}
