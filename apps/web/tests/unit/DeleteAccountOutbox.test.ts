import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Deleting the account throws its queue away, without asking, only once deletion succeeded.
const did = vi.hoisted(() => ({ order: [] as string[], remove: vi.fn(), deleteUser: vi.fn() }));

vi.mock("firebase/app", () => ({ getApps: () => [{}], initializeApp: () => ({}) }));
vi.mock("firebase/auth", () => ({
  getAuth: () => ({ currentUser: { uid: "me" } }),
  connectAuthEmulator: () => undefined,
  deleteUser: (u: unknown) => did.deleteUser(u),
  signOut: async () => void did.order.push("signOut"),
}));
vi.mock("firebase/functions", () => ({ getFunctions: () => ({}), connectFunctionsEmulator: () => undefined, httpsCallable: () => did.remove }));
vi.mock("@/lib/outbox", () => ({ purgeOutbox: async (uid: string) => void did.order.push(`purge ${uid}`) }));

async function load() {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_FIREBASE_API_KEY", "demo-key");
  vi.stubEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID", "demo-stall10");
  return (await import("@/lib/firebase")).deleteOwnAccount;
}

beforeEach(() => {
  did.order = [];
  did.remove.mockReset().mockImplementation(async () => void did.order.push("deleted"));
  did.deleteUser.mockReset().mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe("deleting the account", () => {
  it("clears the queue after the deletion, then signs out", async () => {
    await (await load())({ loginOnlyFallback: false });
    expect(did.order).toEqual(["deleted", "purge me", "signOut"]);
  });

  it("keeps the queue when the deletion fails", async () => {
    did.remove.mockRejectedValue(new Error("no"));
    await expect((await load())({ loginOnlyFallback: false })).rejects.toThrow("no");
    expect(did.order).toEqual([]);
  });

  it("a new account's login-only removal clears it too", async () => {
    did.remove.mockRejectedValue(new Error("unreachable"));
    await (await load())();
    expect(did.order).toEqual(["purge me", "signOut"]);
  });

  it("but not when that removal fails as well", async () => {
    did.remove.mockRejectedValue(new Error("unreachable"));
    did.deleteUser.mockRejectedValue(new Error("no"));
    await (await load())();
    expect(did.order).toEqual(["signOut"]);
  });
});
