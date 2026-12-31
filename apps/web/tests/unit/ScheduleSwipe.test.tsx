import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Schedule (owner-approved 2026-12-03): weeks start on Sunday, and a touch swipe pages the week, the month
// or the list. The app gets the same change in a parallel task.

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "me" } }) }));
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return {
    ...actual,
    callApi: async (_u: unknown, path: string) =>
      path.includes("calendar-invites") ? { invites: [] } : path.includes("calendar-events") ? { events: [] } : { calendars: [] },
  };
});
vi.mock("@/lib/live", () => ({
  useChangeSignal: () => 0,
  useLiveDoc: () => ({ data: null, error: null }),
  useLiveQueries: () => ({ data: [] }),
}));
vi.mock("@/components/useMyTeams", () => ({ useMyTeams: () => ({ data: [] }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/schedule",
  useSearchParams: () => new URLSearchParams(),
}));

import { Schedule } from "@/components/Schedule";
import { isSwipe } from "@/components/useSwipe";

// jsdom may not have PointerEvent: a MouseEvent with the pointer fields stands in.
if (typeof window.PointerEvent === "undefined") {
  class PointerEventShim extends MouseEvent {
    pointerId: number;
    pointerType: string;
    isPrimary: boolean;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? "";
      this.isPrimary = init.isPrimary ?? true;
    }
  }
  // @ts-expect-error test shim
  window.PointerEvent = PointerEventShim;
}

// Wednesday 2026-12-02: its Sunday-first week is Nov 29 - Dec 5.
const now = new Date(2026, 11, 2, 12);

const label = () => document.querySelector(".sched-month-head b")!.textContent;
const area = () => document.querySelector<HTMLElement>(".sched-swipe")!;
const selected = () => screen.getAllByRole("gridcell").find((c) => c.getAttribute("aria-selected") === "true")?.getAttribute("aria-label");

function touch(el: Element, from: [number, number], to: [number, number], pointerType = "touch") {
  fireEvent.pointerDown(el, { pointerId: 1, pointerType, isPrimary: true, clientX: from[0], clientY: from[1] });
  fireEvent.pointerMove(el, { pointerId: 1, pointerType, isPrimary: true, clientX: to[0], clientY: to[1] });
  fireEvent.pointerUp(el, { pointerId: 1, pointerType, isPrimary: true, clientX: to[0], clientY: to[1] });
}
const swipeLeft = (el = area(), type = "touch") => touch(el, [300, 400], [200, 405], type);
const swipeRight = (el = area(), type = "touch") => touch(el, [100, 400], [220, 395], type);

async function open(view: "week" | "month" | "list") {
  localStorage.setItem("stall10.schedule.view", view);
  render(<Schedule />);
  await waitFor(() => expect(document.querySelector(".sched-swipe")).toBeInTheDocument());
  // The view is read from storage after the first render.
  await waitFor(() => expect(screen.getByRole("tab", { selected: true }).textContent?.toLowerCase()).toBe(view));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now });
  localStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe("Schedule week (Sunday first)", () => {
  it("opens on the Sunday-to-Saturday week with today selected", async () => {
    await open("week");
    expect(label()).toBe("Nov 29 – Dec 5");
    expect(screen.getAllByRole("gridcell")).toHaveLength(7);
    expect(screen.getAllByRole("gridcell")[0]).toHaveAccessibleName("Sunday, November 29");
    expect(screen.getAllByRole("gridcell")[6]).toHaveAccessibleName("Saturday, December 5");
    expect(document.querySelectorAll(".sched-month-dow")).toHaveLength(7);
    expect([...document.querySelectorAll(".sched-month-dow")].map((d) => d.textContent).join("")).toBe("SMTWTFS");
    expect(selected()).toBe("Wednesday, December 2");
  });

  it("next and previous move 7 days; the same weekday is kept unless today is in that week", async () => {
    await open("week");
    fireEvent.click(screen.getAllByRole("gridcell")[5]); // Fri Dec 4
    expect(selected()).toBe("Friday, December 4");
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(label()).toBe("Dec 6 – 12");
    expect(selected()).toBe("Friday, December 11");
    fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
    // Back in the week that has today: today is selected, not Friday.
    expect(label()).toBe("Nov 29 – Dec 5");
    expect(selected()).toBe("Wednesday, December 2");
    fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
    expect(label()).toBe("Nov 22 – 28");
    expect(selected()).toBe("Wednesday, November 25");
  });

  it("Today returns to the current week with today selected", async () => {
    await open("week");
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(label()).toBe("Dec 13 – 19");
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(label()).toBe("Nov 29 – Dec 5");
    expect(selected()).toBe("Wednesday, December 2");
    expect(screen.queryByRole("button", { name: "Today" })).not.toBeInTheDocument();
  });

  it("a swipe left goes to the next week and right to the previous", async () => {
    await open("week");
    swipeLeft();
    expect(label()).toBe("Dec 6 – 12");
    swipeRight();
    expect(label()).toBe("Nov 29 – Dec 5");
    swipeRight();
    expect(label()).toBe("Nov 22 – 28");
  });

  it("a tap selects the day and does not page", async () => {
    await open("week");
    const day = screen.getByRole("gridcell", { name: "Friday, December 4" });
    fireEvent.pointerDown(day, { pointerId: 1, pointerType: "touch", isPrimary: true, clientX: 200, clientY: 300 });
    fireEvent.pointerUp(day, { pointerId: 1, pointerType: "touch", isPrimary: true, clientX: 203, clientY: 301 });
    fireEvent.click(day);
    expect(label()).toBe("Nov 29 – Dec 5");
    expect(selected()).toBe("Friday, December 4");
  });

  it("a swipe that starts on a tile pages, and the click after it does not pick the day", async () => {
    await open("week");
    const day = screen.getByRole("gridcell", { name: "Friday, December 4" });
    touch(day, [300, 400], [200, 400]);
    fireEvent.click(day);
    expect(label()).toBe("Dec 6 – 12");
    expect(selected()).toBe("Wednesday, December 9");
  });

  it("a vertical move, a diagonal one and a short drag do not page", async () => {
    await open("week");
    touch(area(), [200, 300], [205, 480]);
    touch(area(), [200, 300], [290, 420]); // sideways 90 but down 120: not 1.5x
    touch(area(), [200, 300], [180, 300]); // 20px: under any fling (isSwipe covers slow 30px)
    expect(label()).toBe("Nov 29 – Dec 5");
  });

  it("a cancelled touch (the browser took over scrolling) does not page", async () => {
    await open("week");
    fireEvent.pointerDown(area(), { pointerId: 1, pointerType: "touch", isPrimary: true, clientX: 300, clientY: 400 });
    fireEvent.pointerCancel(area(), { pointerId: 1, pointerType: "touch" });
    fireEvent.pointerUp(area(), { pointerId: 1, pointerType: "touch", isPrimary: true, clientX: 100, clientY: 400 });
    expect(label()).toBe("Nov 29 – Dec 5");
  });

  it("a mouse drag does nothing; a pen swipe pages", async () => {
    await open("week");
    swipeLeft(area(), "mouse");
    swipeRight(area(), "mouse");
    expect(label()).toBe("Nov 29 – Dec 5");
    swipeLeft(area(), "pen");
    expect(label()).toBe("Dec 6 – 12");
  });

  it("the area leaves vertical panning to the browser, and the slide plays the way it went", async () => {
    await open("week");
    expect(area().className).toContain("sched-swipe");
    expect(document.querySelector(".sched-slide-next, .sched-slide-prev")).toBeNull();
    swipeLeft();
    expect(document.querySelector(".sched-slide-next")).toBeInTheDocument();
    swipeRight();
    expect(document.querySelector(".sched-slide-prev")).toBeInTheDocument();
  });
});

describe("Schedule month", () => {
  it("starts the grid on Sunday and a swipe pages the month", async () => {
    await open("month");
    expect(label()).toBe("December 2026");
    // December 2026 starts on a Tuesday: the grid starts Sunday Nov 29 and ends Saturday Jan 2.
    expect(screen.getAllByRole("gridcell")[0]).toHaveAccessibleName("Sunday, November 29");
    expect(screen.getAllByRole("gridcell")).toHaveLength(35);
    expect([...document.querySelectorAll(".sched-month-dow")].map((d) => d.textContent).join("")).toBe("SMTWTFS");
    swipeLeft();
    expect(label()).toBe("January 2027");
    // The 1st when today isn't in that month.
    expect(selected()).toBe("Friday, January 1");
    swipeRight();
    swipeRight();
    expect(label()).toBe("November 2026");
  });

  it("a vertical move and a mouse drag do not page; a tap selects", async () => {
    await open("month");
    touch(area(), [200, 300], [200, 100]);
    swipeLeft(area(), "mouse");
    expect(label()).toBe("December 2026");
    fireEvent.click(screen.getByRole("gridcell", { name: "Thursday, December 10" }));
    expect(selected()).toBe("Thursday, December 10");
  });
});

describe("Schedule list", () => {
  it("a swipe pages the list by month, and Today comes back", async () => {
    await open("list");
    expect(label()).toBe("December 2026");
    swipeLeft();
    expect(label()).toBe("January 2027");
    expect(await screen.findByText("Nothing scheduled this month")).toBeInTheDocument();
    swipeRight();
    swipeRight();
    expect(label()).toBe("November 2026");
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(label()).toBe("December 2026");
  });

  it("a vertical move and a mouse drag do not page", async () => {
    await open("list");
    touch(area(), [200, 300], [210, 120]);
    swipeLeft(area(), "mouse");
    expect(label()).toBe("December 2026");
  });
});

describe("isSwipe", () => {
  it("needs mostly sideways travel, far or fast", () => {
    expect(isSwipe(-60, 10, 400)).toBe(true);
    expect(isSwipe(-60, 50, 400)).toBe(false); // not 1.5x
    expect(isSwipe(-30, 0, 400)).toBe(false); // short and slow
    expect(isSwipe(-30, 0, 40)).toBe(true); // a fling
    expect(isSwipe(-10, 0, 5)).toBe(false);
    expect(isSwipe(0, 0, 10)).toBe(false);
  });
});
