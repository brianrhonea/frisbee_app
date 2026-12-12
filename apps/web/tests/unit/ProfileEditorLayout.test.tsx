import { fireEvent, render, screen, within } from "@testing-library/react";
import { profileLimits } from "@stall10/shared";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The edit profile page (owner-approved design, 2026-12-12): a sticky bar, three cards, a throwing-hand radiogroup, the bio counter.
// The save behaviour is in ProfileHeader.test.tsx ("in-place profile editing"). Synthetic data, no network.

let mine: Record<string, unknown> | undefined;
const callApi = vi.fn();

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "me", displayName: "Jamie Carter", reload: vi.fn() } }) }));
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("@/lib/upload", () => ({ uploadPhoto: vi.fn(), photoProblem: () => null }));
vi.mock("@/components/settings/useMyProfile", async () => {
  const actual = await vi.importActual<typeof import("@/components/settings/useMyProfile")>("@/components/settings/useMyProfile");
  return { ...actual, useMyProfile: () => ({ profile: mine, error: null }) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/players/me", useSearchParams: () => new URLSearchParams() }));

import { ProfileEditor } from "@/components/ProfileEditor";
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
  callApi.mockReset();
  mine = { name: "Jamie Carter", username: "jamie", bio: "Captain.", hometown: "Seattle", throwingHand: "right", playingSince: 2015 };
});

function setup(opts: { username?: string } = { username: "jamie" }) {
  render(
    <ConfirmProvider>
      <ProfileEditor username={opts.username} onClose={() => {}} />
    </ConfirmProvider>,
  );
}
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("the edit profile page", () => {
  it("has a sticky bar with the title, a subline, Cancel and Save changes, then three cards", async () => {
    setup();
    await screen.findByLabelText("Name");
    const bar = document.querySelector<HTMLElement>(".pe-bar")!;
    expect(within(bar).getByRole("heading", { level: 1, name: "Edit profile" })).toBeInTheDocument();
    expect(bar).toHaveTextContent("Changes show on your profile after you save.");
    expect(within(bar).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "Save changes" })).toBeInTheDocument();
    expect(document.querySelectorAll(".pe-card")).toHaveLength(3);
    expect(screen.getByRole("heading", { name: "About you" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Player details" })).toBeInTheDocument();
  });

  it("the photos card has Change cover, Change photo and Remove photo in place", async () => {
    setup();
    await screen.findByLabelText("Name");
    const photos = screen.getByRole("region", { name: "Photos" });
    expect(within(photos).getByRole("button", { name: "Change cover" })).toBeInTheDocument();
    expect(within(photos).getByRole("button", { name: "Change photo" })).toBeInTheDocument();
  });

  it("Remove photo is offered only when there is a photo", async () => {
    mine = { ...mine, photoUrl: "https://example.test/me.jpg" };
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Remove photo" }));
    // Staged until Save (nothing is sent yet); the photo is gone from the form, so the button goes with it.
    expect(screen.queryByRole("button", { name: "Remove photo" })).toBeNull();
    expect(callApi).not.toHaveBeenCalled();
  });
  it("no Remove photo without a photo", async () => {
    setup();
    await screen.findByLabelText("Name");
    expect(screen.queryByRole("button", { name: "Remove photo" })).toBeNull();
  });

  it("the username is read only, with “Can’t be changed”", async () => {
    setup();
    await screen.findByLabelText("Name");
    expect(screen.getByText("@jamie")).toBeInTheDocument();
    expect(screen.getByText("Can’t be changed")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Username" })).toBeNull();
  });

  it("without a username it says so", async () => {
    setup({});
    await screen.findByLabelText("Name");
    expect(screen.getByText("Not chosen yet")).toBeInTheDocument();
  });

  it("the bio counter reads n / max beside the label and follows the text", async () => {
    setup();
    await screen.findByLabelText("Name");
    const counter = document.getElementById("pe-bio-count")!;
    expect(counter).toHaveTextContent(`8 / ${profileLimits.bio}`);
    expect(screen.getByLabelText("Bio")).toHaveAttribute("aria-describedby", "pe-bio-count");
    expect(screen.getByLabelText("Bio")).toHaveAttribute("maxlength", String(profileLimits.bio));
    type("Bio", "Handler and coach.");
    expect(counter).toHaveTextContent(`18 / ${profileLimits.bio}`);
  });

  it("throwing hand is a radiogroup of four radios with no fieldset: one checked, one in the tab order, arrows move", async () => {
    setup();
    await screen.findByLabelText("Name");
    const group = screen.getByRole("radiogroup", { name: "Throwing hand" });
    expect(group.closest("fieldset")).toBeNull();
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual(["Not set", "Right", "Left", "Both"]);
    expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "true", "false", "false"]);
    expect(radios.map((r) => r.tabIndex)).toEqual([-1, 0, -1, -1]);
    radios[1]!.focus();
    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(screen.getByRole("radio", { name: "Left" })).toHaveAttribute("aria-checked", "true");
    fireEvent.keyDown(group, { key: "Home" });
    expect(screen.getByRole("radio", { name: "Not set" })).toHaveAttribute("aria-checked", "true");
    fireEvent.keyDown(group, { key: "End" });
    expect(screen.getByRole("radio", { name: "Both" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Both" })).toHaveFocus();
    fireEvent.keyDown(group, { key: "ArrowRight" }); // wraps
    expect(screen.getByRole("radio", { name: "Not set" })).toHaveAttribute("aria-checked", "true");
    fireEvent.keyDown(group, { key: "ArrowUp" }); // back, wrapping
    expect(screen.getByRole("radio", { name: "Both" })).toHaveAttribute("aria-checked", "true");
    fireEvent.keyDown(group, { key: "ArrowLeft" });
    expect(screen.getByRole("radio", { name: "Left" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Left" })).toHaveFocus();
    expect(radios.map((r) => r.tabIndex)).toEqual([-1, -1, 0, -1]);
    fireEvent.click(screen.getByRole("radio", { name: "Both" }));
    expect(screen.getByRole("radio", { name: "Both" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Not set" })).toHaveAttribute("aria-checked", "false");
  });

  it("links to Settings › Privacy at the bottom", async () => {
    setup();
    await screen.findByLabelText("Name");
    expect(screen.getByRole("link", { name: "Settings › Privacy" })).toHaveAttribute("href", "/settings/privacy");
  });

  it("every field of the old form is still here", async () => {
    setup();
    for (const label of ["Name", "Bio", "Location", "Pronouns", "Playing since", "School"]) expect(await screen.findByLabelText(label)).toBeInTheDocument();
  });
});
