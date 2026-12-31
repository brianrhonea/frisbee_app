import { FieldPath, type Firestore, Timestamp } from "firebase-admin/firestore";
import type { ReactionType } from "@stall10/shared";
import type { DocStore } from "../store.js";
import type { ReactionCursor, ReactionRow, ReactorQueries } from "./reactors.js";

/**
 * `{parent}/reactions` newest first. Indexes: unfiltered, the single-field createdAt
 * index; with a type, reactions (type ASC, createdAt DESC) in firestore.indexes.json.
 * Ties on createdAt (a backfill stamps one parent's reactions alike) break by document id.
 */
export class FirestoreReactorQueries implements ReactorQueries {
  constructor(private readonly db: Firestore) {}

  async page(parentPath: string, type: ReactionType | undefined, after: ReactionCursor | null, limit: number): Promise<ReactionRow[]> {
    const all = this.db.collection(`${parentPath}/reactions`);
    let q = (type ? all.where("type", "==", type) : all).orderBy("createdAt", "desc").orderBy(FieldPath.documentId(), "desc");
    if (after) q = q.startAfter(new Timestamp(after.at[0], after.at[1]), after.id);
    const snap = await q.limit(limit).get();
    return snap.docs.flatMap((d) => {
      const at = d.get("createdAt");
      return at instanceof Timestamp ? [{ uid: d.id, type: d.get("type"), at: [at.seconds, at.nanoseconds] as [number, number] }] : [];
    });
  }
}

const before = (a: ReactionRow | ReactionCursor, b: ReactionCursor) => {
  const id = "uid" in a ? a.uid : a.id;
  return a.at[0] < b.at[0] || (a.at[0] === b.at[0] && (a.at[1] < b.at[1] || (a.at[1] === b.at[1] && id < b.id)));
};

/** The same list by reading the documents (tests with a FakeStore; never for a real popular post). */
export function listReactorQueries(store: DocStore): ReactorQueries {
  return {
    async page(parentPath, type, after, limit) {
      const rows = (await store.list(`${parentPath}/reactions`, 5000)).flatMap((d) => {
        const at = d.data.createdAt;
        if (!(at instanceof Date) || (type && d.data.type !== type)) return [];
        const ms = at.getTime();
        return [{ uid: d.id, type: d.data.type, at: [Math.floor(ms / 1000), (ms % 1000) * 1e6] as [number, number] }];
      });
      rows.sort((a, b) => (before(a, { at: b.at, id: b.uid }) ? 1 : before(b, { at: a.at, id: a.uid }) ? -1 : 0));
      return (after ? rows.filter((r) => before(r, after)) : rows).slice(0, limit);
    },
  };
}
