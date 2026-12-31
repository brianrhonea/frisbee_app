"use client";
// The offline queue: messages, team chat, posts, team posts and comments
// sent while Hylite can't be reached wait in this browser (IndexedDB)
// and go out by themselves, in order, once it can. Each keeps the id it
// was given when the member sent it, and the API turns down a second
// copy (already_exists), so nothing is posted twice. Photos and files are
// already uploaded when the member sends (uploads wait on the server), so
// a queued item is just its API request. The rules are the shared ones
// (packages/shared/src/outbox.ts), as in the app's OutboxRepository.
//
// Chat messages (conversations and team rooms) are saved here before every
// send (sendMessage), and each thread sends on its own: one at a time, in
// order, under its own Web Lock.
import { afterTry, dueJobs, type OutboxFailure, type OutboxJob, type OutboxKind, outboxBackoffMs, outboxFailureOfHttp, outboxLimits } from "@stall10/shared";
import type { User } from "firebase/auth";
import { useSyncExternalStore } from "react";
import { ApiError, callApi } from "./client";
import { firebaseAuth } from "./firebase";
import { checkOnline, isOnline, onOnlineChange, reportOffline, reportOnline } from "./online";

/** A queued item: the shared fields, and the API request that sends it. */
export interface WebOutboxJob extends OutboxJob {
  path: string;
  body: Record<string, unknown>;
  /** Its words, for the "waiting to send" list and the thread. */
  preview: string;
  /** How many files it carries. */
  files: number;
  /** A message's reply, shown on its pending bubble. */
  replyTo?: { authorName?: string; text?: string } | null;
  /** Its files' names, shown on the pending message. */
  fileNames?: string[];
  /**
   * A chat message on its ordinary first way out: the thread shows
   * it, but it isn't "waiting to send" (no banner, no list, no notice).
   * Off once it has to wait.
   */
  fresh?: boolean;
  /** The server has it; only the thread still shows it (never stored). */
  accepted?: boolean;
}

const dbName = "stall10-outbox";
const storeName = "jobs";
const channelName = "stall10-outbox";

let jobs: WebOutboxJob[] = [];
/** What the banner and its list show (not the messages on their ordinary way out). */
let snapshot: WebOutboxJob[] = [];
/** What a conversation shows: every job, and those accepted but not in its live list yet. */
let threadSnapshot: WebOutboxJob[] = [];
/** Saved to IndexedDB not yet (or not possible): kept through a re-read. */
const unsaved = new Map<string, WebOutboxJob>();
/** Sent or discarded in this tab: a stale read or a late answer never brings one back. */
const removed = new Set<string>();
/** Accepted by the server; shown until the thread's live list has it. */
const accepted = new Map<string, WebOutboxJob>();
const acceptedForMs = 5 * 60_000;
const saving = new Map<string, Promise<void>>();
const lanes = new Map<string, Promise<void>>();
const rerun = new Set<string>();
let lastStamp = 0;
const listeners = new Set<() => void>();
let loaded: Promise<void> | null = null;
let channel: BroadcastChannel | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let draining: Promise<void> | null = null;
let again = false;
const queuedListeners = new Set<(job: WebOutboxJob) => void>();

function uid(): string {
  return firebaseAuth()?.currentUser?.uid ?? "";
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(storeName, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readAll(): Promise<WebOutboxJob[]> {
  try {
    const db = await open();
    return await new Promise((resolve, reject) => {
      const req = db.transaction(storeName).objectStore(storeName).getAll();
      req.onsuccess = () => resolve((req.result as WebOutboxJob[]).map((j) => (j.state === "sending" ? { ...j, state: "waiting" } : j)));
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Private windows and blocked storage: the queue lives only in this tab.
    return jobs;
  }
}

async function write(job: WebOutboxJob | null, removeId?: string): Promise<void> {
  if (job) unsaved.set(job.id, job);
  try {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      if (job) tx.objectStore(storeName).put(job);
      if (removeId) tx.objectStore(storeName).delete(removeId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    if (job && unsaved.get(job.id) === job) unsaved.delete(job.id);
  } catch {
    // Kept in memory only.
  }
  channel?.postMessage("changed");
}

/** Reads the stored queue, keeping what isn't stored. */
async function reload(): Promise<void> {
  const stored = await readAll();
  const before = jobs;
  jobs = [...stored.filter((j) => !removed.has(j.id) && !unsaved.has(j.id)), ...unsaved.values()];
  // Another tab sent one this tab showed as on its way.
  for (const j of before) if (j.fresh && !removed.has(j.id) && !jobs.some((x) => x.id === j.id)) accept(j);
  emit();
}

function accept(job: WebOutboxJob) {
  accepted.set(job.id, { ...job, state: "waiting", fresh: true, accepted: true, nextTryAt: null });
  setTimeout(() => {
    if (accepted.delete(job.id)) emit();
  }, acceptedForMs);
}

const byAge = (a: WebOutboxJob, b: WebOutboxJob) => Date.parse(a.createdAt) - Date.parse(b.createdAt);

function emit() {
  const me = uid();
  const mine = jobs.filter((j) => j.uid === me).sort(byAge);
  snapshot = mine.filter((j) => !j.fresh);
  threadSnapshot = [...mine, ...[...accepted.values()].filter((j) => j.uid === me && !mine.some((x) => x.id === j.id))].sort(byAge);
  for (const l of listeners) l();
}

function set(job: WebOutboxJob) {
  if (removed.has(job.id)) return;
  jobs = [...jobs.filter((j) => j.id !== job.id), job];
  emit();
}

function drop(id: string) {
  removed.add(id);
  unsaved.delete(id);
  jobs = jobs.filter((j) => j.id !== id);
  emit();
}

function start(): Promise<void> {
  if (loaded) return loaded;
  if (typeof window === "undefined") return Promise.resolve();
  loaded = (async () => {
    // Listening from the start, so another tab hears of the very first write.
    if ("BroadcastChannel" in window) {
      channel = new BroadcastChannel(channelName);
      // Another tab changed the queue: read it again.
      channel.onmessage = () =>
        void reload().then(() => {
          // A message another tab hasn't sent yet: queue for its lock, so it still goes if that tab closes.
          if (navigator.locks) for (const target of laneTargets((j) => !!j.fresh)) void drainLane(target);
        });
    }
    await reload();
    onOnlineChange(() => {
      emit();
      if (isOnline()) void drainOutbox();
      else for (const target of laneTargets()) hold(target);
    });
    firebaseAuth()?.onAuthStateChanged(() => {
      emit();
      void drainOutbox();
    });
    void drainOutbox();
  })();
  return loaded;
}

async function enqueue(job: WebOutboxJob): Promise<void> {
  const mine = jobs.filter((j) => j.uid === job.uid);
  if (mine.length >= outboxLimits.maxItems) {
    throw new ApiError("You're offline and too much is already waiting to send. Try again once you have a connection.", 400);
  }
  set(job);
  await write(job);
  for (const l of queuedListeners) l(job);
  schedule();
}

function failureOf(e: unknown): OutboxFailure {
  if (e instanceof ApiError) return outboxFailureOfHttp(e.status, e.code);
  if (e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError")) return "network";
  return "permanent";
}

function timeout<T>(p: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new DOMException("Timed out", "TimeoutError")), outboxLimits.sendTimeoutMs);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/**
 * Sends [req] now when Hylite can be reached, else (or when the send
 * can't get through) queues it to go out later under the same id. Resolves
 * "sent" or "queued"; throws when the server turned it down.
 */
export async function submitOutbox(
  user: User,
  req: { kind: OutboxKind; id: string; target: string; label: string; path: string; body: Record<string, unknown>; preview: string; files?: number; replyTo?: WebOutboxJob["replyTo"] },
): Promise<"sent" | "queued"> {
  await start();
  const body = { ...req.body, id: req.id };
  const queue = (failure: OutboxFailure) =>
    enqueue({
      id: req.id,
      uid: user.uid,
      kind: req.kind,
      createdAt: new Date().toISOString(),
      target: req.target,
      label: req.label,
      state: "waiting",
      // A server error waits before trying again.
      attempts: failure === "retry" ? 1 : 0,
      nextTryAt: failure === "retry" ? new Date(Date.now() + outboxBackoffMs(0)).toISOString() : null,
      error: null,
      path: req.path,
      body,
      preview: req.preview,
      files: req.files ?? 0,
      replyTo: req.replyTo ?? null,
    }).then(() => "queued" as const);
  if (!isOnline()) return queue("network");
  try {
    await timeout(callApi(user, req.path, { method: "POST", body }));
    reportOnline();
    return "sent";
  } catch (e) {
    const failure = failureOf(e);
    if (failure === "sent") return "sent";
    if (failure === "permanent") throw e;
    if (failure === "network") reportOffline();
    return queue(failure);
  }
}

/** The kinds sent by sendMessage, each thread in its own lane. */
export type MessageKind = "directMessage" | "teamChat";
const isMessage = (j: WebOutboxJob) => j.kind === "directMessage" || j.kind === "teamChat";

/** Whether another message or post can be queued. */
export function outboxHasRoom(): boolean {
  const me = uid();
  return jobs.filter((j) => j.uid === me).length < outboxLimits.maxItems;
}

export const outboxFullMessage = "You're offline and too much is already waiting to send. Try again once you have a connection.";

/**
 * Sends a chat message: it shows in the thread at once, is saved
 * here before it goes, and goes after the thread's earlier ones under
 * [req.id]. Resolves once this try is over: "sent", "queued" (it will go by
 * itself) or "failed" (turned down; kept for Try again or Delete).
 */
export async function sendMessage(
  user: User,
  req: { kind: MessageKind; id: string; target: string; path: string; body: Record<string, unknown>; preview: string; fileNames: string[]; replyTo?: WebOutboxJob["replyTo"] },
): Promise<"sent" | "queued" | "failed"> {
  void start();
  if (!removed.has(req.id) && !jobs.some((j) => j.id === req.id)) {
    const behind = jobs.some((j) => j.uid === user.uid && isMessage(j) && j.target === req.target && j.state !== "failed" && !j.fresh);
    lastStamp = Math.max(Date.now(), lastStamp + 1);
    const job: WebOutboxJob = {
      id: req.id,
      uid: user.uid,
      kind: req.kind,
      createdAt: new Date(lastStamp).toISOString(),
      target: req.target,
      label: "Message",
      state: "waiting",
      attempts: 0,
      nextTryAt: null,
      error: null,
      path: req.path,
      body: { ...req.body, id: req.id },
      preview: req.preview,
      files: req.fileNames.length,
      fileNames: req.fileNames,
      replyTo: req.replyTo ?? null,
      fresh: isOnline() && !behind,
    };
    set(job);
    saving.set(job.id, write(job).finally(() => saving.delete(job.id)));
  }
  await saving.get(req.id);
  await drainLane(req.target);
  const left = jobs.find((j) => j.id === req.id);
  return !left ? "sent" : left.state === "failed" ? "failed" : "queued";
}

/** The thread's live list has these: they're on the server, so nothing more is shown or sent for them. */
export function forgetSent(ids: string[]): void {
  let changed = false;
  for (const id of ids) {
    if (accepted.delete(id)) changed = true;
    if (jobs.some((j) => j.id === id && isMessage(j))) {
      drop(id);
      void write(null, id);
    }
  }
  if (changed) emit();
}

async function tryOne(job: WebOutboxJob, user: User): Promise<boolean> {
  set({ ...job, state: "sending" });
  let failure: OutboxFailure | null = null;
  let message: string | undefined;
  try {
    await timeout(callApi(user, job.path, { method: "POST", body: job.body }));
  } catch (e) {
    failure = failureOf(e);
    message = e instanceof ApiError ? e.message : undefined;
  }
  const after = afterTry(job, failure, new Date(), message);
  const next: WebOutboxJob | null = after && job.fresh ? { ...after, fresh: false } : after;
  if (next && !removed.has(job.id)) {
    set(next);
    await write(next);
  } else {
    // The thread keeps showing a message until its live list has it.
    if (isMessage(job) && !removed.has(job.id)) accept(job);
    drop(job.id);
    await write(null, job.id);
  }
  if (failure === "network") {
    reportOffline();
    return false;
  }
  if (failure === null || failure === "sent") reportOnline();
  return true;
}

async function drainLoop(): Promise<void> {
  do {
    again = false;
    while (isOnline()) {
      const user = firebaseAuth()?.currentUser;
      if (!user) break;
      // Chat messages have their own lanes.
      const due = dueJobs(jobs.filter((j) => !isMessage(j)), user.uid, new Date());
      if (due.length === 0) break;
      if (!(await tryOne(due[0], user))) break;
    }
  } while (again);
}

/** The threads with a message of this member's waiting to go. */
function laneTargets(only: (j: WebOutboxJob) => boolean = () => true): string[] {
  const me = uid();
  return [...new Set(jobs.filter((j) => j.uid === me && isMessage(j) && j.state === "waiting" && only(j)).map((j) => j.target))];
}

/** [target]'s remaining messages have to wait: they join the "waiting to send" list. */
function hold(target: string) {
  const me = uid();
  for (const j of jobs) {
    if (j.uid !== me || !isMessage(j) || j.target !== target || !j.fresh || j.state !== "waiting") continue;
    const next = { ...j, fresh: false };
    set(next);
    void write(next);
    for (const l of queuedListeners) l(next);
  }
}

async function laneLoop(target: string): Promise<void> {
  for (;;) {
    const user = firebaseAuth()?.currentUser;
    if (!user) return;
    if (!isOnline()) break;
    const due = dueJobs(jobs.filter((j) => isMessage(j) && j.target === target), user.uid, new Date());
    if (due.length === 0) break;
    // Never sent before it is saved.
    await saving.get(due[0].id);
    if (!(await tryOne(due[0], user))) break;
  }
  hold(target);
}

/** Sends [target]'s messages in order, one at a time, in one tab at a time. */
function drainLane(target: string): Promise<void> {
  const running = lanes.get(target);
  if (running) {
    rerun.add(target);
    return running;
  }
  const work = async () => {
    // What another tab sent while this one waited for the lock.
    await reload();
    await laneLoop(target);
  };
  const lane: Promise<void> = (async () => {
    await start();
    if (navigator.locks) await navigator.locks.request(`stall10-outbox:${target}`, work);
    else await work();
  })().finally(() => {
    lanes.delete(target);
    schedule();
    if (rerun.delete(target)) return drainLane(target);
  });
  lanes.set(target, lane);
  return lane;
}

/**
 * Sends what's due: chat messages per thread (drainLane),
 * everything else one at a time. One tab at a time does each (a Web Lock),
 * so two tabs never send the same item at once.
 */
export function drainOutbox(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  const messages = start().then(() => Promise.all(laneTargets().map(drainLane)));
  return Promise.all([drainOthers(), messages]).then(() => undefined);
}

function drainOthers(): Promise<void> {
  if (draining) {
    again = true;
    return draining;
  }
  const run = async () => {
    await start();
    if (navigator.locks) {
      await navigator.locks.request("stall10-outbox", async () => {
        // What another tab sent while this one waited for the lock.
        await reload();
        await drainLoop();
      });
    } else {
      await drainLoop();
    }
  };
  draining = run().finally(() => {
    draining = null;
    schedule();
  });
  return draining;
}

/** Wakes up for the next item waiting out its backoff. */
function schedule() {
  if (timer) clearTimeout(timer);
  timer = null;
  // Back online drains anyway; and a lane at work schedules again when it's done.
  if (!isOnline()) return;
  const me = uid();
  const next = jobs
    .filter((j) => j.uid === me && j.state === "waiting" && j.nextTryAt && !(isMessage(j) && lanes.has(j.target)))
    .map((j) => Date.parse(j.nextTryAt!))
    .sort((a, b) => a - b)[0];
  if (next === undefined) return;
  timer = setTimeout(() => void drainOutbox(), Math.max(0, next - Date.now()));
}

/** Tries the failed item [id] again. */
export async function retryOutbox(id: string): Promise<void> {
  const job = jobs.find((j) => j.id === id && j.uid === uid());
  if (!job) return;
  const next: WebOutboxJob = { ...job, state: "waiting", nextTryAt: null, error: null, ...(isMessage(job) && { fresh: isOnline() }) };
  set(next);
  await write(next);
  if (!isOnline()) await checkOnline();
  await drainOutbox();
}

/** Drops the item [id] without sending it. */
export async function discardOutbox(id: string): Promise<void> {
  const job = jobs.find((j) => j.id === id && j.uid === uid());
  if (!job || job.state === "sending") return;
  drop(id);
  await write(null, id);
}

function subscribe(listener: () => void): () => void {
  void start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const empty: WebOutboxJob[] = [];

/** The signed-in member's queued items, oldest first. */
export function useOutbox(): WebOutboxJob[] {
  return useSyncExternalStore(subscribe, () => snapshot, () => empty);
}

/** [target]'s messages not in its live list yet (waiting, on their way, accepted or turned down), oldest first. */
export function useThreadOutbox(kind: MessageKind, target: string): WebOutboxJob[] {
  const all = useSyncExternalStore(subscribe, () => threadSnapshot, () => empty);
  return all.filter((j) => j.kind === kind && j.target === target);
}

/** Each item as it's queued (for the "will send by itself" notice). */
export function onQueued(listener: (job: WebOutboxJob) => void): () => void {
  queuedListeners.add(listener);
  return () => queuedListeners.delete(listener);
}

/** The line under a queued item: waiting, sending, or why it failed. */
export function outboxStateText(job: WebOutboxJob): string {
  switch (job.state) {
    case "waiting":
      return "Waiting to send";
    case "sending":
      return "Sending…";
    case "failed":
      return job.error ?? "Couldn't be sent.";
  }
}

/** What a composer shows when its item was queued instead of sent. */
export function queuedNotice(label: string): string {
  return `Couldn't reach Hylite. Your ${label.toLowerCase()} will send by itself once it can.`;
}
