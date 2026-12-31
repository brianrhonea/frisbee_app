import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Moving an existing calendar event to another calendar from the event editor (owner-approved 2026-12-03).

const callApi = vi.fn();

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ user: { uid: "me" } }),
}));
vi.mock("@/lib/client", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("@/lib/live", () => ({
  useChangeSignal: () => 0,
  useLiveDoc: () => ({ data: null, error: null }),
  useLiveQueries: () => [],
}));
vi.mock("@/components/useMyTeams", () => ({
  useMyTeams: () => ({ teams: [] }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/schedule",
  useSearchParams: () => new URLSearchParams(),
}));

import { EventEditor } from "@/components/Schedule";
import { ApiError } from "@/lib/client";

const person = { uid: "me", name: "Me", username: "me", photoUrl: null };
const cal = (
  id: string,
  name: string,
  role: "owner" | "edit",
  isDefault = false,
  members = 1,
) =>
  ({
    id,
    name,
    color: "indigo",
    owner: person,
    role,
    isDefault,
    members: Array.from({ length: members }, () => ({
      ...person,
      role: "owner",
    })),
  }) as never;

// The caller's editable calendars, as Schedule passes them (view-only ones are filtered out before).
const calendars = [
  cal("me", "My calendar", "owner", true),
  cal("c-shared", "Club", "edit", false, 3),
  cal("c-mine", "Solo", "owner"),
];

const event = {
  id: "e1",
  calendarId: "me",
  title: "Practice",
  type: "workout" as const,
  startsAt: "2027-01-10T18:00:00.000Z",
  endsAt: null,
  location: "",
  notes: "",
};
const series = {
  seriesId: "s1",
  index: 1,
  count: 4,
  freq: "weekly",
  until: "2027-02-01",
} as never;

function open(props: Partial<Parameters<typeof EventEditor>[0]> = {}) {
  const onDone = vi.fn();
  render(
    <EventEditor
      event={event}
      calendars={calendars}
      onDone={onDone}
      {...props}
    />,
  );
  return onDone;
}

const picker = () => screen.getByLabelText("Calendar") as HTMLSelectElement;
const pick = (id: string) =>
  fireEvent.change(picker(), { target: { value: id } });
const save = () =>
  fireEvent.click(screen.getByRole("button", { name: /^save/i }));
const patch = () =>
  callApi.mock.calls[0] as [
    unknown,
    string,
    { method: string; body: Record<string, unknown> },
  ];

beforeEach(() => {
  // jsdom has no <dialog> modal API.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  callApi.mockReset();
  callApi.mockResolvedValue({ calendarId: "c-shared", id: "e1" });
});

describe("Event editor: move to another calendar", () => {
  it("enables the picker for an existing personal event", () => {
    open();
    expect(picker()).toBeEnabled();
  });

  it("locks the picker for a team event, with the hint", () => {
    open({ teamEvent: true });
    expect(picker()).toBeDisabled();
    expect(
      screen.getByText("Team events stay on their team's schedule."),
    ).toBeInTheDocument();
  });

  it("lists only the editable calendars, and no team schedules or new-calendar option for an existing event", () => {
    open({ teams: [{ id: "t1", name: "Wolves" } as never] });
    expect(
      within(picker())
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["My calendar", "Club (Me)", "Solo"]);
    expect(
      screen.queryByRole("group", { name: "Team schedules" }),
    ).not.toBeInTheDocument();
  });

  it("notes the move, and who will see it on a shared calendar", () => {
    open();
    expect(screen.queryByText(/when you save/)).not.toBeInTheDocument();
    pick("c-mine");
    expect(
      screen.getByText("Moves to Solo when you save."),
    ).toBeInTheDocument();
    pick("c-shared");
    expect(
      screen.getByText("Moves to Club when you save. Its members will see it."),
    ).toBeInTheDocument();
    pick("me");
    expect(screen.queryByText(/when you save/)).not.toBeInTheDocument();
  });

  it("sends calendarId with the PATCH on a move, closes and refreshes on 200", async () => {
    const onDone = open();
    pick("c-shared");
    save();
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(true));
    const [, path, init] = patch();
    expect(path).toBe("/v1/calendars/me/events/e1");
    expect(init.method).toBe("PATCH");
    expect(init.body.calendarId).toBe("c-shared");
  });

  it("sends no calendarId on a plain edit", async () => {
    const onDone = open();
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Practice 2" },
    });
    save();
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(true));
    expect(patch()[2].body).not.toHaveProperty("calendarId");
    expect(patch()[1]).toBe("/v1/calendars/me/events/e1");
  });

  it.each([
    ["this event", "one", ""],
    ["this and following events", "following", "?scope=following"],
    ["all events", "all", "?scope=all"],
  ])(
    "a repeating event asks the scope on a move: Move %s",
    async (label, scope, query) => {
      const onDone = open({ event: { ...event, series } });
      pick("c-shared");
      save();
      const dialog = await screen.findByRole("dialog");
      expect(
        within(dialog).getByRole("button", { name: "Move all events" }),
      ).toBeInTheDocument();
      fireEvent.click(
        within(dialog).getByRole("button", { name: `Move ${label}` }),
      );
      await waitFor(() => expect(onDone).toHaveBeenCalledWith(true));
      expect(patch()[1]).toBe(`/v1/calendars/me/events/e1${query}`);
      expect(patch()[2].body.calendarId).toBe("c-shared");
      if (scope !== "one") expect(patch()[2].body).toHaveProperty("timeZone");
    },
  );

  it("offers All events only when moving", async () => {
    open({ event: { ...event, series } });
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Practice 2" },
    });
    save();
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("button", {
        name: "Save this and following events",
      }),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: /all events/i }),
    ).not.toBeInTheDocument();
  });

  it("cancelling the scope prompt sends nothing", async () => {
    open({ event: { ...event, series } });
    pick("c-shared");
    save();
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Cancel",
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(callApi).not.toHaveBeenCalled();
  });

  it.each([
    [403, "You can't edit one of these calendars."],
    [404, "This event was already moved or deleted. Refresh and try again."],
    [409, "An event with the same id is already on that calendar."],
    [429, "You can't add events to that calendar right now."],
  ])("shows a clear message for %i and stays open", async (status, message) => {
    callApi.mockRejectedValue(new ApiError("server words", status));
    const onDone = open();
    pick("c-shared");
    save();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /^save/i })).toBeEnabled();
  });
});
