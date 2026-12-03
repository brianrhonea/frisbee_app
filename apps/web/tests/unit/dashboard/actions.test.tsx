import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PrimaryActionBar } from "@/components/tournaments/dashboard/PrimaryActionBar";
import { TeamStrip } from "@/components/tournaments/dashboard/TeamStrip";
import { NeedsYouList, NeedsYouRow } from "@/components/tournaments/dashboard/NeedsYouRow";
import { HostBadge, LivePill, DashStatusPill } from "@/components/tournaments/dashboard/Pills";

describe("PrimaryActionBar", () => {
  it.each(["apply", "reserve", "signUp", "respond", "logIn"] as const)("%s renders a link when it has an href", (state) => {
    render(<PrimaryActionBar state={state} action={{ label: "Go", href: "/x" }} />);
    expect(screen.getByRole("link", { name: "Go" })).toHaveAttribute("href", "/x");
  });

  it("renders a button and fires onClick", () => {
    const onClick = vi.fn();
    render(<PrimaryActionBar state="apply" action={{ label: "Apply with a team", onClick }} caption="20 of 36 taken" />);
    const b = screen.getByRole("button", { name: "Apply with a team" });
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByText("20 of 36 taken")).toBeInTheDocument();
    expect(b.getAttribute("aria-describedby")).toBe(screen.getByText("20 of 36 taken").id);
  });

  it("notEligible: bold title, one reason per line, disabled, described by the reasons, never fires", () => {
    const onClick = vi.fn();
    render(<PrimaryActionBar state="notEligible" action={{ label: "Apply with a team", onClick }} reasons={["You are not a captain", "Registration is closed"]} />);
    expect(screen.getByText("Not able to register for this event")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    const b = screen.getByRole("button", { name: "Apply with a team" });
    expect(b).toHaveAttribute("aria-disabled", "true");
    expect(b.getAttribute("aria-describedby")).toBeTruthy();
    expect(document.getElementById(b.getAttribute("aria-describedby")!)).toHaveTextContent("You are not a captain");
    fireEvent.click(b);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("notEligible never renders a link even with an href", () => {
    render(<PrimaryActionBar state="notEligible" action={{ label: "Apply", href: "/apply" }} reasons={["x"]} />);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("none renders nothing, or just a secondary action", () => {
    const { container, rerender } = render(<PrimaryActionBar state="none" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<PrimaryActionBar state="none" secondary={{ label: "Share", href: "/s" }} />);
    expect(screen.getByRole("link", { name: "Share" })).toBeInTheDocument();
  });

  it("shows several secondary actions (secondaries) after the primary, in order", () => {
    render(<PrimaryActionBar state="signUp" action={{ label: "Sign up to play", href: "/a" }} secondaries={[{ label: "Reserve a spot", href: "/r" }, { label: "Apply with a team", href: "/p" }]} />);
    const links = screen.getAllByRole("link").map((l) => l.textContent);
    expect(links).toEqual(["Sign up to play", "Reserve a spot", "Apply with a team"]);
  });

  it("none with only secondaries still shows them", () => {
    render(<PrimaryActionBar state="none" secondaries={[{ label: "Reserve a spot", href: "/r" }]} />);
    expect(screen.getByRole("link", { name: "Reserve a spot" })).toBeInTheDocument();
  });

  it("shows an optional secondary action next to the primary", () => {
    render(<PrimaryActionBar state="signUp" action={{ label: "Sign up to play", href: "/a" }} secondary={{ label: "Follow", href: "/f" }} />);
    expect(screen.getByRole("link", { name: "Sign up to play" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Follow" })).toBeInTheDocument();
  });
});

describe("pills", () => {
  it("LivePill shows the word, the dot is hidden", () => {
    const { container } = render(<LivePill />);
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
  it("HostBadge says You're hosting", () => {
    render(<HostBadge />);
    expect(screen.getByText("You're hosting")).toBeInTheDocument();
  });
  it("DashStatusPill carries tone", () => {
    render(<DashStatusPill tone="success">Open</DashStatusPill>);
    expect(screen.getByText("Open")).toHaveClass("ui-pill-success");
  });
});

describe("TeamStrip", () => {
  it("registration variant shows team, status, subtitle and links", () => {
    const onWithdraw = vi.fn();
    render(
      <TeamStrip
        variant="registration"
        team="Northside Flyers"
        status="Applied"
        subtitle="Club Women"
        links={[
          { label: "Captains chat", href: "/chat" },
          { label: "Roster", href: "/roster" },
          { label: "Withdraw", onClick: onWithdraw },
        ]}
      />,
    );
    expect(screen.getByText("Northside Flyers")).toBeInTheDocument();
    expect(screen.getByText("Applied")).toBeInTheDocument();
    expect(screen.getByText("Club Women")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Roster" })).toHaveAttribute("href", "/roster");
    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    expect(onWithdraw).toHaveBeenCalledTimes(1);
  });

  it("live variant: next game and enabled Report score fires", () => {
    const onClick = vi.fn();
    render(<TeamStrip variant="live" team="Flyers" next="vs Gulls · 10:30 AM · Field 3" reportScore={{ label: "Report score", onClick }} links={[{ label: "Our games", href: "/g" }]} />);
    expect(screen.getByText("Next: vs Gulls · 10:30 AM · Field 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Report score" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Our games" })).toBeInTheDocument();
  });

  it("live variant: disabled Report score shows its reason, is described by it and never fires", () => {
    const onClick = vi.fn();
    render(<TeamStrip variant="live" team="Flyers" reportScore={{ label: "Report score", onClick, disabled: true, reason: "Opens when the game starts" }} links={[]} />);
    const b = screen.getByRole("button", { name: "Report score" });
    expect(b).toHaveAttribute("aria-disabled", "true");
    expect(document.getElementById(b.getAttribute("aria-describedby")!)).toHaveTextContent("Opens when the game starts");
    fireEvent.click(b);
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getByText("No game coming up")).toBeInTheDocument();
  });
});

describe("NeedsYouRow", () => {
  it("application: Accept, Waitlist, Decline fire their callbacks", () => {
    const [a, w, d] = [vi.fn(), vi.fn(), vi.fn()];
    render(
      <NeedsYouList>
        <NeedsYouRow variant="application" team="Gulls" canAccept onAccept={a} onWaitlist={w} onDecline={d} />
      </NeedsYouList>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Accept Gulls" }));
    fireEvent.click(screen.getByRole("button", { name: "Waitlist Gulls" }));
    fireEvent.click(screen.getByRole("button", { name: "Decline Gulls" }));
    expect([a, w, d].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it("application: canAccept=false hides Accept and shows the reason", () => {
    render(
      <NeedsYouList>
        <NeedsYouRow variant="application" team="Gulls" canAccept={false} reason="Club Open is full" />
      </NeedsYouList>,
    );
    expect(screen.queryByRole("button", { name: /Accept/ })).toBeNull();
    expect(screen.getByText("Club Open is full")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Waitlist Gulls" })).toHaveAccessibleDescription("Club Open is full");
  });

  it.each([
    ["scoresDiffer", "Scores differ"],
    ["noScore", "No score yet"],
  ] as const)("score %s shows pill, title, detail and actions", (kind, pill) => {
    const onP = vi.fn();
    render(
      <NeedsYouList>
        <NeedsYouRow variant="score" kind={kind} title="Gulls vs Flyers" detail="Field 2" primary={{ label: "Set score", onClick: onP }} secondary={{ label: "Open game", href: "/g/1" }} />
      </NeedsYouList>,
    );
    expect(screen.getByText(pill)).toBeInTheDocument();
    expect(screen.getByText("Gulls vs Flyers")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Set score" }));
    expect(onP).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Open game" })).toHaveAttribute("href", "/g/1");
  });
});
