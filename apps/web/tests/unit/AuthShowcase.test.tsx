import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/sign-in",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock("@/lib/firebase", () => ({ authConfigured: true, firebaseAuth: () => ({}), emailForUsername: (s: string) => s }));
vi.mock("firebase/auth", () => ({
  GoogleAuthProvider: class {},
  OAuthProvider: class {},
  createUserWithEmailAndPassword: vi.fn(),
  sendEmailVerification: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(),
  updateProfile: vi.fn(),
}));

import { AuthForm } from "@/components/AuthForm";
import { AuthShowcase, showcaseLines, showcaseMs } from "@/components/AuthShowcase";

const active = (c: HTMLElement) => c.querySelector(".auth-showcase-line.is-active")?.textContent;
const text = (i: number) => showcaseLines[i].pre + showcaseLines[i].accent + showcaseLines[i].post;
const tick = (ms = showcaseMs) => act(() => void vi.advanceTimersByTime(ms));
const mockMotion = (reduce: boolean) =>
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduce && q.includes("reduce"), addEventListener() {}, removeEventListener() {} }));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("AuthShowcase", () => {
  it("has the four lines, in order, with the accent word in an em", () => {
    const { container } = render(<AuthShowcase />);
    expect(showcaseLines.map((l) => l.accent)).toEqual(["community", "team", "event", "pickup"]);
    expect(Array.from(container.querySelectorAll(".sr-only li")).map((li) => li.textContent)).toEqual([
      "The ultimate community, all in one place.",
      "Chat, plays and stats. Your whole team in one app.",
      "Every game, practice and event on one schedule.",
      "Find pickup and other teams near you.",
    ]);
    expect(container.querySelectorAll(".auth-showcase-line em")).toHaveLength(4);
  });

  it("advances every 3.2 s and loops", () => {
    const { container } = render(<AuthShowcase />);
    expect(active(container)).toBe(text(0));
    tick(3199);
    expect(active(container)).toBe(text(0));
    tick(1);
    expect(active(container)).toBe(text(1));
    tick();
    tick();
    expect(active(container)).toBe(text(3));
    tick();
    expect(active(container)).toBe(text(0));
  });

  it("marks earlier bars full, the current one filling and later ones empty", () => {
    const { container } = render(<AuthShowcase />);
    tick();
    tick();
    const bars = Array.from(container.querySelectorAll(".auth-showcase-track i")).map((i) => i.className);
    expect(bars).toEqual(["done", "done", "on", ""]);
  });

  it("gives each bar a name and marks the current one", () => {
    render(<AuthShowcase />);
    const bars = screen.getAllByRole("button");
    expect(bars.map((b) => b.getAttribute("aria-label"))).toEqual(["Show line 1 of 4", "Show line 2 of 4", "Show line 3 of 4", "Show line 4 of 4"]);
    expect(bars[0]).toHaveAttribute("aria-current", "true");
    expect(bars[1]).not.toHaveAttribute("aria-current");
  });

  it("clicking a bar jumps to its line and restarts the clock", () => {
    const { container } = render(<AuthShowcase />);
    tick(3000);
    fireEvent.click(screen.getByRole("button", { name: "Show line 4 of 4" }));
    expect(active(container)).toBe(text(3));
    expect(screen.getByRole("button", { name: "Show line 4 of 4" })).toHaveAttribute("aria-current", "true");
    tick(3000);
    expect(active(container)).toBe(text(3));
    tick(200);
    expect(active(container)).toBe(text(0));
  });

  it("clicking the text goes to the next line", () => {
    const { container } = render(<AuthShowcase />);
    fireEvent.click(container.querySelector(".auth-showcase-stage")!);
    expect(active(container)).toBe(text(1));
  });

  it("keeps the rotating text out of the accessibility tree and out of any live region", () => {
    const { container } = render(<AuthShowcase />);
    expect(container.querySelector(".auth-showcase-stage")).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector("[aria-live]")).toBeNull();
  });

  it("drops lines over 40 characters to the smaller size", () => {
    const { container } = render(<AuthShowcase />);
    const classes = Array.from(container.querySelectorAll(".auth-showcase-line")).map((p) => p.classList.contains("long"));
    expect(classes).toEqual(showcaseLines.map((l) => (l.pre + l.accent + l.post).length > 40));
    expect(classes).toEqual([true, true, true, false]);
  });

  it("with reduced motion never advances, shows the bars up to the current one full, and still clicks", () => {
    mockMotion(true);
    const { container } = render(<AuthShowcase />);
    tick(20_000);
    expect(active(container)).toBe(text(0));
    expect(Array.from(container.querySelectorAll(".auth-showcase-track i")).map((i) => i.className)).toEqual(["done", "", "", ""]);
    fireEvent.click(screen.getByRole("button", { name: "Show line 3 of 4" }));
    expect(active(container)).toBe(text(2));
    expect(Array.from(container.querySelectorAll(".auth-showcase-track i")).map((i) => i.className)).toEqual(["done", "done", "done", ""]);
    tick(20_000);
    expect(active(container)).toBe(text(2));
  });

  it("holds still while paused, and starts a fresh 3.2 s when resumed", () => {
    const { container, rerender } = render(<AuthShowcase paused />);
    tick(10_000);
    expect(active(container)).toBe(text(0));
    rerender(<AuthShowcase paused={false} />);
    tick(3100);
    expect(active(container)).toBe(text(0));
    tick(100);
    expect(active(container)).toBe(text(1));
  });

  it("holds still while the page is hidden", () => {
    const { container } = render(<AuthShowcase />);
    const state = vi.spyOn(document, "visibilityState", "get");
    state.mockReturnValue("hidden");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    tick(10_000);
    expect(active(container)).toBe(text(0));
    state.mockReturnValue("visible");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    tick(showcaseMs);
    expect(active(container)).toBe(text(1));
    state.mockRestore();
  });

  it("clears its timer and listener on unmount", () => {
    const remove = vi.spyOn(document, "removeEventListener");
    const { unmount } = render(<AuthShowcase />);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(remove).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
  });
});

describe("AuthShowcase on the auth pages", () => {
  it("shows on Log in step 1 and pauses while the identifier field has focus", () => {
    const { container } = render(<AuthForm mode="sign-in" />);
    expect(container.querySelector(".auth-card > .auth-showcase")).not.toBeNull();
    const id = screen.getByLabelText("Email or username");
    fireEvent.focus(id);
    tick(10_000);
    expect(active(container)).toBe(text(0));
    fireEvent.blur(id);
    tick(showcaseMs);
    expect(active(container)).toBe(text(1));
  });

  it("is gone on step 2", () => {
    const { container } = render(<AuthForm mode="sign-in" />);
    fireEvent.change(screen.getByLabelText("Email or username"), { target: { value: "ada@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    expect(container.querySelector(".auth-showcase")).toBeNull();
  });

  it("is not on Sign up", () => {
    const { container } = render(<AuthForm mode="sign-up" />);
    expect(container.querySelector(".auth-showcase")).toBeNull();
  });

  it("hides the lockup's tagline on step 1 (the showcase repeats it) and keeps it on step 2 and Sign up", () => {
    const tagline = "Your ultimate teams, schedule and community in one place.";
    const { unmount } = render(<AuthForm mode="sign-in" />);
    expect(screen.queryByText(tagline)).toBeNull();
    fireEvent.change(screen.getByLabelText("Email or username"), { target: { value: "ada@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByText(tagline)).toBeInTheDocument();
    unmount();
    render(<AuthForm mode="sign-up" />);
    expect(screen.getByText(tagline)).toBeInTheDocument();
  });
});
