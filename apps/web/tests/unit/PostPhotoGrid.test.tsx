import { createRequire } from "node:module";
import { dirname } from "node:path";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

// Post card redesign, slices 1-2 (website): the photo grid and the swipeable gallery.

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/lib/firebase", () => ({ firebaseStorage: () => null }));
vi.mock("firebase/storage", () => ({ getDownloadURL: vi.fn(), ref: vi.fn() }));

import { PostPhotoGrid, PostPhotos } from "@/components/PostPhotoGrid";
import { PhotoViewer } from "@/components/ui/PhotoViewer";

beforeAll(() => {
  // jsdom's pointer events carry no coordinates; a mouse event with a pointerId does.
  class TestPointerEvent extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: MouseEventInit & { pointerId?: number } = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
    }
  }
  vi.stubGlobal("PointerEvent", TestPointerEvent);
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

const photos = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ path: `p/${i}.jpg`, name: `${i}.jpg`, contentType: "image/jpeg", size: 1, url: `https://example.test/${i}.jpg` }));

describe("PostPhotoGrid layouts", () => {
  it.each([
    [1, "n1"],
    [2, "n2"],
    [3, "n3"],
    [4, "n4"],
  ])("%i photo(s): %s, one labelled button per photo", (n, cls) => {
    render(<PostPhotoGrid images={photos(n)} author="Jamie" onOpen={() => {}} />);
    const grid = screen.getByTestId("post-photo-grid");
    expect(grid).toHaveClass(cls);
    const tiles = screen.getAllByTestId("post-photo-tile");
    expect(tiles).toHaveLength(n);
    for (let i = 0; i < n; i++) {
      const b = within(tiles[i]!).getByRole("button", { name: `Photo ${i + 1} of ${n} from Jamie's post` });
      const img = b.querySelector("img")!;
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveAttribute("decoding", "async");
      expect(img).toHaveAttribute("src", `https://example.test/${i}.jpg`);
    }
  });

  it("shows at most four photos and nothing for none", () => {
    const { rerender } = render(<PostPhotoGrid images={photos(6)} author="Jamie" onOpen={() => {}} />);
    expect(screen.getAllByTestId("post-photo-tile")).toHaveLength(4);
    rerender(<PostPhotoGrid images={[]} author="Jamie" onOpen={() => {}} />);
    expect(screen.queryByTestId("post-photo-grid")).toBeNull();
  });

  it("adds the optional class", () => {
    render(<PostPhotoGrid images={photos(1)} author="Jamie" className="extra" onOpen={() => {}} />);
    expect(screen.getByTestId("post-photo-grid")).toHaveClass("n1", "extra");
  });

  it("reports the tapped index and the sources so far", () => {
    const onOpen = vi.fn();
    render(<PostPhotoGrid images={photos(3)} author="Jamie" onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("button", { name: "Photo 2 of 3 from Jamie's post" }));
    expect(onOpen).toHaveBeenCalledWith(1, ["https://example.test/0.jpg", "https://example.test/1.jpg", "https://example.test/2.jpg"]);
  });

  it("a photo that fails shows 'Tap to retry' (a 44 px button), and retry loads it again", () => {
    render(<PostPhotoGrid images={photos(2)} author="Jamie" onOpen={() => {}} />);
    const first = screen.getByRole("button", { name: "Photo 1 of 2 from Jamie's post" });
    fireEvent.error(first.querySelector("img")!);
    const retry = screen.getByRole("button", { name: /Photo 1 of 2 from Jamie's post could not load/ });
    expect(retry).toHaveTextContent("Tap to retry");
    expect(screen.queryByRole("button", { name: "Photo 1 of 2 from Jamie's post" })).toBeNull();
    // The other photo is untouched.
    expect(screen.getByRole("button", { name: "Photo 2 of 2 from Jamie's post" })).toBeInTheDocument();
    fireEvent.click(retry);
    const again = screen.getByRole("button", { name: "Photo 1 of 2 from Jamie's post" });
    expect(again.querySelector("img")).toHaveAttribute("src", "https://example.test/0.jpg");
    expect(screen.queryByText("Tap to retry")).toBeNull();
  });
});

describe("gallery from the grid", () => {
  const open = (n: number, tile: number) => {
    render(<PostPhotos images={photos(n)} author="Jamie" />);
    fireEvent.click(screen.getByRole("button", { name: `Photo ${tile} of ${n} from Jamie's post` }));
    return screen.getByRole("dialog");
  };
  const shown = () => screen.getByRole("dialog").querySelector<HTMLImageElement>(".ui-viewer-img")!.getAttribute("src");

  it("tapping photo n opens the gallery at n, with an 'n / N' counter", () => {
    open(4, 3);
    expect(shown()).toBe("https://example.test/2.jpg");
    expect(screen.getByText("3 / 4")).toBeInTheDocument();
  });

  it("the arrow buttons move between photos and stop at the ends", () => {
    open(3, 1);
    // aria-disabled, not disabled, so focus is never lost on the button you just used.
    expect(screen.getByRole("button", { name: "Previous photo" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "Previous photo" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Previous photo" }));
    expect(shown()).toBe("https://example.test/0.jpg");
    fireEvent.click(screen.getByRole("button", { name: "Next photo" }));
    expect(shown()).toBe("https://example.test/1.jpg");
    fireEvent.click(screen.getByRole("button", { name: "Next photo" }));
    expect(screen.getByText("3 / 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next photo" })).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByRole("button", { name: "Next photo" }));
    expect(screen.getByText("3 / 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Previous photo" }));
    expect(shown()).toBe("https://example.test/1.jpg");
  });

  it("ArrowLeft and ArrowRight move between photos", () => {
    open(3, 2);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(shown()).toBe("https://example.test/2.jpg");
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(shown()).toBe("https://example.test/0.jpg");
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(shown()).toBe("https://example.test/0.jpg");
  });

  it("a swipe left goes to the next photo, a swipe right to the previous; a tap or a vertical drag does not", () => {
    open(3, 2);
    const stage = screen.getByTestId("viewer-stage");
    const swipe = (from: [number, number], to: [number, number]) => {
      fireEvent.pointerDown(stage, { pointerId: 1, clientX: from[0], clientY: from[1] });
      fireEvent.pointerUp(stage, { pointerId: 1, clientX: to[0], clientY: to[1] });
    };
    swipe([300, 200], [100, 205]);
    expect(shown()).toBe("https://example.test/2.jpg");
    swipe([100, 200], [300, 200]);
    swipe([100, 200], [300, 200]);
    expect(shown()).toBe("https://example.test/0.jpg");
    swipe([100, 200], [105, 200]);
    swipe([100, 100], [110, 400]);
    expect(shown()).toBe("https://example.test/0.jpg");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("Escape and Close put focus back on the tile that opened it", () => {
    render(<PostPhotos images={photos(3)} author="Jamie" />);
    const tile = screen.getByRole("button", { name: "Photo 2 of 3 from Jamie's post" });
    fireEvent.click(tile);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    // Escape: the dialog's cancel event.
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(tile).toHaveFocus();
    fireEvent.click(tile);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(tile).toHaveFocus();
  });

  it("a photo whose source is not known yet shows a placeholder and loads when it arrives", () => {
    const { rerender } = render(<PhotoViewer sources={["https://example.test/0.jpg", null]} startIndex={1} label="Photos" onClose={() => {}} />);
    expect(screen.getByTestId("viewer-wait")).toBeInTheDocument();
    rerender(<PhotoViewer sources={["https://example.test/0.jpg", "https://example.test/1.jpg"]} startIndex={1} label="Photos" onClose={() => {}} />);
    expect(screen.queryByTestId("viewer-wait")).toBeNull();
    expect(screen.getByRole("dialog").querySelector(".ui-viewer-img")).toHaveAttribute("src", "https://example.test/1.jpg");
  });

  it("a photo that failed says so, not 'Photo loading'; an unresolved one still waits", () => {
    const { rerender } = render(<PhotoViewer sources={["https://example.test/0.jpg", false]} startIndex={1} label="Photos" onClose={() => {}} />);
    expect(screen.getByText("This photo couldn't load.")).toBeInTheDocument();
    expect(screen.queryByTestId("viewer-wait")).toBeNull();
    expect(screen.queryByLabelText("Photo loading")).toBeNull();
    rerender(<PhotoViewer sources={["https://example.test/0.jpg", null]} startIndex={1} label="Photos" onClose={() => {}} />);
    expect(screen.getByTestId("viewer-wait")).toBeInTheDocument();
    expect(screen.queryByText("This photo couldn't load.")).toBeNull();
  });

  it("the single-photo (profile) viewer is unchanged: no counter, no arrows", () => {
    render(<PhotoViewer url="https://example.test/me.jpg" label="Profile photo of Jamie" onClose={() => {}} />);
    expect(screen.queryByRole("button", { name: "Next photo" })).toBeNull();
    expect(screen.queryByText(/ \/ /)).toBeNull();
    expect(screen.getByRole("img", { name: "Profile photo of Jamie" })).toHaveAttribute("src", "https://example.test/me.jpg");
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByRole("img", { name: "Profile photo of Jamie" })).toBeInTheDocument();
  });

  it("has no axe violations with the gallery open", async () => {
    const require = createRequire(import.meta.url);
    const axe = require(require.resolve("axe-core", { paths: [dirname(require.resolve("@axe-core/playwright"))] })) as AxeLike; // axe-core is reached through @axe-core/playwright (no new dependency)
    open(3, 1);
    type Violation = { id: string; nodes: { target: unknown[] }[] };
    type AxeLike = { run: (ctx: Element, opts: object) => Promise<{ violations: Violation[] }> };
    let results!: { violations: Violation[] };
    await act(async () => {
      results = await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } });
    });
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  });
});
