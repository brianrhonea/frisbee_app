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
      <PlayEditor teamId="t1" id={null} canSave {...props} />
    </ConfirmProvider>,
  );
const tool = (name: string) => screen.getByRole("button", { name });
const draw = () => fireEvent.click(screen.getByText("drag-line"));
const piece = { id: "e1", kind: "offense" as const, position: { x: 0.5, y: 0.5 }, label: "1" };
const existing = { name: "Vert", category: "offense", notes: "", elements: [piece], arrows: [], steps: [], drawings: [] } as unknown as PlayDoc;

describe("QA: save failures and races", () => {
  it("a failed PUT keeps the user on the page, shows the error and stays unsaved", async () => {
    callApi.mockRejectedValueOnce(new Error("Server said no"));
    show({ id: "p1", initial: existing });
    fireEvent.click(tool("Pen"));
    draw();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByText("Server said no")).toBeInTheDocument());
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled();
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
  });

  it("a new play whose follow-up PUT fails stays on the page with the error, then a retry completes", async () => {
    postWithId.mockRejectedValueOnce(new Error("lost")); // first try's answer lost
    show({ board: true });
    draw();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.change(await screen.findByLabelText("Play name"), { target: { value: "Zone" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByText("lost")).toBeInTheDocument());
    draw(); // newer body than the first try
    // The first try did land, so every retry is a 409 replay (postWithId reports `replayed`), which must PUT.
    postWithId.mockResolvedValue({ id: "new1", replayed: true });
    callApi.mockRejectedValueOnce(new Error("PUT failed"));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByText("PUT failed")).toBeInTheDocument());
    expect(replace).not.toHaveBeenCalled();
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    // Retry succeeds.
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/teams/t1/plays/new1"));
  });

  it("an edit while a NEW play's create is in flight is sent as an update, not lost", async () => {
    let finish!: (v: unknown) => void;
    postWithId.mockReturnValueOnce(new Promise((r) => (finish = r)));
    show({ board: true });
    draw();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.change(await screen.findByLabelText("Play name"), { target: { value: "Zone" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(postWithId).toHaveBeenCalledTimes(1));
    draw();
    finish({ id: "new1" });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/teams/t1/plays/new1"));
    expect(callApi).toHaveBeenCalledTimes(1);
    expect(callApi.mock.calls[0]![2].body.drawings).toHaveLength(2);
  });

  it("two edits during one in-flight save still leave it unsaved", async () => {
    let finish!: (v: unknown) => void;
    callApi.mockReturnValueOnce(new Promise((r) => (finish = r)));
    show({ id: "p1", initial: existing });
    fireEvent.click(tool("Pen"));
    draw();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(callApi).toHaveBeenCalledTimes(1));
    draw();
    draw();
    finish({});
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled());
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
  });
});
