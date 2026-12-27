// This site's own public address, for share links and metadata. Same strict
// rules as the API address (publicUrl.ts). No Vercel fallback is used: the
// system variables (VERCEL_URL, VERCEL_PROJECT_PRODUCTION_URL) have no scheme,
// are only exposed to the browser bundle if the project opts in, and VERCEL_URL
// is a per-deployment host, which would put preview addresses in shared links.
import { assertPublicUrlsForBuild, resolvePublicUrl } from "./publicUrl";

export const LOCAL_SITE = "http://localhost:3000";

/** The site's address (NEXT_PUBLIC_SITE_URL); localhost only in development, tests and non-Vercel CI builds. */
export function resolveSiteUrl(e: Parameters<typeof resolvePublicUrl>[3] & { publicUrl?: string }): string {
  return resolvePublicUrl("NEXT_PUBLIC_SITE_URL", e.publicUrl, LOCAL_SITE, e);
}

/** The site's address from the running environment (the browser sees the inlined NEXT_PUBLIC_ value). */
export const siteUrl = (): string =>
  resolveSiteUrl({
    publicUrl: process.env.NEXT_PUBLIC_SITE_URL,
    nodeEnv: process.env.NODE_ENV,
    vercelEnv: process.env.VERCEL_ENV,
    allowLocal: process.env.ALLOW_LOCAL_API,
    buildPhase: process.env.NEXT_PHASE === "phase-production-build",
    browser: typeof window !== "undefined",
  });

/** Build-time check for next.config. */
export function assertSiteUrlForBuild(env: Record<string, string | undefined>): void {
  assertPublicUrlsForBuild(env, ["NEXT_PUBLIC_SITE_URL"]);
}
