import type { NameListing, TeamKind } from "@stall10/shared";
import { FieldValue, type Firestore, Timestamp } from "firebase-admin/firestore";
import { AlreadyExists } from "../store.js";
import { creatorRoomPath, newTeamDocuments, type Owner } from "./documents.js";
import type { CreateTeamInput } from "@stall10/shared";

/** Team data access. The service holds the rules; this only reads and writes. */
export interface TeamRepository {
  /** When the user's flood mute ends (limits/{uid}.mutedUntil), in millis. */
  mutedUntil(uid: string): Promise<number | null>;
  /** Whether tournaments/{id} exists and takes teams (teamEntry). */
  leagueTakesTeams(leagueId: string): Promise<boolean>;
  /** Directory listings holding any of [keywords] (at most [limit]). */
  listingsWithKeywords(keywords: string[], limit: number): Promise<NameListing[]>;
  /**
   * Writes every document of a new team at once; returns its id. A client
   * `input.id` is the team's id, and one already taken throws AlreadyExists
   * with nothing written.
   */
  createTeam(input: CreateTeamInput, owner: Owner): Promise<string>;
  /** Who created teams/{teamId} (its General room's createdBy), or null if it isn't there; `by` is null when unrecorded. */
  createdBy(teamId: string): Promise<{ by: string | null } | null>;
  /**
   * Deletes teams/{id} with every subcollection under it (chat, events,
   * posts, plays, stats, videos, meetings, tournaments), its directory
   * listing and its tournaments' listings.
   */
  deleteTeamTree(teamId: string): Promise<void>;
  /** Deletes the document at [path] and every subcollection under it. */
  deleteTree(path: string): Promise<void>;
}

const teamKinds: readonly TeamKind[] = ["team", "community", "organization"];

export class FirestoreTeamRepository implements TeamRepository {
  constructor(private readonly db: Firestore) {}

  async mutedUntil(uid: string): Promise<number | null> {
    const snap = await this.db.doc(`limits/${uid}`).get();
    const until = snap.get("mutedUntil");
    return until instanceof Timestamp ? until.toMillis() : null;
  }

  async leagueTakesTeams(leagueId: string): Promise<boolean> {
    const snap = await this.db.doc(`tournaments/${leagueId}`).get();
    return snap.exists && snap.get("teamEntry") === true;
  }

  async listingsWithKeywords(keywords: string[], limit: number): Promise<NameListing[]> {
    if (keywords.length === 0) return [];
    const snap = await this.db
      .collection("teamDirectory")
      .where("keywords", "array-contains-any", keywords)
      .limit(limit)
      .get();
    return snap.docs.map((d) => {
      const kind = d.get("kind");
      return {
        id: d.id,
        name: String(d.get("name") ?? ""),
        kind: teamKinds.includes(kind) ? kind : "team",
        division: d.get("division") ?? "mixed",
      };
    });
  }

  async deleteTree(path: string): Promise<void> {
    await this.db.recursiveDelete(this.db.doc(path));
  }

  async deleteTeamTree(teamId: string): Promise<void> {
    const listings = await this.db.collection("tournamentDirectory").where("groupId", "==", teamId).get();
    await Promise.all(listings.docs.map((d) => d.ref.delete()));
    await this.db.recursiveDelete(this.db.doc(`teams/${teamId}`));
    await this.db.doc(`teamDirectory/${teamId}`).delete();
  }

  async createTeam(input: CreateTeamInput, owner: Owner): Promise<string> {
    const ref = input.id ? this.db.collection("teams").doc(input.id) : this.db.collection("teams").doc();
    const batch = this.db.batch();
    const docs = newTeamDocuments(ref.id, input, owner, FieldValue.serverTimestamp());
    for (const [path, data] of Object.entries(docs)) batch.create(this.db.doc(path), data);
    try {
      await batch.commit();
    } catch (e) {
      // gRPC ALREADY_EXISTS: the whole batch is refused, so nothing was written.
      if ((e as { code?: unknown })?.code === 6) throw new AlreadyExists(String(e));
      throw e;
    }
    return ref.id;
  }

  async createdBy(teamId: string): Promise<{ by: string | null } | null> {
    const [team, room] = await Promise.all([this.db.doc(`teams/${teamId}`).get(), this.db.doc(creatorRoomPath(teamId)).get()]);
    if (!team.exists) return null;
    const by = room.get("createdBy");
    return { by: typeof by === "string" ? by : null };
  }
}
