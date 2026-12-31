import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/client";
import { fakeChannels, fakeIndexedDb, fakeLocks } from "./fakes";

// lib/outbox.ts: conversation messages are saved before every send and go
// one at a time per conversation, in order, in one tab at a time.
const net = vi.hoisted(() => ({
  online: true,
  listeners: new Set<() => void>(),
  calls: [] as { path: string; body: { id: string; text: string } }[],
  answer: (async () => undefined) as (body: { id: string }) => Promise<unknown>,
}));

vi.mock("@/lib/client", async () => ({
  ...(await vi.importActual<object>("@/lib/client")),
  callApi: (_u: unknown, path: string, init: { body: { id: string; text: string } }) => {
    net.calls.push({ path, body: init.body });
    return net.answer(init.body);
  },
}));
vi.mock("@/lib/firebase", () => ({ firebaseAuth: () => ({ currentUser: { uid: "me" }, onAuthStateChanged: () => () => undefined }) }));
vi.mock("@/lib/online", () => ({
  isOnline: () => net.online,
  onOnlineChange: (l: () => void) => {
    net.listeners.add(l);
    return () => net.listeners.delete(l);
  },
  reportOffline: () => setOnline(false),
  reportOnline: () => setOnline(true),
  checkOnline: async () => net.online,
}));

function setOnline(next: boolean) {
  if (net.online === next) return;
  net.online = next;
  for (const l of [...net.listeners]) l();
}

type Outbox = typeof import("@/lib/outbox");
const user = { uid: "me" } as never;
let idb: ReturnType<typeof fakeIndexedDb>;

/** A tab: its own copy of the module over the shared browser storage. */
async function tab(): Promise<Outbox> {
  vi.resetModules();
  net.listeners.clear();
  return import("@/lib/outbox");
}

const send = (box: Outbox, id: string, target = "c1", text = id) =>
  box.sendMessage(user, { kind: "directMessage", id, target, path: `/v1/conversations/${target}/messages`, body: { text, uploadIds: [] }, preview: text, fileNames: [] });

const settle = (ms = 50) => vi.advanceTimersByTimeAsync(ms);
const sentIds = () => net.calls.map((c) => c.body.id);

/** Every call waits to be answered by hand. */
function held() {
  const waiting: { id: string; ok: () => void; fail: (e: unknown) => void }[] = [];
  net.answer = (body) => new Promise((ok, fail) => waiting.push({ id: body.id, ok: () => ok(undefined), fail }));
  return waiting;
}

function view(box: Outbox) {
  const thread = renderHook(() => box.useThreadOutbox("directMessage", "c1"));
  const banner = renderHook(() => box.useOutbox());
  return { thread: () => thread.result.current, banner: () => banner.result.current };
}

beforeEach(() => {
  vi.useFakeTimers();
  idb = fakeIndexedDb();
  vi.stubGlobal("indexedDB", idb);
  vi.stubGlobal("BroadcastChannel", fakeChannels());
  Object.defineProperty(navigator, "locks", { configurable: true, value: fakeLocks() });
  net.online = true;
  net.calls = [];
  net.answer = async () => undefined;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("sending a conversation message", () => {
  it("is saved before it is sent, and is not 'waiting to send' while in flight", async () => {
    const box = await tab();
    const answers = held();
    const stored: boolean[] = [];
    const queued = vi.fn();
    box.onQueued(queued);
    const hang = net.answer;
    net.answer = (body) => {
      stored.push(idb.rows.has(body.id));
      return hang(body);
    };
    const v = view(box);
    let done!: Promise<string>;
    act(() => void (done = send(box, "a")));
    // Shown at once, before anything is awaited.
    expect(v.thread().map((j) => j.id)).toEqual(["a"]);
    await act(() => settle());
    expect(stored).toEqual([true]);
    expect(v.thread()[0]).toMatchObject({ id: "a", fresh: true });
    expect(v.banner()).toEqual([]);
    expect(queued).not.toHaveBeenCalled();
    await act(async () => {
      answers[0].ok();
      await settle();
    });
    await expect(done).resolves.toBe("sent");
    expect(idb.rows.size).toBe(0);
    // Still shown until the live list has it.
    expect(v.thread()).toMatchObject([{ id: "a", accepted: true }]);
    act(() => box.forgetSent(["a"]));
    expect(v.thread()).toEqual([]);
  });

  it("sends five quick messages in order, one at a time", async () => {
    const box = await tab();
    const answers = held();
    act(() => void ["a", "b", "c", "d", "e"].forEach((id) => void send(box, id)));
    for (let i = 0; i < 5; i++) {
      await act(() => settle());
      expect(net.calls).toHaveLength(i + 1);
      await act(async () => answers[i].ok());
    }
    await act(() => settle());
    expect(sentIds()).toEqual(["a", "b", "c", "d", "e"]);
    expect(idb.rows.size).toBe(0);
  });

  it("a slow conversation does not hold up another one", async () => {
    const box = await tab();
    held();
    act(() => {
      void send(box, "a", "c1");
      void send(box, "b", "c2");
    });
    await act(() => settle());
    expect(sentIds().sort()).toEqual(["a", "b"]);
  });

  it("never overtakes one waiting to retry after a server error", async () => {
    const box = await tab();
    let fail = true;
    net.answer = async (body) => {
      if (fail && body.id === "a") throw new ApiError("Server trouble.", 500, "internal");
    };
    const v = view(box);
    let first!: Promise<string>;
    await act(async () => {
      first = send(box, "a");
      await settle();
    });
    await expect(first).resolves.toBe("queued");
    expect(v.banner().map((j) => j.id)).toEqual(["a"]);
    let second!: Promise<string>;
    await act(async () => {
      second = send(box, "b");
      await settle();
    });
    await expect(second).resolves.toBe("queued");
    expect(sentIds()).toEqual(["a"]);
    expect(v.banner().map((j) => j.id)).toEqual(["a", "b"]);
    fail = false;
    await act(() => settle(6000));
    expect(sentIds()).toEqual(["a", "a", "b"]);
    expect(v.banner()).toEqual([]);
  });

  it("waits while offline and goes, in order, once back online", async () => {
    const box = await tab();
    const v = view(box);
    net.online = false;
    await act(async () => {
      void send(box, "a");
      void send(box, "b");
      await settle();
    });
    expect(net.calls).toEqual([]);
    expect(v.banner().map((j) => j.id)).toEqual(["a", "b"]);
    expect([...idb.rows.keys()]).toEqual(["a", "b"]);
    await act(async () => {
      setOnline(true);
      await settle();
    });
    expect(sentIds()).toEqual(["a", "b"]);
    expect(idb.rows.size).toBe(0);
  });

  it("treats a send that never answers as waiting, and sends it again under the same id", async () => {
    const box = await tab();
    let hang = true;
    net.answer = async () => {
      if (hang) return new Promise(() => undefined);
      throw new ApiError("Already there.", 409, "already_exists");
    };
    const v = view(box);
    let done!: Promise<string>;
    await act(async () => {
      done = send(box, "a");
      await settle(15_100);
    });
    await expect(done).resolves.toBe("queued");
    expect(v.banner()).toMatchObject([{ id: "a", state: "waiting" }]);
    hang = false;
    await act(async () => {
      setOnline(true);
      await settle();
    });
    expect(sentIds()).toEqual(["a", "a"]);
    // 409 already_exists counts as sent.
    expect(v.banner()).toEqual([]);
    expect(idb.rows.size).toBe(0);
  });

  it("keeps a refusal as failed, lets later ones go, and retries or deletes it", async () => {
    const box = await tab();
    let refuse = true;
    net.answer = async (body) => {
      if (refuse && body.id !== "b") throw new ApiError("Choose different words.", 400, "invalid_argument");
    };
    const v = view(box);
    let done!: Promise<string>;
    await act(async () => {
      done = send(box, "a");
      void send(box, "b");
      void send(box, "c");
      await settle();
    });
    await expect(done).resolves.toBe("failed");
    expect(sentIds()).toEqual(["a", "b", "c"]);
    expect(v.thread().filter((j) => j.state === "failed").map((j) => [j.id, j.error])).toEqual([
      ["a", "Choose different words."],
      ["c", "Choose different words."],
    ]);
    await act(async () => {
      void box.discardOutbox("c");
      await settle();
    });
    refuse = false;
    await act(async () => {
      void box.retryOutbox("a");
      await settle();
    });
    expect(sentIds()).toEqual(["a", "b", "c", "a"]);
    expect(v.banner()).toEqual([]);
    expect(idb.rows.size).toBe(0);
  });

  it("goes out on return after the tab closed mid-send", async () => {
    const first = await tab();
    held();
    // No lock survives a closed tab.
    act(() => void send(first, "a"));
    await act(() => settle());
    expect(idb.rows.has("a")).toBe(true);
    Object.defineProperty(navigator, "locks", { configurable: true, value: fakeLocks() });
    net.calls = [];
    net.answer = async () => {
      throw new ApiError("Already there.", 409, "already_exists");
    };
    const reloaded = await tab();
    const v = view(reloaded);
    await act(() => settle());
    expect(sentIds()).toEqual(["a"]);
    expect(idb.rows.size).toBe(0);
    expect(v.banner()).toEqual([]);
  });

  it("is never sent by two tabs at once", async () => {
    const answers = held();
    const one = await tab();
    const two = await tab();
    const otherTab = view(two);
    await act(() => settle());
    act(() => void send(one, "a"));
    await act(() => settle());
    expect(otherTab.thread().map((j) => j.id)).toEqual(["a"]);
    expect(otherTab.banner()).toEqual([]);
    await act(async () => {
      void two.drainOutbox();
      await settle();
    });
    expect(net.calls).toHaveLength(1);
    await act(async () => {
      answers[0].ok();
      await settle();
    });
    expect(net.calls).toHaveLength(1);
    expect(idb.rows.size).toBe(0);
    expect(otherTab.thread()).toMatchObject([{ id: "a", accepted: true }]);
  });

  it("still sends without IndexedDB", async () => {
    idb.breakIt();
    const box = await tab();
    const v = view(box);
    let done!: Promise<string>;
    await act(async () => {
      done = send(box, "a");
      await settle();
    });
    await expect(done).resolves.toBe("sent");
    expect(sentIds()).toEqual(["a"]);
    expect(v.thread()).toMatchObject([{ id: "a", accepted: true }]);
  });

  it("stops showing a queued message the live list already has", async () => {
    const box = await tab();
    net.answer = async () => {
      throw new ApiError("Server trouble.", 500, "internal");
    };
    const v = view(box);
    await act(async () => {
      void send(box, "a");
      await settle();
    });
    await act(async () => {
      box.forgetSent(["a"]);
      await settle(10_000);
    });
    expect(v.banner()).toEqual([]);
    expect(v.thread()).toEqual([]);
    expect(idb.rows.size).toBe(0);
    expect(net.calls).toHaveLength(1);
  });

  it("sends a team room's messages the same way, apart from other rooms", async () => {
    const box = await tab();
    const answers = held();
    const room = (id: string, target: string) =>
      box.sendMessage(user, { kind: "teamChat", id, target, path: "/v1/x", body: { text: id }, preview: id, fileNames: [] });
    act(() => {
      void room("a", "t/r1");
      void room("b", "t/r1");
      void room("c", "t/r2");
    });
    await act(() => settle());
    expect(sentIds().sort()).toEqual(["a", "c"]);
    await act(async () => answers.find((w) => w.id === "a")!.ok());
    await act(() => settle());
    expect(sentIds().at(-1)).toBe("b");
  });

  it("leaves other kinds as they were: a direct first send, nothing saved unless it fails", async () => {
    const box = await tab();
    await act(async () => {
      const done = box.submitOutbox(user, { kind: "userPost", id: "t1", target: "me", label: "Post", path: "/v1/x", body: { text: "hi" }, preview: "hi" });
      await settle();
      await expect(done).resolves.toBe("sent");
    });
    expect(idb.rows.size).toBe(0);
    net.answer = async () => {
      throw new ApiError("No.", 400, "invalid_argument");
    };
    await act(async () => {
      const refused = box.submitOutbox(user, { kind: "userPost", id: "t2", target: "me", label: "Post", path: "/v1/x", body: { text: "hi" }, preview: "hi" });
      const check = expect(refused).rejects.toThrow("No.");
      await settle();
      await check;
    });
    expect(idb.rows.size).toBe(0);
  });
});
