// Automatic score posts (tournament dashboard C/B4), exported as the
// `scorePosts` group:
//   firebase deploy --only functions:scorePosts
// One post per final game in the host's posts, teams/{hostId}/posts/
// score_{tournamentId}_{divisionId}_{gameId}: made when a game becomes final, updated by a
// corrected score, deleted when the final is undone or the game deleted.
// Never a notification (the captains' final-score notice is the separate
// tournamentFinal trigger). Hosts of every kind (team, community,
// organization) are documents in teams/, so their posts are all there.

import { FieldValue, type Firestore, getFirestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { onDocumentWritten } from "firebase-functions/v2/firestore";

import type { Data } from "../notifications/model";
import { buildScorePost, isFinalGame, scorePostChange, scorePostId } from "./score_post_model";
import { teamNameResolver } from "./team_names";

/**
 * Applies one write of a game to its score post. Exported for the emulator
 * test (test/server/score_post.server.test.ts); the trigger below is a thin
 * wrapper. Safe to run twice for the same event.
 */
export async function syncScorePost(
  db: Firestore,
  ids: { tournamentId: string; divisionId: string; gameId: string },
  before: Data | undefined,
  after: Data | undefined,
  eventTime: string,
): Promise<"none" | "created" | "updated" | "deleted"> {
  const { tournamentId, divisionId, gameId } = ids;
  // The event's before/after are only a cheap pre-filter: events can be
  // delivered late or out of order, so what to do is decided below from the
  // game as it is now.
  if (!isFinalGame(after) && !isFinalGame(before)) return "none";
  const tournament = await db.doc(`tournaments/${tournamentId}`).get();
  // A deleted tournament takes its games with it: nothing to post. Its
  // host's posts are removed by the API when it deletes the tournament.
  if (!tournament.exists) return "none";
  const t = tournament.data() as Data;
  const hostId = typeof t.hostId === "string" ? t.hostId : "";
  if (hostId === "") return "none";
  const ref = db.doc(`teams/${hostId}/posts/${scorePostId(tournamentId, divisionId, gameId)}`);
  const gameRef = db.doc(`tournaments/${tournamentId}/divisions/${divisionId}/games/${gameId}`);
  const division = await db.doc(`tournaments/${tournamentId}/divisions/${divisionId}`).get();
  const d = division.exists ? (division.data() as Data) : undefined;
  const nameOf = d ? teamNameResolver(db, tournamentId, d) : undefined;

  // In a transaction so a redelivery or a racing correction sees the current
  // game and post, and createdAt is set only by whoever creates it.
  return db.runTransaction(async (tx) => {
    const [gameSnap, existing] = await Promise.all([tx.get(gameRef), tx.get(ref)]);
    const current = gameSnap.exists ? (gameSnap.data() as Data) : undefined;
    const post = existing.exists ? (existing.data() as Data) : undefined;
    if (!isFinalGame(current)) {
      // No longer final (undone, or the game deleted): take its post down,
      // but only a score post of this very game.
      const mine = post?.kind === "score" && (post.score as Data | undefined)?.tournamentId === tournamentId;
      if (!mine) return "none";
      tx.delete(ref);
      return "deleted";
    }
    if (!d || !nameOf) return "none";
    const [a, b] = await Promise.all([nameOf(String(current.teamA)), nameOf(String(current.teamB))]);
    const build = (finalAt: Date | string) => buildScorePost({ tournamentId, tournament: t, divisionId, division: d, gameId, game: current, names: { a, b }, finalAt });
    const change = scorePostChange(before, current, post, build, eventTime);
    if (change.action !== "set") return "none";
    // merge: a host's pin, or anything else added to the post, survives.
    tx.set(ref, { ...change.post, ...(change.create ? { createdAt: FieldValue.serverTimestamp() } : {}), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return change.create ? "created" : "updated";
  });
}

export const scoreFinalPost = onDocumentWritten("tournaments/{tournamentId}/divisions/{divisionId}/games/{gameId}", async (event) => {
  const { tournamentId, divisionId, gameId } = event.params;
  const result = await syncScorePost(
    getFirestore(),
    { tournamentId, divisionId, gameId },
    event.data?.before.data() as Data | undefined,
    event.data?.after.data() as Data | undefined,
    event.time,
  );
  if (result !== "none") logger.info("Score post", { result, tournamentId, divisionId, gameId });
});
