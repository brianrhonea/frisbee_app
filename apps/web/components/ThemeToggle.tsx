"use client";
import { useEffect, useState } from "react";
import { currentTheme, saveTheme, type Theme } from "@/lib/theme";
import { NavIcon } from "./NavIcons";

/** Flips the site between Light and Dark (lib/theme.ts); the icon shows the current theme. */
export function ThemeToggle() {
  // Unknown until mounted: the server can't see the visitor's choice.
  const [theme, setTheme] = useState<Theme | null>(null);
  useEffect(() => {
    setTheme(currentTheme());
    // Follow changes made elsewhere (Settings › Appearance sets data-theme on <html>).
    const watch = new MutationObserver(() => setTheme(currentTheme()));
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => watch.disconnect();
  }, []);

  const now: Theme = theme ?? "light";
  const next: Theme = now === "light" ? "dark" : "light";
  const label = `Switch to ${next} theme`;
  return (
    <button
      type="button"
      className="icon-btn theme-toggle"
      aria-label={label}
      title={label}
      onClick={() => {
        saveTheme(next);
        setTheme(next);
      }}
    >
      <NavIcon name={now === "light" ? "sun" : "moon"} size={21} />
    </button>
  );
}
