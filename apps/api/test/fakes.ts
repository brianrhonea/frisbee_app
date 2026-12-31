import type { PersonalCipher, Sealed } from "../src/personal/cipher.js";
import { readFile, writeFile } from "node:fs/promises";
import { type CreateTeamInput, type NameListing, termsVersion } from "@stall10/shared";
import type { Caller, TokenVerifier, UserLookup } from "../src/auth.js";
import type { MediaStorage } from "../src/media/storage.js";
import type { Owner } from "../src/teams/documents.js";
import type { TeamRepository } from "../src/teams/repository.js";
import { AlreadyExists, type Data, type DocStore, deleteField, serverTime, type Tx } from "../src/store.js";

/**
 * Accepts tokens "token:<uid>[:<name>]" ("staff:<uid>" for staff) and App Check token "good".
 * These are complete accounts (the account gate: verified email, ageOk, current terms).
 * Incomplete ones, for the gate's own tests: "unverified:" (no verified email), "noage:"
 * (no ageOk claim), "noterms:" (no terms claim), "bare:" (a REST-created account: none of them),
 * "oldterms:" (agreed an older Terms version).
 */
export class FakeVerifier implements TokenVerifier {
  async verifyIdToken(token: string, checkRevoked?: boolean): Promise<Caller> {
    const [kind, uid, name] = token.split(":");
    // "revokedstaff": a staff token whose account was disabled or signed out: valid until checkRevoked looks.
    if (kind === "revokedstaff" && checkRevoked) throw new Error("id-token-revoked");
    const known = ["token", "staff", "revokedstaff", "fresh", "unverified", "noage", "noterms", "bare", "oldterms"];
    if (!kind || !known.includes(kind) || !uid) throw new Error("bad token");
    // "fresh": signed in just now (auth_time in the future of any test clock).
    return {
      uid,
      name,
      email: `${uid}@x.test`,
      emailVerified: kind !== "unverified" && kind !== "bare",
      ...(kind !== "noage" && kind !== "bare" && { ageOk: true }),
      ...(kind !== "noterms" && kind !== "bare" && { terms: kind === "oldterms" ? termsVersion - 1 : termsVersion }),
      ...((kind === "staff" || kind === "revokedstaff") && { staff: true }),
      ...(kind === "fresh" && { authTime: 9_999_999_999 }),
    };
  }

  async verifyAppCheck(token: string): Promise<void> {
    if (token !== "good") throw new Error("bad app check");
  }
}

/** Auth user records by uid; unknown users fall back to the token. */
export class FakeUsers implements UserLookup {
  records = new Map<string, { name?: string; email?: string; photoUrl?: string; createdAt?: string }>();

  async lookup(uid: string) {
    return this.records.get(uid) ?? null;
  }
  async update(uid: string, changes: { name?: string; photoUrl?: string | null }) {
    const r = { ...this.records.get(uid) };
    if (changes.name !== undefined) r.name = changes.name;
    if (changes.photoUrl !== undefined) r.photoUrl = changes.photoUrl ?? undefined;
    this.records.set(uid, r);
  }
  /** Custom claims set through the API's account gate, by uid. */
  claims = new Map<string, Record<string, unknown>>();
  async setClaims(uid: string, claims: Record<string, unknown>) {
    this.claims.set(uid, { ...this.claims.get(uid), ...claims });
  }
  disabled = new Set<string>();
  async setDisabled(uid: string, disabled: boolean) {
    if (disabled) this.disabled.add(uid);
    else this.disabled.delete(uid);
  }
}

export class FakeTeamRepository implements TeamRepository {
  muted = new Map<string, number>();
  leagues = new Map<string, boolean>();
  listings: Array<NameListing & { keywords: string[] }> = [];
  created: Array<{ id: string; input: CreateTeamInput; owner: Owner }> = [];
  /** The store deleteTeamTree clears, when a test gives one. */
  store?: FakeStore;
  deleted: string[] = [];

  async deleteTree(path: string) {
    if (!this.store) return;
    for (const k of [...this.store.docs.keys()]) if (k === path || k.startsWith(`${path}/`)) this.store.docs.delete(k);
  }

  async deleteTeamTree(teamId: string) {
    this.deleted.push(teamId);
    if (!this.store) return;
    for (const k of [...this.store.docs.keys()]) {
      if (k === `teams/${teamId}` || k.startsWith(`teams/${teamId}/`) || k === `teamDirectory/${teamId}`) this.store.docs.delete(k);
    }
  }

  async mutedUntil(uid: string) {
    return this.muted.get(uid) ?? null;
  }

  async leagueTakesTeams(id: string) {
    return this.leagues.get(id) ?? false;
  }

  async listingsWithKeywords(keywords: string[], limit: number) {
    return this.listings.filter((l) => l.keywords.some((k) => keywords.includes(k))).slice(0, limit);
  }

  async createTeam(input: CreateTeamInput, owner: Owner) {
    const id = input.id ?? `team${this.created.length + 1}`;
    if (this.created.some((c) => c.id === id)) throw new AlreadyExists(id);
    this.created.push({ id, input, owner });
    return id;
  }

  async createdBy(teamId: string) {
    const c = this.created.find((x) => x.id === teamId);
    return c ? { by: c.owner.uid } : null;
  }
}

/**
 * Documents in memory, with transactions applied all at once at the end
 * (like Firestore's: reads first, then writes; a read after a write throws). serverTime is written as
 * [now].
 */
export class FakeStore implements DocStore {
  docs = new Map<string, Data>();
  private ids = 0;

  constructor(private readonly now: () => number = Date.now) {}

  /** Seeds or reads a document. */
  put(path: string, data: Data) {
    this.docs.set(path, structuredClone(data));
  }
  doc(path: string): Data | undefined {
    return this.docs.get(path);
  }

  async get(path: string) {
    const d = this.docs.get(path);
    return d ? structuredClone(d) : null;
  }

  getAllCalls = 0;
  async getAll(paths: string[], fields?: readonly string[]) {
    this.getAllCalls++;
    const docs = await Promise.all(paths.map((p) => this.get(p)));
    if (!fields) return docs;
    return docs.map((d) => (d ? Object.fromEntries(fields.filter((f) => f in d).map((f) => [f, d[f]])) : d));
  }

  async list(collection: string, limit: number) {
    const prefix = `${collection}/`;
    return [...this.docs.entries()]
      .filter(([path]) => path.startsWith(prefix) && !path.slice(prefix.length).includes("/"))
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(0, limit)
      .map(([path, data]) => ({ id: path.slice(prefix.length), data: structuredClone(data) }));
  }

  newId(collection: string) {
    return `${collection.split("/").pop()}-new${++this.ids}`;
  }

  private stamp(v: unknown): unknown {
    if (v === serverTime) return new Date(this.now());
    if (Array.isArray(v)) return v.map((x) => this.stamp(x));
    if (v && typeof v === "object" && !(v instanceof Date)) {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, this.stamp(x)]));
    }
    return v;
  }

  /** Top-level fields of [data] onto [d]; deleteField removes one. */
  private apply(d: Data, data: Data): Data {
    const out = { ...d };
    for (const [k, v] of Object.entries(data)) {
      if (v === deleteField) delete out[k];
      else out[k] = this.stamp(v);
    }
    return out;
  }

  /** set(..., {merge: true}): nested maps merge key by key, as Firestore does; arrays and other values replace. */
  private deepMerge(d: Data, data: Data): Data {
    const out = { ...d };
    const isMap = (v: unknown): v is Data => !!v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date) && !Buffer.isBuffer(v);
    for (const [k, v] of Object.entries(data)) {
      if (v === deleteField) delete out[k];
      else if (isMap(v) && isMap(out[k])) out[k] = this.deepMerge(out[k] as Data, v);
      else out[k] = this.stamp(v);
    }
    return out;
  }

  async transact<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    const writes: Array<() => void> = [];
    const tx: Tx = {
      // Firestore rejects a read after a write in the same transaction.
      get: (path) => {
        if (writes.length) return Promise.reject(new Error(`transaction read of ${path} after a write`));
        return this.get(path);
      },
      create: (path, data) =>
        writes.push(() => {
          if (this.docs.has(path)) throw new AlreadyExists(path);
          this.docs.set(path, this.stamp(data) as Data);
        }),
      set: (path, data) => writes.push(() => this.docs.set(path, this.stamp(data) as Data)),
      update: (path, data) =>
        writes.push(() => {
          const d = this.docs.get(path);
          if (!d) throw new Error(`update of missing ${path}`);
          this.docs.set(path, this.apply(d, data));
        }),
      merge: (path, data) => writes.push(() => this.docs.set(path, this.deepMerge(this.docs.get(path) ?? {}, data))),
      delete: (path) => writes.push(() => this.docs.delete(path)),
    };
    const result = await fn(tx);
    // All or nothing, like a commit.
    const before = new Map(this.docs);
    try {
      for (const w of writes) w();
    } catch (e) {
      this.docs = before;
      throw e;
    }
    return result;
  }
}

/** Cloud Storage in memory. Signed URLs are fake ("signed:" + path). */
export class FakeMediaStorage implements MediaStorage {
  files = new Map<string, { data: Buffer; contentType?: string }>();
  signed: Array<{ path: string; contentType: string; maxBytes: number; expiresAt: Date }> = [];

  async signedUploadUrl(path: string, contentType: string, maxBytes: number, expiresAt: Date) {
    this.signed.push({ path, contentType, maxBytes, expiresAt });
    return { url: `signed:${path}`, headers: { "content-type": contentType, "x-goog-content-length-range": `0,${maxBytes}` } };
  }
  /** Each stored entry is one generation: setting a path again makes a new one. */
  private generations = new WeakMap<object, string>();
  private nextGeneration = 1;
  /** Runs just before a copy (a test re-PUTs the raw file here). */
  beforeCopy?: () => void;

  private generationOf(entry: object) {
    let g = this.generations.get(entry);
    if (!g) this.generations.set(entry, (g = String(this.nextGeneration++)));
    return g;
  }
  async stat(path: string) {
    const f = this.files.get(path);
    return f ? { size: f.data.length, generation: this.generationOf(f) } : null;
  }
  async read(path: string, bytes?: number, generation?: string) {
    const f = this.files.get(path);
    if (!f || (generation && this.generationOf(f) !== generation)) throw Object.assign(new Error(`no ${path}`), { code: 404 });
    return bytes ? f.data.subarray(0, bytes) : f.data;
  }
  async write(path: string, data: Buffer, contentType: string) {
    this.files.set(path, { data, contentType });
  }
  async copy(from: string, to: string, contentType: string, generation?: string) {
    this.beforeCopy?.();
    this.files.set(to, { data: await this.read(from, undefined, generation), contentType });
  }
  async downloadTo(path: string, file: string) {
    await writeFile(file, await this.read(path));
  }
  async uploadFrom(file: string, path: string, contentType: string) {
    this.files.set(path, { data: await readFile(file), contentType });
  }
  async delete(path: string) {
    this.files.delete(path);
  }
  async deletePrefix(prefix: string) {
    for (const k of [...this.files.keys()]) if (k.startsWith(prefix)) this.files.delete(k);
  }
  async downloadUrl(path: string) {
    return `https://dl.test/v0/b/bucket/o/${encodeURIComponent(path)}?alt=media&token=t`;
  }
}

/**
 * Reversible stand-in for Cloud KMS: base64 of "context|plaintext", so tests
 * can see that the context is checked and nothing is stored in the clear.
 */
export class FakeCipher implements PersonalCipher {
  calls = { seal: 0, open: 0 };

  async seal(plaintext: Buffer, context: string): Promise<Sealed> {
    this.calls.seal++;
    const scrambled = Buffer.from(`${context}|${plaintext.toString("utf8")}`).map((b) => b ^ 0x5a);
    return { ciphertext: Buffer.from(scrambled).toString("base64"), key: "fake-key" };
  }

  async open(sealed: Sealed, context: string): Promise<Buffer> {
    this.calls.open++;
    const raw = Buffer.from(Buffer.from(sealed.ciphertext, "base64").map((b) => b ^ 0x5a)).toString("utf8");
    if (!raw.startsWith(`${context}|`)) throw new Error("wrong context");
    return Buffer.from(raw.slice(context.length + 1), "utf8");
  }
}

/**
 * Seeds [uid]'s personal details with just a date of birth, sealed as the
 * API stores them (personalDetails/{uid}), for the club age rule.
 */
export async function seedBirthDate(store: FakeStore, cipher: PersonalCipher, uid: string, birthDate: string) {
  const path = `personalDetails/${uid}`;
  const sealed = await cipher.seal(Buffer.from(JSON.stringify({ birthDate }), "utf8"), path);
  store.put(path, { ciphertext: sealed.ciphertext, key: sealed.key, format: 1 });
}
