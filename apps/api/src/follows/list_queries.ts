import { FieldPath, type Firestore } from "firebase-admin/firestore";

/**
 * The one read behind a followers list that DocStore and DocQueries can't do:
 * an ordered collection group over everyone's follows.
 */
export interface FollowerQueries {
  /**
   * Paths of up to [limit] documents, in every collection named `follows`, whose `key`
   * is [key], in document-path order, after the path [after] (which need not exist).
   * The caller checks each path is `users/{uid}/follows/{key}`.
   */
  followerPaths(key: string, after: string | null, limit: number): Promise<string[]>;
}

/**
 * Index: the collection-group index on `follows.key` (firestore.indexes.json,
 * fieldOverrides). Document-id order comes with it.
 */
export class FirestoreFollowerQueries implements FollowerQueries {
  constructor(private readonly db: Firestore) {}

  async followerPaths(key: string, after: string | null, limit: number): Promise<string[]> {
    let q = this.db.collectionGroup("follows").where("key", "==", key).orderBy(FieldPath.documentId());
    // A collection group ordered by id is ordered by full path, so the cursor is a document, not a bare id.
    if (after !== null) q = q.startAfter(this.db.doc(after));
    const snap = await q.select().limit(limit).get();
    return snap.docs.map((d) => d.ref.path);
  }
}
