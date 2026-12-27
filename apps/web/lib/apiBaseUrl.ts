// Which API address the website talks to. The localhost fallback is for
// development and tests only: a production build or runtime with no address
// set must fail loudly, never quietly point at localhost.

export const LOCAL_API = "http://localhost:8787";

export interface ApiBaseEnv {
  /** API_BASE_URL (server only). */
  serverUrl?: string;
  /** NEXT_PUBLIC_API_BASE_URL (also what the browser uses). */
  publicUrl?: string;
  nodeEnv?: string;
  /** Vercel's VERCEL_ENV: "production", "preview" or "development". Set on Vercel only. */
  vercelEnv?: string;
  /** ALLOW_LOCAL_API=1: an explicit opt-in to the localhost fallback in a production build (e.g. a CI build with no API). */
  allowLocal?: string;
  /** The page-collection phase of `next build` (NEXT_PHASE). */
  buildPhase?: boolean;
  /** Whether this runs in the browser. */
  browser: boolean;
}

/**
 * The API address: the configured one, else localhost in development and
 * tests (and in a production build made outside Vercel, which never serves).
 * Otherwise throws, naming the variable.
 */
export function resolveApiBase(e: ApiBaseEnv): string {
  const url = (e.browser ? e.publicUrl : e.serverUrl || e.publicUrl)?.trim();
  if (url) return url;
  const production = e.nodeEnv === "production";
  const optedIn = e.allowLocal === "1";
  // A build on Vercel is a deploy, so it is strict; a build elsewhere (CI) only renders pages and never serves.
  const strict = production && !optedIn && (e.browser || !e.buildPhase || !!e.vercelEnv);
  if (strict) {
    throw new Error(
      "NEXT_PUBLIC_API_BASE_URL is not set, so the website has no API address to use. " +
        "Set NEXT_PUBLIC_API_BASE_URL (and optionally API_BASE_URL for the server) for this environment; " +
        "ALLOW_LOCAL_API=1 opts in to http://localhost:8787 and is for local runs only.",
    );
  }
  return LOCAL_API;
}

/** Build-time check for next.config: a Vercel build (production or preview) without the public address fails. */
export function assertApiBaseForBuild(env: Record<string, string | undefined>): void {
  if (!env.VERCEL_ENV || env.ALLOW_LOCAL_API === "1") return;
  if (!env.NEXT_PUBLIC_API_BASE_URL?.trim()) {
    throw new Error(`NEXT_PUBLIC_API_BASE_URL is not set for this Vercel ${env.VERCEL_ENV} build. Set it in the Vercel project's environment variables.`);
  }
}
