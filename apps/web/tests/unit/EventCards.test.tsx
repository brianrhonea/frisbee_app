import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// One event card everywhere (mock-up board 3): the chat's shared event, Explore's live event and a video's
// linked event all render through the shared EventCard; the chat's answer is a 3-way segmented control.

const callApi = vi.fn();
let eventDoc: { data: unknown; error: string | null } = { data: undefined, error: null };
vi.mock("@/lib/live", () => ({ useLiveDoc: () => eventDoc, useLiveQuery: () => ({ data: [] }) }));
vi.mock("@/lib/client", async () => ({ ...(await vi.importActual<object>("@/lib/client")), callApi: (...a: unknown[]) => callApi(...a) }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "me" } }) }));
vi.mock("@/components/team/TeamContext", () => ({
  useTeamHub: () => ({ teamId: "t1", viewer: { state: "member", can: () => false, team: { kind: "team" } } }),
}));
vi.mock("@/components/tournaments/useTournamentSpots", () => ({ useTournamentSpots: () => new Map() }));

import { EventCard } from "@/components/ui/EventCard";
import { ChatEventCard } from "@/components/team/ChatExtras";
import { VideoEventTag } from "@/components/team/videos/VideoDiscussion";
import { LiveEventCard } from "@/components/explore/Explore";

const future = new Date(Date.now() + 3 * 86_400_000).toISOString();
const past = new Date(Date.now() - 3 * 86_400_000).toISOString();
const doc = (over: Record<string, unknown> = {}) => ({
  id: "e1",
  title: "Practice",
  type: "practice",
  startsAt: future,
  endsAt: new Date(Date.parse(future) + 2 * 3600_000).toISOString(),
  location: "Field 3",
  rsvps: { a: "going", b: "going", c: "maybe" },
  ...over,
});

beforeEach(() => {
  callApi.mockReset().mockResolvedValue({});
  eventDoc = { data: doc(), error: null };
});
afterEach(cleanup);

describe("EventCard RSVP control", () => {
  it("is a 'Your answer' group of three pressed/unpressed buttons that report the pick", () => {
    const onChange = vi.fn();
    render(<EventCard title="T" startsAt={future} rsvp={{ value: "maybe", onChange }} />);
    const group = screen.getByRole("group", { name: "Your answer" });
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Going", "Maybe", "Can't go"]);
    expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
    fireEvent.click(buttons[0]!);
    expect(onChange).toHaveBeenCalledWith("going");
    fireEvent.click(buttons[2]!);
    expect(onChange).toHaveBeenLastCalledWith("notGoing");
  });
  it("has no control without rsvp", () => {
    render(<EventCard title="T" startsAt={future} />);
    expect(screen.queryByRole("group", { name: "Your answer" })).toBeNull();
  });
  it("disables the choices while busy", () => {
    render(<EventCard title="T" rsvp={{ onChange: () => undefined, disabled: true }} />);
    for (const b of screen.getAllByRole("button")) expect(b).toBeDisabled();
  });
  it("shows the second detail line and a Needs RSVP pill with an attention-tinted tile", () => {
    const { container } = render(<EventCard title="T" startsAt={future} quietDate needsRsvp meta="6 PM" detail="9 going" />);
    expect(screen.getByText("9 going")).toBeInTheDocument();
    expect(screen.getByText("Needs RSVP")).toBeInTheDocument();
    expect(container.querySelector(".ui-event-quiet.ui-event-needs")).not.toBeNull();
  });
  it("leaves the tile grey when nothing is needed", () => {
    const { container } = render(<EventCard title="T" startsAt={future} quietDate />);
    expect(container.querySelector(".ui-event-needs")).toBeNull();
  });
});

describe("shared event in chat", () => {
  it("renders through EventCard with the date tile, title, time and place, counts and a link to the schedule", () => {
    const { container } = render(<ChatEventCard teamId="t1" eventId="e1" uid="me" />);
    expect(container.querySelector("article.ui-event.chat-event-embed")).not.toBeNull();
    expect(container.querySelector(".ui-date")).not.toBeNull();
    expect(screen.getByText("Practice")).toBeInTheDocument();
    expect(screen.getByText(/Field 3/)).toBeInTheDocument();
    expect(screen.getByText("2 going · 1 maybe")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/teams/t1/schedule?event=e1");
    expect(screen.getByText("Needs RSVP")).toBeInTheDocument();
  });

  it("sends the answer through the same endpoint as before", async () => {
    render(<ChatEventCard teamId="t1" eventId="e1" uid="me" />);
    fireEvent.click(screen.getByRole("button", { name: "Maybe" }));
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(callApi.mock.calls[0]![1]).toBe("/v1/teams/t1/events/e1/rsvp");
    expect(callApi.mock.calls[0]![2]).toEqual({ method: "PUT", body: { status: "maybe" } });
  });

  it("takes your answer back when you pick it again", async () => {
    eventDoc = { data: doc({ rsvps: { me: "going" } }), error: null };
    render(<ChatEventCard teamId="t1" eventId="e1" uid="me" />);
    const going = screen.getByRole("button", { name: "Going" });
    expect(going).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Needs RSVP")).toBeNull();
    fireEvent.click(going);
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(callApi.mock.calls[0]![2].body).toEqual({ status: null });
  });

  it("shows an API error", async () => {
    callApi.mockRejectedValueOnce(new Error("Closed"));
    render(<ChatEventCard teamId="t1" eventId="e1" uid="me" />);
    fireEvent.click(screen.getByRole("button", { name: "Going" }));
    expect(await screen.findByText("Closed")).toBeInTheDocument();
  });

  it("has no answer control once the event is over, but still shows your answer", () => {
    eventDoc = { data: doc({ startsAt: past, endsAt: past, rsvps: { me: "going" } }), error: null };
    render(<ChatEventCard teamId="t1" eventId="e1" uid="me" />);
    expect(screen.queryByRole("group", { name: "Your answer" })).toBeNull();
    expect(screen.getByText("Going")).toBeInTheDocument();
  });

  it("keeps its loading and gone states", () => {
    eventDoc = { data: undefined, error: null };
    const { rerender } = render(<ChatEventCard teamId="t1" eventId="e1" uid="me" />);
    expect(screen.getByText("Loading event…")).toBeInTheDocument();
    eventDoc = { data: null, error: null };
    rerender(<ChatEventCard teamId="t1" eventId="e1" uid="me" />);
    expect(screen.getByText("Event no longer available")).toBeInTheDocument();
  });
});

describe("Explore live event", () => {
  const t = {
    id: "tt1",
    name: "Winter Classic",
    hostName: "Riverside Ultimate",
    hostOfficial: false,
    kind: "tournament",
    entryType: "teams",
    teamEntry: "open",
    divisions: [],
    visibility: "public",
    startsOn: "2027-01-16",
    endsOn: "2027-01-17",
    location: "Riverside Park",
    status: "live",
    bidFee: null,
  } as unknown as Parameters<typeof LiveEventCard>[0]["t"];
  it("renders through EventCard: tile, title, dates and place, host, link and a Live pill", () => {
    const { container } = render(<LiveEventCard t={t} />);
    expect(container.querySelector("article.ui-event")).not.toBeNull();
    expect(container.querySelector(".ui-date")).not.toBeNull();
    expect(screen.getByText("Winter Classic")).toBeInTheDocument();
    expect(screen.getByText(/Riverside Park/)).toBeInTheDocument();
    expect(screen.getByText("Riverside Ultimate")).toBeInTheDocument();
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/tournaments/tt1");
  });
});

describe("video linked event", () => {
  it("renders through EventCard as a link to the schedule, with its kind and date", () => {
    const { container } = render(<VideoEventTag videoId="v1" eventId="e1" />);
    expect(container.querySelector("article.ui-event.video-event-card")).not.toBeNull();
    expect(screen.getByText("Practice")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/teams/t1/schedule?event=e1");
    expect(screen.queryByRole("group", { name: "Your answer" })).toBeNull();
  });
  it("keeps the unavailable note", () => {
    eventDoc = { data: null, error: null };
    render(<VideoEventTag videoId="v1" eventId="e1" />);
    expect(screen.getByText("Tagged event not available")).toBeInTheDocument();
  });
});
