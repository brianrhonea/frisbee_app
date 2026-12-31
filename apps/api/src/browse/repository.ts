import { type DocumentData, type Firestore, type Query, type QueryDocumentSnapshot, Timestamp } from "firebase-admin/firestore";
import { teamPostPinsMax } from "@stall10/shared";
import { pageSize, eventLimit } from "./model.js";

/** Most pages of a team's posts read to fill its page past score posts. */
const scorePostScanPages = 5;
import { hostFields } from "./visibility.js";
import { type EventHost, readEventHosts } from "./event_hosts.js";
import { searchLimit } from "../limits/model.js";

export type Data = Record<string, unknown>;
export interface Doc {
  id: string;
  data: Data;
}

/**
 * Raw reads for the public pages. Values come back as stored except that
 * Timestamps become ISO strings; the service decides what's shown.
 */
export interface BrowseRepository {
  /** Newest posts (all authors), before [before] ms if given. */
  posts(before: number | null, authorId?: string): Promise<Doc[]>;
  post(id: string): Promise<Doc | null>;
  profiles(ids: string[]): Promise<Map<string, Data>>;
  listing(teamId: string): Promise<Data | null>;
  listings(teamIds: string[]): Promise<Map<string, Data>>;
  /** Team docs by id, only the fields visibility.ts checks (hostFields); missing ones left out. */
  teams(teamIds: string[]): Promise<Map<string, Data>>;
  /**
   * Teams and listings of [teamIds] for the shared-event checks (event_hosts.ts): the host fields,
   * deletingAt and memberIds. Optional: without it every shared team event is left out of posts.
   */
  eventHosts?(teamIds: string[]): Promise<Map<string, EventHost>>;
  /** The newest public posts and the pinned public ones (F24), each once. */
  publicTeamPosts(teamId: string): Promise<Doc[]>;
  upcomingTeamEvents(teamId: string, now: number): Promise<Doc[]>;
  /** Upcoming public events across all teams, with their team's id. */
  upcomingEvents(now: number): Promise<Array<Doc & { teamId: string }>>;
  upcomingTournaments(now: number): Promise<Doc[]>;
  searchProfiles(key: string): Promise<Doc[]>;
  searchListings(key: string): Promise<Doc[]>;
}

/** Firestore values as JSON: Timestamps become ISO strings. */
export function plain(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  }
  return value;
}

const doc = (d: { id: string; data: () => DocumentData | undefined }): Doc => ({
  id: d.id,
  data: plain(d.data() ?? {}) as Data,
});

export class FirestoreBrowseRepository implements BrowseRepository {
  constructor(private readonly db: Firestore) {}

  private page(query: Query, before: number | null): Query {
    const ordered = query.orderBy("createdAt", "desc");
    return (before ? ordered.startAfter(Timestamp.fromMillis(before)) : ordered).limit(pageSize);
  }

  async posts(before: number | null, authorId?: string): Promise<Doc[]> {
    const base = this.db.collection("posts");
    const q = authorId ? base.where("authorId", "==", authorId) : base;
    return (await this.page(q, before).get()).docs.map(doc);
  }

  async post(id: string): Promise<Doc | null> {
    const snap = await this.db.doc(`posts/${id}`).get();
    return snap.exists ? doc(snap) : null;
  }

  private async getAll(paths: string[], fieldMask?: readonly string[]): Promise<Map<string, Data>> {
    const unique = [...new Set(paths)];
    if (unique.length === 0) return new Map();
    const refs = unique.map((p) => this.db.doc(p));
    const snaps = await (fieldMask ? this.db.getAll(...refs, { fieldMask: [...fieldMask] }) : this.db.getAll(...refs));
    return new Map(snaps.filter((s) => s.exists).map((s) => [s.id, plain(s.data()) as Data]));
  }

  profiles(ids: string[]) {
    return this.getAll(ids.map((id) => `profiles/${id}`));
  }

  async listing(teamId: string): Promise<Data | null> {
    const snap = await this.db.doc(`teamDirectory/${teamId}`).get();
    return snap.exists ? (plain(snap.data()) as Data) : null;
  }

  listings(teamIds: string[]) {
    return this.getAll(teamIds.map((id) => `teamDirectory/${id}`));
  }

  teams(teamIds: string[]) {
    return this.getAll(teamIds.map((id) => `teams/${id}`), hostFields);
  }

  eventHosts(teamIds: string[]) {
    return readEventHosts(this.db, teamIds);
  }

  async publicTeamPosts(teamId: string): Promise<Doc[]> {
    const posts = this.db.collection(`teams/${teamId}/posts`).where("public", "==", true);
    // public + pinnedAt has a composite index (firestore.indexes.json).
    const [recent, pinned] = await Promise.all([
      this.recentOrdinaryPosts(posts),
      // Without the index (not yet built), the page still shows, unpinned.
      posts
        .orderBy("pinnedAt", "desc")
        .limit(teamPostPinsMax)
        .get()
        .catch(() => ({ docs: [] })),
    ]);
    const byId = new Map<string, Doc>();
    for (const d of [...pinned.docs, ...recent]) if (d.get("kind") !== "score") byId.set(d.id, doc(d));
    return [...byId.values()];
  }

  /**
   * The newest [pageSize] posts that aren't automatic score posts (kind
   * "score": one per final game, kept out of the host's page). Filtered here
   * because excluding them in the query would need a new composite index; a
   * big event can bury a page in score posts, so it reads further pages,
   * up to [scorePostScanPages] pages, until a page of ordinary posts is found.
   */
  private async recentOrdinaryPosts(posts: Query): Promise<QueryDocumentSnapshot[]> {
    const out: QueryDocumentSnapshot[] = [];
    let q = posts.orderBy("createdAt", "desc").limit(pageSize);
    for (let page = 0; page < scorePostScanPages && out.length < pageSize; page++) {
      const snap = await q.get();
      for (const d of snap.docs) if (d.get("kind") !== "score" && out.length < pageSize) out.push(d);
      if (snap.docs.length < pageSize) break;
      q = posts.orderBy("createdAt", "desc").startAfter(snap.docs[snap.docs.length - 1]).limit(pageSize);
    }
    return out;
  }

  async upcomingTeamEvents(teamId: string, now: number): Promise<Doc[]> {
    const snap = await this.db
      .collection(`teams/${teamId}/publicEvents`)
      .where("startsAt", ">=", Timestamp.fromMillis(now))
      .orderBy("startsAt")
      .limit(pageSize)
      .get();
    return snap.docs.map(doc);
  }

  async upcomingEvents(now: number) {
    const snap = await this.db
      .collectionGroup("publicEvents")
      .where("startsAt", ">=", Timestamp.fromMillis(now))
      .orderBy("startsAt")
      .limit(eventLimit)
      .get();
    return snap.docs.map((d) => ({ ...doc(d), teamId: d.ref.parent.parent?.id ?? "" }));
  }

  async upcomingTournaments(now: number): Promise<Doc[]> {
    const snap = await this.db
      .collection("tournamentDirectory")
      .where("startsAt", ">=", Timestamp.fromMillis(now))
      .orderBy("startsAt")
      .limit(eventLimit)
      .get();
    return snap.docs.map(doc);
  }

  async searchProfiles(key: string): Promise<Doc[]> {
    const snap = await this.db.collection("profiles").where("keywords", "array-contains", key).limit(searchLimit).get();
    return snap.docs.map(doc);
  }

  async searchListings(key: string): Promise<Doc[]> {
    const snap = await this.db.collection("teamDirectory").where("keywords", "array-contains", key).limit(searchLimit).get();
    return snap.docs.map(doc);
  }
}
