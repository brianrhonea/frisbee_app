// Stand-ins for what jsdom lacks, enough for lib/outbox.ts: IndexedDB (one
// object store keyed by id), Web Locks and BroadcastChannel, each shared by
// every module copy, as browser tabs share them.

type Listener = (() => void) | null;

export function fakeIndexedDb() {
  const rows = new Map<string, unknown>();
  let broken = false;
  let keeping = false;
  const later = (fn: () => void) => setTimeout(fn, 0);
  const db = {
    createObjectStore: () => undefined,
    transaction: () => {
      let failed = false;
      const tx = {
        error: null,
        onabort: null as Listener,
        oncomplete: null as Listener,
        onerror: null as Listener,
        objectStore: () => ({
          put: (v: { id: string }) => void rows.set(v.id, structuredClone(v)),
          delete: (id: string) => {
            if (!keeping) rows.delete(id);
            else failed = true;
          },
          getAll: () => {
            const req = { result: [] as unknown[], onsuccess: null as Listener, onerror: null as Listener };
            req.result = [...rows.values()].map((v) => structuredClone(v));
            later(() => req.onsuccess?.());
            return req;
          },
        }),
      };
      later(() => later(() => (failed ? tx.onerror?.() : tx.oncomplete?.())));
      return tx;
    },
  };
  return {
    rows,
    breakIt: () => void (broken = true),
    /** Deletes stop working: the rows stay and the transaction fails. */
    failDeletes: () => void (keeping = true),
    open: () => {
      if (broken) throw new Error("blocked");
      const req = { result: db, onupgradeneeded: null as Listener, onsuccess: null as Listener, onerror: null as Listener };
      later(() => req.onsuccess?.());
      return req;
    },
  };
}

export function fakeLocks() {
  const tails = new Map<string, Promise<unknown>>();
  const held: string[] = [];
  return {
    query: async () => ({ held: held.map((name) => ({ name })), pending: [] }),
    request(name: string, work: () => Promise<unknown>) {
      const run = (tails.get(name) ?? Promise.resolve()).then(async () => {
        held.push(name);
        try {
          return await work();
        } finally {
          held.splice(held.indexOf(name), 1);
        }
      });
      tails.set(name, run.catch(() => undefined));
      return run;
    },
  };
}

export function fakeChannels() {
  const open: Channel[] = [];
  class Channel {
    onmessage: ((e: { data: unknown }) => void) | null = null;
    constructor(readonly name: string) {
      open.push(this);
    }
    postMessage(data: unknown) {
      for (const c of open) if (c !== this && c.name === this.name) setTimeout(() => c.onmessage?.({ data }), 0);
    }
  }
  return Channel;
}
