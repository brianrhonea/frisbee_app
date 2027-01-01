import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { box, open, reset, rows, say, sends, settle, world } from "./harness";
import { nameColorOf } from "@/lib/roleColor";
import { dayLabel, feedStamp, placeInThread } from "@/lib/threadRuns";

// Threads drawn as the app draws them: runs, dividers, photos, groups as a list and one-to-one as bubbles.
const local = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m).toISOString();
const line = (id: string, authorId: string, createdAt: string) => ({ id, authorId, authorName: authorId, text: id, createdAt });

describe("runs and breaks", () => {
  const place = (a: string, b: string, author = "x") => placeInThread([{ authorId: "x", createdAt: a }, { authorId: author, createdAt: b }], 1);

  it("starts a run again after 5 minutes or another author", () => {
    expect(place(local(1, 10, 0), local(1, 10, 4))).toMatchObject({ grouped: true, gap: false, newDay: false });
    expect(place(local(1, 10, 0), local(1, 10, 5))).toMatchObject({ grouped: false, gap: false });
    expect(place(local(1, 10, 0), local(1, 10, 1), "y")).toMatchObject({ grouped: false });
  });

  it("marks a gap from 15 minutes", () => {
    expect(place(local(1, 10, 0), local(1, 10, 14)).gap).toBe(false);
    expect(place(local(1, 10, 0), local(1, 10, 15)).gap).toBe(true);
  });

  it("starts a new day at midnight, even a minute later", () => {
    expect(place(local(1, 23, 59), local(2, 0, 0))).toMatchObject({ newDay: true, grouped: false, gap: false });
    expect(placeInThread([{ authorId: "x", createdAt: local(1, 23, 59) }, { authorId: "x", createdAt: local(2, 0, 0) }], 0).endsRun).toBe(true);
  });

  it("names the day as the app", () => {
    const now = new Date(2026, 11, 31, 0, 5);
    expect(dayLabel(local(31, 0, 1), now)).toBe("Today, December 31");
    expect(dayLabel(local(30, 23, 59), now)).toBe("Yesterday, December 30");
    expect(dayLabel(local(1, 12, 0), now)).toMatch(/Dec 1, 2026/);
    expect(feedStamp(local(30, 9, 2), now)).toMatch(/^Yesterday at 9:02/);
  });
});

describe("role colour", () => {
  const roles = [
    { id: "captain", color: 0 },
    { id: "coach", color: 0xff1e88e5 },
    { id: "rookie", color: 0xffe53935 },
  ];
  it("is the highest held role that has one", () => {
    expect(nameColorOf(roles, {}, "a")).toBeNull();
    expect(nameColorOf(roles, { a: ["captain"] }, "a")).toBeNull();
    expect(nameColorOf(roles, { a: ["rookie"] }, "a")).toBe("#e53935");
    expect(nameColorOf(roles, { a: ["rookie", "captain", "coach"] }, "a")).toBe("#1e88e5");
  });
});

const images = (el: HTMLElement) => [...el.querySelectorAll<HTMLImageElement>("img.avatar")].map((i) => i.getAttribute("src"));

describe("a group thread", () => {
  // Fresh people each time: listings are cached between threads, as they should be.
  let n = 0;
  let ben = "";
  let cam = "";
  beforeEach(() => {
    ben = `ben${++n}`;
    cam = `cam${n}`;
    reset({ kind: "group", name: "Huddle", participants: ["me", ben, cam], names: { me: "Ada", [ben]: "Ben Okafor", [cam]: "Cam Diaz" } });
    world.profiles = { me: { name: "Ada", photoUrl: "https://x/ada.png", username: "ada" }, [ben]: { name: "Ben Okafor", photoUrl: "https://x/ben.png", username: "benny" }, [cam]: "denied" };
    world.messages = [line("1", ben, local(1, 10, 0)), line("2", ben, local(1, 10, 1)), line("3", "me", local(1, 10, 2)), line("4", cam, local(1, 10, 3)), line("5", ben, local(1, 10, 4)), line("6", ben, local(2, 9, 0))];
  });

  it("is a list with a photo, name, @username and profile link per run, the member's own too", async () => {
    await open();
    await settle();
    expect(document.querySelector(".thread-body")).toHaveClass("feed");
    const [first, second, mine, unreadable] = rows();
    expect(images(first!)).toEqual(["https://x/ben.png"]);
    expect(within(first!).getByRole("link", { name: "Ben Okafor" })).toHaveAttribute("href", `/players/${ben}`);
    expect(first).toHaveTextContent("@benny");
    expect(second!.querySelector(".avatar")).toBeNull();
    expect(images(mine!)).toEqual(["https://x/ada.png"]);
    expect(within(mine!).getByRole("link", { name: "Ada" })).toHaveAttribute("href", "/players/me");
    expect(mine).toHaveTextContent("@ada");
    // Own time is beside the name, as anyone's; a group has no ticks or stamp.
    expect(mine!.querySelector(".message-meta time")).not.toBeNull();
    expect(mine!.querySelector(".message-stamp, .msg-ticks")).toBeNull();
    expect(first!.querySelector(".message-meta time")).not.toBeNull();
    // Unreadable: initials and the message's name, nothing else.
    expect(images(unreadable!)).toEqual([]);
    expect(unreadable!.querySelector(".avatar")).toHaveTextContent("C");
    expect(unreadable).not.toHaveTextContent("@");
    // No role colour in a group.
    expect(first!.querySelector("b")).not.toHaveAttribute("style");
    expect([...document.querySelectorAll(".day-divider")]).toHaveLength(2);
    expect(document.querySelector(".time-label")).toBeNull();
  });

  it("gives initials to someone with a listing but no photo", async () => {
    world.profiles[ben] = { name: "Ben Okafor", photoUrl: "", username: "benny" };
    await open();
    await settle();
    const first = rows()[0]!;
    expect(images(first)).toEqual([]);
    expect(first.querySelector(".avatar")).toHaveTextContent("B");
    expect(first).toHaveTextContent("@benny");
  });

  it("draws a pending message as the sent one", async () => {
    let done!: () => void;
    world.send = () => new Promise<void>((ok) => (done = ok));
    const shape = (row: Element) => [row.querySelector(".author-name")?.textContent, row.querySelector(".author-handle")?.textContent, row.querySelector("img.avatar")?.getAttribute("src"), row.classList.contains("grouped"), row.classList.contains("mine")];
    world.messages = [line("1", ben, new Date().toISOString())];
    await open();
    await say("on my way");
    await settle();
    const pending = shape(rows().at(-1)!);
    expect(pending).toEqual(["Ada", "@ada", "https://x/ada.png", false, true]);
    const id = String(sends()[0]!.body.id);
    await act(async () => done());
    world.messages = [...world.messages, { id, authorId: "me", authorName: "Ada", text: "on my way", createdAt: new Date().toISOString() }];
    fireEvent.change(box(), { target: { value: "x" } });
    await settle();
    expect(rows()).toHaveLength(2);
    expect(shape(rows().at(-1)!)).toEqual(pending);
  });

  it("reads each person once, however many messages", async () => {
    await open();
    await settle();
    expect(world.reads.filter((p) => p === `profiles/${ben}`)).toHaveLength(1);
    expect(world.reads.filter((p) => p === `profiles/${cam}`)).toHaveLength(1);
  });
});

describe("a tournament's thread", () => {
  it("shows nothing new about someone blocked: no listing read, photo, @username or link", async () => {
    reset({ kind: "tournament", name: "Hat", participants: ["me", "tex"], names: { me: "Ada", tex: "Tex Ray" } });
    world.blocked = ["tex"];
    world.profiles = { tex: { name: "Tex Now", photoUrl: "https://x/tex.png", username: "tex" } };
    world.messages = [line("1", "tex", local(1, 10, 0))];
    await open();
    await settle();
    const first = rows()[0]!;
    expect(images(first)).toEqual([]);
    expect(first).toHaveTextContent("Tex Ray");
    expect(first).not.toHaveTextContent("Tex Now");
    expect(first).not.toHaveTextContent("@tex");
    expect(within(first).queryByRole("link")).toBeNull();
    expect(world.reads).not.toContain("profiles/tex");
  });
});

describe("a one-to-one thread", () => {
  it("is bubbles: no names or photos, squared runs, day dividers and the time after 15 minutes", async () => {
    reset();
    world.messages = [line("1", "ben", local(1, 10, 0)), line("2", "ben", local(1, 10, 1)), line("3", "me", local(1, 10, 30)), line("4", "me", local(1, 10, 31))];
    await open();
    expect(document.querySelector(".thread-body")).toHaveClass("bubbles");
    expect(document.querySelectorAll(".thread-body .avatar, .thread-body .message-meta")).toHaveLength(0);
    expect(rows().map((r) => ["mine", "grouped", "run-end"].filter((c) => r.classList.contains(c)).join(" "))).toEqual(["", "grouped run-end", "mine", "mine grouped run-end"]);
    expect(document.querySelectorAll(".day-divider")).toHaveLength(1);
    expect(document.querySelectorAll(".time-label")).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent("Ben Okafor:");
    expect(rows()[2]).toHaveTextContent("You:");
  });

  it("shows the other person's photo in the header, with their profile behind it", async () => {
    reset({ participants: ["me", "dee"], names: { dee: "Dee Park" }, lastMessageAt: local(2, 9, 0), lastMessage: "hi", lastSenderId: "dee" });
    world.profiles = { dee: { photoUrl: "https://x/dee.png" } };
    await open();
    await settle();
    const header = screen.getByRole("link", { name: "Dee Park's profile" });
    expect(header).toHaveAttribute("href", "/players/dee");
    expect(images(header)).toEqual(["https://x/dee.png"]);
    expect(images(screen.getByRole("navigation", { name: "Conversations" }))).toEqual(["https://x/dee.png"]);
    expect(world.reads.filter((p) => p === "profiles/dee")).toHaveLength(1);
  });
});
