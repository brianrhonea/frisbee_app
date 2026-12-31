import { forgetPeople } from "@/lib/people";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/client";

// Team rooms send like conversations (instant, in order, kept failures), with no ticks, read state or receipts.
const world = vi.hoisted(() => ({
  room: "r0",
  messages: [] as Record<string, unknown>[],
  calls: [] as { path: string; method?: string; body: Record<string, unknown> }[],
  send: (async () => undefined) as (body: Record<string, unknown>) => Promise<unknown>,
  canWrite: true,
  seq: 0,
  profiles: {} as Record<string, Record<string, unknown> | "denied">,
  reads: [] as string[],
  blocked: [] as string[],
}));
vi.mock("@/lib/moderation", () => ({ useBlocks: () => ({ hides: (uid: string) => world.blocked.includes(uid), blockedByMe: () => false }) }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/teams/t/chat",
  useSearchParams: () => new URLSearchParams({ room: world.room }),
}));
vi.mock("@/lib/live", () => ({
  useLiveDoc: () => ({ data: null, error: null }),
  useLiveQuery: () => ({ data: [], error: null }),
  useLiveQueries: () => ({ data: [{ id: world.room, name: "general", kind: "text", writeRoles: world.canWrite ? ["player"] : [] }], error: null }),
}));
vi.mock("@/lib/messages", () => ({
  usePagedMessages: () => ({ list: world.messages, error: null, hasMore: false, loadingMore: false, autoLoad: false, loadOlder: async () => undefined, removed: () => undefined }),
  useThreadScroll: () => undefined,
}));
vi.mock("@/lib/client", async () => ({
  ...(await vi.importActual<object>("@/lib/client")),
  callApi: (_u: unknown, path: string, init: { method?: string; body?: Record<string, unknown> } = {}) => {
    world.calls.push({ path, method: init.method, body: init.body ?? {} });
    return path.endsWith("/messages") ? world.send(init.body!) : Promise.resolve();
  },
}));
vi.mock("@/lib/firebase", () => ({ firebaseAuth: () => ({ currentUser: { uid: "me" }, onAuthStateChanged: () => () => undefined }), firestoreDb: () => ({}) }));
vi.mock("firebase/firestore", async () => ({
  ...(await vi.importActual<object>("firebase/firestore")),
  doc: (_db: unknown, col: string, id: string) => `${col}/${id}`,
  getDoc: async (path: string) => {
    world.reads.push(path);
    const data = world.profiles[path.split("/")[1]!];
    if (data === "denied") throw new Error("permission-denied");
    return { exists: () => !!data, data: () => data };
  },
}));

vi.mock("@/lib/online", () => ({
  isOnline: () => true,
  useOnline: () => true,
  onOnlineChange: () => () => undefined,
  reportOffline: () => undefined,
  reportOnline: () => undefined,
  checkOnline: async () => true,
}));
vi.mock("@/lib/upload", async () => ({ ...(await vi.importActual<object>("@/lib/upload")), newId: () => `tm${++world.seq}` }));
const user = vi.hoisted(() => ({ uid: "me" }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user }) }));
vi.mock("@/components/useTeamChats", () => ({ canReadRoom: () => true, useTeamChats: () => ({ chats: [] }) }));
vi.mock("@/components/useUnreadChats", () => ({ useMutedRooms: () => new Set() }));
vi.mock("@/components/voice/VoiceProvider", () => ({ useVoice: () => ({ isIn: () => false, state: {} }) }));
vi.mock("@/components/team/meetings/VoiceRoom", () => ({ VoiceRoom: () => null }));
vi.mock("@/components/team/TeamContext", () => ({
  rolesInOrder: (roles: Record<string, { position?: number; color?: number }> = {}) =>
    Object.entries(roles)
      .map(([id, r]) => ({ ...r, id }))
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
  useTeamHub: () => ({
    teamId: "t",
    viewer: {
      state: "member",
      uid: "me",
      tier: "member",
      audience: ["player"],
      can: () => false,
      team: {
        memberNames: { me: "Ada", ben: "Ben Okafor" },
        roles: { coach: { name: "Coach", color: 0xff1e88e5, position: 0 } },
        memberRoles: { me: ["coach"] },
      },
    },
  }),
}));
vi.mock("@/components/team/TeamNav", () => ({ MembersOnlySection: () => null }));
vi.mock("@/components/team/ChatManager", () => ({ ChatManager: () => null }));
vi.mock("@/components/team/ChatExtras", () => ({
  ChatEventCard: () => null,
  ChatPollCard: () => null,
  CreatePollDialog: () => null,
  PinnedView: () => null,
  ReplacePinDialog: () => null,
  ShareEventDialog: () => null,
  usePinActions: () => ({ pin: vi.fn(), unpin: vi.fn() }),
  useRoomPins: () => ({ data: [] }),
}));
vi.mock("@/components/MuteButton", () => ({ MuteButton: () => null }));
vi.mock("@/components/Report", () => ({ ReportButton: () => null }));
vi.mock("@/components/Mentions", async () => ({
  MentionMenu: () => null,
  suggestionsAt: () => null,
  teamMentions: () => ({}),
  MentionText: ({ text }: { text: string }) => <span data-mention-text="">{text}</span>,
}));
vi.mock("@/components/ui/ConfirmDialog", () => ({ useConfirm: () => async () => true, useNotify: () => () => undefined }));

import { TeamChat } from "@/components/team/TeamChat";

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 5))));
const box = () => screen.getByRole("textbox", { name: "Message #general" }) as HTMLTextAreaElement;
const rows = () => [...document.querySelectorAll<HTMLElement>(".thread-body .message")];
const sends = () => world.calls.filter((c) => c.path === `/v1/teams/t/chats/${world.room}/messages`);
async function say(text: string) {
  fireEvent.change(box(), { target: { value: text } });
  fireEvent.keyDown(box(), { key: "Enter" });
  await settle();
}
async function open() {
  const view = render(<TeamChat />);
  await settle();
  return view;
}

let rooms = 0;
beforeEach(() => {
  world.room = `r${++rooms}`;
  world.messages = [];
  world.calls = [];
  world.canWrite = true;
  world.send = async () => undefined;
});

/** Nothing about delivery or reading ever shows in a team room. */
function noReceipts() {
  expect(screen.queryByRole("img", { name: /Sent|Delivered|Read|Seen/ })).toBeNull();
  expect(screen.queryByRole("switch")).toBeNull();
  expect(screen.queryByRole("menuitemcheckbox")).toBeNull();
  expect(screen.queryByText(/Seen|Delivered/)).toBeNull();
  expect(world.calls.filter((c) => c.path.includes("/received") || c.path.includes("read-receipts"))).toEqual([]);
}

describe("team room instant send", () => {
  it("clears at once, shows the message with a clock and mentions, keeps focus, then shows nothing", async () => {
    const answers: (() => void)[] = [];
    world.send = () => new Promise<void>((ok) => answers.push(ok));
    await open();
    box().focus();
    await say("hi @Ben");
    expect(box()).toHaveValue("");
    expect(box()).toBeEnabled();
    expect(box()).toHaveFocus();
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveClass("mine", "message-sent-in");
    expect(rows()[0].querySelector("[data-mention-text]")).toHaveTextContent("hi @Ben");
    expect(within(rows()[0]).getByRole("img", { name: "Sending" })).toBeInTheDocument();
    expect(within(rows()[0]).queryByRole("toolbar")).toBeNull();
    expect(fireEvent.mouseDown(screen.getByRole("button", { name: "Send" }))).toBe(false);
    const id = String(sends()[0].body.id);
    await act(async () => answers[0]());
    world.messages = [{ id, authorId: "me", authorName: "Ada", text: "hi @Ben", createdAt: new Date().toISOString() }];
    await say("again");
    expect(rows()).toHaveLength(2);
    expect(within(rows()[0]).queryByRole("img")).toBeNull();
    expect(within(rows()[0]).getByRole("toolbar", { name: "Message actions" })).toBeInTheDocument();
    noReceipts();
    await act(async () => answers[1]?.());
  });

  it("sends quick messages in order, one at a time", async () => {
    const answers: (() => void)[] = [];
    world.send = () => new Promise<void>((ok) => answers.push(ok));
    await open();
    for (const t of ["1", "2", "3"]) await say(t);
    expect(sends()).toHaveLength(1);
    for (let i = 0; i < 3; i++) {
      await act(async () => answers[i]());
      await settle();
    }
    expect(sends().map((c) => c.body.text)).toEqual(["1", "2", "3"]);
    noReceipts();
  });

  it("keeps a refusal (write access lost, room gone) as failed, with retry and delete", async () => {
    world.send = async () => {
      throw new ApiError("You can't post in this room.", 403, "permission_denied");
    };
    await open();
    await say("late");
    expect(screen.getByText("Failed to send")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Failed to send. Try again" }));
    await settle();
    expect(sends()).toHaveLength(2);
    expect(sends()[1].body.id).toBe(sends()[0].body.id);
    fireEvent.click(within(rows()[0]).getByRole("button", { name: "Delete" }));
    await settle();
    expect(rows()).toHaveLength(0);
    noReceipts();
  });

  it("does not crash when the thread goes while a send is out, and shows the failure on return", async () => {
    let fail!: (e: unknown) => void;
    world.send = () => new Promise<void>((_, no) => (fail = no));
    const view = await open();
    await say("bye");
    view.unmount();
    await act(async () => fail(new ApiError("That room was deleted.", 404, "not_found")));
    await settle();
    world.canWrite = false;
    await open();
    expect(rows()).toHaveLength(1);
    expect(screen.getByText("Failed to send")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});

describe("team room rows", () => {
  const images = (el: HTMLElement) => [...el.querySelectorAll<HTMLImageElement>("img.avatar")].map((i) => i.getAttribute("src"));
  /** A row without what only a pending one carries: the clock, the slide-up class and the actions. */
  const shape = (row: HTMLElement) => {
    const copy = row.cloneNode(true) as HTMLElement;
    copy.querySelectorAll(".send-clock, [role='toolbar']").forEach((n) => n.remove());
    copy.classList.remove("message-sent-in");
    return copy.outerHTML.replace(/ data-mid="[^"]*"| datetime="[^"]*"| tabindex="[^"]*"/g, "");
  };

  it("shows nothing new about someone blocked: no listing read, photo, @username or link", async () => {
    forgetPeople();
    world.blocked = ["ben"];
    world.profiles = { ben: { name: "Ben Now", photoUrl: "https://x/ben.png", username: "benny" } };
    world.messages = [{ id: "1", authorId: "ben", authorName: "Ben Okafor", text: "hi", createdAt: new Date().toISOString() }];
    await open();
    await settle();
    expect(images(rows()[0]!)).toEqual([]);
    expect(rows()[0]).toHaveTextContent("Ben Okafor");
    expect(rows()[0]).not.toHaveTextContent("Ben Now");
    expect(rows()[0]).not.toHaveTextContent("@benny");
    expect(within(rows()[0]!).queryByRole("link")).toBeNull();
    expect(world.reads).not.toContain("profiles/ben");
    world.blocked = [];
  });

  it("shows the member's own photo and role colour, the same pending and sent", async () => {
    forgetPeople();
    world.profiles = { me: { name: "Ada", photoUrl: "https://x/ada.png", username: "ada" } };
    let done!: () => void;
    world.send = () => new Promise<void>((ok) => (done = ok));
    await open();
    await say("hello");
    await settle();
    const pending = shape(rows()[0]!);
    expect(images(rows()[0]!)).toEqual(["https://x/ada.png"]);
    expect(within(rows()[0]!).getByRole("link", { name: "Ada" })).toHaveStyle({ color: "rgb(30, 136, 229)" });
    expect(rows()[0]).toHaveTextContent("@ada");
    const id = String(sends()[0]!.body.id);
    await act(async () => done());
    world.messages = [{ id, authorId: "me", authorName: "Ada", text: "hello", createdAt: new Date().toISOString() }];
    fireEvent.change(box(), { target: { value: "x" } });
    await settle();
    expect(shape(rows()[0]!)).toBe(pending);
    expect(rows()).toHaveLength(1);
  });
});
