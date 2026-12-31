import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

// The team schedule's event detail (owner-approved design, 2026-12-12): a header strip with a full calendar block, a type tag and
// the title; icon rows for the time (with Add to calendar) and the place (with Directions); the RSVP; Edit event and Delete at the bottom.
// Synthetic data, no network.

const viewer = { state: "member", uid: "me", team: { memberIds: ["me"], memberNames: { me: "Me" } }, tier: "owner", can: () => true, audience: [] };
vi.mock("@/components/team/TeamContext", () => ({
  useTeamHub: () => ({ teamId: "t1", name: "Texas BBQ", kind: "team", viewer }),
  viewerSectionOn: () => false,
}));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "me" } }) }));
vi.mock("@/lib/live", () => ({ useLiveQuery: () => ({ data: [] }), useLiveDoc: () => ({ data: null }), useLiveQueries: () => ({ data: [] }), useChangeSignal: () => 0 }));
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: vi.fn() };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/teams/t1/schedule", useSearchParams: () => new URLSearchParams() }));

import { EventDetail, type TeamEventDoc } from "@/components/team/TeamSchedule";
import { ConfirmProvider } from "@/components/ui/ConfirmDialog";
import type { Doc } from "@/lib/live";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

const event = (over: Partial<TeamEventDoc> = {}) =>
  ({ id: "e1", title: "Competitive Pickup", type: "practice", startsAt: "2027-01-16T14:00:00.000Z", endsAt: "2027-01-16T18:00:00.000Z", location: "Parr Park, Grapevine", ...over }) as Doc<TeamEventDoc>;

function show(e = event(), onEdit?: () => void) {
  return render(
    <ConfirmProvider>
      <EventDetail event={e} onEdit={onEdit} />
    </ConfirmProvider>,
  );
}

describe("EventDetail", () => {
  it("the header strip has the large calendar block, the type tag and the title (an h2)", () => {
    const { container } = show();
    const head = container.querySelector(".ev-head")!;
    expect(head.querySelector(".ui-cal-large")).not.toBeNull();
    expect(head.querySelector(".ev-type")).toHaveTextContent("Practice");
    expect(within(head as HTMLElement).getByRole("heading", { level: 2, name: "Competitive Pickup" })).toBeInTheDocument();
  });

  it("a long title and a long weekday do not clip: the calendar block is separate from the wrapping title", () => {
    const { container } = show(event({ title: "The annual end of season championship round robin finals weekend", startsAt: "2027-09-15T12:00:00.000Z", endsAt: undefined }));
    expect(container.querySelector(".ui-cal-weekday")!.textContent).toBe("Wednesday");
    expect(container.querySelector(".ev-title")!.textContent).toContain("championship");
  });

  it("the time row has the range and an Add to calendar menu with the .ics option", () => {
    const { container } = show();
    const rows = container.querySelectorAll(".ev-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(/–/);
    expect(within(rows[0] as HTMLElement).getByText("Add to calendar")).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByRole("button", { name: "Apple / other (.ics)" })).toBeInTheDocument();
  });

  it("the place row shows the place with the Directions menu", () => {
    const { container } = show();
    const place = container.querySelectorAll(".ev-row")[1] as HTMLElement;
    expect(place).toHaveTextContent("Parr Park, Grapevine");
    expect(within(place).getByText("Directions")).toBeInTheDocument();
  });

  it("without a place there is no place row", () => {
    const { container } = show(event({ location: undefined }));
    expect(container.querySelectorAll(".ev-row")).toHaveLength(1);
  });

  it("members get the RSVP buttons with their counts (logic unchanged)", () => {
    show();
    const group = screen.getByRole("group", { name: "Your answer" });
    expect(within(group).getAllByRole("button").map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "false", "false"]);
    expect(screen.getByText("Are you in?")).toBeInTheDocument();
  });

  it("Edit event and Delete are at the bottom for those who can edit, and Delete is in the danger colour", () => {
    const onEdit = vi.fn();
    const { container } = show(event(), onEdit);
    const foot = container.querySelector(".ev-foot") as HTMLElement;
    expect(foot).not.toBeNull();
    fireEvent.click(within(foot).getByRole("button", { name: "Edit event" }));
    expect(onEdit).toHaveBeenCalledOnce();
    expect(within(foot).getByRole("button", { name: "Delete" })).toHaveClass("ev-delete");
    // The foot is the last thing in the card.
    expect(container.querySelector("article")!.lastElementChild).toBe(foot);
  });

  it("no Edit event or Delete without edit rights", () => {
    const { container } = show(event());
    expect(container.querySelector(".ev-foot")).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });

  it("a tournament event has no Edit event (it is edited on its tournament page) but keeps Delete", () => {
    show(event({ tournamentId: "tr1" }), vi.fn());
    expect(screen.queryByRole("button", { name: "Edit event" })).toBeNull();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });
});
