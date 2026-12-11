import { type Firestore, Timestamp } from "firebase-admin/firestore";
import { type Data, type Doc, plain } from "../browse/repository.js";
import { followReadLimit } from "./repository.js";
import type { SuggestedQueries, TeamPostDoc } from "./suggested.js";

const doc = (d: { id: string; data: () => Data | undefined }): Doc => ({ id: d.id, data: plain(d.data() ?? {}) as Data });

/**
 * The reads behind `GET /v1/me/suggested`. Indexes (firestore.indexes.json):
 * posts (private, createdAt desc) in COLLECTION scope for the players' posts, and
 * posts (public, createdAt desc) in COLLECTION_GROUP scope for the team posts (a
 * top-level post has no `public` field, so the group query finds team posts only).
 */
export class FirestoreSuggestedQueries implements SuggestedQueries {
  constructor(private readonly db: Firestore) {}

  async recentPosts(since: number, limit: number): Promise<Doc[]> {
    const snap = await this.db
      .collection("posts")
      .where("private", "==", false)
      .where("createdAt", ">=", Timestamp.fromMillis(since))
      .orderBy("createdAt", "desc")
      .limit(limit)
      .get();
    return snap.docs.map(doc);
  }

  async recentTeamPosts(since: number, limit: number): Promise<TeamPostDoc[]> {
    const snap = await this.db
      .collectionGroup("posts")
      .where("public", "==", true)
      .where("createdAt", ">=", Timestamp.fromMillis(since))
      .orderBy("createdAt", "desc")
      .limit(limit)
      .get();
    return snap.docs.flatMap((d) => {
      // teams/{teamId}/posts/{postId}; anything else named posts is not a team post.
      const team = d.ref.parent.parent;
      return team && team.parent.id === "teams" ? [{ ...doc(d), teamId: team.id }] : [];
    });
  }

  async follows(uid: string) {
    const one = async (type: "user" | "team" | "tournament") => {
      const snap = await this.db.collection(`users/${uid}/follows`).where("type", "==", type).limit(followReadLimit).get();
      return snap.docs.map((d) => ({ key: String(d.get("key") ?? d.id), target: d.get("targetId") }));
    };
    const [users, teams, tournaments] = await Promise.all([one("user"), one("team"), one("tournament")]);
    return {
      users: users.map((f) => f.target).filter((t): t is string => typeof t === "string" && t !== ""),
      teams: teams.map((f) => (typeof f.target === "string" && f.target ? f.target : f.key.replace(/^team_/, ""))),
      tournaments: tournaments.map((f) => f.key).filter((k) => k.startsWith("tournament_")),
    };
  }

  async memberTeams(uid: string) {
    const snap = await this.db.collection("teams").where("memberIds", "array-contains", uid).select().limit(100).get();
    return snap.docs.map((d) => d.id);
  }
}
