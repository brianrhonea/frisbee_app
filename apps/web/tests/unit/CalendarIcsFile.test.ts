import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadIcs } from "@/lib/calendar";

// "Add to calendar" on the web is a client-side .ics download (RFC 5545), built by the shared icsEvent (the same file as the app's).
// This checks what the browser actually receives: UTC times, UID, escaping, CRLF, folding, the file name.

let blob: Blob | null = null;
let fileName = "";

beforeEach(() => {
  blob = null;
  fileName = "";
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: (b: Blob) => ((blob = b), "blob:ics"), revokeObjectURL: vi.fn() }));
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    fileName = this.download;
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const download = async (e: Parameters<typeof downloadIcs>[0]) => {
  downloadIcs(e);
  return new Promise<string>((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.readAsText(blob!);
  });
};

describe("downloadIcs", () => {
  const base = { uid: "team-t1-e1@stall10.app", title: "Competitive Pickup", startsAt: "2027-01-16T14:00:00.000Z", endsAt: "2027-01-16T18:00:00.000Z", location: "Parr Park, Grapevine" };

  it("is a calendar file with the event: UID, UTC start and end, title, place", async () => {
    const ics = await download(base);
    expect(blob!.type).toContain("text/calendar");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("\r\nBEGIN:VEVENT\r\n");
    expect(ics).toContain("\r\nUID:team-t1-e1@stall10.app\r\n");
    expect(ics).toMatch(/\r\nDTSTAMP:\d{8}T\d{6}Z\r\n/);
    expect(ics).toContain("\r\nDTSTART:20270116T140000Z\r\n");
    expect(ics).toContain("\r\nDTEND:20270116T180000Z\r\n");
    expect(ics).toContain("\r\nSUMMARY:Competitive Pickup\r\n");
    expect(ics).toContain("LOCATION:Parr Park\\, Grapevine\r\n");
    expect(fileName).toBe("Competitive Pickup.ics");
  });

  it("every line ends CRLF (no bare line feeds)", async () => {
    const ics = await download({ ...base, description: "Line one\nLine two" });
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("escapes commas, semicolons, backslashes and newlines in text", async () => {
    const ics = await download({ ...base, title: "Scrim; A, B \\ C", description: "Bring: cleats\nand water" });
    expect(ics).toContain("SUMMARY:Scrim\\; A\\, B \\\\ C\r\n");
    expect(ics).toContain("DESCRIPTION:Bring: cleats\\nand water\r\n");
  });

  it("folds lines longer than 75 octets and the folds unfold to the original text", async () => {
    const long = "x".repeat(200);
    const ics = await download({ ...base, description: long });
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(ics.replace(/\r\n /g, "")).toContain(`DESCRIPTION:${long}\r\n`);
  });

  it("an event with no end is an hour long, and a missing place leaves LOCATION out", async () => {
    const ics = await download({ uid: "u", title: "Quick", startsAt: "2027-01-16T14:00:00.000Z" });
    expect(ics).toContain("DTEND:20270116T150000Z\r\n");
    expect(ics).not.toContain("LOCATION");
  });

  it("the file name drops characters a file system dislikes", async () => {
    await download({ ...base, title: 'Game: "Day 1"/2' });
    expect(fileName).toBe("Game Day 12.ics");
  });
});
