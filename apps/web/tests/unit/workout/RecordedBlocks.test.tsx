import type { PublicPost } from "@stall10/shared";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// The database's rules don't know about blocks, so the website reads no route until it knows who is blocked.

const reads: string[] = [];
let answer: (v: unknown) => void = () => {};

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "me" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/posts/p" }));
vi.mock("@/lib/client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/client")>("@/lib/client")),
  callApi: (_u: unknown, path: string) => (path === "/v1/me/blocks" ? new Promise((resolve) => (answer = resolve)) : Promise.resolve({})),
}));
vi.mock("@/lib/live", () => ({ useLiveQuery: () => ({ data: [], error: null }), useLiveDoc: () => ({ data: undefined, error: null }), useChangeSignal: () => 0 }));
vi.mock("@/lib/firebase", () => ({ firestoreDb: () => ({}), firebaseAuth: () => null }));
vi.mock("firebase/firestore", async () => ({
  ...(await vi.importActual<typeof import("firebase/firestore")>("firebase/firestore")),
  doc: (_db: unknown, ...path: string[]) => path.join("/"),
  getDoc: (path: string) => (reads.push(path), Promise.resolve({ exists: () => false, data: () => undefined })),
}));

import { PostCard } from "@/components/PostCard";

const post: PublicPost = { id: "p", authorId: "blocker", authorName: "Dana", likeCount: 0, repostCount: 0, workout: { activity: "run", durationSeconds: 100, distanceKm: 1 } };

describe("a blocked author's recorded workout", () => {
  it("is never read: not before the block list arrives, and the card is gone once it has", async () => {
    render(<PostCard post={post} />);
    await act(async () => {});
    expect(screen.getByText("Dana")).toBeInTheDocument();
    expect(reads).toEqual([]);
    await act(async () => answer({ blocked: [], hidden: ["blocker"] }));
    expect(screen.queryByText("Dana")).toBeNull();
    expect(reads).toEqual([]);
  });
});
