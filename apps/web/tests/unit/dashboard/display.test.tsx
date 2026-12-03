import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { StatTile } from "@/components/tournaments/dashboard/StatTile";
import { FillBar } from "@/components/tournaments/dashboard/FillBar";
import { StageBar } from "@/components/tournaments/dashboard/StageBar";
import { ChecklistCard } from "@/components/tournaments/dashboard/ChecklistCard";
import { KeyDatesTimeline } from "@/components/tournaments/dashboard/KeyDatesTimeline";
import { RoundProgress } from "@/components/tournaments/dashboard/RoundProgress";
import { LiveGameCard, ScorePostRow } from "@/components/tournaments/dashboard/Games";
import { DashboardSection, DirectionsRow } from "@/components/tournaments/dashboard/DashboardSection";
import { DivisionsTable } from "@/components/tournaments/dashboard/DivisionsTable";

describe("StatTile", () => {
  it("shows label, value and sub; attention adds a class", () => {
    const { container } = render(<StatTile label="Applied" value={4} sub="need a decision" emphasis="attention" />);
    expect(screen.getByText("Applied")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("need a decision")).toBeInTheDocument();
    expect(container.firstChild).toHaveClass("dash-stat-attention");
  });
  it("is plain without emphasis", () => {
    const { container } = render(<StatTile label="Teams" value="20" />);
    expect(container.firstChild).not.toHaveClass("dash-stat-attention");
  });
});

describe("FillBar", () => {
  it("is a progressbar with aria values", () => {
    render(<FillBar accepted={7} capacity={12} label="Club Women" />);
    const bar = screen.getByRole("progressbar", { name: "Club Women spots" });
    expect(bar).toHaveAttribute("aria-valuenow", "7");
    expect(bar).toHaveAttribute("aria-valuemax", "12");
    expect(screen.getByText("7 of 12 spots")).toBeInTheDocument();
  });
  it("full shows warning text", () => {
    const { container } = render(<FillBar accepted={12} capacity={12} label="Open" />);
    expect(screen.getByText("Full · waitlist")).toBeInTheDocument();
    expect(container.firstChild).toHaveClass("dash-fill-full");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "12 of 12 spots, full");
  });
  it("clamps overfill and handles zero capacity", () => {
    const { rerender } = render(<FillBar accepted={15} capacity={12} label="A" />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "12");
    rerender(<FillBar accepted={0} capacity={0} label="A" />);
    expect(screen.queryByText("Full · waitlist")).toBeNull();
  });
});

describe("StageBar", () => {
  it("is an ordered list and announces the current step", () => {
    render(<StageBar stages={["Registration", "Rosters", "Schedule", "Live", "Done"]} current={1} />);
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(5);
    expect(screen.getByRole("list").tagName).toBe("OL");
    expect(items[1]).toHaveAttribute("aria-current", "step");
    expect(items[1]).toHaveTextContent("current step");
    expect(items[0]).toHaveTextContent("done");
    expect(items[2]).not.toHaveAttribute("aria-current");
  });
});

describe("ChecklistCard", () => {
  it("states are announced in words, not colour only", () => {
    render(
      <ChecklistCard
        title="Northside checklist"
        items={[
          { label: "Roster named", detail: "14 players", state: "done" },
          { label: "Captains", state: "current" },
          { label: "Waiver", state: "todo" },
        ]}
      >
        <button>Captains chat</button>
      </ChecklistCard>,
    );
    expect(screen.getByRole("heading", { name: "Northside checklist" })).toBeInTheDocument();
    expect(screen.getByText("14 players")).toBeInTheDocument();
    const items = screen.getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Done");
    expect(items[1]).toHaveTextContent("Next");
    expect(items[2]).toHaveTextContent("To do");
    expect(screen.getByRole("button", { name: "Captains chat" })).toBeInTheDocument();
  });
});

describe("KeyDatesTimeline", () => {
  it("lists dates in order and marks the next one", () => {
    render(
      <KeyDatesTimeline
        dates={[
          { label: "Registration closes", when: "Fri, Dec 11", past: true },
          { label: "Schedule posted", when: "By Sat, Jan 9", note: "Check back", next: true },
          { label: "First game", when: "Sat, Jan 16 · 8:00 AM" },
        ]}
      />,
    );
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[1]).toHaveAttribute("aria-current", "step");
    expect(items[1]).toHaveTextContent("(next)");
    expect(screen.getByText("Check back")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Key dates" })).toBeInTheDocument();
  });
});

describe("DashboardSection and DirectionsRow", () => {
  it("renders title, children and a trailing link", () => {
    render(
      <DashboardSection title="Divisions" link={{ label: "See all teams", href: "/teams" }}>
        <p>body</p>
      </DashboardSection>,
    );
    expect(screen.getByRole("heading", { name: "Divisions" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See all teams" })).toHaveAttribute("href", "/teams");
    expect(screen.getByText("body")).toBeInTheDocument();
  });
  it("no link when none is given", () => {
    render(<DashboardSection title="X">c</DashboardSection>);
    expect(screen.queryByRole("link")).toBeNull();
  });
  it("DirectionsRow shows the location and a safe external link, no map", () => {
    const { container } = render(<DirectionsRow location="Riverside Fields" directionsHref="https://maps.example/?q=1" />);
    expect(screen.getByText("Riverside Fields")).toBeInTheDocument();
    const a = screen.getByRole("link", { name: /Directions/ });
    expect(a).toHaveAttribute("rel", "noopener noreferrer");
    expect(a).toHaveAttribute("target", "_blank");
    expect(container.querySelector("iframe, img, canvas")).toBeNull();
  });
  it("DirectionsRow without a href shows only the text", () => {
    render(<DirectionsRow location="TBD" />);
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("RoundProgress", () => {
  it("is a progressbar with text", () => {
    render(<RoundProgress round="Pool play" done={6} total={24} />);
    expect(screen.getByRole("progressbar", { name: "Pool play progress" })).toHaveAttribute("aria-valuenow", "6");
    expect(screen.getAllByText("6 of 24 games final").length).toBeGreaterThan(0);
  });
  it("clamps and survives zero total", () => {
    render(<RoundProgress round="Bracket" done={3} total={0} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  });
});

describe("games", () => {
  it("LiveGameCard shows Live, teams, score and an accessible name", () => {
    render(<LiveGameCard teamA="Flyers" teamB="Gulls" scoreA={7} scoreB={5} meta="Field 3" />);
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Live: Flyers 7, Gulls 5" })).toBeInTheDocument();
    expect(screen.getByText("Field 3")).toBeInTheDocument();
  });
  it("ScorePostRow shows Final and the line with an en dash", () => {
    render(<ScorePostRow teamA="A" teamB="B" scoreA={13} scoreB={11} meta="Pool A" />);
    expect(screen.getByText("Final")).toBeInTheDocument();
    expect(screen.getByText("A 13–11 B")).toBeInTheDocument();
    expect(screen.getByText("Pool A")).toBeInTheDocument();
  });
});

describe("DivisionsTable", () => {
  it("has headers, rows, and a focusable scroll region", () => {
    render(
      <DivisionsTable
        rows={[
          { name: "Club Women", accepted: 7, capacity: 12, applied: 2, waitlist: 0, rostersShort: 3 },
          { name: "Club Open", accepted: 12, capacity: 12, applied: 1, waitlist: 4, rostersShort: 0 },
        ]}
      />,
    );
    expect(screen.getByRole("region", { name: "Divisions" })).toHaveAttribute("tabindex", "0");
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Division", "Accepted", "Applied", "Waitlist", "Rosters short"]);
    const row = screen.getByRole("row", { name: /Club Open/ });
    expect(within(row).getByText("12 / 12")).toBeInTheDocument();
    expect(within(row).getByText("4")).toBeInTheDocument();
    expect(screen.getAllByRole("progressbar")).toHaveLength(2);
  });
});

describe("dashboard.css", () => {
  const css = readFileSync(join(__dirname, "../../../components/tournaments/dashboard/dashboard.css"), "utf8");
  it("uses no hardcoded colours", () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/rgba?\(/);
  });
  it("the disabled action uses a dashed border, not opacity", () => {
    expect(css).toMatch(/aria-disabled="true"\][^}]*dashed/);
    expect(css).not.toMatch(/opacity:\s*0?\.[0-9]+;[^}]*\n?[^}]*aria-disabled/);
  });
  it("the table scrolls horizontally", () => {
    expect(css).toMatch(/\.dash-table-wrap\s*\{[^}]*overflow-x:\s*auto/);
  });
});
