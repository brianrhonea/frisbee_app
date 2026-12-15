import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { coverPresetUrl, defaultCoverPreset } from "@stall10/shared";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Independent QA of the cover design picker (website): parity with the app through the shared fixture
// (packages/shared/fixtures/cover_presets/cases.json, which the Dart port is also pinned to), and the cover-only
// PUT /v1/teams/:id/cover call for a team, a group and a club. Synthetic data, no network.

type Fixture = {
  presets: { id: string; name: string; group: string; fallback: string }[];
  pool: string[];
  defaults: { docId: string; id: string }[];
  effectiveCover: { headerUrl?: string | null; coverPreset?: string | null; docId: string; expected: { kind: string; id?: string; known?: boolean; url?: string } }[];
};
const fixture = (
  JSON.parse(readFileSync(resolve(__dirname, "../../../../packages/shared/fixtures/cover_presets/cases.json"), "utf8")) as { cases: Fixture[] }
).cases[0]!;

let auth: { user: Record<string, unknown> | null } = { user: null };
const callApi = vi.fn();
let hub: { teamId: string; kind: string; viewer: Record<string, unknown> } = { teamId: "t1", kind: "team", viewer: { state: "visitor" } };

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("@/components/team/TeamContext", () => ({ useTeamHub: () => hub }));

import { TeamCoverHeader } from "@/components/team/TeamCoverHeader";
import { CoverDesignPicker } from "@/components/ui/CoverDesignPicker";
import { ApiError } from "@/lib/client";
import { coverGroups, coverImage } from "@/lib/covers";

const bucket = "demo-stall10.appspot.com";
const full = (id: string) => coverPresetUrl(bucket, id, "full");
const coverImgOf = (c: HTMLElement) => c.querySelector<HTMLElement>(".ui-cover-photo")!.querySelector("img");

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});
beforeEach(() => {
  callApi.mockReset();
  auth = { user: { uid: "me" } };
});

const editor = (team: Record<string, unknown>, kind: string) => {
  hub = { teamId: "t1", kind, viewer: { state: "member", uid: "me", team, can: (p: string) => p === "manageTeam" } };
};
const pick = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name: "Cover options" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Choose a design" }));
  fireEvent.click(screen.getByRole("radio", { name }));
};

describe("parity with the app through the shared fixture", () => {
  it("the picker's groups hold the fixture's 26 designs in the fixture's order, group by group", () => {
    expect(fixture.presets).toHaveLength(26);
    const flat = coverGroups.flatMap((g) => g.presets.map((p) => ({ id: p.id, name: p.name, group: p.group, fallback: p.fallback })));
    for (const g of ["scenes", "sport", "colors"]) {
      expect(flat.filter((p) => p.group === g)).toEqual(fixture.presets.filter((p) => p.group === g));
    }
    expect(flat).toHaveLength(fixture.presets.length);
    expect(coverGroups.map((g) => g.label)).toEqual(["Scenes", "Sport", "Colors"]);
  });

  it("the picker DOM lists the same tiles, in the same order, as the fixture", () => {
    render(<CoverDesignPicker current={null} onPick={() => {}} onClose={() => {}} />);
    const ids = screen.getAllByRole("radio").map((r) => r.getAttribute("data-design"));
    const want = ["scenes", "sport", "colors"].flatMap((g) => fixture.presets.filter((p) => p.group === g).map((p) => p.id));
    expect(ids).toEqual(want);
  });

  it("the default design for every fixture doc id is the fixture's, through the site's own coverImage", () => {
    expect(fixture.defaults.length).toBeGreaterThan(10);
    for (const d of fixture.defaults) {
      expect(defaultCoverPreset(d.docId), d.docId).toBe(d.id);
      expect(coverImage({ docId: d.docId }).id, d.docId).toBe(d.id);
      expect(coverImage({ docId: d.docId }).url, d.docId).toBe(full(d.id));
    }
  });

  it("coverImage gives the fixture's answer for every effective-cover case (photo, design, newer id, malformed id)", () => {
    for (const c of fixture.effectiveCover) {
      const got = coverImage({ headerUrl: c.headerUrl, coverPreset: c.coverPreset, docId: c.docId });
      if (c.expected.kind === "photo") {
        expect(got, JSON.stringify(c)).toEqual({ kind: "photo", url: c.expected.url });
      } else {
        expect(got.kind, JSON.stringify(c)).toBe("preset");
        expect(got.id, JSON.stringify(c)).toBe(c.expected.id);
        // A newer design this site does not list has no fallback colour; a listed one has.
        expect(got.fallback === undefined, JSON.stringify(c)).toBe(!c.expected.known);
      }
    }
  });

  it("a stray newline or a number is not a design id (never a path)", () => {
    expect(coverImage({ coverPreset: "beach\n", docId: "d1" }).id).toBe("golden-hour");
    expect(coverImage({ coverPreset: 7 as unknown as string, docId: "d1" }).id).toBe("golden-hour");
    expect(coverImage({ coverPreset: "a/b", docId: "d1" }).url).not.toContain("a/b");
  });

  it("with no design chosen the picker marks nothing, even though the default is drawn", () => {
    editor({ name: "Haze", city: "Austin", level: "club" }, "team");
    const { container } = render(<TeamCoverHeader avatar={null} title="Haze" />);
    expect(coverImgOf(container)).toHaveAttribute("src", full(defaultCoverPreset("t1")));
    fireEvent.click(screen.getByRole("button", { name: "Cover options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Choose a design" }));
    for (const r of screen.getAllByRole("radio")) expect(r).toHaveAttribute("aria-checked", "false");
  });
});

describe("a cover change on a team, group or club uses the cover-only route", () => {
  const route = "/v1/teams/t1/cover";

  it("a team sends exactly { coverPreset } to PUT /cover; its details are untouched", async () => {
    editor({ name: "  Haze & Co. «A»  ", city: "São Paulo", level: "youth", division: "open", description: "x" }, "team");
    callApi.mockResolvedValue({ coverPreset: "solid-teal" });
    render(<TeamCoverHeader avatar={null} title="Haze" />);
    pick("Teal");
    expect(callApi).toHaveBeenCalledTimes(1);
    expect(callApi.mock.calls[0]![1]).toBe(route);
    expect(callApi.mock.calls[0]![2]).toEqual({ method: "PUT", body: { coverPreset: "solid-teal" } });
    expect(Object.keys(callApi.mock.calls[0]![2].body)).toEqual(["coverPreset"]);
  });

  it.each(["community", "organization"])("a %s (group / club) sends the same body-only route, no name, city or level", async (kind) => {
    editor({ name: "Sunday Pickup", level: "club" }, kind);
    callApi.mockResolvedValue({ coverPreset: "solid-slate" });
    render(<TeamCoverHeader avatar={null} title="Sunday Pickup" />);
    pick("Slate");
    expect(callApi.mock.calls[0]![1]).toBe(route);
    expect(callApi.mock.calls[0]![2]).toEqual({ method: "PUT", body: { coverPreset: "solid-slate" } });
  });

  it("a legacy team with no level sends no level either", async () => {
    editor({ name: "Old", city: "X" }, "team");
    callApi.mockResolvedValue({ coverPreset: "solid-amber" });
    render(<TeamCoverHeader avatar={null} title="Old" />);
    pick("Amber");
    expect(callApi.mock.calls[0]![2].body).toEqual({ coverPreset: "solid-amber" });
  });

  it("the team id is URL-encoded in the route", async () => {
    editor({ name: "Haze" }, "team");
    hub.teamId = "a/b c";
    callApi.mockResolvedValue({ coverPreset: "solid-teal" });
    render(<TeamCoverHeader avatar={null} title="Haze" />);
    pick("Teal");
    expect(callApi.mock.calls[0]![1]).toBe("/v1/teams/a%2Fb%20c/cover");
  });

  it("Remove cover on a club sends { coverPreset: null } and nothing else", async () => {
    editor({ name: "Mary's", city: "Reno", coverPreset: "park" }, "organization");
    callApi.mockResolvedValue({ coverPreset: null });
    render(<TeamCoverHeader coverPreset="park" avatar={null} title="Mary's" />);
    fireEvent.click(screen.getByRole("button", { name: "Cover options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove cover" }));
    expect(callApi.mock.calls[0]![1]).toBe(route);
    expect(callApi.mock.calls[0]![2]).toEqual({ method: "PUT", body: { coverPreset: null } });
  });

  it("a second pick while the first is saving is ignored (one request)", async () => {
    editor({ name: "Haze", city: "Austin", level: "club" }, "team");
    let done!: (v: unknown) => void;
    callApi.mockReturnValue(new Promise((r) => (done = r)));
    const { container } = render(<TeamCoverHeader avatar={null} title="Haze" />);
    pick("Teal");
    pick("Amber");
    expect(callApi).toHaveBeenCalledTimes(1);
    await act(async () => done({ coverPreset: "solid-teal" }));
    expect(coverImgOf(container)).toHaveAttribute("src", full("solid-teal"));
  });

  it("a network failure restores the previous cover, shows a message, and a retry can succeed", async () => {
    editor({ name: "Haze", city: "Austin", level: "club", coverPreset: "park" }, "team");
    callApi.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { container } = render(<TeamCoverHeader coverPreset="park" avatar={null} title="Haze" />);
    pick("Teal");
    // The status element is always there (empty until there is a message), and the picked design shows at once, so
    // wait for the message itself: the rejection has been handled and the previous cover restored by then.
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/\S/));
    expect(coverImgOf(container)).toHaveAttribute("src", full("park"));
    callApi.mockResolvedValueOnce({ coverPreset: "solid-teal" });
    pick("Teal");
    // The picked design shows at once (before the call settles), so let the second call finish before looking.
    await act(async () => {
      await callApi.mock.results.at(-1)!.value;
    });
    expect(coverImgOf(container)).toHaveAttribute("src", full("solid-teal"));
    expect(callApi).toHaveBeenCalledTimes(2);
  });

  it("a refused Remove restores the design and says why", async () => {
    editor({ name: "Haze", city: "Austin", level: "club", coverPreset: "park" }, "team");
    callApi.mockRejectedValue(new ApiError("You can't edit this team.", 403));
    const { container } = render(<TeamCoverHeader coverPreset="park" avatar={null} title="Haze" />);
    fireEvent.click(screen.getByRole("button", { name: "Cover options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove cover" }));
    await screen.findByText("You can't edit this team.");
    expect(coverImgOf(container)).toHaveAttribute("src", full("park"));
  });

  it("every cover menu control has an accessible name; the picker is a named radio group of named tiles", () => {
    editor({ name: "Haze", city: "Austin", level: "club", coverPreset: "park" }, "team");
    render(<TeamCoverHeader coverPreset="park" avatar={null} title="Haze" />);
    fireEvent.click(screen.getByRole("button", { name: "Cover options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Choose a design" }));
    const group = screen.getByRole("radiogroup", { name: "Cover designs" });
    const tiles = within(group).getAllByRole("radio");
    expect(tiles).toHaveLength(26);
    for (const t of tiles) expect(t.getAttribute("aria-label")).toBeTruthy();
    expect(within(group).getByRole("radio", { name: "Pickup park" })).toHaveAttribute("aria-checked", "true");
    expect(within(group).getAllByRole("radio", { checked: true })).toHaveLength(1);
  });
});

describe("the live team doc is authoritative for a member", () => {
  const live = (team: Record<string, unknown>) => ({ teamId: "t1", kind: "team", viewer: { state: "member", uid: "me", team, can: (p: string) => p === "manageTeam" } });

  it("after a successful save, a later live change by another admin is shown", async () => {
    hub = live({ name: "Haze", coverPreset: "park" });
    callApi.mockResolvedValue({ coverPreset: "solid-teal" });
    const { container, rerender } = render(<TeamCoverHeader coverPreset="park" avatar={null} title="Haze" />);
    pick("Teal");
    await act(async () => {});
    expect(coverImgOf(container)).toHaveAttribute("src", full("solid-teal"));
    // The live doc catches up to the save, then another admin changes it.
    hub = live({ name: "Haze", coverPreset: "solid-teal" });
    rerender(<TeamCoverHeader coverPreset="park" avatar={null} title="Haze" />);
    expect(coverImgOf(container)).toHaveAttribute("src", full("solid-teal"));
    hub = live({ name: "Haze", coverPreset: "solid-amber" });
    rerender(<TeamCoverHeader coverPreset="park" avatar={null} title="Haze" />);
    expect(coverImgOf(container)).toHaveAttribute("src", full("solid-amber"));
  });

  it("a removal elsewhere is not masked by the stale listing value", () => {
    hub = live({ name: "Haze", coverPreset: "park" });
    const { container, rerender } = render(<TeamCoverHeader coverPreset="park" avatar={null} title="Haze" />);
    expect(coverImgOf(container)).toHaveAttribute("src", full("park"));
    hub = live({ name: "Haze" });
    rerender(<TeamCoverHeader coverPreset="park" avatar={null} title="Haze" />);
    expect(coverImgOf(container)).toHaveAttribute("src", full(defaultCoverPreset("t1")));
  });

  it("after saving a removal and the live doc reflecting it, a stale listing value does not come back", async () => {
    hub = live({ name: "Haze", coverPreset: "park" });
    callApi.mockResolvedValue({ coverPreset: null });
    const { container, rerender } = render(<TeamCoverHeader coverPreset="park" avatar={null} title="Haze" />);
    fireEvent.click(screen.getByRole("button", { name: "Cover options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove cover" }));
    await act(async () => {});
    hub = live({ name: "Haze", coverPreset: null });
    rerender(<TeamCoverHeader coverPreset="park" avatar={null} title="Haze" />);
    expect(coverImgOf(container)).toHaveAttribute("src", full(defaultCoverPreset("t1")));
  });

  it("a signed-out visitor still sees the listing's cover", () => {
    hub = { teamId: "t1", kind: "team", viewer: { state: "visitor" } };
    const { container } = render(<TeamCoverHeader coverPreset="park" avatar={null} title="Haze" />);
    expect(coverImgOf(container)).toHaveAttribute("src", full("park"));
  });
});
