import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/client";
import { fakeChannels, fakeIndexedDb, fakeLocks } from "./fakes";

// Signing out with unsent messages (lib/signOut.ts, purgeOutbox in lib/outbox.ts).
const net = vi.hoisted(() => ({
  online: true,
  listeners: new Set<() => void>(),
  uid: "me" as string | null,
  calls: [] as { uid: string; path: string; id: string; signal?: AbortSignal }[],
  answer: (async () => undefined) as (body: { id: string }) => Promise<unknown>,
}));
const signOut = vi.hoisted(() => vi.fn());

vi.mock("@/lib/client", async () => ({
  ...(await vi.importActual<object>("@/lib/client")),
  callApi: (u: { uid: string }, path: string, init: { body: { id: string }; signal?: AbortSignal }) => {
    net.calls.push({ uid: u.uid, path, id: init.body.id, signal: init.signal });
    return net.answer(init.body);
  },
}));
vi.mock("@/lib/firebase", () => {
  const auth = {
    get currentUser() {
      return net.uid ? { uid: net.uid } : null;
    },
    onAuthStateChanged: () => () => undefined,
  };
  return { firebaseAuth: () => auth };
});
vi.mock("firebase/auth", () => ({ signOut: (...a: unknown[]) => signOut(...a) }));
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

let idb: ReturnType<typeof fakeIndexedDb>;

/** A tab: its own copy of the modules over the shared browser storage. */
async function tab() {
  vi.resetModules();
  net.listeners.clear();
  const box = await import("@/lib/outbox");
  const out = await import("@/lib/signOut");
  const dialog = await import("@/components/ui/ConfirmDialog");
  return { ...box, ...out, ...dialog };
}
type Tab = Awaited<ReturnType<typeof tab>>;

const settle = (ms = 50) => act(() => vi.advanceTimersByTimeAsync(ms));
const user = (uid = "me") => ({ uid }) as never;

async function message(t: Tab, id: string, uid = "me") {
  await act(async () => {
    void t.sendMessage(user(uid), { kind: "directMessage", id, target: "c1", path: "/v1/conversations/c1/messages", body: { text: id }, preview: id, fileNames: [] });
    await vi.advanceTimersByTimeAsync(50);
  });
}

async function post(t: Tab, id: string) {
  let done!: Promise<string>;
  await act(async () => {
    done = t.submitOutbox(user(), { kind: "userPost", id, target: "posts", label: "Post", path: "/v1/posts", body: {}, preview: id });
    done.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(50);
  });
  return { done };
}

/** A Log out button, as every page's is wired. */
function button(t: Tab) {
  function Out() {
    const out = t.useSignOut();
    return (
      <button type="button" onClick={() => void out()}>
        Log out
      </button>
    );
  }
  render(
    <t.ConfirmProvider>
      <Out />
    </t.ConfirmProvider>,
  );
}

async function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
  await settle();
}

const banner = (t: Tab) => {
  const h = renderHook(() => t.useOutbox());
  return () => h.result.current.map((j) => j.id);
};
const rows = () => [...idb.rows.keys()];

/** Every call waits to be answered by hand. */
function held() {
  const waiting: { ok: () => void; fail: (e: unknown) => void }[] = [];
  net.answer = () => new Promise((ok, fail) => waiting.push({ ok: () => ok(undefined), fail }));
  return waiting;
}
const serverTrouble = () => new ApiError("Server trouble.", 500, "internal");

beforeEach(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  vi.useFakeTimers();
  idb = fakeIndexedDb();
  vi.stubGlobal("indexedDB", idb);
  vi.stubGlobal("BroadcastChannel", fakeChannels());
  Object.defineProperty(navigator, "locks", { configurable: true, value: fakeLocks() });
  localStorage.clear();
  net.online = true;
  net.uid = "me";
  net.calls = [];
  net.answer = async () => undefined;
  signOut.mockReset().mockImplementation(async () => {
    net.uid = null;
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("signing out", () => {
  it("with nothing waiting signs out at once, with no question", async () => {
    const t = await tab();
    button(t);
    await click("Log out");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("with one unsent message asks; staying keeps everything", async () => {
    const t = await tab();
    const shown = banner(t);
    net.online = false;
    await message(t, "a");
    button(t);
    await click("Log out");
    expect(screen.getByRole("dialog", { name: "Sign out and delete unsent messages?" })).toBeInTheDocument();
    expect(screen.getByText("You have 1 unsent message. It'll be deleted from this device.")).toBeInTheDocument();
    // Destructive: the first focus is on staying.
    expect(screen.getByRole("button", { name: "Stay signed in" })).toHaveFocus();
    await click("Stay signed in");
    expect(signOut).not.toHaveBeenCalled();
    expect(rows()).toEqual(["a"]);
    expect(shown()).toEqual(["a"]);
  });

  it("confirmed, deletes this person's waiting and failed items and nobody else's", async () => {
    const t = await tab();
    const shown = banner(t);
    net.online = false;
    net.uid = "other";
    await message(t, "theirs", "other");
    net.uid = "me";
    await act(async () => setOnline(true));
    net.answer = async () => {
      throw new ApiError("Choose different words.", 400, "invalid_argument");
    };
    net.calls = [];
    await message(t, "refused");
    await act(async () => setOnline(false));
    await message(t, "waiting");
    await post(t, "p");
    expect(rows().sort()).toEqual(["p", "refused", "theirs", "waiting"]);
    button(t);
    await click("Log out");
    expect(screen.getByRole("dialog", { name: "Sign out and delete unsent items?" })).toBeInTheDocument();
    expect(screen.getByText("You have 3 unsent items. They'll be deleted from this device.")).toBeInTheDocument();
    await click("Sign out and delete");
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(rows()).toEqual(["theirs"]);
    expect(shown()).toEqual([]);
  });

  it("another account's queue is neither counted nor shown in a question", async () => {
    const t = await tab();
    net.online = false;
    net.uid = "other";
    await message(t, "theirs", "other");
    net.uid = "me";
    button(t);
    await click("Log out");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(signOut).toHaveBeenCalled();
    expect(rows()).toEqual(["theirs"]);
  });

  it.each([
    ["then fails", (w: ReturnType<typeof held>) => w[0].fail(serverTrouble())],
    ["then goes through", (w: ReturnType<typeof held>) => w[0].ok()],
  ])("stops a message on its way, which %s without coming back", async (_name, finish) => {
    const t = await tab();
    const answers = held();
    const thread = renderHook(() => t.useThreadOutbox("directMessage", "c1"));
    await message(t, "a");
    await message(t, "b");
    button(t);
    await click("Log out");
    expect(screen.getByText("You have 2 unsent messages. They'll be deleted from this device.")).toBeInTheDocument();
    await click("Sign out and delete");
    expect(net.calls[0].signal?.aborted).toBe(true);
    await act(async () => finish(answers));
    await settle(400_000);
    net.uid = "me";
    await act(async () => void t.drainOutbox());
    await settle();
    expect(net.calls.map((c) => c.id)).toEqual(["a"]);
    expect(rows()).toEqual([]);
    expect(thread.result.current).toEqual([]);
  });

  it("a post on its first way out is not saved if it fails after the sign-out", async () => {
    const t = await tab();
    net.online = false;
    await message(t, "a");
    await act(async () => setOnline(true));
    await settle();
    net.answer = async () => {
      throw serverTrouble();
    };
    await message(t, "b");
    const answers = held();
    const { done } = await post(t, "p");
    button(t);
    await click("Log out");
    await click("Sign out and delete");
    await act(async () => answers.at(-1)!.fail(serverTrouble()));
    await expect(done).rejects.toMatchObject({ code: "signed_out" });
    expect(rows()).toEqual([]);
  });

  it("a post on its first way out is asked about, then stopped and not saved", async () => {
    const t = await tab();
    const answers = held();
    const { done } = await post(t, "p");
    button(t);
    await click("Log out");
    expect(screen.getByText("You have 1 unsent item. It'll be deleted from this device.")).toBeInTheDocument();
    await click("Stay signed in");
    expect(signOut).not.toHaveBeenCalled();
    expect(net.calls[0]!.signal?.aborted).toBe(false);

    await click("Log out");
    await click("Sign out and delete");
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(net.calls[0]!.signal?.aborted).toBe(true);
    await act(async () => answers[0]!.fail(new Error("aborted")));
    await expect(done).rejects.toMatchObject({ code: "signed_out" });
    expect(rows()).toEqual([]);
    expect(net.online).toBe(true);
  });

  it("stops another open tab's post on its first way out, and that tab doesn't save it", async () => {
    const one = await tab();
    const two = await tab();
    // Opens both tabs' channels.
    void one.submitOutbox(user(), { kind: "userPost", id: "x", target: "posts", label: "Post", path: "/v1/posts", body: {}, preview: "x" });
    await settle();
    await (await post(two, "y")).done;
    net.calls = [];
    const answers = held();
    const { done } = await post(two, "p");
    void one.purgeOutbox("me");
    await settle();
    expect(net.calls[0]!.signal?.aborted).toBe(true);
    await act(async () => answers[0]!.fail(new Error("aborted")));
    await expect(done).rejects.toMatchObject({ code: "signed_out" });
    expect(rows()).toEqual([]);
  });

  it("asks about another open tab's post on its first way out, and stops it there", async () => {
    const one = await tab();
    const two = await tab();
    await (await post(one, "x")).done;
    await (await post(two, "y")).done;
    net.calls = [];
    const answers = held();
    const { done } = await post(two, "p");
    button(one);
    await click("Log out");
    expect(screen.getByText("You have 1 unsent item. It'll be deleted from this device.")).toBeInTheDocument();
    await click("Sign out and delete");
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(net.calls[0]!.signal?.aborted).toBe(true);
    await act(async () => answers[0]!.fail(new Error("aborted")));
    await expect(done).rejects.toMatchObject({ code: "signed_out" });
    expect(rows()).toEqual([]);
  });

  it("a post that got through is not asked about", async () => {
    const t = await tab();
    await (await post(t, "p")).done;
    button(t);
    await click("Log out");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("a post whose photos finish after the sign-out is never sent", async () => {
    const t = await tab();
    net.uid = null;
    const { done } = await post(t, "p");
    await expect(done).rejects.toMatchObject({ code: "signed_out" });
    expect(net.calls).toEqual([]);
    expect(rows()).toEqual([]);
  });

  it("reaches another open tab, including what that tab is sending", async () => {
    const one = await tab();
    const two = await tab();
    const answers = held();
    const otherShown = banner(two);
    await settle();
    await message(two, "a");
    await message(two, "b");
    button(one);
    await click("Log out");
    await click("Sign out and delete");
    expect(net.calls[0].signal?.aborted).toBe(true);
    await act(async () => answers[0].fail(serverTrouble()));
    await settle(400_000);
    // Even signed in again, the other tab has nothing left to send.
    net.uid = "me";
    await act(async () => void two.drainOutbox());
    await settle();
    expect(net.calls.map((c) => c.id)).toEqual(["a"]);
    expect(otherShown()).toEqual([]);
    expect(rows()).toEqual([]);
  });

  it("holds for a tab that never hears the message", async () => {
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        postMessage() {}
      },
    );
    const one = await tab();
    const two = await tab();
    const answers = held();
    await message(two, "a");
    await message(two, "b");
    void one.purgeOutbox("me");
    await settle();
    await act(async () => answers[0].fail(serverTrouble()));
    await settle(400_000);
    expect(net.calls.map((c) => c.id)).toEqual(["a"]);
    expect(rows()).toEqual([]);
  });

  it("still signs out when the queue can't be deleted, and never sends what's left", async () => {
    const t = await tab();
    net.online = false;
    await message(t, "a");
    idb.failDeletes();
    button(t);
    await click("Log out");
    await click("Sign out and delete");
    expect(signOut).toHaveBeenCalled();
    expect(rows()).toEqual(["a"]);
    for (const who of ["other", "me"]) {
      net.uid = who;
      net.online = true;
      const later = await tab();
      const shown = banner(later);
      await settle(10_000);
      expect(shown()).toEqual([]);
    }
    expect(net.calls).toEqual([]);
  });

  it("isn't held up by storage that never answers", async () => {
    const t = await tab();
    net.online = false;
    await message(t, "a");
    button(t);
    await click("Log out");
    vi.stubGlobal("indexedDB", { open: () => ({}) });
    await click("Sign out and delete");
    await settle(10_000);
    expect(signOut).toHaveBeenCalled();
  });

  it("leaves the same person able to queue again afterwards", async () => {
    const t = await tab();
    net.online = false;
    await message(t, "a");
    button(t);
    await click("Log out");
    await click("Sign out and delete");
    net.uid = "me";
    await message(t, "b");
    expect(rows()).toEqual(["b"]);
    await act(async () => setOnline(true));
    await settle();
    expect(net.calls.map((c) => c.id)).toEqual(["b"]);
    expect(rows()).toEqual([]);
  });

  it("leaves a newly signed-in person alone if the account changed while the question was up", async () => {
    const t = await tab();
    net.online = false;
    await message(t, "a");
    button(t);
    await click("Log out");
    net.uid = "other";
    await click("Sign out and delete");
    expect(signOut).not.toHaveBeenCalled();
    expect(rows()).toEqual(["a"]);
  });

  it("a session that ends by itself keeps the queue, for that account only", async () => {
    const t = await tab();
    net.online = false;
    await message(t, "a");
    net.uid = "other";
    await act(async () => setOnline(true));
    await settle();
    expect(net.calls).toEqual([]);
    expect(rows()).toEqual(["a"]);
    net.uid = "me";
    await act(async () => void t.drainOutbox());
    await settle();
    expect(net.calls).toMatchObject([{ uid: "me", id: "a" }]);
  });
});

describe("a stored item's address", () => {
  it.each(["https://evil.example/v1/posts", "//evil.example/v1/posts", "/v1/../admin", "/v1/%2e%2e/admin"])("%s is dropped, not sent", async (path) => {
    idb.rows.set("bad", { id: "bad", uid: "me", kind: "userPost", createdAt: new Date().toISOString(), target: "posts", label: "Post", state: "waiting", attempts: 0, nextTryAt: null, error: null, path, body: { id: "bad" }, preview: "bad", files: 0 });
    const t = await tab();
    const shown = banner(t);
    await settle();
    expect(net.calls).toEqual([]);
    expect(rows()).toEqual([]);
    expect(shown()).toEqual([]);
  });
});
