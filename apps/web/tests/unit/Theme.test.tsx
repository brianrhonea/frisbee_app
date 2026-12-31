import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { currentTheme, resolveTheme, saveTheme, themeKey, themeScript } from "@/lib/theme";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AppearanceSetting } from "@/components/settings/AppearanceSetting";

type Listener = () => void;
let osDark = false;
let listeners: Listener[] = [];

/** A fake matchMedia whose dark answer (and change events) the tests control. */
function setOs(dark: boolean) {
  osDark = dark;
  listeners.forEach((l) => l());
}

beforeEach(() => {
  osDark = false;
  listeners = [];
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  vi.stubGlobal("matchMedia", (q: string) => ({
    get matches() {
      return q.includes("dark") && osDark;
    },
    media: q,
    addEventListener: (_: string, l: Listener) => listeners.push(l),
    removeEventListener: () => undefined,
  }));
});
afterEach(() => vi.unstubAllGlobals());

const root = () => document.documentElement.dataset.theme;
const saved = () => localStorage.getItem(themeKey);
const runScript = () => new Function(themeScript)();

describe("resolveTheme", () => {
  it("with nothing saved and the OS dark: dark, and saved", () => {
    osDark = true;
    expect(resolveTheme()).toBe("dark");
    expect(saved()).toBe("dark");
  });

  it("with nothing saved and the OS light: light, and saved", () => {
    expect(resolveTheme()).toBe("light");
    expect(saved()).toBe("light");
  });

  it("migrates a legacy 'system' value to the OS answer", () => {
    osDark = true;
    localStorage.setItem(themeKey, "system");
    expect(resolveTheme()).toBe("dark");
    expect(saved()).toBe("dark");
  });

  it("resolves an invalid value and overwrites it", () => {
    localStorage.setItem(themeKey, "purple");
    expect(resolveTheme()).toBe("light");
    expect(saved()).toBe("light");
  });

  it("keeps a saved choice even when the OS disagrees", () => {
    osDark = true;
    localStorage.setItem(themeKey, "light");
    expect(resolveTheme()).toBe("light");
    expect(saved()).toBe("light");
  });

  it("an OS change afterwards does nothing", () => {
    expect(resolveTheme()).toBe("light");
    setOs(true);
    expect(resolveTheme()).toBe("light");
    expect(saved()).toBe("light");
  });

  it("still answers when storage is refused", () => {
    osDark = true;
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(resolveTheme()).toBe("dark");
    vi.restoreAllMocks();
  });
});

describe("pre-paint script gives the same answers", () => {
  it.each([
    ["nothing saved, OS dark", null, true, "dark"],
    ["nothing saved, OS light", null, false, "light"],
    ["legacy system, OS dark", "system", true, "dark"],
    ["invalid, OS light", "x", false, "light"],
    ["saved light, OS dark", "light", true, "light"],
    ["saved dark, OS light", "dark", false, "dark"],
  ])("%s", (_name, value, os, want) => {
    osDark = os;
    if (value !== null) localStorage.setItem(themeKey, value);
    runScript();
    expect(root()).toBe(want);
    expect(saved()).toBe(want);
    delete document.documentElement.dataset.theme;
    // The library agrees (the saved value is now valid, so this checks the same end state).
    expect(resolveTheme()).toBe(want);
  });

  it("does not follow a later OS change", () => {
    runScript();
    setOs(true);
    runScript();
    expect(root()).toBe("light");
  });
});

describe("currentTheme", () => {
  it("uses data-theme when the script set it, else resolves and applies", () => {
    document.documentElement.dataset.theme = "dark";
    expect(currentTheme()).toBe("dark");
    delete document.documentElement.dataset.theme;
    osDark = true;
    expect(currentTheme()).toBe("dark");
    expect(root()).toBe("dark");
  });
});

describe("ThemeToggle", () => {
  it("flips between light and dark, persists, and labels what it will do", async () => {
    saveTheme("light");
    render(<ThemeToggle />);
    const btn = await screen.findByRole("button", { name: "Switch to dark theme" });
    fireEvent.click(btn);
    expect(root()).toBe("dark");
    expect(saved()).toBe("dark");
    fireEvent.click(await screen.findByRole("button", { name: "Switch to light theme" }));
    expect(root()).toBe("light");
    expect(saved()).toBe("light");
  });

  it("starts from the OS on a first visit, and is a focusable native button (Enter and Space click it)", async () => {
    osDark = true;
    render(<ThemeToggle />);
    const btn = await screen.findByRole("button", { name: "Switch to light theme" });
    expect(saved()).toBe("dark");
    // A native <button type="button"> gets Enter and Space from the browser; the Playwright spec presses the keys.
    expect(btn.tagName).toBe("BUTTON");
    expect(btn).toHaveAttribute("type", "button");
    btn.focus();
    expect(btn).toHaveFocus();
  });

  it("follows a change made elsewhere", async () => {
    saveTheme("light");
    render(<ThemeToggle />);
    await screen.findByRole("button", { name: "Switch to dark theme" });
    saveTheme("dark");
    expect(await screen.findByRole("button", { name: "Switch to light theme" })).toBeInTheDocument();
  });
});

describe("AppearanceSetting", () => {
  it("shows exactly Light and Dark, and no System", async () => {
    saveTheme("dark");
    render(<AppearanceSetting />);
    const radios = await screen.findAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual(["Light", "Dark"]);
    expect(screen.queryByText(/system/i)).toBeNull();
    expect(screen.getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
  });

  it("choosing one applies and saves it", async () => {
    saveTheme("light");
    render(<AppearanceSetting />);
    fireEvent.click(await screen.findByRole("radio", { name: "Dark" }));
    expect(root()).toBe("dark");
    expect(saved()).toBe("dark");
    expect(screen.getByRole("radio", { name: "Light" })).toHaveAttribute("aria-checked", "false");
  });
});
