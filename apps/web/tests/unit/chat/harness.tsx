import { forgetPeople } from "@/lib/people";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { vi } from "vitest";

// The whole Messages screen on one open conversation, with the live data,
// the API and uploads faked; the composer and the outbox are the real ones.
const shared = vi.hoisted(() => ({
  conv: {} as Record<string, unknown>,
  messages: [] as Record<string, unknown>[],
  myDoc: undefined as unknown,
  online: true,
  reduced: false,
  version: 0,
  subscribers: new Set<() => void>(),
  listeners: new Set<() => void>(),
  calls: [] as { path: string; method?: string; body: Record<string, unknown> }[],
  send: (async () => undefined) as (body: Record<string, unknown>) => Promise<unknown>,
  other: (async () => undefined) as (path: string, body: unknown) => Promise<unknown>,
  confirm: true,
  removedUploads: [] as string[],
  scrolled: [] as (string | undefined)[],
  seq: 0,
  profiles: {} as Record<string, Record<string, unknown> | "denied">,
  reads: [] as string[],
  blocked: [] as string[],
  routed: [] as string[],
}));
export const world = shared;

/** The fake live data changed. */
export function changed() {
  act(() => {
    world.version++;
    for (const s of [...world.subscribers]) s();
  });
}

function useWorld() {
  useSyncExternalStore(
    (s) => {
      world.subscribers.add(s);
      return () => world.subscribers.delete(s);
    },
    () => world.version,
  );
}

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: (to: string) => void world.routed.push(to), replace: (to: string) => void world.routed.push(to) }),
  usePathname: () => "/messages",
  useSearchParams: () => new URLSearchParams({ c: String(world.conv.id) }),
}));
vi.mock("@/lib/live", () => ({
  useLivePaged: (path: string | null) => {
    useWorld();
    return { data: path === "conversations" ? [{ ...world.conv }] : [], error: null, hasMore: false, loadingMore: false, loadMore: () => undefined };
  },
  useLiveDoc: (path: string | null) => {
    useWorld();
    return { data: path === "users/me" ? world.myDoc : null, error: null };
  },
  useLiveQuery: () => ({ data: [], error: null }),
}));
vi.mock("@/lib/messages", () => ({
  usePagedMessages: () => {
    useWorld();
    return { list: world.messages, error: null, hasMore: false, loadingMore: false, autoLoad: false, loadOlder: async () => undefined, removed: () => undefined };
  },
  useThreadScroll: (_b: unknown, _first: unknown, last: string | undefined) => void world.scrolled.push(last),
}));
vi.mock("@/lib/client", async () => ({
  ...(await vi.importActual<object>("@/lib/client")),
  callApi: (_u: unknown, path: string, init: { method?: string; body?: Record<string, unknown> } = {}) => {
    world.calls.push({ path, method: init.method, body: init.body ?? {} });
    return path.endsWith("/messages") ? world.send(init.body!) : world.other(path, init.body);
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
  isOnline: () => world.online,
  useOnline: () => {
    useWorld();
    return world.online;
  },
  onOnlineChange: (l: () => void) => {
    world.listeners.add(l);
    return () => world.listeners.delete(l);
  },
  reportOffline: () => undefined,
  reportOnline: () => undefined,
  checkOnline: async () => world.online,
}));
vi.mock("@/lib/motion", () => ({ prefersReducedMotion: () => world.reduced, scrollBehavior: () => "auto" }));
vi.mock("@/lib/upload", async () => ({
  ...(await vi.importActual<object>("@/lib/upload")),
  newId: () => `id${++world.seq}`,
  uploadPhoto: async (_u: unknown, file: File, to: { itemId: string }) => ({ id: `up-${file.name}-${to.itemId}` }),
  removeUpload: async (_u: unknown, id: string) => void world.removedUploads.push(id),
}));
const user = vi.hoisted(() => ({ uid: "me" }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user }) }));
vi.mock("@/components/useTeamChats", () => ({ useTeamChats: () => ({ chats: [] }) }));
vi.mock("@/components/useUnreadChats", () => ({ useMutedRooms: () => new Set() }));
vi.mock("@/lib/moderation", () => ({ useBlocks: () => ({ hides: (uid: string) => world.blocked.includes(uid), blockedByMe: () => false }), unblockPerson: vi.fn() }));
vi.mock("@/components/MuteButton", () => ({ MuteButton: () => null }));
vi.mock("@/components/Report", () => ({ ReportButton: () => null, ReportDialog: () => null, useBlockPerson: () => ({ block: vi.fn(), busy: false }) }));
vi.mock("@/components/ChatAttachment", () => ({ ChatAttachment: ({ file }: { file: { name: string } }) => <span>file:{file.name}</span> }));
vi.mock("@/components/ui/ConfirmDialog", () => ({ useConfirm: () => async () => world.confirm, useNotify: () => () => undefined }));

import { Messages } from "@/components/Messages";

let convs = 0;

/** A fresh world: a one-to-one conversation with Ben unless [conv] says otherwise. */
export function reset(conv: Record<string, unknown> = {}) {
  convs++;
  localStorage.clear();
  world.conv = { id: `conv${convs}`, participants: ["me", "ben"], names: { me: "Ada", ben: "Ben Okafor" }, status: "accepted", ...conv };
  world.messages = [];
  world.myDoc = {};
  world.online = true;
  world.reduced = false;
  world.confirm = true;
  world.calls = [];
  world.removedUploads = [];
  world.scrolled = [];
  world.profiles = {};
  forgetPeople();
  world.reads = [];
  world.blocked = [];
  world.routed = [];
  world.send = async () => undefined;
  world.other = async () => undefined;
}

export const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 5))));
export const box = () => screen.getByRole("textbox", { name: /^Message / }) as HTMLTextAreaElement;
export const sendButton = () => screen.getByRole("button", { name: "Send" });
export const type = (text: string) => fireEvent.change(box(), { target: { value: text } });
export const enter = () => fireEvent.keyDown(box(), { key: "Enter" });
export async function say(text: string) {
  type(text);
  enter();
  await settle();
}
/** The message calls made for the open conversation. */
export const sends = () => world.calls.filter((c) => c.path === `/v1/conversations/${world.conv.id}/messages`);
export const rows = () => [...document.querySelectorAll<HTMLElement>(".thread-body .message")];
export const texts = () => rows().map((r) => r.querySelector(".message-words")?.textContent);

/** The live list gets the message with [id] (the server accepted it). */
export function arrive(id: string, extra: Record<string, unknown> = {}) {
  const sent = sends().find((c) => c.body.id === id);
  world.messages = [...world.messages, { id, authorId: "me", authorName: "Ada", text: sent?.body.text, createdAt: new Date().toISOString(), ...extra }];
  changed();
}

/** Calls wait to be answered by hand. */
export function held() {
  const waiting: { id: string; ok: () => Promise<void>; fail: (e: unknown) => Promise<void> }[] = [];
  world.send = (body) =>
    new Promise((ok, fail) =>
      waiting.push({
        id: String(body.id),
        ok: async () => {
          ok(undefined);
          await settle();
        },
        fail: async (e) => {
          fail(e);
          await settle();
        },
      }),
    );
  return waiting;
}

export async function open() {
  const view = render(<Messages />);
  await settle();
  return view;
}
