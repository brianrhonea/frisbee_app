import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mutedRoomKey } from "@stall10/shared";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// The chat's mute icon and the message action bar (mock-up board 2): icon buttons, shown on hover or focus
// (and the tapped message on touch), same behaviour as the text links they replace.

const callApi = vi.fn();
let prefs: { data: unknown; error: string | null } = { data: { mutedRooms: [] }, error: null };
vi.mock("@/lib/live", () => ({ useLiveDoc: () => prefs }));
vi.mock("@/lib/client", async () => ({ ...(await vi.importActual<object>("@/lib/client")), callApi: (...a: unknown[]) => callApi(...a) }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "u1" } }) }));
vi.mock("@/lib/outbox", () => ({ submitOutbox: vi.fn(), queuedNotice: () => "" }));
vi.mock("@/lib/drafts", () => ({ loadDraft: () => "", saveDraft: vi.fn() }));
vi.mock("@/components/Mentions", () => ({ MentionMenu: () => null, suggestionsAt: () => null }));
let confirmYes = true;
vi.mock("@/components/ui/ConfirmDialog", () => ({ useConfirm: () => () => Promise.resolve(confirmYes) }));

import { MuteButton } from "@/components/MuteButton";
import { MessageActions } from "@/components/ChatComposer";
import { MessageActionButton, useSelectedMessage } from "@/components/MessageActionButton";

beforeEach(() => {
  callApi.mockReset().mockResolvedValue({});
  prefs = { data: { mutedRooms: [] }, error: null };
  confirmYes = true;
});
afterEach(cleanup);

describe("MuteButton", () => {
  it("is a 'Mute notifications' icon button, not pressed, with a tooltip and no visible text", () => {
    render(<MuteButton target={{ teamId: "t1", roomId: "r1" }} />);
    const b = screen.getByRole("button", { name: "Mute notifications" });
    expect(b).toHaveAttribute("aria-pressed", "false");
    expect(b).toHaveAttribute("title", "Mute notifications");
    expect(b.textContent).toBe("");
    expect(b.querySelector("svg")).not.toBeNull();
    expect(b.className).not.toContain(" on");
  });

  it("reads 'Unmute notifications', pressed and tinted, while muted", () => {
    prefs = { data: { mutedRooms: [mutedRoomKey("t1", "r1")] }, error: null };
    render(<MuteButton target={{ teamId: "t1", roomId: "r1" }} />);
    const b = screen.getByRole("button", { name: "Unmute notifications" });
    expect(b).toHaveAttribute("aria-pressed", "true");
    expect(b.className).toContain("on");
    expect(b.getAttribute("title")).toMatch(/Muted/);
  });

  it("asks the API to mute (and unmute) the room", async () => {
    render(<MuteButton target={{ teamId: "t1", roomId: "r1" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Mute notifications" }));
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(callApi.mock.calls[0]![1]).toBe("/v1/me/notification-settings/mute");
    expect(callApi.mock.calls[0]![2]).toMatchObject({ method: "PUT", body: { teamId: "t1", roomId: "r1", muted: true } });
  });

  it("sends the conversation for a direct message", async () => {
    render(<MuteButton target={{ conversationId: "c1" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Mute notifications" }));
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(callApi.mock.calls[0]![2].body).toMatchObject({ conversationId: "c1", muted: true });
  });

  it("renders nothing until the settings have loaded", () => {
    prefs = { data: undefined, error: null };
    const { container } = render(<MuteButton target={{ conversationId: "c1" }} />);
    expect(container.firstChild).toBeNull();
  });
});

describe("MessageActions toolbar", () => {
  const bar = () => screen.getByRole("toolbar", { name: "Message actions" });
  const names = () => Array.from(bar().querySelectorAll("button")).map((b) => b.getAttribute("aria-label"));

  it("is a toolbar of icon buttons: reply, react, then delete for your own message", () => {
    render(<MessageActions path="/v1/m/1" mine={null} canDelete onReply={() => undefined} />);
    expect(names()).toEqual(["Reply", "React", "Delete"]);
    for (const b of bar().querySelectorAll("button")) {
      expect(b.textContent).toBe("");
      expect(b).toHaveAttribute("title", b.getAttribute("aria-label"));
      expect(b.querySelector("svg")).not.toBeNull();
    }
    expect(bar().querySelector(".message-actions-divider")).not.toBeNull();
  });

  it("has no Delete (or divider) on a message you may not delete", () => {
    render(<MessageActions path="/v1/m/1" mine={null} canDelete={false} onReply={() => undefined} />);
    expect(names()).toEqual(["Reply", "React"]);
    expect(bar().querySelector(".message-actions-divider")).toBeNull();
  });

  it("has no Reply where replying is not allowed", () => {
    render(<MessageActions path="/v1/m/1" mine={null} canDelete={false} />);
    expect(names()).toEqual(["React"]);
  });

  it("puts the extras (Pin) before the divider and Delete", () => {
    render(
      <MessageActions
        path="/v1/m/1"
        mine={null}
        canDelete
        onReply={() => undefined}
        extra={<MessageActionButton icon="pin" label="Pin" onClick={() => undefined} />}
      />,
    );
    expect(names()).toEqual(["Reply", "React", "Pin", "Delete"]);
  });

  it("keeps every button in the tab order so the keyboard reaches the hidden bar", () => {
    render(<MessageActions path="/v1/m/1" mine={null} canDelete onReply={() => undefined} />);
    for (const b of bar().querySelectorAll("button")) {
      expect(b.getAttribute("tabindex")).not.toBe("-1");
      expect(b.hasAttribute("hidden")).toBe(false);
      expect((b as HTMLElement).style.display).not.toBe("none");
      expect((b as HTMLElement).style.visibility).not.toBe("hidden");
      (b as HTMLElement).focus();
      expect(document.activeElement).toBe(b);
    }
  });

  it("calls Reply", () => {
    const onReply = vi.fn();
    render(<MessageActions path="/v1/m/1" mine={null} canDelete={false} onReply={onReply} />);
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    expect(onReply).toHaveBeenCalledOnce();
  });

  it("opens the reaction bubble and sends the pick", async () => {
    render(<MessageActions path="/v1/m/1" mine={null} canDelete={false} />);
    const react = screen.getByRole("button", { name: "React" });
    expect(react).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(react);
    expect(react).toHaveAttribute("aria-expanded", "true");
    const first = document.querySelector(".reaction-bubble .reaction-quick button") as HTMLButtonElement;
    expect(first).not.toBeNull();
    fireEvent.click(first);
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(callApi.mock.calls[0]![1]).toBe("/v1/m/1/reaction");
    expect(callApi.mock.calls[0]![2]).toMatchObject({ method: "PUT" });
  });

  it("shows your reaction in place of the icon", () => {
    render(<MessageActions path="/v1/m/1" mine="🔥" canDelete={false} />);
    expect(screen.getByRole("button", { name: "React" }).textContent).toBe("🔥");
  });

  it("asks before deleting, and only then deletes", async () => {
    const onDeleted = vi.fn();
    confirmYes = false;
    render(<MessageActions path="/v1/m/1" mine={null} canDelete onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await Promise.resolve();
    await Promise.resolve();
    expect(callApi).not.toHaveBeenCalled();
    confirmYes = true;
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
    expect(callApi.mock.calls[0]![1]).toBe("/v1/m/1");
    expect(callApi.mock.calls[0]![2]).toMatchObject({ method: "DELETE" });
  });

  it("shows an API error under the message", async () => {
    callApi.mockRejectedValueOnce(new Error("Nope"));
    render(<MessageActions path="/v1/m/1" mine={null} canDelete onDeleted={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Nope")).toBeInTheDocument();
  });

  it("styles Delete as the error colour", () => {
    render(<MessageActions path="/v1/m/1" mine={null} canDelete />);
    expect(screen.getByRole("button", { name: "Delete" }).className).toContain("danger");
  });
});

describe("tapped message (touch)", () => {
  function Rows() {
    const { selected, selectRow } = useSelectedMessage();
    return (
      <>
        {["a", "b"].map((id) => (
          <div key={id} data-testid={id} className={`message${selected === id ? " selected" : ""}`} onClick={(e) => selectRow(e, id)}>
            <p>text {id}</p>
            <button type="button">inner {id}</button>
            <div role="toolbar">
              <button type="button">act {id}</button>
            </div>
          </div>
        ))}
      </>
    );
  }
  it("selects the tapped row, moves on to another, and toggles off", () => {
    render(<Rows />);
    fireEvent.click(screen.getByText("text a"));
    expect(screen.getByTestId("a").className).toContain("selected");
    fireEvent.click(screen.getByText("text b"));
    expect(screen.getByTestId("a").className).not.toContain("selected");
    expect(screen.getByTestId("b").className).toContain("selected");
    fireEvent.click(screen.getByText("text b"));
    expect(screen.getByTestId("b").className).not.toContain("selected");
  });
  it("ignores taps on buttons and on the bar", () => {
    render(<Rows />);
    fireEvent.click(screen.getByText("inner a"));
    fireEvent.click(screen.getByText("act a"));
    expect(document.querySelector(".selected")).toBeNull();
  });
});

describe("action bar styles", () => {
  const css = readFileSync(resolve(__dirname, "../../app/app.css"), "utf8");
  it("is revealed by hover and focus, hidden without display:none, and by selection on touch only", () => {
    expect(css).toMatch(/\.message:hover \.message-actions, \.message:focus-within \.message-actions \{ opacity: 1/);
    const base = css.slice(css.indexOf(".message-actions {"), css.indexOf("}", css.indexOf(".message-actions {")));
    expect(base).toContain("opacity: 0");
    expect(base).not.toContain("display: none");
    expect(base).toContain("var(--line-strong)");
    expect(css).toMatch(/@media \(hover: none\) \{\s*\.message\.selected \.message-actions \{ opacity: 1/);
    // Not shown on every message on touch screens.
    expect(css).not.toMatch(/@media \(hover: none\) \{ \.message-actions/);
  });
});
