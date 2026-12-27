import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { PlayDoc } from "@stall10/shared";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const callApi = vi.fn();
const postWithId = vi.fn();
const push = vi.fn();
const replace = vi.fn();
vi.mock("@/lib/client", async () => ({ ...(await vi.importActual<object>("@/lib/client")), callApi: (...a: unknown[]) => callApi(...a) }));
vi.mock("@/lib/createOnce", () => ({ postWithId: (...a: unknown[]) => postWithId(...a) }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "me" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
// jsdom has no SVG geometry: a stand-in field that drives the editor's handlers.
vi.mock("@/components/team/playbook/PlayField", () => ({
  PlayField: (p: {
    className?: string;
    drawings?: unknown[];
    elements: unknown[];
    handlers?: {
      onDown: (h: unknown) => void;
      onMove: (at: unknown, d: string | null) => void;
      onUp: (at: unknown) => void;
    };
  }) => (
    <div data-testid="field" className={p.className} data-strokes={p.drawings?.length ?? 0} data-pieces={p.elements.length}>
      {p.handlers && (
        <>
          <button
            onClick={() => {
              p.handlers!.onDown({ kind: "field", at: { x: 0.1, y: 0.1 } });
              p.handlers!.onMove({ x: 0.3, y: 0.3 }, null);
              p.handlers!.onMove({ x: 0.5, y: 0.5 }, null);
              p.handlers!.onUp({ x: 0.5, y: 0.5 });
            }}
          >
            drag-line
          </button>
          <button
            onClick={() => {
              p.handlers!.onDown({ kind: "field", at: { x: 0.1, y: 0.1 } });
              p.handlers!.onMove({ x: 0.2, y: 0.2 }, "d1");
              p.handlers!.onUp({ x: 0.2, y: 0.2 });
            }}
          >
            drag-erase
          </button>
          <button
            onClick={() => {
              p.handlers!.onDown({ kind: "field", at: { x: 0.4, y: 0.4 } });
              p.handlers!.onUp({ x: 0.4, y: 0.4 });
            }}
          >
            tap-field
          </button>
        </>
      )}
    </div>
  ),
}));

import { PlayEditor } from "@/components/team/playbook/PlayEditor";
import { ConfirmProvider } from "@/components/ui/ConfirmDialog";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});
beforeEach(() => {
  callApi.mockReset().mockResolvedValue({});
  postWithId.mockReset().mockResolvedValue({ id: "new1" });
  push.mockReset();
  replace.mockReset();
});
afterEach(cleanup);

const show = (props: Partial<React.ComponentProps<typeof PlayEditor>> = {}) =>
  render(
    <ConfirmProvider>
      <a href="/teams/t1/playbook" onClick={(e) => e.preventDefault()}>Playbook link</a>
      <PlayEditor teamId="t1" id={null} canSave {...props} />
    </ConfirmProvider>,
  );
const field = () => screen.getByTestId("field");
const strokes = () => Number(field().getAttribute("data-strokes"));
const tool = (name: string) => screen.getByRole("button", { name });
const draw = () => fireEvent.click(screen.getByText("drag-line"));

const piece = { id: "e1", kind: "offense" as const, position: { x: 0.5, y: 0.5 }, label: "1" };
const stroke = (id: string) => ({ id, color: "white" as const, points: [{ x: 0.1, y: 0.1 }, { x: 0.4, y: 0.4 }] });

describe("the unified editor", () => {
  it("has the tools in order, each with a label", () => {
    show();
    const bar = screen.getByRole("toolbar", { name: "Tools" });
    expect(within(bar).getAllByRole("button").slice(0, 9).map((b) => b.getAttribute("aria-label"))).toEqual(["Move", "Pen", "Offense", "Defense", "Disc", "Cone", "Cut", "Throw", "Erase"]);
  });

  it("opens a blank field with the pen selected when asked, and the move tool otherwise", () => {
    show({ board: true });
    expect(tool("Pen")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Blank field")).toBeInTheDocument();
    cleanup();
    show();
    expect(tool("Move")).toHaveAttribute("aria-pressed", "true");
  });

  it("draws a pen stroke on the setup, and undo and redo cover it", () => {
    show({ board: true });
    draw();
    expect(strokes()).toBe(1);
    fireEvent.click(screen.getByText("Undo"));
    expect(strokes()).toBe(0);
    fireEvent.click(screen.getByText("Redo"));
    expect(strokes()).toBe(1);
  });

  it("clears the field including strokes, and undo brings them back", async () => {
    show({ board: true });
    draw();
    fireEvent.click(screen.getByText("Clear field"));
    fireEvent.click(await screen.findByRole("button", { name: "Clear" }));
    await waitFor(() => expect(strokes()).toBe(0));
    fireEvent.click(screen.getByText("Undo"));
    expect(strokes()).toBe(1);
  });

  it("draws on a step, and the line stays for the whole play", () => {
    show({ initial: { elements: [piece], arrows: [], steps: [], drawings: [] } as unknown as PlayDoc });
    fireEvent.click(screen.getByText("Add step"));
    expect(tool("Pen")).not.toBeDisabled();
    expect(tool("Offense")).toBeDisabled();
    expect(tool("Cut")).toBeDisabled();
    fireEvent.click(tool("Pen"));
    draw();
    expect(strokes()).toBe(1);
    fireEvent.click(screen.getByRole("tab", { name: "Setup" }));
    expect(strokes()).toBe(1);
  });

  it("opening a step drops a setup-only tool, so it isn't still armed back on the setup", () => {
    show({ initial: { elements: [piece], arrows: [], steps: [{ id: "s1", note: "", paths: {} }], drawings: [] } as unknown as PlayDoc });
    fireEvent.click(tool("Offense"));
    fireEvent.click(screen.getByRole("tab", { name: "Step 1" }));
    expect(tool("Move")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("tab", { name: "Setup" }));
    expect(tool("Move")).toHaveAttribute("aria-pressed", "true");
    const before = Number(screen.getByTestId("field").getAttribute("data-pieces"));
    fireEvent.click(screen.getByText("tap-field"));
    expect(Number(screen.getByTestId("field").getAttribute("data-pieces"))).toBe(before);
  });

  it("keeps the pen when opening a step", () => {
    show({ initial: { elements: [piece], arrows: [], steps: [{ id: "s1", note: "", paths: {} }], drawings: [] } as unknown as PlayDoc });
    fireEvent.click(tool("Pen"));
    fireEvent.click(screen.getByRole("tab", { name: "Step 1" }));
    expect(tool("Pen")).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps the pen when adding a step, like the app", () => {
    show({ initial: { elements: [piece], arrows: [], steps: [], drawings: [] } as unknown as PlayDoc });
    fireEvent.click(tool("Pen"));
    fireEvent.click(screen.getByText("Add step"));
    expect(tool("Pen")).toHaveAttribute("aria-pressed", "true");
  });

  it("places pieces on the setup only", () => {
    show();
    fireEvent.click(tool("Offense"));
    fireEvent.click(screen.getByText("tap-field"));
    expect(field()).toHaveAttribute("data-pieces", "1");
  });

  it("says the field is full at the stroke cap and draws no more", () => {
    const drawings = Array.from({ length: 100 }, (_, i) => stroke(`d${i}`));
    show({ board: true, initial: { elements: [], arrows: [], steps: [], drawings } as unknown as PlayDoc, id: "p1" });
    // An existing play opens on Move: pick the pen.
    fireEvent.click(tool("Pen"));
    expect(screen.getByRole("status")).toHaveTextContent(/full/i);
    draw();
    expect(strokes()).toBe(100);
  });

  it("erases a stroke by dragging the eraser over it", () => {
    show({ initial: { elements: [], arrows: [], steps: [], drawings: [stroke("d1")] } as unknown as PlayDoc, id: "p1" });
    fireEvent.click(tool("Erase"));
    fireEvent.click(screen.getByText("drag-erase"));
    expect(strokes()).toBe(0);
  });
});

describe("admins save", () => {
  it("asks a new play for its name and kind, then posts it as a play", async () => {
    show({ board: true });
    draw();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Play name"), { target: { value: "Vert stack" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(postWithId).toHaveBeenCalledTimes(1));
    const [, path, body] = postWithId.mock.calls[0]!;
    expect(path).toBe("/v1/teams/t1/plays");
    expect(body).toMatchObject({ kind: "play", name: "Vert stack", category: "offense" });
    expect(body.drawings).toHaveLength(1);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/teams/t1/plays/new1"));
  });

  it("saves an old whiteboard back as a play, with kind play", async () => {
    const wb = { name: "Chalk talk", category: "offense", notes: "", kind: "whiteboard", elements: [piece], arrows: [], steps: [], drawings: [stroke("d1")] } as unknown as PlayDoc;
    show({ id: "wb1", initial: wb });
    fireEvent.click(screen.getByText("Add step"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(callApi).toHaveBeenCalledTimes(1));
    const [, path, opts] = callApi.mock.calls[0]!;
    expect(path).toBe("/v1/teams/t1/plays/wb1");
    expect(opts.method).toBe("PUT");
    expect(opts.body.kind).toBe("play");
    expect(opts.body.steps).toHaveLength(1);
  });

  it("asks before leaving with unsaved changes (link click and the browser's own prompt)", async () => {
    show({ board: true });
    draw();
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByText("Playbook link"));
    // Admins get the app's wording; "Discard sketch?" is for members who can't save.
    expect(await screen.findByText("Discard changes?")).toBeInTheDocument();
    expect(screen.getByText("You have unsaved changes to this play.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(push).toHaveBeenCalledWith("/teams/t1/playbook");
  });
});

describe("members who cannot save", () => {
  it("get no Save control and a hint, and never reach the API", async () => {
    show({ board: true, canSave: false });
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(/only the team's admins can save/i);
    draw();
    fireEvent.click(screen.getByText("tap-field"));
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(strokes()).toBe(1);
    expect(callApi).not.toHaveBeenCalled();
    expect(postWithId).not.toHaveBeenCalled();
  });

  it("can place pieces, add a step and play it back locally", () => {
    show({ canSave: false });
    fireEvent.click(tool("Offense"));
    fireEvent.click(screen.getByText("tap-field"));
    fireEvent.click(screen.getByText("Add step"));
    expect(screen.getByRole("tab", { name: "Step 1" })).toBeInTheDocument();
    expect(screen.getByText(/▶ Play/)).toBeInTheDocument();
    expect(callApi).not.toHaveBeenCalled();
    expect(postWithId).not.toHaveBeenCalled();
  });

  it("are still asked before discarding what they drew", async () => {
    show({ board: true, canSave: false });
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false); // nothing changed yet
    draw();
    const ev2 = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev2);
    expect(ev2.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByText("Playbook link"));
    expect(await screen.findByText("Discard sketch?")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Playbook link"));
    fireEvent.click(await screen.findByRole("button", { name: "Discard" }));
    expect(push).toHaveBeenCalledWith("/teams/t1/playbook");
    expect(callApi).not.toHaveBeenCalled();
    expect(postWithId).not.toHaveBeenCalled();
  });

  it("are not asked when nothing changed", () => {
    show({ canSave: false, id: "p1", initial: { name: "Play", elements: [piece], arrows: [], steps: [], drawings: [] } as unknown as PlayDoc });
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
    fireEvent.click(screen.getByText("Playbook link"));
    expect(screen.queryByText("Discard sketch?")).toBeNull();
  });
});

describe("saves racing with edits (L3a, L3b)", () => {
  const existing = { name: "Vert", category: "offense", notes: "", elements: [piece], arrows: [], steps: [], drawings: [] } as unknown as PlayDoc;

  it("keeps the play unsaved when the person draws while a save is in flight", async () => {
    let finish!: (v: unknown) => void;
    callApi.mockReturnValueOnce(new Promise((r) => (finish = r)));
    show({ id: "p1", initial: existing });
    fireEvent.click(tool("Pen"));
    draw();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(callApi).toHaveBeenCalledTimes(1));
    draw(); // drawn during the await
    finish({});
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled());
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
  });

  it("shows Saved when nothing changed during the save", async () => {
    show({ id: "p1", initial: existing });
    fireEvent.click(tool("Pen"));
    draw();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Saved" })).toBeDisabled());
  });

  it("a retried new play that meets 409 sends the newer body as an update before leaving", async () => {
    // First try: the server stored it but the answer was lost.
    postWithId.mockRejectedValueOnce(new Error("Network error"));
    show({ board: true });
    draw();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.change(await screen.findByLabelText("Play name"), { target: { value: "Vert stack" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByText("Network error")).toBeInTheDocument());
    expect((postWithId.mock.calls[0]![2] as { drawings: unknown[] }).drawings).toHaveLength(1);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    // More edits, then save again: the API answers 409 for the taken id, which counts as success with the stored id.
    postWithId.mockResolvedValueOnce({ id: "new1", replayed: true });
    draw();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/teams/t1/plays/new1"));
    expect(postWithId).toHaveBeenCalledTimes(2);
    expect(callApi).toHaveBeenCalledTimes(1);
    const [, path, opts] = callApi.mock.calls[0]!;
    expect(path).toBe("/v1/teams/t1/plays/new1");
    expect(opts.method).toBe("PUT");
    expect(opts.body.drawings).toHaveLength(2);
    expect(opts.body.name).toBe("Vert stack");
  });

  const saveNew = async () => {
    show({ board: true });
    draw();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.change(await screen.findByLabelText("Play name"), { target: { value: "Vert stack" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
  };

  it("a 409 replay always sends one update, even when the body equals the first try's (L5)", async () => {
    postWithId.mockRejectedValueOnce(new Error("Network error"));
    await saveNew();
    await waitFor(() => expect(screen.getByText("Network error")).toBeInTheDocument());
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    postWithId.mockResolvedValueOnce({ id: "new1", replayed: true });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/teams/t1/plays/new1"));
    expect(callApi).toHaveBeenCalledTimes(1);
    expect(callApi.mock.calls[0]![2].method).toBe("PUT");
    expect(postWithId.mock.calls[0]![2]).toEqual(postWithId.mock.calls[1]![2]);
  });

  it("keeps updating while the person draws during the create and leaves only when the bodies match (L4)", async () => {
    let finish!: (v: unknown) => void;
    postWithId.mockReturnValueOnce(new Promise((r) => (finish = r)));
    let puts = 0;
    callApi.mockImplementation(async () => {
      puts++;
      if (puts < 3) draw(); // still drawing while the updates go up
    });
    await saveNew();
    await waitFor(() => expect(postWithId).toHaveBeenCalledTimes(1));
    draw(); // during the create
    expect(replace).not.toHaveBeenCalled();
    finish({ id: "new1" });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/teams/t1/plays/new1"));
    expect(callApi).toHaveBeenCalledTimes(3);
    const last = callApi.mock.calls[2]![2].body as { drawings: unknown[] };
    expect(last.drawings).toHaveLength(4); // the first line, plus every one drawn since (during the create, then in two updates)
    expect(callApi.mock.calls.every((c) => c[2].method === "PUT")).toBe(true);
  });

  it("stays on the page, unsaved, when the content keeps changing past the bound (L4)", async () => {
    callApi.mockImplementation(async () => {
      draw(); // never settles
    });
    postWithId.mockResolvedValueOnce({ id: "new1", replayed: true });
    await saveNew();
    await waitFor(() => expect(screen.getByText(/you kept editing while it saved/i)).toBeInTheDocument());
    expect(replace).not.toHaveBeenCalled();
    expect(callApi.mock.calls.length).toBeGreaterThan(1);
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled();
  });

  it("a new play saved once with nothing changed makes no extra update", async () => {
    show({ board: true });
    draw();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.change(await screen.findByLabelText("Play name"), { target: { value: "Vert stack" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(replace).toHaveBeenCalled());
    expect(callApi).not.toHaveBeenCalled();
  });
});

describe("the rules' caps in the editor (L2)", () => {
  it("decimate keeps the first and last points and the cap", async () => {
    const { decimate } = await import("@/components/team/playbook/play_editor_state");
    const pts = Array.from({ length: 450 }, (_, i) => ({ x: i / 450, y: 0.5 }));
    const out = decimate(pts, 200);
    expect(out).toHaveLength(200);
    expect(out[0]).toEqual(pts[0]);
    expect(out[199]).toEqual(pts[449]);
    expect(decimate(pts.slice(0, 5), 200)).toHaveLength(5);
  });

  it("playBody holds the name to 100 and the notes to 5000", async () => {
    const { playBody } = await import("@/components/team/playbook/play_editor_state");
    const body = playBody({ elements: [], arrows: [], steps: [], drawings: [] }, { name: ` ${"n".repeat(150)}`, category: "offense", notes: "x".repeat(6000) });
    expect(body.name).toHaveLength(100);
    expect(body.notes).toHaveLength(5000);
  });

  it("the name and notes inputs carry the limits", () => {
    show({ board: true });
    expect(screen.getByLabelText("Name")).toHaveAttribute("maxlength", "100");
    expect(screen.getByLabelText("Notes")).toHaveAttribute("maxlength", "5000");
  });

  it("stops at 100 arrows and says so", () => {
    const arrows = Array.from({ length: 100 }, (_, i) => ({ id: `a${i}`, kind: "cut" as const, points: [{ x: 0.1, y: 0.1 }, { x: 0.4, y: 0.4 }] }));
    show({ id: "p1", initial: { name: "Full", elements: [], arrows, steps: [], drawings: [] } as unknown as PlayDoc });
    fireEvent.click(tool("Cut"));
    expect(screen.getByRole("status")).toHaveTextContent(/all the arrows/i);
    fireEvent.click(screen.getByText("drag-line"));
    // No arrow was added, so nothing changed.
    expect(screen.getByText("Saved play")).toBeInTheDocument();
  });
});
