// A team's name in a division's game: the drafted team's (a league), else the
// entry's teamName, else "Team". Shared by the final-score notice
// (notifications/triggers.ts tournamentFinal) and the score post (score_post.ts).

import type { Firestore } from "firebase-admin/firestore";

import type { Data } from "../notifications/model";

export function teamNameResolver(db: Firestore, tournamentId: string, division: Data): (teamId: string) => Promise<string> {
  const drafted = Array.isArray(division.teams) ? (division.teams as Data[]) : [];
  return async (id: string) => {
    const mine = drafted.find((x) => x.id === id);
    if (mine?.name) return String(mine.name);
    const e = await db.doc(`tournaments/${tournamentId}/entries/${id}`).get();
    return String(e.get("teamName") ?? "Team");
  };
}
