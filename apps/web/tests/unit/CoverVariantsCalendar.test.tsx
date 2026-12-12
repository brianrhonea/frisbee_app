import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

// The team and profile header variants, the calendar block and the schedule row's date tile (owner-approved design, 2026-12-12).

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

import { CalendarBlock } from "@/components/ui/DateBadge";
import { CoverHeader } from "@/components/ui/CoverHeader";
import { EventCard } from "@/components/ui/EventCard";

const css = readFileSync(join(__dirname, "../../components/ui/ui.css"), "utf8").replace(/\r\n/g, "\n");
const rule = (selector: string) => {
  const m = css.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`));
  return m?.[1] ?? "";
};

describe("CoverHeader variants", () => {
  it("the default look is unchanged (no variant class)", () => {
    const { container } = render(<CoverHeader avatar={<i />} title="Name" />);
    expect(container.querySelector("header")!.className).toBe("ui-cover");
  });

  it("team: the variant class, name on the name row, buttons in the actions slot, a meta line", () => {
    const { container } = render(<CoverHeader variant="team" avatar={<i />} title="Texas BBQ" actions={<button>Invite</button>}>
      <p>meta</p>
    </CoverHeader>);
    expect(container.querySelector("header")).toHaveClass("ui-cover", "ui-cover--team");
    expect(screen.getByRole("heading", { level: 1, name: "Texas BBQ" })).toHaveClass("ui-cover-title");
    expect(container.querySelector(".ui-cover-actions")).toContainElement(screen.getByRole("button", { name: "Invite" }));
    expect(container.querySelector(".ui-cover-extra")).toHaveTextContent("meta");
  });

  it("profile: the counts go in the foot beside the about text, not beside the name", () => {
    const { container } = render(<CoverHeader variant="profile" avatar={<i />} title="Brian" subtitle="@brian" stats={<ul aria-label="counts" />}>
      <p>about</p>
    </CoverHeader>);
    expect(container.querySelector("header")).toHaveClass("ui-cover--profile");
    const foot = container.querySelector(".ui-cover-foot")!;
    expect(foot).toContainElement(screen.getByRole("list", { name: "counts" }));
    expect(foot).toHaveTextContent("about");
    expect(container.querySelector(".ui-cover-id .ui-cover-stats")).toBeNull();
    expect(container.querySelector(".ui-cover-sub")).toHaveTextContent("@brian");
  });

  it("profile without about text or counts has no foot", () => {
    const { container } = render(<CoverHeader variant="profile" avatar={<i />} title="Brian" />);
    expect(container.querySelector(".ui-cover-foot")).toBeNull();
  });

  it("the default band keeps its stats beside the name", () => {
    const { container } = render(<CoverHeader avatar={<i />} title="Brian" stats={<ul aria-label="counts" />} />);
    expect(container.querySelector(".ui-cover-id .ui-cover-stats")).not.toBeNull();
  });
});

describe("variant sizes (ui.css)", () => {
  it("team: 240 px cover, 152 px rounded square (radius 32), 44 px name", () => {
    expect(rule(".ui-cover--team")).toMatch(/--cover-h: 240px/);
    expect(rule(".ui-cover--team")).toMatch(/--cover-pa: 152px/);
    expect(rule(".ui-cover--team")).toMatch(/--cover-radius: 32px/);
    expect(css).toMatch(/\.ui-cover--team \.ui-cover-title, \.ui-cover--profile \.ui-cover-title \{ font-size: 2\.75rem/);
  });
  it("headings and calendar text are in rem (they follow text zoom); calendar text is at least 12px", () => {
    expect(rule(".ui-cal-small small")).toMatch(/font-size: 0\.75rem/);
    expect(rule(".ui-cal-large small")).toMatch(/font-size: 0\.8125rem/);
    expect(rule(".ui-cal-small b")).toMatch(/font-size: 2rem/);
    expect(rule(".ui-cal-large b")).toMatch(/font-size: 2\.75rem/);
    const titleRules = css.match(/\.ui-cover--team \.ui-cover-title, \.ui-cover--profile \.ui-cover-title \{[^}]*\}/g)!;
    for (const r of titleRules) expect(r).not.toMatch(/font-size: \d+px/);
  });
  it("between 561px and 900px the name is 36px (2.25rem); at 560px and below 32px, later in the file so it wins", () => {
    const mid = css.indexOf("@media (max-width: 900px)");
    const small = css.indexOf("@media (max-width: 560px)");
    expect(css.slice(mid, small)).toMatch(/\.ui-cover-title \{ font-size: 2\.25rem; \}/);
    expect(css.slice(small)).toMatch(/\.ui-cover-title \{ font-size: 2rem; \}/);
  });
  it("Change cover and the cover buttons are at least 44px tall", () => {
    expect(css).toMatch(/\.ui-cover-action button \{ min-height: 44px;/);
    expect(rule(".ui-cover-menu-btn")).toMatch(/width: 48px; height: 48px/);
  });
  it("profile: 300 px cover, 184 px circle", () => {
    expect(rule(".ui-cover--profile")).toMatch(/--cover-h: 300px/);
    expect(rule(".ui-cover--profile")).toMatch(/--cover-pa: 184px/);
    expect(rule(".ui-cover--profile")).toMatch(/--cover-radius: 50%/);
  });
  it("the picture overlaps the cover by half, on a solid 6 px ring in the card colour (no outline)", () => {
    const avatar = css.match(/\.ui-cover--team \.ui-cover-avatar, \.ui-cover--profile \.ui-cover-avatar \{([^}]*)\}/)![1]!;
    expect(avatar).toMatch(/box-shadow: 0 0 0 6px var\(--card\)/);
    expect(avatar).toMatch(/background: var\(--card\)/);
    expect(avatar).not.toMatch(/outline/);
    expect(rule(".ui-cover-avatar")).toMatch(/margin-top: calc\(var\(--pa\) \* -0\.5\)/);
  });
  it("uses tokens, no hard-coded colours, in the variants", () => {
    const block = css.slice(css.indexOf("/* Variants (CoverHeader"), css.indexOf("/* Profile header: the stats card"));
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe("CalendarBlock", () => {
  // Noon UTC on a Wednesday in September: the longest weekday and a long month name.
  const iso = "2026-09-16T12:00:00.000Z";
  it("small: month, day and weekday, hidden from assistive tech", () => {
    const { container } = render(<CalendarBlock startsAt={iso} />);
    const block = container.querySelector(".ui-cal")!;
    expect(block).toHaveClass("ui-cal-small");
    expect(block).toHaveAttribute("aria-hidden", "true");
    expect(block.querySelector(".ui-cal-month")!.textContent).toMatch(/^Sep/);
    expect(block.querySelector(".ui-cal-day")!.textContent).toMatch(/^1[56]$/);
    expect(block.querySelector(".ui-cal-weekday")!.textContent).toBe("Wed");
  });
  it("large: the weekday is spelled out in full", () => {
    const { container } = render(<CalendarBlock startsAt={iso} size="large" />);
    expect(container.querySelector(".ui-cal")).toHaveClass("ui-cal-large");
    expect(container.querySelector(".ui-cal-weekday")!.textContent).toBe("Wednesday");
  });
  it("shows a dash for a missing or invalid date, never NaN", () => {
    const a = render(<CalendarBlock startsAt={null} />);
    expect(a.container.querySelector(".ui-cal")).toHaveTextContent("–");
    a.unmount();
    const b = render(<CalendarBlock startsAt="not a date" />);
    expect(b.container.querySelector(".ui-cal")).toHaveTextContent("–");
    expect(b.container.textContent).not.toMatch(/NaN|Invalid/);
  });
  it("is as wide as its widest word and never clips (CSS)", () => {
    expect(rule(".ui-cal")).toMatch(/width: max-content/);
    expect(rule(".ui-cal")).toMatch(/white-space: nowrap/);
    expect(rule(".ui-cal")).not.toMatch(/overflow: hidden/);
    expect(rule(".ui-cal-large")).toMatch(/min-width: 84px/);
    const block = css.slice(css.indexOf("/* --- CalendarBlock"), css.indexOf("/* --- EventCard"));
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe("EventCard date tile", () => {
  it("uses the weekday badge by default and the calendar block when asked", () => {
    const a = render(<EventCard title="Pickup" startsAt="2026-01-16T14:00:00Z" />);
    expect(a.container.querySelector(".ui-date")).not.toBeNull();
    expect(a.container.querySelector(".ui-cal")).toBeNull();
    a.unmount();
    const b = render(<EventCard title="Pickup" startsAt="2026-01-16T14:00:00Z" dateStyle="calendar" />);
    expect(b.container.querySelector(".ui-cal-small")).not.toBeNull();
    expect(b.container.querySelector(".ui-date")).toBeNull();
  });
  it("a very long title wraps inside the card (the title may break anywhere)", () => {
    expect(css).toMatch(/\.ui-event-title \{[^}]*overflow-wrap: anywhere/);
  });
});
