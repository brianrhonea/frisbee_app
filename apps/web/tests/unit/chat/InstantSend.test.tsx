import { act, fireEvent, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { arrive, box, changed, enter, held, open, reset, rows, say, sendButton, sends, settle, texts, type, world } from "./harness";
import { ApiError } from "@/lib/client";

// Instant send, shown on a conversation (TeamChatSend.test.tsx covers team rooms).
beforeEach(() => reset());

const offline = () => {
  world.online = false;
  for (const l of [...world.listeners]) l();
  changed();
};
const backOnline = async () => {
  world.online = true;
  for (const l of [...world.listeners]) l();
  changed();
  await settle();
};

describe("send", () => {
  it("clears the box and shows the message at once, before the server answers", async () => {
    const answers = held();
    await open();
    type("Hello there");
    enter();
    expect(box()).toHaveValue("");
    expect(texts()).toEqual(["Hello there"]);
    expect(rows()[0]).toHaveClass("mine", "message-sent-in");
    await settle();
    expect(sends()).toHaveLength(1);
    expect(sends()[0].body).toMatchObject({ text: "Hello there", uploadIds: [] });
    expect(box()).toBeEnabled();
    expect(screen.queryByText("Waiting to send")).toBeNull();
    await answers[0].ok();
  });

  it("keeps focus on the box after Enter and after pressing Send", async () => {
    await open();
    box().focus();
    await say("one");
    expect(box()).toHaveFocus();
    type("two");
    // Pressing the button doesn't take focus (that is what closes a phone's keyboard)...
    expect(fireEvent.mouseDown(sendButton())).toBe(false);
    // ...and a button that does have focus hands it back.
    sendButton().focus();
    fireEvent.click(sendButton());
    expect(box()).toHaveFocus();
    await settle();
    expect(sends().map((c) => c.body.text)).toEqual(["one", "two"]);
  });

  it("never disables the button outright, only marks it", async () => {
    await open();
    expect(sendButton()).toHaveAttribute("aria-disabled", "true");
    expect(sendButton()).not.toBeDisabled();
    fireEvent.click(sendButton());
    await settle();
    expect(sends()).toHaveLength(0);
  });

  it("keeps what is typed while an earlier send is slow", async () => {
    const answers = held();
    await open();
    await say("first");
    type("still typing");
    await answers[0].ok();
    expect(box()).toHaveValue("still typing");
  });

  it("keeps what is typed when an earlier send is refused", async () => {
    const answers = held();
    await open();
    await say("first");
    type("still typing");
    await answers[0].fail(new ApiError("No.", 400, "invalid_argument"));
    expect(box()).toHaveValue("still typing");
  });

  it("sends a message once when Enter is pressed twice", async () => {
    await open();
    type("once");
    act(() => {
      enter();
      enter();
    });
    await settle();
    expect(sends()).toHaveLength(1);
  });

  it("sends five quick messages in order, one at a time", async () => {
    const answers = held();
    await open();
    for (const t of ["1", "2", "3", "4", "5"]) {
      type(t);
      enter();
    }
    await settle();
    expect(texts()).toEqual(["1", "2", "3", "4", "5"]);
    for (let i = 0; i < 5; i++) {
      expect(sends()).toHaveLength(i + 1);
      await answers[i].ok();
    }
    expect(sends().map((c) => c.body.text)).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("shows the message once when the live list has it, in the same row", async () => {
    const answers = held();
    await open();
    await say("hi");
    const before = rows()[0];
    const id = answers[0].id;
    await answers[0].ok();
    // Accepted, not in the list yet: still shown.
    expect(rows()).toHaveLength(1);
    arrive(id);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toBe(before);
    expect(rows()[0]).not.toHaveClass("message-sent-in");
    expect(within(rows()[0]).getByRole("toolbar", { name: "Message actions" })).toBeInTheDocument();
  });

  it("shows it once when the live list has it before the answer", async () => {
    const answers = held();
    await open();
    await say("hi");
    arrive(answers[0].id);
    expect(rows()).toHaveLength(1);
    await answers[0].ok();
    expect(rows()).toHaveLength(1);
  });

  it("offers no reply, react or delete on a message not yet on the server", async () => {
    held();
    await open();
    await say("hi");
    expect(within(rows()[0]).queryByRole("button")).toBeNull();
    expect(within(rows()[0]).queryByRole("toolbar")).toBeNull();
    fireEvent.doubleClick(rows()[0]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("scrolls for a new pending message, and for one arriving while it waits", async () => {
    held();
    await open();
    await say("hi");
    const pending = world.scrolled.at(-1);
    expect(pending).toBeDefined();
    world.messages = [{ id: "theirs", authorId: "ben", text: "yo", createdAt: new Date().toISOString() }];
    changed();
    expect(world.scrolled.at(-1)).not.toBe(pending);
  });

  it("does not animate under reduced motion", async () => {
    world.reduced = true;
    held();
    await open();
    await say("hi");
    expect(rows()[0]).not.toHaveClass("message-sent-in");
    expect(readFileSync("components/outgoing.css", "utf8")).toContain("@media (prefers-reduced-motion: reduce) { .message-sent-in { animation: none; } }");
  });

  it("takes a reply with it and clears it at once", async () => {
    world.messages = [{ id: "q", authorId: "ben", authorName: "Ben Okafor", text: "Practice?", createdAt: "2026-12-01T10:00:00Z" }];
    held();
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    type("Yes");
    enter();
    expect(screen.queryByText(/Replying to/)).toBeNull();
    await settle();
    expect(sends()[0].body.replyTo).toBe("q");
    expect(within(rows()[1]).getByText("↪ Ben Okafor: Practice?")).toBeInTheDocument();
  });

  it("takes its attachments, shows them pending, and gives the next message a new id", async () => {
    const answers = held();
    const view = await open();
    const picker = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(picker, { target: { files: [new File(["x"], "pic.jpg", { type: "image/jpeg" })] } });
    await settle();
    enter();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    await settle();
    const first = String(sends()[0].body.id);
    expect(sends()[0].body.uploadIds).toEqual([`up-pic.jpg-${first}`]);
    expect(rows()[0]).toHaveTextContent("📎 pic.jpg");
    fireEvent.change(picker, { target: { files: [new File(["x"], "two.jpg", { type: "image/jpeg" })] } });
    await settle();
    enter();
    await answers[0].ok();
    const second = String(sends()[1].body.id);
    expect(second).not.toBe(first);
    expect(sends()[1].body.uploadIds).toEqual([`up-two.jpg-${second}`]);
  });
});

describe("waiting and failed", () => {
  it("waits offline, saying so, and goes by itself once back", async () => {
    await open();
    offline();
    await say("later");
    expect(sends()).toHaveLength(0);
    expect(box()).toHaveValue("");
    expect(rows()[0]).toHaveTextContent("Waiting to send");
    expect(screen.getByRole("status")).toHaveTextContent("Your message will send by itself once it can.");
    await backOnline();
    expect(sends()).toHaveLength(1);
    expect(screen.queryByText("Waiting to send")).toBeNull();
  });

  it("says a timed-out or unreachable send is waiting, not failed", async () => {
    const answers = held();
    await open();
    await say("hi");
    await answers[0].fail(new ApiError("Couldn't reach Hylite.", 0));
    expect(rows()[0]).toHaveTextContent("Waiting to send");
    expect(screen.queryByText("Failed to send")).toBeNull();
  });

  it("shows a refusal as failed with a retry button and the reason", async () => {
    world.send = async () => {
      throw new ApiError("Choose different words.", 400, "invalid_argument");
    };
    await open();
    await say("rude");
    const row = rows()[0];
    expect(within(row).getByText("Failed to send")).toBeInTheDocument();
    expect(row).toHaveTextContent("Choose different words.");
    expect(box()).toHaveValue("");
    world.send = async () => undefined;
    fireEvent.click(within(row).getByRole("button", { name: "Failed to send. Try again" }));
    await settle();
    expect(sends()).toHaveLength(2);
    expect(sends()[1].body.id).toBe(sends()[0].body.id);
    expect(screen.queryByText("Failed to send")).toBeNull();
    expect(rows()).toHaveLength(1);
  });

  it("deletes a failed message and the files stored for it, after confirming", async () => {
    world.send = async () => {
      throw new ApiError("No.", 400, "invalid_argument");
    };
    const view = await open();
    fireEvent.change(view.container.querySelector('input[type="file"]')!, { target: { files: [new File(["x"], "a.pdf", { type: "application/pdf" })] } });
    await settle();
    await say("x");
    world.confirm = false;
    fireEvent.click(within(rows()[0]).getByRole("button", { name: "Delete" }));
    await settle();
    expect(rows()).toHaveLength(1);
    world.confirm = true;
    fireEvent.click(within(rows()[0]).getByRole("button", { name: "Delete" }));
    await settle();
    expect(rows()).toHaveLength(0);
    expect(world.removedUploads).toEqual([`up-a.pdf-${sends()[0].body.id}`]);
  });

  it("keeps the message when the thread is left mid-send, and shows it on return", async () => {
    const answers = held();
    const view = await open();
    await say("don't lose me");
    view.unmount();
    await answers[0].fail(new ApiError("Couldn't reach Hylite.", 0));
    await open();
    expect(texts()).toEqual(["don't lose me"]);
    await backOnline();
    expect(sends().at(-1)!.body.id).toBe(answers[0].id);
  });

  it("has a 44 px or larger retry target on touch", () => {
    const css = readFileSync("components/outgoing.css", "utf8");
    expect(css).toMatch(/@media \(pointer: coarse\) \{\s*\.send-failed-btn \{ width: var\(--target-min\); height: var\(--target-min\)/);
  });
});
