// Shared rules for the website's two public addresses (the API's and this site's).
// The localhost fallbacks are for development and tests only: a production
// build or runtime with no address, or with one that isn't a real https
// address, must fail loudly, never quietly point at localhost.

export interface PublicUrlEnv {
  nodeEnv?: string;
  /** Vercel's VERCEL_ENV: "production", "preview" or "development". Set on Vercel only. */
  vercelEnv?: string;
  /**
   * ALLOW_LOCAL_API=1: an explicit opt-in to localhost in a production build (e.g. a CI build with no API). It is
   * NOT a NEXT_PUBLIC_ variable, so it exists on the server and in `next build` only: the browser bundle never sees
   * it and is always strict in production.
   */
  allowLocal?: string;
  /** The page-collection phase of `next build` (NEXT_PHASE). */
  buildPhase?: boolean;
  /** Whether this runs in the browser. */
  browser: boolean;
}

/** Whether [e] is strict: a production runtime, the browser in production, or any Vercel build, unless opted out. */
export function isStrict(e: PublicUrlEnv): boolean {
  const production = e.nodeEnv === "production";
  return production && e.allowLocal !== "1" && (e.browser || !e.buildPhase || !!e.vercelEnv);
}

/** Why [value] isn't a usable public address (an absolute https URL on a real host), or null when it is. */
export function publicUrlProblem(value: string): string | null {
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return "it is not a valid URL";
  }
  if (u.protocol !== "https:") return "it must start with https://";
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host === "0.0.0.0" || host === "::1" || host === "::" || /^127\./.test(host)) {
    return "it points at this machine (localhost)";
  }
  return null;
}

/**
 * The configured address, else [local] where that is allowed (development, tests, and a production build made
 * outside Vercel, which never serves). Strict runs throw, naming [name]: when the value is missing or not a real
 * https address.
 */
export function resolvePublicUrl(name: string, value: string | undefined, local: string, e: PublicUrlEnv): string {
  const url = value?.trim();
  const strict = isStrict(e);
  if (url) {
    const problem = strict ? publicUrlProblem(url) : null;
    if (problem) throw new Error(`${name} is not usable: ${problem}. Set it to this environment's real https address.`);
    return url;
  }
  if (strict) {
    throw new Error(
      `${name} is not set, so the website has no address to use. Set ${name} for this environment; ` +
        `ALLOW_LOCAL_API=1 opts in to ${local} and is for local runs only.`,
    );
  }
  return local;
}

/** Build-time check for next.config: on a Vercel build every [names] value must be set and a real https address. */
export function assertPublicUrlsForBuild(env: Record<string, string | undefined>, names: string[]): void {
  // Only deploy builds: `vercel env pull` / `vercel dev` set VERCEL_ENV=development for local runs.
  if ((env.VERCEL_ENV !== "production" && env.VERCEL_ENV !== "preview") || env.ALLOW_LOCAL_API === "1") return;
  for (const name of names) {
    const v = env[name]?.trim();
    if (!v) throw new Error(`${name} is not set for this Vercel ${env.VERCEL_ENV} build. Set it in the Vercel project's environment variables.`);
    const problem = publicUrlProblem(v);
    if (problem) throw new Error(`${name} is not usable for this Vercel ${env.VERCEL_ENV} build: ${problem}.`);
  }
}
