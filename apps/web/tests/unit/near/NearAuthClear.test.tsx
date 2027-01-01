import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

let changed: (u: { uid: string } | null) => void;
vi.mock("firebase/auth", () => ({
  onAuthStateChanged: (_a: unknown, cb: typeof changed) => {
    changed = cb;
    return () => {};
  },
}));
vi.mock("@/lib/firebase", () => ({ firebaseAuth: () => ({ currentUser: { uid: "me" } }) }));
vi.mock("@/lib/warmApi", () => ({ warmApi: () => {} }));

import { AuthProvider } from "@/components/AuthProvider";
import { loadPrefs, savePrefs } from "@/lib/nearbyPrefs";

describe("the chosen place goes at sign-out", () => {
  it("through the sign-in provider, which every open tab runs", () => {
    render(<AuthProvider>x</AuthProvider>);
    act(() => changed({ uid: "me" }));
    savePrefs("me", { mode: "chosen", place: { id: "p", label: "Denver, CO" }, miles: 50, at: 0 });
    expect(loadPrefs("me").place).not.toBeNull();
    act(() => changed(null));
    expect(loadPrefs("me")).toMatchObject({ place: null, miles: 25 });
  });

  it("a late answer after sign-out is not saved", () => {
    savePrefs("someone-else", { mode: "chosen", place: { id: "p", label: "Denver, CO" }, miles: 50, at: 0 });
    expect(loadPrefs("someone-else").place).toBeNull();
  });
});
