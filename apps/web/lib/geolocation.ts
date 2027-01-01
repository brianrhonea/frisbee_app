// The browser's rough position, for "Near you". It is rounded to 2 decimals (about a kilometre) here,
// before anyone else sees it, and is never stored or logged.

export type Located = { ok: true; lat: number; lng: number } | { ok: false; reason: "denied" | "unavailable" | "timeout" };

export const locateTimeoutMs = 10_000;

const round = (n: number) => Math.round(n * 100) / 100;

/** "granted", "denied" or "prompt"; null where the browser can't say without asking. */
export async function locationPermission(): Promise<PermissionState | null> {
  try {
    return (await navigator.permissions.query({ name: "geolocation" })).state;
  } catch {
    return null;
  }
}

/** Asks the browser once (this may show its permission prompt). */
export function locate(): Promise<Located> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve({ ok: false, reason: "unavailable" });
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ ok: true, lat: round(p.coords.latitude), lng: round(p.coords.longitude) }),
      (e) => resolve({ ok: false, reason: e.code === 1 ? "denied" : e.code === 3 ? "timeout" : "unavailable" }),
      { enableHighAccuracy: false, timeout: locateTimeoutMs, maximumAge: 600_000 },
    );
  });
}
