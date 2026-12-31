import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// COV-8: Settings -> Name and pictures. The header photo goes through the cover cropper (as the profile editor),
// and only the cropped file is uploaded. The profile picture path is unchanged. Synthetic data, no network.

const callApi = vi.fn();
const uploadPhoto = vi.fn();
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("@/lib/upload", async () => {
  const actual = await vi.importActual<typeof import("@/lib/upload")>("@/lib/upload");
  return { ...actual, uploadPhoto: (...a: unknown[]) => uploadPhoto(...a) };
});
// The cropper's own behaviour (1500x500 JPEG) is covered in ProfileHeader.test.tsx; here it is a stub that hands back a "cropped" file.
vi.mock("@/components/ui/CoverCropper", () => ({
  CoverCropper: ({ file, onApply, onCancel }: { file: File; onApply: (f: File) => void; onCancel: () => void }) => (
    <div role="dialog" aria-label="Crop" data-original={file.name}>
      <button onClick={() => onApply(new File(["c"], "cover.jpg", { type: "image/jpeg" }))}>Apply</button>
      <button onClick={onCancel}>Cancel</button>
    </div>
  ),
}));

import { IdentitySettings } from "@/components/settings/IdentitySettings";

const props = { me: { uid: "me", reload: vi.fn().mockResolvedValue(undefined) } as never, name: "Jamie", photoUrl: null, headerUrl: null };
const jpeg = (name: string) => new File(["x"], name, { type: "image/jpeg" });

beforeEach(() => {
  callApi.mockReset();
  uploadPhoto.mockReset();
  uploadPhoto.mockResolvedValue({ id: "up1" });
  callApi.mockResolvedValue({ name: "Jamie", photoUrl: null, headerUrl: "https://example.test/h.jpg", coverPreset: null });
});

describe("Settings header photo uses the cropper", () => {
  it("opens the cropper for the chosen file and uploads only the cropped file", async () => {
    render(<IdentitySettings {...props} />);
    fireEvent.change(screen.getByTestId("cover-file"), { target: { files: [jpeg("big-original.jpg")] } });
    expect(uploadPhoto).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Crop" })).toHaveAttribute("data-original", "big-original.jpg");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(uploadPhoto).toHaveBeenCalledOnce());
    const sent = uploadPhoto.mock.calls[0]![1] as File;
    expect(sent.name).toBe("cover.jpg");
    expect(uploadPhoto.mock.calls[0]![2]).toEqual({ purpose: "avatar" });
    await waitFor(() => expect(callApi.mock.calls[0]![2]).toEqual({ method: "PUT", body: { headerUploadId: "up1" } }));
    expect(await screen.findByText("Header photo updated.")).toBeInTheDocument();
  });

  it("Cancel uploads nothing and saves nothing", () => {
    render(<IdentitySettings {...props} />);
    fireEvent.change(screen.getByTestId("cover-file"), { target: { files: [jpeg("a.jpg")] } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog", { name: "Crop" })).toBeNull();
    expect(uploadPhoto).not.toHaveBeenCalled();
    expect(callApi).not.toHaveBeenCalled();
  });

  it("a file that can't be a photo shows the message and never opens the cropper", () => {
    render(<IdentitySettings {...props} />);
    fireEvent.change(screen.getByTestId("cover-file"), { target: { files: [new File(["x"], "notes.pdf", { type: "application/pdf" })] } });
    expect(screen.queryByRole("dialog", { name: "Crop" })).toBeNull();
    expect(document.querySelector(".form-error")).not.toBeNull();
    expect(uploadPhoto).not.toHaveBeenCalled();
  });

  it("an upload that fails says so and saves nothing", async () => {
    uploadPhoto.mockRejectedValue(new Error("boom"));
    render(<IdentitySettings {...props} />);
    fireEvent.change(screen.getByTestId("cover-file"), { target: { files: [jpeg("a.jpg")] } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText(/Couldn't upload that picture/)).toBeInTheDocument();
    expect(callApi).not.toHaveBeenCalled();
  });

  it("the profile picture is uploaded as chosen, with no cropper", async () => {
    const { container } = render(<IdentitySettings {...props} />);
    const input = container.querySelector<HTMLInputElement>('input[type="file"]:not([data-testid])')!;
    const file = jpeg("me.jpg");
    fireEvent.change(input, { target: { files: [file] } });
    expect(screen.queryByRole("dialog", { name: "Crop" })).toBeNull();
    await waitFor(() => expect(uploadPhoto).toHaveBeenCalledWith(props.me, file, { purpose: "avatar" }));
    await waitFor(() => expect(callApi.mock.calls[0]![2]).toEqual({ method: "PUT", body: { photoUploadId: "up1" } }));
  });
});
