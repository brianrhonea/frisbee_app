import { act, render } from "@testing-library/react";
import type { User } from "firebase/auth";
import { describe, expect, it, vi } from "vitest";

// Routes read for a member are forgotten when they sign out or another signs in.

let tell: (user: User | null) => void = () => {};
vi.mock("firebase/auth", () => ({ onAuthStateChanged: (_auth: unknown, next: typeof tell) => ((tell = next), () => {}) }));
vi.mock("@/lib/firebase", () => ({ firebaseAuth: () => ({}) }));
vi.mock("@/lib/warmApi", () => ({ warmApi: () => {} }));

import { AuthProvider } from "@/components/AuthProvider";
import { keepRoute, keptRoute } from "@/lib/routeCache";

const route = { points: [[1, 2], [3, 4]] as [number, number][] };

describe("the routes kept in memory", () => {
  it.each([
    ["signing out", null],
    ["another member signing in", { uid: "b" } as User],
  ])("go on %s", async (_name, next) => {
    render(<AuthProvider>x</AuthProvider>);
    await act(async () => tell({ uid: "a" } as User));
    keepRoute("a", "p", route);
    await act(async () => tell({ uid: "a" } as User));
    expect(keptRoute("a", "p")).toEqual(route);
    await act(async () => tell(next));
    expect(keptRoute("a", "p")).toBeUndefined();
  });

  it("aren't dropped by the first answer of a page with nobody signed in (the preview page)", async () => {
    keepRoute("preview", "p", route);
    render(<AuthProvider>x</AuthProvider>);
    await act(async () => tell(null));
    expect(keptRoute("preview", "p")).toEqual(route);
  });
});
