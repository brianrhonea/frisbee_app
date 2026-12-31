import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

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

import { HyliteMark, HyliteWordmark, hyliteMarkColor } from "@/components/brand/HyliteMark";
import { AuthBrand } from "@/components/brand/AuthBrand";
import { AuthForm } from "@/components/AuthForm";
import { SiteFooter } from "@/components/SiteFooter";

const css = readFileSync(join(__dirname, "../../app/site.css"), "utf8");
const appCss = readFileSync(join(__dirname, "../../app/app.css"), "utf8");

describe("HyliteMark", () => {
  it("draws the H in the colour it is given, light by default", () => {
    const { container } = render(<HyliteMark />);
    const path = container.querySelector("path");
    expect(path).toHaveAttribute("fill", hyliteMarkColor.light);
    expect(hyliteMarkColor).toEqual({ light: "#3928C8", dark: "#A9A3FF" });
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("takes a dark-theme colour, a gradient and an accessible name", () => {
    const { container } = render(<HyliteMark color={hyliteMarkColor.dark} gradientTo="#7F76F2" title="Hylite" />);
    expect(screen.getByRole("img", { name: "Hylite" })).toBeInTheDocument();
    expect(container.querySelector("path")?.getAttribute("fill")).toMatch(/^url\(#/);
    expect(container.querySelectorAll("stop")).toHaveLength(2);
  });
});

describe("HyliteWordmark", () => {
  it("renders the ink and white images, both alt Hylite; CSS shows one per theme", () => {
    render(<HyliteWordmark />);
    const imgs = screen.getAllByAltText("Hylite");
    expect(imgs.map((i) => i.getAttribute("src"))).toEqual(["/hylite-wordmark-ink.png", "/hylite-wordmark-white.png"]);
    expect(imgs[0]).toHaveClass("wordmark-ink");
    expect(imgs[1]).toHaveClass("wordmark-white");
    expect(css).toMatch(/:root\[data-theme="dark"\] \.wordmark-ink \{ display: none/);
    expect(css).toMatch(/:root:not\(\[data-theme="light"\]\) \.wordmark-white \{ display: block/);
  });

  it("can pin the white image for dark panels", () => {
    render(<HyliteWordmark tone="white" />);
    const imgs = screen.getAllByAltText("Hylite");
    expect(imgs).toHaveLength(1);
    expect(imgs[0]).toHaveClass("wordmark-white", "wordmark-pinned");
  });

  it("keeps the footer wordmark decorative (the copyright line names the site)", () => {
    const { container } = render(<SiteFooter />);
    expect(screen.queryByAltText("Hylite")).toBeNull();
    expect(container.textContent).toContain("Hylite");
    expect(container.textContent).not.toMatch(/stall ?10/i);
  });
});

describe("Log in and Sign up lockup", () => {
  it("is the small H, the wordmark and one muted line, on the card's own surface", () => {
    const { container } = render(<AuthBrand />);
    expect(container.querySelectorAll("svg")).toHaveLength(2); // light and dark H; CSS shows one
    expect(container.querySelector(".auth-brand-mark-light svg, svg.auth-brand-mark-light")).toHaveAttribute("width", "44");
    expect(screen.getAllByAltText("Hylite").map((i) => i.getAttribute("src"))).toEqual(["/hylite-wordmark-ink.png", "/hylite-wordmark-white.png"]);
    expect(screen.getAllByAltText("Hylite")[0]).toHaveAttribute("height", "24");
    expect(screen.getByText("Your ultimate teams, schedule and community in one place.")).toBeInTheDocument();
    expect(container.textContent).not.toContain("MADE TO STAND OUT");
    expect(appCss).not.toMatch(/\.auth-hero|\.auth-tagline/);
  });

  it("tops the Log in card in place of the dark panel", () => {
    const { container } = render(<AuthForm mode="sign-in" />);
    expect(container.querySelector(".auth-card > .auth-brand")).not.toBeNull();
    expect(container.querySelector(".auth-hero")).toBeNull();
    expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument();
    expect(screen.getByText(/New to Hylite\?/)).toBeInTheDocument();
  });

  it("tops the Sign up card too", () => {
    const { container } = render(<AuthForm mode="sign-up" />);
    expect(container.querySelector(".auth-card > .auth-brand")).not.toBeNull();
    expect(container.querySelector(".auth-hero")).toBeNull();
    expect(screen.getByRole("heading", { name: "Create your account" })).toBeInTheDocument();
  });
});
