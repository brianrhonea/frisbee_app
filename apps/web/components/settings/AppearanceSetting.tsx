"use client";
import { useEffect, useState } from "react";
import { currentTheme, saveTheme, type Theme, themeLabels, themes } from "@/lib/theme";

/**
 * Settings → Account's Appearance (the app's General → Appearance): Light
 * or Dark as one segmented control, the same choice as the top bar's
 * toggle (lib/theme.ts), kept in this browser.
 */
export function AppearanceSetting() {
  // Unknown until mounted: the server can't see the saved choice.
  const [choice, setChoice] = useState<Theme | null>(null);
  useEffect(() => setChoice(currentTheme()), []);
  return (
    <section className="card settings-group" aria-labelledby="appearance-title">
      <h2 className="card-title" id="appearance-title">
        Appearance
      </h2>
      <div className="theme-choice" role="radiogroup" aria-label="Theme">
        {themes.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={choice === c}
            className={choice === c ? "on" : ""}
            onClick={() => {
              saveTheme(c);
              setChoice(c);
            }}
          >
            {themeLabels[c]}
          </button>
        ))}
      </div>
    </section>
  );
}
