// "Who reacted" (contract section 3.2): `GET …/reactions?type=&after=` under each of
// the four item paths. The owner of the item has already checked that the caller
// may see it (reactionParent / postParent / commentParent) and passes its path.
import { type Reactor, type ReactorPage, type ReactionType, reactorPageQuerySchema, reactorPageSize } from "@stall10/shared";
import type { AdultVisibility } from "../account/adult_visibility.js";
import type { Caller } from "../auth.js";
import { ApiError, fromZod } from "../errors.js";
import { trustedProfilePhoto } from "../media/photo_url.js";
import type { DocStore } from "../store.js";
import { storedType } from "./core.js";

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

const badCursor = () => new ApiError("invalid_argument", "That page marker isn't valid.");

export const encodeCursor = (c: ReactionCursor) => Buffer.from(JSON.stringify([c.at[0], c.at[1], c.id])).toString("base64url");

export function decodeCursor(raw: string): ReactionCursor {
  try {
    const v = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as unknown;
    if (Array.isArray(v) && v.length === 3 && Number.isSafeInteger(v[0]) && Number.isSafeInteger(v[1]) && v[1] >= 0 && v[1] < 1e9 && typeof v[2] === "string" && v[2]) {
      return { at: [v[0] as number, v[1] as number], id: v[2] };
    }
  } catch {
    // falls through
  }
  throw badCursor();
}

const blocksLimit = 1000;

export class ReactorService {
  constructor(
    private readonly store: DocStore,
    private readonly queries: ReactorQueries,
    private readonly adults?: AdultVisibility,
  ) {}

  /**
   * One page of [parentPath]'s reactors, newest first. People blocked either way
   * with the caller, deleted accounts and age-hidden ones are left out of a page,
   * which can then hold fewer than [reactorPageSize]; `next` is set while the
   * unfiltered page was full.
   */
  async page(caller: Caller, parentPath: string, rawQuery: unknown): Promise<ReactorPage> {
    const parsed = reactorPageQuerySchema.safeParse(rawQuery ?? {});
    if (!parsed.success) throw fromZod(parsed.error);
    const after = parsed.data.after === undefined ? null : decodeCursor(parsed.data.after);
    const rows = await this.queries.page(parentPath, parsed.data.type, after, reactorPageSize);
    const last = rows[rows.length - 1];
    const next = rows.length >= reactorPageSize && last ? encodeCursor({ at: last.at, id: last.uid }) : null;
    const known = rows.flatMap((r) => {
      const type = storedType({ type: r.type });
      return type ? [{ uid: r.uid, type }] : [];
    });
    if (known.length === 0) return { reactors: [], next };
    const uids = known.map((r) => r.uid);
    const [profiles, blockRows, hidden] = await Promise.all([
      this.store.getAll(uids.map((u) => `profiles/${u}`), ["name", "photoUrl"]),
      this.store.list(`users/${caller.uid}/blocks`, blocksLimit),
      this.adults ? this.adults.hidden(uids) : Promise.resolve(new Set<string>()),
    ]);
    const blocked = new Set(blockRows.map((b) => b.id));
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
