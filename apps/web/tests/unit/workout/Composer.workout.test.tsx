import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The composer's workout form (docs/specifications/contracts/workout-form.md).

const sent: { workout?: unknown; body: string }[] = [];
const user = { uid: "me", displayName: "Sam Rivers" };
let readPosts: () => Promise<unknown[]>;
const reads = vi.fn();

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user }) }));
vi.mock("@/lib/client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/client")>("@/lib/client")),
  callApi: () => Promise.resolve({ tournaments: [] }),
}));
vi.mock("@/lib/outbox", () => ({
  queuedNotice: () => "queued",
  submitOutbox: (_u: unknown, job: { body: { workout?: unknown; body: string } }) => (sent.push(job.body), Promise.resolve("sent")),
}));
vi.mock("@/lib/live", () => ({ useLiveQuery: () => ({ data: [], error: null }) }));
vi.mock("@/lib/firebase", () => ({ firestoreDb: () => ({}), firebaseAuth: () => null }));
vi.mock("firebase/firestore", () => ({
  collection: (_db: unknown, path: string) => path,
  where: (f: string, op: string, v: unknown) => `${f} ${op} ${String(v)}`,
  orderBy: (f: string, dir: string) => `${f} ${dir}`,
  limit: (n: number) => `limit ${n}`,
  query: (...parts: unknown[]) => parts,
  getDocs: (q: unknown) => (reads(q), readPosts().then((docs) => ({ docs: docs.map((d) => ({ data: () => d })) }))),
}));

import { Composer } from "@/components/Composer";

beforeEach(() => {
  sent.length = 0;
  reads.mockClear();
  readPosts = () => Promise.resolve([]);
});

const toggle = () => screen.getByRole("button", { name: "Workout" });
const nameBox = () => screen.getByRole("combobox", { name: /^(First|Next) exercise$/ });
const field = (name: string) => screen.getByRole("textbox", { name });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const enter = (el: HTMLElement) => fireEvent.keyDown(el, { key: "Enter" });
const lines = () => within(screen.queryByRole("list", { name: "Exercises" }) ?? document.createElement("ul")).queryAllByRole("listitem");
const lineTexts = () => lines().map((li) => li.querySelector(".exercise-open")!.textContent!.trim());
const statuses = () => screen.getAllByRole("status").map((s) => s.textContent).filter(Boolean);

async function open() {
  render(<Composer />);
  await act(async () => fireEvent.click(toggle()));
  type(field("Minutes"), "45");
}
function add(name: string, sets = "", reps = "", weight = "") {
  type(nameBox(), name);
  type(field("Sets"), sets);
  type(field("Reps"), reps);
  type(field("Weight"), weight);
  press("Add");
}
const post = () => act(async () => press("Send"));

describe("type and layout", () => {
  it("the drop-down is labelled Type of workout and lists every type", async () => {
    await open();
    const select = screen.getByRole("combobox", { name: "Type of workout" });
    expect(within(select).getAllByRole("option").length).toBeGreaterThan(5);
    expect(screen.queryByText("Activity")).toBeNull();
  });

  it("the add box comes before the list, First exercise until there is one", async () => {
    await open();
    expect(screen.getByRole("combobox", { name: "First exercise" })).toBeInTheDocument();
    add("Back squat", "3", "5", "185 lb");
    const box = screen.getByRole("combobox", { name: "Next exercise" });
    const list = screen.getByRole("list", { name: "Exercises" });
    expect(box.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("effort and suggestions", () => {
  it("no effort reads Not set, as in the app", async () => {
    await open();
    const effort = screen.getByRole("combobox", { name: "Effort" });
    expect(effort).toHaveValue("");
    expect(within(effort).getAllByRole("option")[0]).toHaveTextContent("Not set");
  });

  it.each([
    ["sq", "Back squat", "sq"],
    ["  SQ", "Back squat", "sq"],
    ["up", "Step-up", "up"],
    ["back s", "Back squat", "Back s"],
  ])("typing %j bolds the typed part of %s", async (typed, name, bold) => {
    await open();
    type(nameBox(), typed);
    const option = screen.getByRole("option", { name });
    expect(option.querySelector("b")!.textContent).toBe(bold);
    // One element inside the option, so its flex layout can't drop the spaces.
    expect(option.children).toHaveLength(1);
    expect(option.textContent).toBe(name);
  });
});

describe("adding, changing, removing", () => {
  it("Add puts it at the end, clears the box, returns to the name and says so", async () => {
    await open();
    add("Back squat", "3", "5", "185 lb");
    add("Box jump", "4", "6");
    expect(lineTexts()).toEqual(["Back squat 3 × 5 · 185 lb", "Box jump 4 × 6"]);
    for (const el of [nameBox(), field("Sets"), field("Reps"), field("Weight")]) expect(el).toHaveValue("");
    expect(nameBox()).toHaveFocus();
    expect(statuses()).toContain("Box jump added");
  });

  it("a new exercise copies no numbers from an earlier one", async () => {
    await open();
    add("Back squat", "3", "5", "185 lb");
    add("Back squat");
    expect(lineTexts()).toEqual(["Back squat 3 × 5 · 185 lb", "Back squat"]);
  });

  it("Enter moves name, sets, reps, weight, then adds, and is never the form's submit", async () => {
    await open();
    type(nameBox(), "Row");
    expect(enter(nameBox())).toBe(false); // default prevented
    expect(field("Sets")).toHaveFocus();
    type(field("Sets"), "3");
    expect(enter(field("Sets"))).toBe(false);
    expect(field("Reps")).toHaveFocus();
    expect(enter(field("Reps"))).toBe(false);
    expect(field("Weight")).toHaveFocus();
    expect(enter(field("Weight"))).toBe(false);
    expect(lineTexts()).toEqual(["Row 3 sets"]);
    expect(nameBox()).toHaveFocus();
    expect(fireEvent.keyDown(nameBox(), { key: "Enter", ctrlKey: true })).toBe(false);
    expect(sent).toEqual([]);
  });

  it("says what is wrong next to the box and puts the cursor there", async () => {
    await open();
    press("Add");
    expect(screen.getByRole("alert")).toHaveTextContent("Name the exercise.");
    expect(nameBox()).toHaveFocus();
    expect(nameBox()).toHaveAttribute("aria-invalid", "true");
    add("Row", "101");
    expect(screen.getByRole("alert")).toHaveTextContent("Sets go from 1 to 100.");
    expect(field("Sets")).toHaveFocus();
    type(field("Sets"), "3");
    expect(screen.queryByRole("alert")).toBeNull();
    type(field("Reps"), "1001");
    press("Add");
    expect(screen.getByRole("alert")).toHaveTextContent("Reps go from 1 to 1,000.");
    expect(field("Reps")).toHaveAccessibleDescription("Reps go from 1 to 1,000.");
    expect(lines()).toHaveLength(0);
  });

  it("tapping a line loads it; Save keeps its place and marks it meanwhile", async () => {
    await open();
    add("Back squat", "3", "5");
    add("Dip", "2", "10");
    add("Row");
    fireEvent.click(screen.getByRole("button", { name: /^Dip/ }));
    expect(nameBox()).toHaveValue("Dip");
    expect(field("Sets")).toHaveValue("2");
    expect(nameBox()).toHaveFocus();
    expect(screen.getByRole("button", { name: /^Dip/ })).toHaveAttribute("aria-current", "true");
    expect(lines()[1]).toHaveClass("editing");
    expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
    type(field("Reps"), "12");
    press("Save");
    expect(lineTexts()).toEqual(["Back squat 3 × 5", "Dip 2 × 12", "Row"]);
    expect(screen.getByRole("button", { name: /^Dip/ })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Add" })).toBeInTheDocument();
    expect(nameBox()).toHaveValue("");
  });

  it("Cancel leaves the line as it was and returns to it", async () => {
    await open();
    add("Dip", "2", "10");
    fireEvent.click(screen.getByRole("button", { name: /^Dip/ }));
    type(field("Reps"), "99");
    press("Cancel");
    expect(lineTexts()).toEqual(["Dip 2 × 10"]);
    expect(screen.getByRole("button", { name: /^Dip/ })).toHaveFocus();
    expect(nameBox()).toHaveValue("");
  });

  it("what was typed is kept when a line is tapped", async () => {
    await open();
    add("Dip");
    type(nameBox(), "Row");
    fireEvent.click(screen.getByRole("button", { name: /^Dip/ }));
    expect(lineTexts()).toEqual(["Dip", "Row"]);
    expect(nameBox()).toHaveValue("Dip");
    // And a changed line is saved when another is tapped.
    type(field("Sets"), "4");
    fireEvent.click(screen.getByRole("button", { name: /^Row/ }));
    expect(lineTexts()).toEqual(["Dip 4 sets", "Row"]);
    expect(nameBox()).toHaveValue("Row");
  });

  it("numbers without a name stop a tap on a line too", async () => {
    await open();
    add("Dip");
    type(field("Sets"), "3");
    fireEvent.click(screen.getByRole("button", { name: /^Dip/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Name the exercise.");
    expect(field("Sets")).toHaveValue("3");
  });

  it("Remove names the exercise, says so, and keeps focus nearby", async () => {
    await open();
    add("Dip");
    add("Row");
    add("Plank");
    press("Remove Row");
    expect(lineTexts()).toEqual(["Dip", "Plank"]);
    expect(statuses()).toContain("Row removed");
    expect(screen.getByRole("button", { name: /^Plank/ })).toHaveFocus();
    press("Remove Plank");
    expect(screen.getByRole("button", { name: /^Dip/ })).toHaveFocus();
    press("Remove Dip");
    expect(nameBox()).toHaveFocus();
    expect(lines()).toHaveLength(0);
  });

  it("removing the line being changed empties the box", async () => {
    await open();
    add("Dip", "2");
    fireEvent.click(screen.getByRole("button", { name: /^Dip/ }));
    press("Remove Dip");
    expect(nameBox()).toHaveValue("");
    expect(screen.getByRole("button", { name: "Add" })).toBeInTheDocument();
  });

  it("at 20 the box goes away until one is removed; a line can still be changed", async () => {
    await open();
    for (let i = 1; i <= 20; i++) add(`E${i}`);
    const limit = screen.getByText("That's the most you can add (20).");
    expect(limit).toHaveFocus();
    expect(screen.queryByRole("combobox", { name: /exercise/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "E4" }));
    expect(nameBox()).toHaveValue("E4");
    press("Save");
    expect(screen.queryByRole("combobox", { name: /exercise/ })).toBeNull();
    expect(screen.getByRole("button", { name: "E4" })).toHaveFocus();
    press("Remove E4");
    expect(nameBox()).toBeInTheDocument();
    expect(screen.queryByText("That's the most you can add (20).")).toBeNull();
  });
});

describe("posting", () => {
  it("adds a name left in the box first", async () => {
    await open();
    add("Dip", "2");
    type(nameBox(), "Row");
    type(field("Reps"), "8");
    await post();
    expect(sent[0]!.workout).toEqual({ activity: "run", durationMinutes: 45, exercises: [{ name: "Dip", sets: 2 }, { name: "Row", reps: 8 }] });
  });

  it("saves a line being changed in its place, not a second copy", async () => {
    await open();
    add("Dip", "2");
    add("Row");
    fireEvent.click(screen.getByRole("button", { name: /^Dip/ }));
    type(field("Sets"), "5");
    await post();
    expect((sent[0]!.workout as { exercises: unknown }).exercises).toEqual([{ name: "Dip", sets: 5 }, { name: "Row" }]);
  });

  it("stops on numbers without a name, keeping them", async () => {
    await open();
    type(field("Weight"), "135 lb");
    await post();
    expect(sent).toEqual([]);
    expect(screen.getByRole("alert")).toHaveTextContent("Name the exercise.");
    expect(nameBox()).toHaveFocus();
    expect(field("Weight")).toHaveValue("135 lb");
  });

  it("stops on reps outside the limits", async () => {
    await open();
    type(nameBox(), "Row");
    type(field("Reps"), "5000");
    await post();
    expect(sent).toEqual([]);
    expect(screen.getByRole("alert")).toHaveTextContent("Reps go from 1 to 1,000.");
  });

  it("keeps the added name when something else stops the post", async () => {
    await open();
    type(field("Minutes"), "");
    type(nameBox(), "Row");
    await post();
    expect(sent).toEqual([]);
    expect(lineTexts()).toEqual(["Row"]);
    expect(screen.getByRole("alert")).toHaveTextContent("whole minutes");
  });

  it("Ctrl+Enter in the words also adds the name first", async () => {
    await open();
    type(nameBox(), "Row");
    await act(async () => void fireEvent.keyDown(screen.getByRole("textbox", { name: "Write a post" }), { key: "Enter", ctrlKey: true }));
    expect((sent[0]!.workout as { exercises: unknown }).exercises).toEqual([{ name: "Row" }]);
  });
});

describe("suggestions", () => {
  const options = () => screen.queryAllByRole("option").filter((o) => o.closest(".exercise-options")).map((o) => o.textContent);

  it("is a combobox: arrows move, Enter picks and goes to Sets, Escape closes, the count is announced", async () => {
    await open();
    type(nameBox(), "box");
    expect(nameBox()).toHaveAttribute("aria-expanded", "true");
    expect(options()).toEqual(["Box jump", "Box squat", "Box step-up"]);
    expect(statuses()).toContain("3 suggestions");
    fireEvent.keyDown(nameBox(), { key: "ArrowDown" });
    fireEvent.keyDown(nameBox(), { key: "ArrowDown" });
    const chosen = screen.getByRole("option", { name: "Box squat" });
    expect(chosen).toHaveAttribute("aria-selected", "true");
    expect(nameBox()).toHaveAttribute("aria-activedescendant", chosen.id);
    fireEvent.keyDown(nameBox(), { key: "ArrowUp" });
    fireEvent.keyDown(nameBox(), { key: "ArrowUp" });
    expect(screen.getByRole("option", { name: "Box step-up" })).toHaveAttribute("aria-selected", "true");
    expect(enter(nameBox())).toBe(false);
    expect(nameBox()).toHaveValue("Box step-up");
    expect(field("Sets")).toHaveFocus();
    expect(nameBox()).toHaveAttribute("aria-expanded", "false");
    expect(lines()).toHaveLength(0);

    type(nameBox(), "box j");
    expect(statuses()).toContain("1 suggestion");
    expect(fireEvent.keyDown(nameBox(), { key: "Escape" })).toBe(false);
    expect(options()).toEqual([]);
    expect(nameBox()).toHaveValue("box j");
    type(nameBox(), "zzz");
    expect(statuses()).toContain("No suggestions");
  });

  it("a click picks; leaving the box closes them; anything can be typed", async () => {
    await open();
    type(nameBox(), "dead");
    fireEvent.click(screen.getByRole("option", { name: "Romanian deadlift" }));
    expect(nameBox()).toHaveValue("Romanian deadlift");
    expect(field("Sets")).toHaveFocus();
    type(nameBox(), "dead");
    fireEvent.blur(nameBox(), { relatedTarget: field("Sets") });
    expect(options()).toEqual([]);
    add("Tyre flip");
    expect(lineTexts()).toEqual(["Tyre flip"]);
  });

  it("the member's recent ones come first, and one in the workout is left out", async () => {
    readPosts = () => Promise.resolve([{ workout: { exercises: [{ name: "Box blast" }] } }]);
    await open();
    await waitFor(() => {
      type(nameBox(), "bo");
      expect(options()[0]).toBe("Box blast");
    });
    add("Box blast");
    type(nameBox(), "bo");
    expect(options()).toEqual(["Box jump", "Box squat", "Box step-up", "Lateral bound"]);
  });

  it("reads the member's newest posts once, only when the workout form opens", async () => {
    render(<Composer />);
    expect(reads).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(toggle()));
    expect(reads).toHaveBeenCalledTimes(1);
    expect(reads).toHaveBeenCalledWith(["posts", "authorId == me", "createdAt desc", "limit 20"]);
    await act(async () => fireEvent.click(toggle()));
    await act(async () => fireEvent.click(toggle()));
    type(nameBox(), "b");
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it("a failed read shows no error and leaves the common ones", async () => {
    readPosts = () => Promise.reject(new Error("permission-denied"));
    await open();
    type(nameBox(), "plank");
    expect(options()).toEqual(["Plank", "Side plank", "Copenhagen plank"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
