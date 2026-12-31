// "Who reacted" (contract section 3.2): `GET …/reactions?type=&after=` under each of
// the four item paths. The owner of the item has already checked that the caller
// may see it (reactionParent / postParent / commentParent) and passes its path.
import { type Reactor, type ReactorPage, type ReactionType, reactorPageQuerySchema, reactorPageSize } from "@stall10/shared";
import type { AdultVisibility } from "../account/adult_visibility.js";
import type { Caller } from "../auth.js";
import { ApiError, fromZod } from "../errors.js";
import { trustedProfilePhoto } from "../media/photo_url.js";
import { BlockLookup } from "../moderation/block_lookup.js";
import type { DocStore } from "../store.js";
import { storedType } from "./core.js";
import { CursorCodec } from "./cursor.js";

/** A reaction document's place in the newest-first order: its createdAt (seconds, nanoseconds), then its id. */
export interface ReactionRow {
  uid: string;
  type: unknown;
  at: [number, number];
}

export interface ReactionCursor {
  at: [number, number];
  id: string;
}

/** The ordered read behind the list (Firestore: reactions/reactor_queries.ts). */
export interface ReactorQueries {
  /** Up to [limit] reaction documents under [parentPath], newest first (createdAt, then id, descending), after [after]. */
  page(parentPath: string, type: ReactionType | undefined, after: ReactionCursor | null, limit: number): Promise<ReactionRow[]>;
}

/**
 * The post path of a comment path, by position (ids may be any text, even "comments" or "posts"):
 * `posts/{p}/comments/{c}` gives `posts/{p}`, `teams/{t}/posts/{p}/comments/{c}` gives `teams/{t}/posts/{p}`;
 * null for anything else (a post, a team post).
 */
export function commentPostPath(path: string): string | null {
  const segs = path.split("/");
  if (segs[0] === "posts" && segs.length === 4 && segs[2] === "comments") return segs.slice(0, 2).join("/");
  if (segs[0] === "teams" && segs.length === 6 && segs[2] === "posts" && segs[4] === "comments") return segs.slice(0, 4).join("/");
  return null;
}

export class ReactorService {
  constructor(
    private readonly store: DocStore,
    private readonly queries: ReactorQueries,
    private readonly adults?: AdultVisibility,
    private readonly cursors: CursorCodec = new CursorCodec(),
    private readonly blocks: BlockLookup = new BlockLookup(store),
  ) {}

  private async refuseIfBlocked(uid: string, parentPath: string): Promise<void> {
    // The item, and for a comment its post.
    const paths = [parentPath];
    const postPath = commentPostPath(parentPath);
    if (postPath) paths.push(postPath);
    const docs = await this.store.getAll(paths, ["authorId"]);
    const authors = docs.flatMap((d) => (typeof d?.authorId === "string" && d.authorId ? [d.authorId] : []));
    if (authors.length > 0 && (await this.blocks.among(uid, authors)).size > 0) {
      throw new ApiError("not_found", postPath ? "This comment was deleted." : "This post was deleted.");
    }
  }

  /**
   * One page of [parentPath]'s reactors, newest first. People blocked either way
   * with the caller, deleted accounts and age-hidden ones are left out of a page,
   * which can then hold fewer than [reactorPageSize]; `next` is set while the
   * unfiltered page was full.
   */
  async page(caller: Caller, parentPath: string, rawQuery: unknown): Promise<ReactorPage> {
    // Blocked either way with the author of the item (or, on a comment, of its post): the same 404 as an item
    // the caller can't see, so a block doesn't reveal who reacted to that person's content.
    await this.refuseIfBlocked(caller.uid, parentPath);
    const parsed = reactorPageQuerySchema.safeParse(rawQuery ?? {});
    if (!parsed.success) throw fromZod(parsed.error);
    // A marker is bound to this list, filter and caller (P3-1).
    const context = `${parentPath}|${parsed.data.type ?? "all"}|${caller.uid}`;
    const after = parsed.data.after === undefined ? null : this.cursors.decode(parsed.data.after, context);
    const rows = await this.queries.page(parentPath, parsed.data.type, after, reactorPageSize);
    const last = rows[rows.length - 1];
    const next = rows.length >= reactorPageSize && last ? this.cursors.encode({ at: last.at, id: last.uid }, context) : null;
    const known = rows.flatMap((r) => {
      const type = storedType({ type: r.type });
      return type ? [{ uid: r.uid, type }] : [];
    });
    if (known.length === 0) return { reactors: [], next };
    const uids = known.map((r) => r.uid);
    const [profiles, blocked, hidden] = await Promise.all([
      this.store.getAll(uids.map((u) => `profiles/${u}`), ["name", "photoUrl"]),
      this.blocks.among(caller.uid, uids),
      this.adults ? this.adults.hidden(uids) : Promise.resolve(new Set<string>()),
    ]);
    const reactors: Reactor[] = [];
    known.forEach((r, i) => {
      const profile = profiles[i];
      if (!profile || blocked.has(r.uid) || hidden.has(r.uid)) return;
      const photoUrl = trustedProfilePhoto(profile.photoUrl, r.uid);
      reactors.push({ uid: r.uid, name: typeof profile.name === "string" ? profile.name : "", ...(photoUrl ? { photoUrl } : {}), type: r.type });
    });
    return { reactors, next };
  }
}
