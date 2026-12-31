// The "who reacted" page marker (contract reactions-and-home-feed section 8b). A page ends at the
// last row read before the block and age filters, which may be someone the caller blocked, so the
// marker must not show a uid: it is the position (createdAt seconds, nanoseconds, id) encrypted and
// authenticated with AES-256-GCM under a key derived (HMAC, with its own label) from a secret the API
// already has, so it can't be read or forged. Anything else, or any position out of range, is a 400.
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { ApiError } from "../errors.js";
import { isDocId } from "../ids.js";
import type { ReactionCursor } from "./reactors.js";

const ivBytes = 12;
const tagBytes = 16;
/** Firestore's Timestamp range (0001-01-01 to 9999-12-31, in seconds). */
const minSeconds = -62_135_596_800;
const maxSeconds = 253_402_300_799;

const badCursor = () => new ApiError("invalid_argument", "That page marker isn't valid.");

export class CursorCodec {
  private readonly key: Buffer;

  /**
   * [secret]: a server-side secret every instance shares (the API's WEB_SERVER_KEY). Without one (local runs
   * and tests) a random key per process is used, so markers last only as long as the process does.
   */
  constructor(secret?: string) {
    const material = secret?.trim() ? secret.trim() : randomBytes(32).toString("hex");
    this.key = createHmac("sha256", material).update("hylite/reactor-cursor/v1").digest();
  }

  /**
   * [context] (`parentPath|type or all|caller uid`) is authenticated with the marker but not stored in it, so a
   * marker only opens the list, filter and person it was made for (security review P3-1).
   */
  encode(c: ReactionCursor, context: string): string {
    const iv = randomBytes(ivBytes);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv, { authTagLength: tagBytes });
    cipher.setAAD(Buffer.from(context, "utf8"));
    const sealed = Buffer.concat([cipher.update(JSON.stringify([c.at[0], c.at[1], c.id]), "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64url");
  }

  /** The position in [raw], or a 400 for anything that isn't a marker this server made for [context]. */
  decode(raw: string, context: string): ReactionCursor {
    try {
      const bytes = Buffer.from(raw, "base64url");
      if (bytes.length <= ivBytes + tagBytes) throw badCursor();
      const decipher = createDecipheriv("aes-256-gcm", this.key, bytes.subarray(0, ivBytes), { authTagLength: tagBytes });
      decipher.setAAD(Buffer.from(context, "utf8"));
      decipher.setAuthTag(bytes.subarray(ivBytes, ivBytes + tagBytes));
      const text = Buffer.concat([decipher.update(bytes.subarray(ivBytes + tagBytes)), decipher.final()]).toString("utf8");
      const v = JSON.parse(text) as unknown;
      if (
        Array.isArray(v) &&
        v.length === 3 &&
        Number.isSafeInteger(v[0]) &&
        v[0] >= minSeconds &&
        v[0] <= maxSeconds &&
        Number.isSafeInteger(v[1]) &&
        v[1] >= 0 &&
        v[1] < 1e9 &&
        isDocId(v[2])
      ) {
        return { at: [v[0] as number, v[1] as number], id: v[2] as string };
      }
    } catch {
      // falls through
    }
    throw badCursor();
  }
}
