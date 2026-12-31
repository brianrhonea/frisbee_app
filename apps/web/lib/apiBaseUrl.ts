// Which API address the website talks to. The localhost fallback is for
// development and tests only: a production build or runtime with no address
// set, or one that isn't a real https address, must fail loudly (publicUrl.ts).

import { assertPublicUrlsForBuild, type PublicUrlEnv, resolvePublicUrl } from "./publicUrl";

export const LOCAL_API = "http://localhost:8787";

export interface ApiBaseEnv extends PublicUrlEnv {
  /** API_BASE_URL (server only). */
  serverUrl?: string;
  /** NEXT_PUBLIC_API_BASE_URL (also what the browser uses). */
  publicUrl?: string;
}

/**
 * The API address: the configured one, else localhost in development and
 * tests (and in a production build made outside Vercel, which never serves).
 * In strict mode (a production runtime, the browser in production, or a
 * Vercel build) it must be an https address that isn't localhost; otherwise
 * this throws, naming the variable. ALLOW_LOCAL_API=1 is server-only (it is
 * not NEXT_PUBLIC_), so the browser bundle is always strict in production.
 */
export function resolveApiBase(e: ApiBaseEnv): string {
  return resolvePublicUrl("NEXT_PUBLIC_API_BASE_URL", e.browser ? e.publicUrl : e.serverUrl || e.publicUrl, LOCAL_API, e);
}

/** Build-time check for next.config: a Vercel build (production or preview) without a real public address fails. */
export function assertApiBaseForBuild(env: Record<string, string | undefined>): void {
  assertPublicUrlsForBuild(env, ["NEXT_PUBLIC_API_BASE_URL"]);
}
