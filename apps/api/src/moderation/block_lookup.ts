import type { DocStore } from "../store.js";

/**
 * Which of some people the caller has a block with, either way (`users/{caller}/blocks/{id}`, as
 * refuseBlocked reads it). One batched read of just the ids asked about, never a capped list of every
 * block (a caller with more than 1,000 blocks must still have each of them honoured), and each answer
 * is kept for [ttlMs] per caller and person, at most [max] answers (the oldest go first), so a feed
 * that asks again every few seconds doesn't re-read. A block made in the last minute may take that long
 * to show here (contract reactions-and-home-feed section 8b).
 */
export class BlockLookup {
  private readonly seen = new Map<string, { at: number; blocked: boolean }>();

  constructor(
    private readonly store: DocStore,
    private readonly ttlMs = 60_000,
    private readonly max = 20_000,
    private readonly now: () => number = Date.now,
  ) {}

  /** The ones of [ids] that [caller] and they have blocked either way. */
  async among(caller: string, ids: readonly string[]): Promise<Set<string>> {
    const at = this.now();
    const out = new Set<string>();
    const ask: string[] = [];
    for (const id of new Set(ids)) {
      if (!id || id === caller) continue;
      const hit = this.seen.get(`${caller}/${id}`);
      if (hit && at - hit.at < this.ttlMs) {
        if (hit.blocked) out.add(id);
      } else {
        ask.push(id);
      }
    }
    if (ask.length === 0) return out;
    const found = await this.store.getAll(ask.map((id) => `users/${caller}/blocks/${id}`), ["mine"]);
    ask.forEach((id, i) => {
      const blocked = found[i] != null;
      const key = `${caller}/${id}`;
      this.seen.delete(key);
      this.seen.set(key, { at, blocked });
      if (blocked) out.add(id);
    });
    while (this.seen.size > this.max) this.seen.delete(this.seen.keys().next().value as string);
    return out;
  }
}
