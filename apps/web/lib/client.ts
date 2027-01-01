"use client";
import { type ApiErrorBody, appCheckHeader, type PersonalDetailsStatus } from "@stall10/shared";
import type { User } from "firebase/auth";
import { resolveApiBase } from "./apiBaseUrl";
import { announceIncomplete, missingFields } from "./accountGate";
import { appCheckToken } from "./firebase";

/** The API as the browser reaches it (CORS_ORIGINS on the API must list this site). */
export const apiBase = resolveApiBase({
  publicUrl: process.env.NEXT_PUBLIC_API_BASE_URL,
  nodeEnv: process.env.NODE_ENV,
  vercelEnv: process.env.VERCEL_ENV,
  allowLocal: process.env.ALLOW_LOCAL_API,
  buildPhase: process.env.NEXT_PHASE === "phase-production-build",
  browser: typeof window !== "undefined",
});
const base = apiBase;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

/**
 * [path] as an address on the API, or null when it isn't one: it must start
 * "/v1/" and still be under /v1/ on the API's own origin once the browser has
 * resolved it (".." and "//host" forms change where a request goes). Member
 * requests carry their token, so nothing else is ever called with it.
 */
export function apiUrl(path: unknown): URL | null {
  if (typeof path !== "string" || !path.startsWith("/v1/")) return null;
  const url = new URL(path, base);
  return url.origin === new URL(base).origin && url.pathname.startsWith("/v1/") ? url : null;
}

/**
 * The text to show for a failed call: the API's own message, or [fallback]
 * for anything else (a thrown bug, a Firestore error).
 */
export function problem(e: unknown, fallback = "Something went wrong. Try again."): string {
  return e instanceof ApiError ? e.message : fallback;
}

/**
 * True when the API refused this member's session itself (401, or 403 for a
 * disabled account), as opposed to a failure that says nothing about who
 * they are: the step to finish an account (403 account_incomplete) is not one.
 */
export function sessionRefused(e: unknown): boolean {
  return e instanceof ApiError && (e.status === 401 || (e.status === 403 && e.code !== "account_incomplete"));
}


const slow = () => new ApiError("Hylite took too long to answer. Check your connection and try again.", 0, "timeout");

const offline = () => new ApiError("Couldn't reach Hylite. Check your connection and try again.", 0);

const statusPath = "/v1/me/personal/status";

/** The API changed this account's claims: get a token that carries them before the next write. */
async function refreshClaims(user: User): Promise<void> {
  try {
    await user.getIdToken(true);
  } catch {
    // Offline or expired: the next write is refused again and takes the retry path.
  }
}

const isIncomplete = (e: unknown): e is ApiError => e instanceof ApiError && e.status === 403 && e.code === "account_incomplete";

/**
 * Calls the API as the signed-in [user]: their Firebase ID token, and an
 * App Check token when this site has one. Answers are never cached.
 *
 * Account gate (account-gate.md section 2): a write refused with 403
 * `account_incomplete` asks the status route once; if that says the claims
 * changed, the token is refreshed and the call retried once. If it is still
 * refused, the first missing requirement is announced (lib/accountGate.ts;
 * PersonalGate shows that step) and the error is thrown. No loops: one
 * status call and one retry per call. Any answer carrying
 * `refreshToken: true` refreshes the token.
 */
export type CallInit = {
  method?: string;
  body?: unknown;
  /** Gives up after this long (a hung API): aborts the request and throws a status-0 `timeout` ApiError. */
  timeoutMs?: number;
  /** The caller's own cancel; aborting it cancels the request. */
  signal?: AbortSignal;
  /**
   * Sends the request with fetch `keepalive`, so the browser finishes it after the page is left or closed.
   * Opt-in, for small writes that must not be lost (reactions): the body limit is 64 KB across all such requests in flight.
   */
  keepalive?: boolean;
  /**
   * False for a read a page makes on its own: an `account_incomplete` refusal is only thrown, so no step takes
   * over the page unasked. Default true.
   */
  routeIfIncomplete?: boolean;
};

export async function callApi<T>(user: User, path: string, init: CallInit = {}): Promise<T> {
  const announce = init.routeIfIncomplete === false ? () => {} : announceIncomplete;
  try {
    return await callOnce<T>(user, path, init);
  } catch (e) {
    if (!isIncomplete(e) || path === statusPath) throw e;
    let told = false;
    try {
      const s = await callOnce<PersonalDetailsStatus>(user, statusPath, {});
      told = s?.refreshToken === true;
    } catch {
      // Can't tell: show the step instead.
    }
    if (told) {
      try {
        return await callOnce<T>(user, path, init);
      } catch (again) {
        if (isIncomplete(again)) announce(missingFields(again.fields));
        throw again;
      }
    }
    announce(missingFields(e.fields));
    throw e;
  }
}

async function callOnce<T>(user: User, path: string, init: CallInit): Promise<T> {
  if (init.timeoutMs === undefined) return callBounded<T>(user, path, init, init.signal);
  // One bound for the whole call (token, request and body). The race also frees a caller whose fetch ignores the abort.
  const controller = new AbortController();
  const outer = init.signal;
  const onOuter = () => controller.abort();
  if (outer?.aborted) controller.abort();
  else outer?.addEventListener("abort", onOuter, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(slow());
    }, init.timeoutMs);
  });
  try {
    return await Promise.race([callBounded<T>(user, path, init, controller.signal), expired]);
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener("abort", onOuter);
  }
}

async function callBounded<T>(user: User, path: string, init: CallInit, signal?: AbortSignal): Promise<T> {
  const url = apiUrl(path);
  if (!url) throw new ApiError("Something went wrong. Try again.", 400, "invalid_path");
  let token: string;
  try {
    token = await user.getIdToken();
  } catch (e) {
    // Offline, an expired token can't be refreshed: that's the connection, not the account.
    if ((e as { code?: string }).code === "auth/network-request-failed") throw offline();
    throw e;
  }
  const headers: Record<string, string> = { authorization: `Bearer ${token}` };
  const check = await appCheckToken();
  if (check) headers[appCheckHeader] = check;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method ?? "GET",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
      signal,
      ...(init.keepalive ? { keepalive: true } : {}),
    });
  } catch {
    throw offline();
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
    throw new ApiError(body?.error.message ?? "Something went wrong. Try again.", res.status, body?.error.code, body?.error.fields);
  }
  if (res.status === 204) return undefined as T;
  const json = (await res.json()) as T;
  if (json && typeof json === "object" && (json as { refreshToken?: unknown }).refreshToken === true) await refreshClaims(user);
  return json;
}

/**
 * GETs a public route (`/v1/public/...`) from the browser: as [user] when
 * signed in (members are limited by uid, in the API's memory), else with
 * no token, as a visitor (limited by IP). The answers don't depend on who
 * asks; only the limit does.
 */
export async function getPublicApi<T>(user: User | null, path: string): Promise<T> {
  if (user) return callApi<T>(user, path);
  let res: Response;
  try {
    res = await fetch(new URL(path, base), { cache: "no-store" });
  } catch {
    throw new ApiError("Couldn't reach Hylite. Check your connection and try again.", 0);
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
    throw new ApiError(body?.error.message ?? "Something went wrong. Try again.", res.status, body?.error.code, body?.error.fields);
  }
  return (await res.json()) as T;
}
