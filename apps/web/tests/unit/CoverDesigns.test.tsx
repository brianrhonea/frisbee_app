import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { coverPresets, coverPresetUrl, defaultCoverPreset } from "@stall10/shared";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Cover designs (website): the effective cover everywhere a profile or team cover is drawn, the picker, and the
// edit paths (profile editor, Settings, team header). Synthetic data, no network.

let auth: { user: Record<string, unknown> | null | undefined } = { user: null };
const callApi = vi.fn();
let mine: Record<string, unknown> | undefined;
let viewer: Record<string, unknown> = { state: "visitor" };

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("@/lib/upload", () => ({ uploadPhoto: vi.fn().mockResolvedValue({ id: "up1" }), photoProblem: () => null }));
vi.mock("@/lib/live", () => ({ useChangeSignal: () => 0, useLiveDoc: () => ({ data: null, error: null }) }));
vi.mock("@/components/settings/useMyProfile", async () => {
  const actual = await vi.importActual<typeof import("@/components/settings/useMyProfile")>("@/components/settings/useMyProfile");
  return { ...actual, useMyProfile: () => ({ profile: mine, error: null }) };
});
// The photo path (file picker + cropper) is covered in ProfileHeader.test.tsx; here "Change cover" hands over a photo at once.
vi.mock("@/components/ui/CoverPicker", () => ({
  useCoverPicker: ({ onCropped }: { onCropped: (f: File) => void }) => ({ open: () => onCropped(new File(["x"], "cover.jpg", { type: "image/jpeg" })), element: null }),
}));
vi.mock("@/components/team/TeamContext", () => ({ useTeamHub: () => ({ teamId: "t1", kind: "team", viewer }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

import { ProfileCard } from "@/components/ProfileDashboard";
import { ProfileEditor } from "@/components/ProfileEditor";
import { IdentitySettings } from "@/components/settings/IdentitySettings";
import { TeamCoverHeader } from "@/components/team/TeamCoverHeader";
import { ConfirmProvider } from "@/components/ui/ConfirmDialog";
import { CoverDesignPicker } from "@/components/ui/CoverDesignPicker";
import { CoverHeader } from "@/components/ui/CoverHeader";
import { ApiError } from "@/lib/client";
import { coverGroups } from "@/lib/covers";

const bucket = "demo-stall10.appspot.com";
const full = (id: string) => coverPresetUrl(bucket, id, "full");
const thumb = (id: string) => coverPresetUrl(bucket, id, "thumb");
const coverOf = (c: HTMLElement) => c.querySelector<HTMLElement>(".ui-cover-photo")!;

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  URL.createObjectURL = () => "blob:preview";
  URL.revokeObjectURL = () => {};
});
beforeEach(() => {
  callApi.mockReset();
  auth = { user: { uid: "me", displayName: "Jamie Carter", reload: vi.fn().mockResolvedValue(undefined) } };
  mine = { name: "Jamie Carter", username: "jamie", headerUrl: null, coverPreset: null, visibility: {} };
  viewer = { state: "visitor" };
});
afterEach(() => vi.unstubAllGlobals());

describe("the effective cover", () => {
  it("draws the photo first, with no design underneath", () => {
    const { container } = render(<CoverHeader cover={{ headerUrl: "https://example.test/c.jpg", coverPreset: "beach", docId: "p1" }} avatar={null} title="A" />);
    expect(coverOf(container).querySelector("img")).toHaveAttribute("src", "https://example.test/c.jpg");
    expect(coverOf(container)).toHaveAttribute("data-cover", "photo");
  });

  it("draws the chosen design from Storage (full size) with its fallback colour behind it", () => {
    const { container } = render(<CoverHeader cover={{ coverPreset: "grad-ocean", docId: "p1" }} avatar={null} title="A" />);
    expect(coverOf(container).querySelector("img")).toHaveAttribute("src", full("grad-ocean"));
    expect(coverOf(container).style.background).toContain("rgb(15, 175, 181)");
    expect(coverOf(container).querySelector("img")).toHaveAttribute("alt", "");
  });

  it("falls back to the default design for the page's id, the same one every time", () => {
    const one = render(<CoverHeader cover={{ docId: "player-42" }} avatar={null} title="A" />);
    const id = defaultCoverPreset("player-42");
    expect(coverOf(one.container).querySelector("img")).toHaveAttribute("src", full(id));
    one.unmount();
    const two = render(<CoverHeader cover={{ headerUrl: "", coverPreset: null, docId: "player-42" }} avatar={null} title="A" />);
    expect(coverOf(two.container)).toHaveAttribute("data-cover", `design:${id}`);
  });

  it("draws a newer design this site does not list, with the neutral band behind it", () => {
    const { container } = render(<CoverHeader cover={{ coverPreset: "future-design", docId: "p1" }} avatar={null} title="A" />);
    expect(coverOf(container).querySelector("img")).toHaveAttribute("src", full("future-design"));
    expect(coverOf(container).style.background).toBe("");
  });

  it("ignores a malformed id (never used as a path) and shows the default design", () => {
    const { container } = render(<CoverHeader cover={{ coverPreset: "https://evil.test/x.png", docId: "p1" }} avatar={null} title="A" />);
    expect(coverOf(container).querySelector("img")).toHaveAttribute("src", full(defaultCoverPreset("p1")));
  });

  it("hides a picture that cannot load, leaving the colour", () => {
    const { container } = render(<CoverHeader cover={{ coverPreset: "park", docId: "p1" }} avatar={null} title="A" />);
    fireEvent.error(coverOf(container).querySelector("img")!);
    expect(coverOf(container).querySelector("img")).toBeNull();
    expect(coverOf(container).style.background).not.toBe("");
  });

  it("a header without a cover source (events) keeps the plain band", () => {
    const { container } = render(<CoverHeader avatar={null} title="Event" watermark="EV" />);
    expect(coverOf(container).querySelector("img")).toBeNull();
    expect(coverOf(container)).toHaveClass("ui-cover-default");
  });

  it("a signed-out visitor sees a profile's design", () => {
    auth = { user: null };
    const { container } = render(<ProfileCard profile={{ id: "p9", name: "Pat", coverPreset: "night-stadium", private: true }} />);
    expect(coverOf(container).querySelector("img")).toHaveAttribute("src", full("night-stadium"));
  });

  it("a profile with no cover shows its default design", () => {
    const { container } = render(<ProfileCard profile={{ id: "p9", name: "Pat" }} />);
    expect(coverOf(container).querySelector("img")).toHaveAttribute("src", full(defaultCoverPreset("p9")));
  });
});

describe("the picker", () => {
  it("lists every design once, in the shared order, grouped as Scenes, Sport and Colors", () => {
    render(<CoverDesignPicker current={null} onPick={() => {}} onClose={() => {}} />);
    const tiles = screen.getAllByRole("radio");
    expect(tiles.map((t) => t.getAttribute("data-design"))).toEqual(coverGroups.flatMap((g) => g.presets.map((p) => p.id)));
    expect(new Set(tiles.map((t) => t.getAttribute("data-design")))).toEqual(new Set(coverPresets.map((p) => p.id)));
    expect(tiles).toHaveLength(26);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Scenes", "Sport", "Colors"]);
    const scenes = within(screen.getByRole("region", { name: "Scenes" }));
    expect(scenes.getByRole("radio", { name: "Golden hour" })).toBeInTheDocument();
  });

  it("names each tile and loads its thumbnail", () => {
    render(<CoverDesignPicker current={null} onPick={() => {}} onClose={() => {}} />);
    const tile = screen.getByRole("radio", { name: "Night stadium" });
    expect(tile.querySelector("img")).toHaveAttribute("src", thumb("night-stadium"));
    expect(tile.querySelector("img")).toHaveAttribute("alt", "");
  });

  it("marks the current design", () => {
    render(<CoverDesignPicker current="beach" onPick={() => {}} onClose={() => {}} />);
    expect(screen.getByRole("radio", { name: "Beach" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getAllByRole("radio").filter((r) => r.getAttribute("aria-checked") === "true")).toHaveLength(1);
  });

  it("marks none when a photo is the cover", () => {
    render(<CoverDesignPicker current={null} onPick={() => {}} onClose={() => {}} />);
    expect(screen.getAllByRole("radio").every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
  });

  it("picking calls onPick with the id", () => {
    const onPick = vi.fn();
    render(<CoverDesignPicker current={null} onPick={onPick} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("radio", { name: "Ocean" }));
    expect(onPick).toHaveBeenCalledWith("grad-ocean");
  });

  it("is one tab stop (the current design) and the arrow keys, Home and End move between tiles", () => {
    render(<CoverDesignPicker current="park" onPick={() => {}} onClose={() => {}} />);
    const tiles = screen.getAllByRole("radio");
    expect(tiles.filter((t) => t.tabIndex === 0)).toEqual([screen.getByRole("radio", { name: "Pickup park" })]);
    const park = screen.getByRole("radio", { name: "Pickup park" });
    park.focus();
    fireEvent.keyDown(park, { key: "ArrowRight" });
    expect(document.activeElement).toBe(tiles[tiles.indexOf(park) + 1]);
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(park);
    fireEvent.keyDown(park, { key: "End" });
    expect(document.activeElement).toBe(tiles[tiles.length - 1]);
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(tiles[0]);
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(tiles[tiles.length - 1]);
  });

  it("Cancel closes without picking", () => {
    const onPick = vi.fn();
    const onClose = vi.fn();
    render(<CoverDesignPicker current={null} onPick={onPick} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(onPick).not.toHaveBeenCalled();
  });
});

describe("the profile editor", () => {
  const setup = (onCoverSaved = vi.fn()) => {
    const onClose = vi.fn();
    render(
      <ConfirmProvider>
        <ProfileEditor username="jamie" onClose={onClose} onCoverSaved={onCoverSaved} />
      </ConfirmProvider>,
    );
    return { onClose, onCoverSaved };
  };
  const pick = async (name: string) => {
    fireEvent.click(await screen.findByRole("button", { name: "Choose a design" }));
    fireEvent.click(screen.getByRole("radio", { name }));
  };
  const lastIdentity = () => callApi.mock.calls.find((c) => c[1] === "/v1/me/identity")![2] as { method: string; body: Record<string, unknown> };

  it("shows the default design with no Remove cover when nothing is set", async () => {
    const { container } = render(
      <ConfirmProvider>
        <ProfileEditor onClose={() => {}} />
      </ConfirmProvider>,
    );
    await screen.findByLabelText("Name");
    expect(coverOf(container).querySelector("img")).toHaveAttribute("src", full(defaultCoverPreset("me")));
    expect(screen.queryByRole("button", { name: "Remove cover" })).toBeNull();
  });

  it("choosing a design shows it at once and Save sends only the design id", async () => {
    callApi.mockResolvedValue({ name: "Jamie Carter", photoUrl: null, headerUrl: null, coverPreset: "grad-sunrise" });
    const { onClose, onCoverSaved } = setup();
    await pick("Sunrise");
    expect(screen.getByRole("form", { name: "Edit profile" }).querySelector(".ui-cover-photo img")).toHaveAttribute("src", full("grad-sunrise"));
    expect(screen.getByRole("button", { name: "Remove cover" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(lastIdentity()).toEqual({ method: "PUT", body: { coverPreset: "grad-sunrise" } });
    expect(onCoverSaved).toHaveBeenCalledWith({ headerUrl: undefined, coverPreset: "grad-sunrise" });
  });

  it("marks the saved design in the picker", async () => {
    mine = { ...mine, coverPreset: "beach" };
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Choose a design" }));
    expect(screen.getByRole("radio", { name: "Beach" })).toHaveAttribute("aria-checked", "true");
  });

  it("a photo chosen after a design replaces it: the photo is sent, no design with it", async () => {
    callApi.mockResolvedValue({ name: "Jamie Carter", photoUrl: null, headerUrl: "https://example.test/new.jpg", coverPreset: null });
    const { onClose } = setup();
    await pick("Sunrise");
    fireEvent.click(screen.getByRole("button", { name: "Change cover" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(lastIdentity().body).toEqual({ headerUploadId: "up1" });
  });

  it("a design chosen after a photo replaces it: the design is sent, no photo with it", async () => {
    callApi.mockResolvedValue({ name: "Jamie Carter", photoUrl: null, headerUrl: null, coverPreset: "park" });
    const { onClose } = setup();
    fireEvent.click(await screen.findByRole("button", { name: "Change cover" }));
    await pick("Pickup park");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(lastIdentity().body).toEqual({ coverPreset: "park" });
  });

  it("Remove cover on a saved photo clears the photo and any design", async () => {
    mine = { ...mine, headerUrl: "https://example.test/cover.jpg" };
    callApi.mockResolvedValue({ name: "Jamie Carter", photoUrl: null, headerUrl: null, coverPreset: null });
    const { onClose } = setup();
    fireEvent.click(await screen.findByRole("button", { name: "Remove cover" }));
    expect(screen.queryByRole("button", { name: "Remove cover" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(lastIdentity().body).toEqual({ headerUploadId: null, coverPreset: null });
  });

  it("Remove cover on a saved design goes back to the default design", async () => {
    mine = { ...mine, coverPreset: "beach" };
    callApi.mockResolvedValue({ name: "Jamie Carter", photoUrl: null, headerUrl: null, coverPreset: null });
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Remove cover" }));
    expect(screen.getByRole("form", { name: "Edit profile" }).querySelector(".ui-cover-photo img")).toHaveAttribute("src", full(defaultCoverPreset("me")));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(lastIdentity().body).toEqual({ headerUploadId: null, coverPreset: null }));
  });

  it("an error stays in edit mode with the message; the design is kept to retry and Cancel discards it", async () => {
    callApi.mockRejectedValue(new ApiError("The cover didn't save.", 503));
    const { onClose } = setup();
    await pick("Sunrise");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The cover didn't save.");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("form", { name: "Edit profile" }).querySelector(".ui-cover-photo img")).toHaveAttribute("src", full("grad-sunrise"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(await screen.findByRole("button", { name: "Discard" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});

describe("Settings → Name and pictures", () => {
  const props = { me: { uid: "me", reload: vi.fn().mockResolvedValue(undefined) } as never, name: "Jamie", photoUrl: null };
  const header = () => document.querySelector<HTMLElement>(".identity-header")!;

  it("draws the effective cover and offers Choose a design; Remove cover only when one is set", () => {
    const { rerender } = render(<IdentitySettings {...props} headerUrl={null} />);
    expect(header()).toHaveAttribute("data-cover", `design:${defaultCoverPreset("me")}`);
    expect(screen.getByRole("button", { name: "Choose a design" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove cover" })).toBeNull();
    rerender(<IdentitySettings {...props} headerUrl={null} coverPreset="beach" />);
  });

  it("a pick changes the cover at once and keeps it when saved", async () => {
    let done!: (v: unknown) => void;
    callApi.mockReturnValue(new Promise((r) => (done = r)));
    render(<IdentitySettings {...props} headerUrl={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Choose a design" }));
    fireEvent.click(screen.getByRole("radio", { name: "Dusk" }));
    expect(header()).toHaveAttribute("data-cover", "design:grad-dusk");
    expect(callApi.mock.calls[0]![2]).toEqual({ method: "PUT", body: { coverPreset: "grad-dusk" } });
    await act(async () => done({ name: "Jamie", photoUrl: null, headerUrl: null, coverPreset: "grad-dusk" }));
    expect(header()).toHaveAttribute("data-cover", "design:grad-dusk");
    expect(await screen.findByText("Cover design updated.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove cover" })).toBeInTheDocument();
  });

  it("a refused pick goes back to the old cover and says why", async () => {
    callApi.mockRejectedValue(new ApiError("Couldn't save the design.", 503));
    render(<IdentitySettings {...props} headerUrl="https://example.test/c.jpg" />);
    fireEvent.click(screen.getByRole("button", { name: "Choose a design" }));
    fireEvent.click(screen.getByRole("radio", { name: "Dusk" }));
    await waitFor(() => expect(screen.getByText("Couldn't save the design.")).toBeInTheDocument());
    expect(header()).toHaveAttribute("data-cover", "photo");
    expect(screen.getByRole("button", { name: "Change header" })).toBeInTheDocument();
  });

  it("Remove cover clears the photo and design; a refusal restores them", async () => {
    callApi.mockRejectedValueOnce(new ApiError("Nope.", 503));
    render(<IdentitySettings {...props} headerUrl={null} coverPreset="beach" />);
    fireEvent.click(screen.getByRole("button", { name: "Remove cover" }));
    expect(callApi.mock.calls[0]![2]).toEqual({ method: "PUT", body: { headerUploadId: null, coverPreset: null } });
    await waitFor(() => expect(screen.getByText("Nope.")).toBeInTheDocument());
    expect(header()).toHaveAttribute("data-cover", "design:beach");
    callApi.mockResolvedValueOnce({ name: "Jamie", photoUrl: null, headerUrl: null, coverPreset: null });
    fireEvent.click(screen.getByRole("button", { name: "Remove cover" }));
    await waitFor(() => expect(header()).toHaveAttribute("data-cover", `design:${defaultCoverPreset("me")}`));
    expect(screen.queryByRole("button", { name: "Remove cover" })).toBeNull();
  });
});

describe("a team, group or club header", () => {
  const member = (can: boolean, team: Record<string, unknown> = {}) => ({
    state: "member",
    uid: "me",
    team: { name: "Haze", city: "Austin", level: "club", ...team },
    can: (p: string) => can && p === "manageTeam",
  });
  const header = (listed?: string) =>
    render(<TeamCoverHeader coverPreset={listed} avatar={null} title="Haze" />);

  it("a signed-out visitor sees the listed design, with no menu", () => {
    viewer = { state: "visitor" };
    auth = { user: null };
    const { container } = header("night-game");
    expect(coverOf(container).querySelector("img")).toHaveAttribute("src", full("night-game"));
    expect(screen.queryByRole("button", { name: "Cover options" })).toBeNull();
  });

  it("with no design chosen it shows the team's default design", () => {
    const { container } = header();
    expect(coverOf(container).querySelector("img")).toHaveAttribute("src", full(defaultCoverPreset("t1")));
  });

  it("a signed-in outsider and a member without manageTeam get no menu", () => {
    viewer = { state: "outsider", uid: "me" };
    const a = header("park");
    expect(screen.queryByRole("button", { name: "Cover options" })).toBeNull();
    a.unmount();
    viewer = member(false);
    header("park");
    expect(screen.queryByRole("button", { name: "Cover options" })).toBeNull();
  });

  it("an editor's menu offers Choose a design, and Remove cover only when a design is set", () => {
    viewer = member(true);
    const a = header();
    fireEvent.click(screen.getByRole("button", { name: "Cover options" }));
    expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Choose a design"]);
    a.unmount();
    viewer = member(true, { coverPreset: "park" });
    header("park");
    fireEvent.click(screen.getByRole("button", { name: "Cover options" }));
    expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Choose a design", "Remove cover"]);
  });

  it("picking saves through the cover-only route with just the design, updating the cover at once", async () => {
    viewer = member(true);
    let done!: (v: unknown) => void;
    callApi.mockReturnValue(new Promise((r) => (done = r)));
    const { container } = header();
    fireEvent.click(screen.getByRole("button", { name: "Cover options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Choose a design" }));
    fireEvent.click(screen.getByRole("radio", { name: "Teal" }));
    expect(coverOf(container).querySelector("img")).toHaveAttribute("src", full("solid-teal"));
    expect(callApi.mock.calls[0]![1]).toBe("/v1/teams/t1/cover");
    expect(callApi.mock.calls[0]![2]).toEqual({ method: "PUT", body: { coverPreset: "solid-teal" } });
    await act(async () => done(undefined));
    expect(coverOf(container).querySelector("img")).toHaveAttribute("src", full("solid-teal"));
  });

  it("a refused save puts the old cover back and says so", async () => {
    viewer = member(true, { coverPreset: "park" });
    callApi.mockRejectedValue(new ApiError("You can't edit this team.", 403));
    const { container } = header("park");
    fireEvent.click(screen.getByRole("button", { name: "Cover options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Choose a design" }));
    fireEvent.click(screen.getByRole("radio", { name: "Teal" }));
    await screen.findByText("You can't edit this team.");
    expect(coverOf(container).querySelector("img")).toHaveAttribute("src", full("park"));
  });

  it("Remove cover clears the design (null) and falls back to the default design", async () => {
    viewer = member(true, { coverPreset: "park" });
    callApi.mockResolvedValue(undefined);
    const { container } = header("park");
    fireEvent.click(screen.getByRole("button", { name: "Cover options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove cover" }));
    expect(callApi.mock.calls[0]![2].body).toMatchObject({ coverPreset: null });
    await waitFor(() => expect(coverOf(container).querySelector("img")).toHaveAttribute("src", full(defaultCoverPreset("t1"))));
  });
});
