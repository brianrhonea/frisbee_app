"use client";
import { type ChangeEvent, type ReactNode, useCallback, useRef, useState } from "react";
import { photoProblem } from "@/lib/upload";
import { CoverCropper } from "./CoverCropper";

/**
 * The one way every cover photo is chosen: a file picker, then the crop dialog, then [onCropped] with a
 * 1500×500 JPEG to upload through the existing path. `open()` starts it; render `element` once.
 */
export function useCoverPicker({ onCropped, onProblem }: { onCropped: (file: File) => void; onProblem?: (text: string) => void }): { open: () => void; element: ReactNode } {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const open = useCallback(() => input.current?.click(), []);
  function pick(e: ChangeEvent<HTMLInputElement>) {
    const chosen = e.target.files?.[0];
    e.target.value = "";
    if (!chosen) return;
    const bad = photoProblem(chosen, "avatar");
    if (bad) return onProblem?.(bad);
    setFile(chosen);
  }
  const element = (
    <>
      <input ref={input} type="file" accept="image/*,.heic,.heif" hidden data-testid="cover-file" onChange={pick} />
      {file && (
        <CoverCropper
          file={file}
          onCancel={() => setFile(null)}
          onApply={(cropped) => {
            setFile(null);
            onCropped(cropped);
          }}
        />
      )}
    </>
  );
  return { open, element };
}
