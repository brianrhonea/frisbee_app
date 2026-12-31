/**
 * Light or dark, as the visitor chose with the top bar's toggle or Settings
 * (the app's Light / Dark), kept in this browser. There is no "system"
 * choice: the first time (nothing saved, or an old "system" or unusable
 * value) the system's `prefers-color-scheme` is read once and saved as light
 * or dark; from then on only the saved choice counts, so a later change of
 * the device setting does not change the site. The choice is `data-theme` on
 * <html>, which site.css's tokens read.
 */
export type Theme = "light" | "dark";

export const themeKey = "stall10.theme";

export const themeLabels: Record<Theme, string> = { light: "Light", dark: "Dark" };

export const themes: readonly Theme[] = ["light", "dark"];

function isTheme(v: unknown): v is Theme {
  return v === "light" || v === "dark";
}

/**
 * Runs in <head> before the page paints, so the theme never flashes. Same
 * answer as resolveTheme() below: tests/unit/Theme.test.tsx runs both.
 */
export const themeScript =
  `(function(){var k="${themeKey}",t=null;try{t=localStorage.getItem(k)}catch(e){}` +
  `if(t!=="light"&&t!=="dark"){t=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";` +
  `try{localStorage.setItem(k,t)}catch(e){}}document.documentElement.dataset.theme=t})()`;

/** The saved theme, or (first visit, "system", anything else) the system's, saved now. */
export function resolveTheme(): Theme {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(themeKey);
  } catch {
    // Private windows can refuse storage.
  }
  if (isTheme(saved)) return saved;
  const dark = typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches;
  const theme: Theme = dark ? "dark" : "light";
  try {
    localStorage.setItem(themeKey, theme);
  } catch {
    // The choice lasts this page view.
  }
  return theme;
}

/** What the page shows now: `data-theme` (set before paint), else resolved here. */
export function currentTheme(): Theme {
  const set = document.documentElement.dataset.theme;
  if (isTheme(set)) return set;
  const theme = resolveTheme();
  document.documentElement.dataset.theme = theme;
  return theme;
}

export function saveTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(themeKey, theme);
  } catch {
    // Private windows can refuse storage; the choice lasts this page view.
  }
}
