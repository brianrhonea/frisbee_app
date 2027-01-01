import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The profile header redesign (website): the stats card, the full-screen photo viewer, the cover cropper and in-place editing.

let auth: { user: Record<string, unknown> | null | undefined } = { user: null };
const callApi = vi.fn();
const uploadPhoto = vi.fn();
const push = vi.fn();
let live: Record<string, unknown> = {};
let mine: Record<string, unknown> | undefined;

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("@/lib/upload", () => ({
  uploadPhoto: (...a: unknown[]) => uploadPhoto(...a),
  photoProblem: (f: File) => (f.type.startsWith("image/") ? null : `${f.name} isn't a photo we can use.`),
}));
vi.mock("@/lib/live", () => ({
  useChangeSignal: () => 0,
  useLiveDoc: (path: string | null) => ({ data: path && path in live ? live[path] : null, error: null }),
}));
vi.mock("@/components/settings/useMyProfile", async () => {
  const actual = await vi.importActual<typeof import("@/components/settings/useMyProfile")>("@/components/settings/useMyProfile");
  return { ...actual, useMyProfile: () => ({ profile: mine, error: null }) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }), usePathname: () => "/players/me", useSearchParams: () => new URLSearchParams() }));

import { ConfirmProvider } from "@/components/ui/ConfirmDialog";
import { ApiError } from "@/lib/client";
import { ProfileAvatar } from "@/components/ProfileAvatar";
import { countOf, ProfileStats } from "@/components/ProfileStats";
import { ProfileEditor } from "@/components/ProfileEditor";
import { CoverCropper } from "@/components/ui/CoverCropper";
import { PhotoViewer } from "@/components/ui/PhotoViewer";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

beforeEach(() => {
  live = {};
  auth = { user: { uid: "me", displayName: "Jamie Carter", reload: vi.fn().mockResolvedValue(undefined) } };
  mine = {
    name: "Jamie Carter",
    username: "jamie",
    bio: "Captain.",
    hometown: "Seattle, WA",
    pronouns: "she/her",
    school: "UW",
    throwingHand: "right",
    playingSince: 2015,
    photoUrl: "https://example.test/me.jpg",
    headerUrl: "https://example.test/cover.jpg",
    visibility: { stats: true, teams: false, games: true },
    teams: [{ name: "Riptide" }],
  };
  callApi.mockReset();
  uploadPhoto.mockReset();
  push.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("stats card", () => {
  it("shows Posts, Followers and Following from followCounts/user_{uid}", () => {
    live = { "followCounts/user_u1": { followers: 12, following: 3 } };
    render(<ProfileStats uid="u1" isMe={false} posts={7} />);
    const card = screen.getByRole("list", { name: "Profile stats" });
    expect(within(card).getByText("7").nextSibling).toHaveTextContent("Posts");
    expect(within(card).getByText("12").nextSibling).toHaveTextContent("Followers");
    expect(within(card).getByText("3").nextSibling).toHaveTextContent("Following");
  });
  it("counts a missing document as zero, says Follower for one, and 50+ for the post cap", () => {
    live = { "followCounts/user_u1": { followers: 1 } };
    render(<ProfileStats uid="u1" isMe={false} posts={50} />);
    expect(screen.getByText("Follower")).toBeInTheDocument();
    expect(screen.getByText("50+")).toBeInTheDocument();
    expect(screen.getByText("Following").previousSibling).toHaveTextContent("0");
  });
  it("leaves Posts out until its count is known, and when asked", () => {
    const { rerender } = render(<ProfileStats uid="u1" isMe={false} posts={null} />);
    expect(screen.queryByText("Posts")).toBeNull();
    rerender(<ProfileStats uid="u1" isMe={false} posts={4} showPosts={false} />);
    expect(screen.queryByText("Posts")).toBeNull();
  });
  it("links your own Followers to the new list and Following to settings; plain numbers when the lists can't be opened", () => {
    const { rerender } = render(<ProfileStats uid="me" isMe posts={1} />);
    expect(screen.getByRole("link", { name: /Followers/ })).toHaveAttribute("href", "/players/me/followers");
    expect(screen.getByRole("link", { name: /Following/ })).toHaveAttribute("href", "/settings/following");
    rerender(<ProfileStats uid="u1" isMe={false} posts={1} />);
    expect(screen.queryByRole("link")).toBeNull();
  });
  it("clamps bad counts to whole numbers from 0", () => {
    expect(countOf(-4)).toBe(0);
    expect(countOf("7")).toBe(0);
    expect(countOf(3.9)).toBe(3);
    expect(countOf(undefined)).toBe(0);
  });
});

describe("profile photo viewer", () => {
  const dialog = () => screen.getByRole("dialog", { name: "Profile photo of Jamie Carter" });

  it("is a button only when there is a photo", () => {
    const { rerender } = render(<ProfileAvatar name="Jamie Carter" url="https://example.test/me.jpg" />);
    expect(screen.getByRole("button", { name: "View profile photo of Jamie Carter" })).toBeInTheDocument();
    rerender(<ProfileAvatar name="Jamie Carter" url={null} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("opens a dialog named for the person, closes with the close button", () => {
    render(<ProfileAvatar name="Jamie Carter" url="https://example.test/me.jpg" />);
    fireEvent.click(screen.getByRole("button", { name: "View profile photo of Jamie Carter" }));
    expect(dialog()).toBeInTheDocument();
    expect(within(dialog()).getByRole("img", { name: "Profile photo of Jamie Carter" })).toHaveAttribute("src", "https://example.test/me.jpg");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("closes on Esc and puts focus back on the avatar", () => {
    render(<ProfileAvatar name="Jamie Carter" url="https://example.test/me.jpg" />);
    const avatar = screen.getByRole("button", { name: "View profile photo of Jamie Carter" });
    avatar.focus();
    fireEvent.click(avatar);
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    fireEvent(dialog(), new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(avatar).toHaveFocus();
  });
  it("closes on a click on the backdrop but not on the photo", () => {
    render(<ProfileAvatar name="Jamie Carter" url="https://example.test/me.jpg" />);
    fireEvent.click(screen.getByRole("button", { name: "View profile photo of Jamie Carter" }));
    fireEvent.click(screen.getByRole("img", { name: "Profile photo of Jamie Carter" }));
    expect(screen.queryByRole("dialog")).not.toBeNull();
    fireEvent.click(screen.getByTestId("viewer-stage"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("zooms with the buttons, the keys and a double click, and resets", () => {
    render(<PhotoViewer url="https://example.test/me.jpg" label="Profile photo of Jamie Carter" onClose={() => {}} />);
    const zoomOut = screen.getByRole("button", { name: "Zoom out" });
    expect(zoomOut).toBeDisabled();
    expect(screen.getByText("100%")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByText("150%")).toBeInTheDocument();
    expect(zoomOut).not.toBeDisabled();
    fireEvent.click(zoomOut);
    expect(screen.getByText("100%")).toBeInTheDocument();
    const stage = screen.getByTestId("viewer-stage");
    fireEvent.keyDown(stage, { key: "+" });
    expect(screen.getByText("150%")).toBeInTheDocument();
    fireEvent.keyDown(stage, { key: "0" });
    expect(screen.getByText("100%")).toBeInTheDocument();
    fireEvent.doubleClick(stage, { clientX: 10, clientY: 10 });
    expect(screen.getByText("250%")).toBeInTheDocument();
    fireEvent.doubleClick(stage);
    expect(screen.getByText("100%")).toBeInTheDocument();
  });
  it("zooms with the wheel", () => {
    render(<PhotoViewer url="https://example.test/me.jpg" label="Profile photo of Jamie Carter" onClose={() => {}} />);
    fireEvent.wheel(screen.getByTestId("viewer-stage"), { deltaY: -300 });
    expect(Number(screen.getByText(/%$/).textContent!.replace("%", ""))).toBeGreaterThan(100);
  });
  it("is not a viewer button in edit mode: the camera changes the photo", () => {
    const change = vi.fn();
    render(<ProfileAvatar name="Jamie Carter" url="https://example.test/me.jpg" onChangePhoto={change} />);
    expect(screen.queryByRole("button", { name: /View profile photo/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Change profile photo" }));
    expect(change).toHaveBeenCalledOnce();
  });
});

describe("cover cropper", () => {
  const close = vi.fn();
  let drawImage: ReturnType<typeof vi.fn>;
  let blobArgs: { type?: string; quality?: unknown; w: number; h: number } | null;

  function stubBrowser(dims = { width: 3000, height: 2000 }) {
    const createImageBitmap = vi.fn().mockResolvedValue({ ...dims, close });
    vi.stubGlobal("createImageBitmap", createImageBitmap);
    drawImage = vi.fn();
    blobArgs = null;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({ drawImage, imageSmoothingEnabled: true, imageSmoothingQuality: "low" })) as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, cb: BlobCallback, type?: string, quality?: unknown) {
      blobArgs = { type, quality, w: this.width, h: this.height };
      cb(new Blob(["jpeg"], { type: "image/jpeg" }));
    });
    return createImageBitmap;
  }
  const file = new File(["x"], "me.heic", { type: "image/jpeg" });
  /** The latest draw into the 1500 x 500 output (the preview canvases are smaller). */
  const lastDraw = () => drawImage.mock.calls.filter((c) => c[7] === 1500).at(-1)!;

  afterEach(() => vi.restoreAllMocks());

  it("decodes with the EXIF orientation applied and offers Cancel / Apply, the guide and the zoom", async () => {
    const decode = stubBrowser();
    render(<CoverCropper file={file} onApply={() => {}} onCancel={() => {}} />);
    await screen.findByTestId("crop-frame");
    expect(decode).toHaveBeenCalledWith(file, { imageOrientation: "from-image" });
    expect(screen.getByRole("dialog", { name: "Crop cover photo" })).toBeInTheDocument();
    expect(screen.getByText("Desktop shows this strip")).toBeInTheDocument();
    expect(screen.getByText(/Phones show the whole frame/)).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Zoom" })).toHaveValue("1");
    expect(screen.queryByText("This photo is small and may look blurry")).toBeNull();
  });
  it("Apply returns exactly 1500 x 500 as a JPEG at quality 0.85", async () => {
    stubBrowser();
    const onApply = vi.fn();
    render(<CoverCropper file={file} onApply={onApply} onCancel={() => {}} />);
    await screen.findByTestId("crop-frame");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(onApply).toHaveBeenCalledOnce());
    expect(blobArgs).toEqual({ type: "image/jpeg", quality: 0.85, w: 1500, h: 500 });
    const out = onApply.mock.calls[0]![0] as File;
    expect(out.type).toBe("image/jpeg");
    // The whole 3:1 area of a 3000 x 2000 photo, drawn into 1500 x 500.
    expect(lastDraw().slice(1)).toEqual([0, 500, 3000, 1000, 0, 0, 1500, 500]);
  });
  it("warns when the photo is small, and not when it is big enough", async () => {
    stubBrowser({ width: 800, height: 600 });
    const { unmount } = render(<CoverCropper file={file} onApply={() => {}} onCancel={() => {}} />);
    expect(await screen.findByText("This photo is small and may look blurry")).toBeInTheDocument();
    unmount();
    stubBrowser({ width: 4000, height: 3000 });
    render(<CoverCropper file={file} onApply={() => {}} onCancel={() => {}} />);
    await screen.findByTestId("crop-frame");
    expect(screen.queryByText("This photo is small and may look blurry")).toBeNull();
  });
  it("moves with the arrow keys and zooms with + and -", async () => {
    stubBrowser();
    const onApply = vi.fn();
    render(<CoverCropper file={file} onApply={onApply} onCancel={() => {}} />);
    const frame = await screen.findByTestId("crop-frame");
    fireEvent.keyDown(frame, { key: "+" });
    const slider = screen.getByRole("slider", { name: "Zoom" }) as HTMLInputElement;
    expect(Number(slider.value)).toBeGreaterThan(1);
    fireEvent.keyDown(frame, { key: "-" });
    expect(Number(slider.value)).toBeCloseTo(1, 1);
    fireEvent.keyDown(frame, { key: "+" });
    fireEvent.keyDown(frame, { key: "+" });
    fireEvent.keyDown(frame, { key: "ArrowLeft" });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(onApply).toHaveBeenCalled());
    const [, sx, , sw] = lastDraw();
    expect(sw).toBeLessThan(3000);
    // Zoomed in about the middle, then nudged left of centre.
    expect(sx).toBeLessThan((3000 - sw) / 2);
  });
  it("zooms with the slider, the buttons and the wheel (never below fill)", async () => {
    stubBrowser();
    render(<CoverCropper file={file} onApply={() => {}} onCancel={() => {}} />);
    const frame = await screen.findByTestId("crop-frame");
    const slider = screen.getByRole("slider", { name: "Zoom" }) as HTMLInputElement;
    fireEvent.change(slider, { target: { value: "2" } });
    expect(slider.value).toBe("2");
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(Number(slider.value)).toBeCloseTo(2 / 1.2, 1);
    fireEvent.wheel(frame, { deltaY: 100000 });
    expect(slider.value).toBe("1");
    fireEvent.wheel(frame, { deltaY: -500 });
    expect(Number(slider.value)).toBeGreaterThan(1);
  });
  it("Cancel closes without applying", async () => {
    stubBrowser();
    const onApply = vi.fn();
    const onCancel = vi.fn();
    render(<CoverCropper file={file} onApply={onApply} onCancel={onCancel} />);
    await screen.findByTestId("crop-frame");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onApply).not.toHaveBeenCalled();
  });
  it("says so when the photo can't be opened, and Apply stays off", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("bad")));
    render(<CoverCropper file={file} onApply={() => {}} onCancel={() => {}} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("couldn't open that photo");
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });
  it("a huge photo is decoded again at a smaller size", async () => {
    const decode = vi.fn().mockResolvedValueOnce({ width: 12000, height: 8000, close }).mockResolvedValueOnce({ width: 4096, height: 2731, close });
    vi.stubGlobal("createImageBitmap", decode);
    drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({ drawImage })) as never);
    render(<CoverCropper file={file} onApply={() => {}} onCancel={() => {}} />);
    await screen.findByTestId("crop-frame");
    expect(decode).toHaveBeenCalledTimes(2);
    expect(decode.mock.calls[1]![1]).toMatchObject({ imageOrientation: "from-image", resizeWidth: 4096, resizeHeight: 2731 });
  });
});

describe("in-place profile editing", () => {
  function setup(onClose = vi.fn()) {
    render(
      <ConfirmProvider>
        <a href="/explore">Explore</a>
        <ProfileEditor username="jamie" onClose={onClose} />
      </ConfirmProvider>,
    );
    return onClose;
  }
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it("fills every field of the old settings form, inline", async () => {
    setup();
    expect(await screen.findByLabelText("Name")).toHaveValue("Jamie Carter");
    expect(screen.getByLabelText("Bio")).toHaveValue("Captain.");
    expect(screen.getByLabelText("Location")).toHaveValue("Seattle, WA");
    expect(screen.getByLabelText("Pronouns")).toHaveValue("she/her");
    expect(screen.getByLabelText("School")).toHaveValue("UW");
    expect(screen.getByLabelText("Playing since")).toHaveValue(2015);
    expect(screen.getByRole("radio", { name: "Right" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("@jamie")).toBeInTheDocument();
    expect(screen.getByText("Player details")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change cover" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change photo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove cover" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove photo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("Save writes the name through identity and the rest through details, keeping visibility, then closes", async () => {
    callApi.mockImplementation((_u: unknown, path: string) => Promise.resolve(path === "/v1/me/identity" ? { name: "Jamie C", photoUrl: null, headerUrl: null } : undefined));
    const onClose = setup();
    await screen.findByLabelText("Name");
    type("Name", "Jamie C");
    type("Bio", "Handler.");
    type("Location", "Portland");
    fireEvent.click(screen.getByRole("radio", { name: "Left" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [, idPath, idInit] = callApi.mock.calls[0]!;
    expect(idPath).toBe("/v1/me/identity");
    expect(idInit).toEqual({ method: "PUT", body: { name: "Jamie C" } });
    const [, detPath, detInit] = callApi.mock.calls[1]!;
    expect(detPath).toBe("/v1/me/profile/details");
    expect(detInit.body).toMatchObject({ bio: "Handler.", hometown: "Portland", pronouns: "she/her", school: "UW", throwingHand: "left", playingSince: 2015, visibility: { stats: true, teams: false, games: true } });
    expect(detInit.body.tags).toContain("portland");
  });

  it("an unchanged section is not sent", async () => {
    callApi.mockResolvedValue(undefined);
    const onClose = setup();
    await screen.findByLabelText("Name");
    type("Bio", "New bio");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(callApi).toHaveBeenCalledOnce();
    expect(callApi.mock.calls[0]![1]).toBe("/v1/me/profile/details");
  });

  it("shows field errors inline and sends nothing when the name is empty or the year is out of range", async () => {
    const onClose = setup();
    await screen.findByLabelText("Name");
    type("Name", "  ");
    type("Playing since", "1850");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Enter your name.")).toBeInTheDocument();
    expect(screen.getByText(/Playing since is a year from 1960/)).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveAttribute("aria-invalid", "true");
    expect(callApi).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("stays in edit mode on an API error, with the error beside the field, and keeps the edits", async () => {
    callApi.mockRejectedValue(new ApiError("That name isn't allowed.", 400));
    const onClose = setup();
    await screen.findByLabelText("Name");
    type("Name", "Bad Name");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("That name isn't allowed.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Name")).toHaveValue("Bad Name");
    expect(screen.getByRole("button", { name: "Save changes" })).not.toBeDisabled();
  });

  it("a details error after a saved name keeps edit mode and does not resend the name", async () => {
    callApi.mockImplementation((_u: unknown, path: string) => (path === "/v1/me/identity" ? Promise.resolve({ name: "Jamie C", photoUrl: null, headerUrl: null }) : Promise.reject(new ApiError("Couldn't save the details.", 500))));
    const onClose = setup();
    await screen.findByLabelText("Name");
    type("Name", "Jamie C");
    type("Bio", "x");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Couldn't save the details.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    callApi.mockClear();
    callApi.mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(callApi.mock.calls.map((c) => c[1])).toEqual(["/v1/me/profile/details"]);
  });

  it("Cancel with no changes closes at once", async () => {
    const onClose = setup();
    await screen.findByLabelText("Name");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Cancel with changes asks first: Keep editing stays, Discard closes", async () => {
    const onClose = setup();
    await screen.findByLabelText("Name");
    type("Bio", "changed");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    const ask = await screen.findByRole("dialog", { name: "Discard changes?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Keep editing" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Bio")).toHaveValue("changed");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Discard changes?" })).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(callApi).not.toHaveBeenCalled();
  });

  it("leaving the page with unsaved changes: the browser is asked, and an in-site link asks first", async () => {
    setup();
    await screen.findByLabelText("Name");
    const quiet = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(quiet);
    expect(quiet.defaultPrevented).toBe(false);
    type("Bio", "changed");
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole("link", { name: "Explore" }));
    const ask = await screen.findByRole("dialog", { name: "Discard changes?" });
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/explore"));
  });

  it("a link is followed without a question when nothing changed", async () => {
    setup();
    await screen.findByLabelText("Name");
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    let prevented: boolean | null = null;
    const watch = (e: Event) => {
      prevented = e.defaultPrevented;
      e.preventDefault(); // jsdom can't navigate
    };
    document.addEventListener("click", watch);
    screen.getByRole("link", { name: "Explore" }).dispatchEvent(click);
    document.removeEventListener("click", watch);
    expect(prevented).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("the cover goes through the cropper and uploads the 1500 x 500 file on Save", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({ width: 3000, height: 2000, close: vi.fn() }));
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:preview"), revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({ drawImage: vi.fn() })) as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(((cb: BlobCallback) => cb(new Blob(["j"], { type: "image/jpeg" }))) as never);
    uploadPhoto.mockResolvedValue({ id: "up1", status: "ready" });
    callApi.mockResolvedValue({ name: "Jamie Carter", photoUrl: null, headerUrl: "https://example.test/new.jpg" });
    const onClose = setup();
    await screen.findByLabelText("Name");
    const input = screen.getByTestId("cover-file");
    fireEvent.change(input, { target: { files: [new File(["x"], "big.jpg", { type: "image/jpeg" })] } });
    await screen.findByRole("dialog", { name: "Crop cover photo" });
    await screen.findByTestId("crop-frame");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Staged, not sent yet; Save uploads it as an avatar-purpose photo and sets the header.
    expect(uploadPhoto).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save changes" })));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [, sent, opts] = uploadPhoto.mock.calls[0]!;
    expect((sent as File).type).toBe("image/jpeg");
    expect(opts).toEqual({ purpose: "avatar" });
    expect(callApi).toHaveBeenCalledWith(expect.anything(), "/v1/me/identity", { method: "PUT", body: { headerUploadId: "up1" } });
  });
});
