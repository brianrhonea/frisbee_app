import { act, render, screen } from "@testing-library/react";
import type { User } from "firebase/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";

// QA (RX1/CS1): unsent comment drafts of the Home sheet (a post's and a team post's) are forgotten the moment that member
// signs out, or another member signs in, through the REAL AuthProvider auth listener (not by calling clearDrafts directly).

const authCallbacks: Array<(u: User | null) => void> = [];
vi.mock("@/lib/firebase", () => ({ firebaseAuth: () => ({ currentUser: null }) }));
vi.mock("firebase/auth", () => ({
  onAuthStateChanged: (_a: unknown, cb: (u: User | null) => void) => {
    authCallbacks.push(cb);
    return () => {};
  },
}));
vi.mock("@/lib/warmApi", () => ({ warmApi: () => () => {} }));

import { AuthProvider, useAuth } from "@/components/AuthProvider";
import { loadDraft, saveDraft } from "@/lib/drafts";

const ada = { uid: "ada" } as User;
const ben = { uid: "ben" } as User;

function Who() {
  const { user } = useAuth();
  return <p>{user === undefined ? "loading" : user ? user.uid : "signed-out"}</p>;
}
const mount = () =>
  render(
    <AuthProvider>
      <Who />
    </AuthProvider>,
  );
const emit = (u: User | null) => act(() => authCallbacks.forEach((cb) => cb(u)));

beforeEach(() => {
  localStorage.clear();
  authCallbacks.length = 0;
});

describe("comment drafts and sign-out", () => {
  it("signing out forgets a post's and a team post's unsent comment", () => {
    mount();
    emit(ada);
    saveDraft("ada", "post_comment_p1", "left on a post");
    saveDraft("ada", "team_post_comment_t1_p9", "left on a team post");
    expect(loadDraft("ada", "post_comment_p1")).toBe("left on a post");
    emit(null);
    expect(screen.getByText("signed-out")).toBeInTheDocument();
    expect(loadDraft("ada", "post_comment_p1")).toBe("");
    expect(loadDraft("ada", "team_post_comment_t1_p9")).toBe("");
    expect(Object.keys(localStorage).filter((k) => k.includes("ada"))).toEqual([]);
  });

  it("another member signing in on the same browser clears the first one's drafts and keeps their own", () => {
    mount();
    emit(ada);
    saveDraft("ada", "post_comment_p1", "ada's");
    emit(ben);
    saveDraft("ben", "post_comment_p1", "ben's");
    expect(loadDraft("ada", "post_comment_p1")).toBe("");
    expect(loadDraft("ben", "post_comment_p1")).toBe("ben's");
  });

  it("the same member's token refresh (same uid again) keeps the draft", () => {
    mount();
    emit(ada);
    saveDraft("ada", "post_comment_p1", "keep me");
    emit(ada);
    expect(loadDraft("ada", "post_comment_p1")).toBe("keep me");
  });

  it("a draft is never read across members", () => {
    saveDraft("ada", "post_comment_p1", "ada's");
    expect(loadDraft("ben", "post_comment_p1")).toBe("");
  });
});
