import { apiBase } from "./client";

// The API sleeps when idle and can take several seconds to wake. One quick,
// anonymous GET /health when the site opens starts it waking while the
// page loads. Fire and forget: never awaited, never throws, at most once
// every 5 minutes per tab (sessionStorage), and `no-cors` so the answer
// is never read (the request still wakes the API; CORS isn't needed).
const every = 5 * 60 * 1000;
const timeoutMs = 8000;
const marker = "hylite.warm";

export function warmApi(now = Date.now()): void {
  try {
    if (typeof window === "undefined" || typeof fetch !== "function") return;
    try {
      const last = Number(window.sessionStorage.getItem(marker));
      if (last && now - last >= 0 && now - last < every) return;
      window.sessionStorage.setItem(marker, String(now));
    } catch {
      // No session storage: still warm once per call.
    }
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    fetch(new URL("/health", apiBase), { method: "GET", mode: "no-cors", credentials: "omit", cache: "no-store", signal: ctl.signal })
      .catch(() => {})
      .finally(() => clearTimeout(t));
  } catch {
    // Warming is best effort.
  }
}
