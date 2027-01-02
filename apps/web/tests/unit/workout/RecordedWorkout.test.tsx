import type { PublicPost } from "@stall10/shared";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Recorded workouts on post cards: the map for members, never for visitors; the route is read, never sent.

let user: { uid: string; displayName?: string } | null | undefined;
let stored: () => Promise<unknown>;
/** The route document, posts/{id}/private/route. Missing unless a test says otherwise. */
let apart: () => Promise<unknown>;
const reads: string[] = [];
const patched: Array<{ path: string; body: Record<string, unknown> }> = [];

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/home" }));
vi.mock("@/lib/client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/client")>("@/lib/client")),
  callApi: (_u: unknown, path: string, opts?: { method?: string; body: Record<string, unknown> }) => {
    if (opts?.method === "PATCH") patched.push({ path, body: opts.body });
    return Promise.resolve({ tournaments: [], id: "p", images: [] });
  },
}));
vi.mock("@/lib/live", () => ({ useLiveQuery: () => ({ data: [], error: null }), useLiveDoc: () => ({ data: undefined, error: null }), useChangeSignal: () => 0 }));
vi.mock("@/lib/firebase", () => ({ firestoreDb: () => ({}), firebaseAuth: () => null }));
vi.mock("firebase/firestore", async () => ({
  ...(await vi.importActual<typeof import("firebase/firestore")>("firebase/firestore")),
  doc: (_db: unknown, ...path: string[]) => path.join("/"),
  getDoc: (path: string) => (reads.push(path), (path.endsWith("/private/route") ? apart : stored)().then((data) => ({ exists: () => data !== undefined, data: () => data }))),
}));

import { Composer } from "@/components/Composer";
import { PostCard } from "@/components/PostCard";
import { forgetRoutes } from "@/lib/routeCache";

const path = "_p~iF~ps|U_ulLnnqC_mqNvxq`@";
const withRoute = () => Promise.resolve({ workout: { route: { path, elevationGainM: 50 } } });
const missing = () => Promise.resolve(undefined);
const failed = (code: string) => () => Promise.reject(Object.assign(new Error(code), { code }));
const routeDoc = (id: string) => `posts/${id}/private/route`;
/** Both places, in the order they're asked when the route document has nothing. */
const both = (id: string) => [routeDoc(id), `posts/${id}`];
let n = 0;
const recorded = (over: Partial<PublicPost> = {}): PublicPost => ({
  id: `r${++n}`,
  authorId: "a",
  authorName: "Ada",
  kind: "workout",
  likeCount: 0,
  repostCount: 0,
  workout: { activity: "run", durationMinutes: 25, durationSeconds: 1458, distanceKm: 5, exercises: [{ name: "Strides", sets: 4 }] },
  ...over,
});
const map = () => screen.queryByRole("img", { name: /^Map of/ });
const stats = () => Array.from(document.querySelectorAll(".recorded-stats div")).map((d) => `${d.querySelector("dt")!.textContent} ${d.querySelector("dd")!.textContent}`);

beforeEach(() => {
  user = { uid: "me", displayName: "Sam" };
  stored = withRoute;
  apart = missing;
  reads.length = 0;
  patched.length = 0;
});

describe("a recorded workout", () => {
  it("a member sees the map, the app's numbers, the exercises and the credit", async () => {
    const post = recorded();
    render(<PostCard post={post} />);
    // The tiles come a tick after the box: once it has been measured.
    await waitFor(() => expect(map()?.querySelector("img")).toBeTruthy());
    expect(map()).toHaveAccessibleName("Map of a 3.11 mi run");
    expect(reads).toEqual(both(post.id!));
    expect(stats()).toEqual(["Distance 3.11 mi", "Time 24:18", "Pace 7:49 /mi", "Elev gain 164 ft"]);
    expect(screen.getByText("Run")).toBeInTheDocument();
    expect(screen.getByText(/Strides/)).toBeInTheDocument();
    const credit = screen.getByRole("link", { name: "© OpenStreetMap contributors" });
    expect(credit).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
    const tiles = map()!.querySelectorAll("img");
    expect(tiles.length).toBeGreaterThan(0);
    for (const t of tiles) {
      expect(t).toHaveAttribute("referrerpolicy", "strict-origin");
      expect(t).toHaveAttribute("alt", "");
    }
  });

  it("a tile that fails is hidden and the line stays", async () => {
    render(<PostCard post={recorded()} />);
    await waitFor(() => expect(map()?.querySelector("img")).toBeTruthy());
    const tile = map()!.querySelector("img")!;
    fireEvent.error(tile);
    expect(tile.style.visibility).toBe("hidden");
    expect(map()!.querySelector(".route-line")!.getAttribute("d")).toMatch(/^M/);
  });

  it("a visitor gets no map and nothing is read, even if a route were sent", async () => {
    user = null;
    const post = recorded();
    (post.workout as Record<string, unknown>).route = { path };
    render(<PostCard post={post} />);
    await act(async () => {});
    expect(map()).toBeNull();
    expect(document.querySelector("img[src*='openstreetmap']")).toBeNull();
    expect(screen.queryByRole("link", { name: /OpenStreetMap/ })).toBeNull();
    expect(reads).toEqual([]);
    expect(stats()).toEqual(["Distance 3.11 mi", "Time 24:18", "Pace 7:49 /mi"]);
  });

  it("no map while the session is still being restored", async () => {
    user = undefined;
    render(<PostCard post={recorded()} />);
    await act(async () => {});
    expect(map()).toBeNull();
    expect(reads).toEqual([]);
  });

  it("never draws a route from the post the server sent", async () => {
    stored = () => Promise.resolve({ workout: {} });
    const post = recorded();
    (post.workout as Record<string, unknown>).route = { path };
    render(<PostCard post={post} />);
    await act(async () => {});
    expect(map()).toBeNull();
  });

  it.each([
    ["no route", () => Promise.resolve({ workout: {} })],
    ["a broken path", () => Promise.resolve({ workout: { route: { path: "~~~" } } })],
    ["an empty path", () => Promise.resolve({ workout: { route: { path: "" } } })],
    ["a refused read", failed("permission-denied")],
  ])("%s: no map and no space kept, and the post is fine", async (_name, read) => {
    stored = read;
    render(<PostCard post={recorded()} />);
    await act(async () => {});
    expect(map()).toBeNull();
    expect(document.querySelector(".recorded")!.children).toHaveLength(1);
    expect(stats()).toContain("Time 24:18");
  });

  it("time and distance with no route: the numbers alone, no map or space, and the same while editing", async () => {
    stored = () => Promise.resolve({ workout: { durationSeconds: 1458, distanceKm: 5 } });
    const post = recorded({ authorId: "me", body: "old" });
    const first = render(<PostCard post={post} />);
    await act(async () => {});
    const bare = () => {
      expect(map()).toBeNull();
      expect(document.querySelector(".recorded")!.firstElementChild).toHaveClass("recorded-body");
      expect(stats()).toEqual(["Distance 3.11 mi", "Time 24:18", "Pace 7:49 /mi"]);
      expect(document.querySelector(".recorded")!.textContent).not.toMatch(/hidden|start|route|map/i);
    };
    bare();
    fireEvent.click(screen.getByText("Edit", { selector: "button" }));
    bare();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
    expect(patched[0]!.body).not.toHaveProperty("workout");
    bare();
    // Shown again: known to have no route, so no space is kept and nothing is read twice.
    first.unmount();
    render(<PostCard post={post} />);
    bare();
    expect(reads).toHaveLength(2);
  });

  it("a failed read is tried again the next time", async () => {
    apart = failed("unavailable");
    const post = recorded();
    const first = render(<PostCard post={post} />);
    await act(async () => {});
    first.unmount();
    apart = missing;
    render(<PostCard post={post} />);
    await waitFor(() => expect(map()).toBeInTheDocument());
    expect(reads).toEqual([routeDoc(post.id!), ...both(post.id!)]);
  });

  it("a repost maps the original", async () => {
    const original = recorded();
    render(<PostCard post={{ id: "rp", authorId: "b", kind: "repost", likeCount: 0, repostCount: 0, repostOf: { postId: original.id, authorId: "a" }, original }} />);
    await waitFor(() => expect(map()).toBeInTheDocument());
    expect(reads).toEqual(both(original.id!));
  });

  it("the tiles and the read wait until the card is near the screen", async () => {
    let show: (v: Array<{ isIntersecting: boolean }>) => void = () => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: typeof show) {
          show = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
    render(<PostCard post={recorded()} />);
    await act(async () => {});
    expect(reads).toEqual([]);
    expect(map()).toBeNull();
    await act(async () => show([{ isIntersecting: true }]));
    expect(map()).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("a typed-in workout keeps its line and asks for nothing", async () => {
    render(<PostCard post={recorded({ workout: { activity: "gym", durationMinutes: 45, distanceKm: 2 } })} />);
    await act(async () => {});
    expect(document.querySelector(".post-box")!.textContent).toBe("Workout Gym · 45 min · 2 km");
    expect(reads).toEqual([]);
  });

  it("editing on the card keeps the map, and Save sends no workout", async () => {
    render(<PostCard post={recorded({ authorId: "me", body: "old" })} />);
    await waitFor(() => expect(map()).toBeInTheDocument());
    fireEvent.click(screen.getByText("Edit", { selector: "button" }));
    expect(map()).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Write a post" }), { target: { value: "new words" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
    expect(patched).toHaveLength(1);
    expect(patched[0]!.body).not.toHaveProperty("workout");
    await waitFor(() => expect(map()).toBeInTheDocument());
    expect(screen.getByText("new words")).toBeInTheDocument();
  });

  it("the composer editing a workout post offers no workout form", async () => {
    render(<Composer editing={{ id: "p1", body: "old", links: [], images: [], kind: "workout" }} />);
    expect(screen.queryByRole("button", { name: "Workout" })).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "Write a post" }), { target: { value: "new words" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
    expect(patched).toHaveLength(1);
    expect(patched[0]!.path).toBe("/v1/posts/p1");
    expect(patched[0]!.body).not.toHaveProperty("workout");
  });
});

describe("the route stored apart from the post", () => {
  // Ten points north of the old one, with its own climb, so the two places can be told apart.
  const own = () => Promise.resolve({ authorId: "a", path, splitsMi: [], splitsKm: [], elevationGainM: 100 });

  it("is read first, and the post isn't read when it's there (no hasRoute needed)", async () => {
    apart = own;
    const post = recorded();
    expect(post.workout).not.toHaveProperty("hasRoute");
    render(<PostCard post={post} />);
    await waitFor(() => expect(map()).toBeInTheDocument());
    expect(stats()).toContain("Elev gain 328 ft");
    expect(reads).toEqual([routeDoc(post.id!)]);
  });

  it.each([
    ["missing", missing],
    ["refused", failed("permission-denied")],
  ])("%s: the route inside the post is used as before", async (_name, read) => {
    apart = read;
    const post = recorded();
    render(<PostCard post={post} />);
    await waitFor(() => expect(map()).toBeInTheDocument());
    expect(stats()).toContain("Elev gain 164 ft");
    expect(reads).toEqual(both(post.id!));
  });

  it.each([
    ["offline", failed("unavailable")],
    ["another failure", failed("internal")],
    ["a failure without a code", () => Promise.reject(new Error("boom"))],
  ])("%s: no map, no second read", async (_name, read) => {
    apart = read;
    const post = recorded();
    render(<PostCard post={post} />);
    await act(async () => {});
    expect(map()).toBeNull();
    expect(document.querySelector(".recorded")!.children).toHaveLength(1);
    expect(reads).toEqual([routeDoc(post.id!)]);
  });

  it.each([
    ["a broken path", { path: "~~~" }],
    ["a path that isn't text", { path: 7 }],
    ["nothing", null],
    ["a route nested as a post's is", { workout: { route: { path } } }],
  ])("a route document holding %s draws nothing, and the post isn't read instead", async (_name, data) => {
    apart = () => Promise.resolve(data);
    const post = recorded();
    render(<PostCard post={post} />);
    await act(async () => {});
    expect(map()).toBeNull();
    expect(reads).toEqual([routeDoc(post.id!)]);
  });

  it("a climb that isn't a number is left out", async () => {
    apart = () => Promise.resolve({ path, elevationGainM: "100" });
    render(<PostCard post={recorded()} />);
    await waitFor(() => expect(map()).toBeInTheDocument());
    expect(stats().join()).not.toMatch(/Elev/);
  });

  it("two cards of one post ask once between them", async () => {
    apart = own;
    const post = recorded();
    render(
      <>
        <PostCard post={post} />
        <PostCard post={post} />
      </>,
    );
    await waitFor(() => expect(screen.getAllByRole("img", { name: /^Map of/ })).toHaveLength(2));
    expect(reads).toEqual([routeDoc(post.id!)]);
  });

  it("another member asks again", async () => {
    apart = own;
    const post = recorded();
    const view = render(<PostCard post={post} />);
    await waitFor(() => expect(map()).toBeInTheDocument());
    user = { uid: "other" };
    view.rerender(<PostCard post={{ ...post }} />);
    await waitFor(() => expect(reads).toEqual([routeDoc(post.id!), routeDoc(post.id!)]));
  });

  it("is forgotten on sign-out", async () => {
    apart = own;
    const post = recorded();
    const first = render(<PostCard post={post} />);
    await waitFor(() => expect(map()).toBeInTheDocument());
    first.unmount();
    forgetRoutes();
    render(<PostCard post={post} />);
    await waitFor(() => expect(map()).toBeInTheDocument());
    expect(reads).toHaveLength(2);
  });

  it("an answer that arrives after sign-out isn't kept", async () => {
    let answer: (v: unknown) => void = () => {};
    apart = () => new Promise((resolve) => (answer = resolve));
    const post = recorded();
    const first = render(<PostCard post={post} />);
    await act(async () => {});
    first.unmount();
    forgetRoutes();
    await act(async () => answer({ path }));
    apart = own;
    render(<PostCard post={post} />);
    await waitFor(() => expect(map()).toBeInTheDocument());
    expect(reads).toHaveLength(2);
  });

  it("a refusal that arrives after sign-out doesn't go on to read the post", async () => {
    let refuse: (e: unknown) => void = () => {};
    apart = () => new Promise((_resolve, reject) => (refuse = reject));
    const post = recorded();
    const first = render(<PostCard post={post} />);
    await act(async () => {});
    first.unmount();
    forgetRoutes();
    await act(async () => refuse({ code: "permission-denied" }));
    expect(reads).toEqual([routeDoc(post.id!)]);
  });
});

describe("editing a workout post", () => {
  const line = "A workout can't be changed after it's posted.";

  it.each([
    ["recorded", {}],
    ["typed in", { workout: { activity: "gym", durationMinutes: 45, exercises: [{ name: "Squat", sets: 3 }] } }],
  ] as Array<[string, Partial<PublicPost>]>)("%s: the workout is shown read-only in the editor, with the app's words, and not sent", async (_name, over) => {
    render(<PostCard post={recorded({ authorId: "me", body: "old", ...over })} />);
    await act(async () => {});
    expect(screen.queryByText(line)).toBeNull();
    fireEvent.click(screen.getByText("Edit", { selector: "button" }));
    const form = document.querySelector("form.composer") as HTMLElement;
    expect(within(form).getByText(line)).toBeInTheDocument();
    expect(document.querySelectorAll(".post-box")).toHaveLength(1);
    expect(form.querySelector(".post-box")).not.toBeNull();
    expect(form.querySelector(".workout-fields")).toBeNull();
    expect(within(form).getAllByRole("textbox")).toHaveLength(1);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
    expect(patched[0]!.body).not.toHaveProperty("workout");
    expect(screen.queryByText(line)).toBeNull();
    expect(document.querySelector(".post-box")).not.toBeNull();
  });

  it("a post with no workout has no such line", async () => {
    render(<PostCard post={recorded({ authorId: "me", body: "old", kind: "text", workout: undefined })} />);
    fireEvent.click(screen.getByText("Edit", { selector: "button" }));
    expect(screen.queryByText(line)).toBeNull();
  });
});
