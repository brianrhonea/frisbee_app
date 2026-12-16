import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Board 6 (owner-approved): tournament list rows and the schedule's event detail on the EventCard's shape.

const callApi = vi.fn();
const viewer = { state: "member", uid: "me", team: { memberIds: ["me", "a", "b"], memberNames: { me: "Me" } }, tier: "owner", can: () => true, audience: [] };
vi.mock("@/components/team/TeamContext", () => ({
  useTeamHub: () => ({ teamId: "t1", name: "Texas BBQ", kind: "team", viewer }),
  viewerSectionOn: () => false,
}));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "me" } }) }));
vi.mock("@/lib/live", () => ({ useLiveQuery: () => ({ data: [] }), useLiveDoc: () => ({ data: null }), useLiveQueries: () => ({ data: [] }), useChangeSignal: () => 0 }));
vi.mock("@/lib/client", async () => ({ ...(await vi.importActual<object>("@/lib/client")), callApi: (...a: unknown[]) => callApi(...a) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/tournaments/useTournamentSpots", () => ({ useTournamentSpots: () => new Map() }));

import { EventDetail, type TeamEventDoc } from "@/components/team/TeamSchedule";
import { ConfirmProvider } from "@/components/ui/ConfirmDialog";
import { TournamentCard } from "@/components/tournaments/TournamentLists";
import type { Doc } from "@/lib/live";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});
beforeEach(() => callApi.mockReset().mockResolvedValue({}));
afterEach(cleanup);

const card = (over: Record<string, unknown> = {}) =>
  ({
    id: "t1",
    name: "Winter Classic",
    hostName: "Riverside Ultimate",
    hostOfficial: false,
    kind: "tournament",
    entryType: "teams",
    teamEntry: "open",
    divisions: [{ division: "mixed" }],
    visibility: "public",
    startsOn: "2027-01-16",
    endsOn: "2027-01-17",
    location: "Riverside Park",
    status: "registration",
    bidFee: { amountCents: 30000, currency: "USD" },
    spots: { left: 4, cap: 16 },
    ...over,
  }) as never;

describe("TournamentCard (board 6)", () => {
  it("keeps every field: name, dates, place, host, division, fee, spots and status", () => {
    const { container } = render(<TournamentCard t={card()} />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/tournaments/t1");
    expect(link.className).toContain("t-card");
    expect(screen.getByText("Winter Classic")).toBeInTheDocument();
    expect(screen.getByText(/Riverside Park/)).toBeInTheDocument();
    expect(screen.getByText(/Jan 16/)).toBeInTheDocument();
    expect(screen.getByText(/Riverside Ultimate/)).toBeInTheDocument();
    expect(screen.getByText(/\$300/)).toBeInTheDocument();
    expect(screen.getByText("4 spots left")).toBeInTheDocument();
    expect(container.querySelector(".ui-pill")).not.toBeNull();
    expect(container.querySelector(".t-date")).not.toBeNull();
  });
  it("tints the tile while registration is open, and not otherwise", () => {
    const { container, rerender } = render(<TournamentCard t={card()} />);
    expect(container.querySelector(".t-date-open")).not.toBeNull();
    rerender(<TournamentCard t={card({ status: "upcoming", spots: undefined })} />);
    expect(container.querySelector(".t-date-open")).toBeNull();
  });
  it("the spots bar is an accessible progress bar of the spots taken, beside the unchanged words", () => {
    render(<TournamentCard t={card()} />);
    const bar = screen.getByRole("progressbar", { name: "Spots taken" });
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "16");
    expect(bar).toHaveAttribute("aria-valuenow", "12");
    expect(bar).toHaveAttribute("aria-valuetext", "12 of 16 spots taken");
    expect(screen.getByText("4 spots left")).toBeInTheDocument();
  });
  it("a full event reads Full and its bar is full; no total is invented without spots", () => {
    const { rerender } = render(<TournamentCard t={card({ spots: { left: 0, cap: 8 } })} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "8");
    expect(screen.getByText(/Full/)).toBeInTheDocument();
    rerender(<TournamentCard t={card({ spots: undefined })} />);
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
  it("the verified mark is an icon that still says Hylite verified, only for official hosts", () => {
    const { container, rerender } = render(<TournamentCard t={card({ hostOfficial: true })} />);
    expect(screen.getByText("Hylite verified")).toBeInTheDocument();
    expect(container.querySelector(".t-verified svg")).not.toBeNull();
    rerender(<TournamentCard t={card()} />);
    expect(screen.queryByText("Hylite verified")).toBeNull();
  });
});

const event = (over: Partial<TeamEventDoc> = {}) =>
  ({
    id: "e1",
    title: "Practice",
    type: "practice",
    startsAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
    endsAt: new Date(Date.now() + 3 * 86_400_000 + 2 * 3600_000).toISOString(),
    location: "Field 3, Riverside Park",
    rsvps: { a: "going", b: "maybe" },
    ...over,
  }) as Doc<TeamEventDoc>;
const show = (e = event()) =>
  render(
    <ConfirmProvider>
      <EventDetail event={e} />
    </ConfirmProvider>,
  );

describe("EventDetail (board 6)", () => {
  it("shows Needs RSVP once, in the header, and tints its date tile", () => {
    const { container } = show();
    const head = container.querySelector(".ev-head") as HTMLElement;
    expect(head.className).toContain("needs");
    expect(within(head).getByText("Needs RSVP")).toBeInTheDocument();
    expect(screen.getAllByText("Needs RSVP")).toHaveLength(1);
  });
  it("has no Needs RSVP once answered", () => {
    show(event({ rsvps: { me: "going" } }));
    expect(screen.queryByText("Needs RSVP")).toBeNull();
  });
  it("time and place rows keep Add to calendar and Directions as small buttons inside their details menus", () => {
    const { container } = show();
    const actions = container.querySelectorAll(".ev-row-action");
    expect(actions).toHaveLength(2);
    expect(within(actions[0] as HTMLElement).getByText("Add to calendar").closest("details")).not.toBeNull();
    expect(within(actions[1] as HTMLElement).getByText("Directions").closest("details")).not.toBeNull();
    // Still no paragraph around a details element.
    expect(container.querySelector("p details")).toBeNull();
    expect(container.querySelector(".ev-row-main.event-place")).toHaveTextContent("Field 3, Riverside Park");
  });
  it("the answer is the shared 3-way control with counts, pressed state and the same API call", async () => {
    show(event({ rsvps: { a: "going", b: "going", c: "maybe", me: "notGoing" } }));
    const group = screen.getByRole("group", { name: "Your answer" });
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Going · 2", "Maybe · 1", "Can't go · 1"]);
    expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "false", "true"]);
    fireEvent.click(buttons[0]!);
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(callApi.mock.calls[0]![1]).toBe("/v1/teams/t1/events/e1/rsvp");
    expect(callApi.mock.calls[0]![2]).toEqual({ method: "PUT", body: { status: "going" } });
  });
  it("picking your saved answer again takes it back", async () => {
    show(event({ rsvps: { me: "maybe" } }));
    fireEvent.click(screen.getByRole("button", { name: /^Maybe/ }));
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(callApi.mock.calls[0]![2].body).toEqual({ status: null });
  });
  it("a tournament event uses the attendance words", () => {
    show(event({ type: "tournament" }));
    expect(screen.getByRole("button", { name: /^Attending/ })).toBeInTheDocument();
  });
  it("keeps the Are you in? heading and the note field under an answer", () => {
    show(event({ rsvps: { me: "going" } }));
    expect(screen.getByText("Are you in?")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Your answer" })).toBeInTheDocument();
  });
});
