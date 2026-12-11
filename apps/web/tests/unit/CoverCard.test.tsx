import { fireEvent, render, screen } from "@testing-library/react";
import { coverPresets, coverPresetUrl, defaultCoverPreset } from "@stall10/shared";
import { describe, expect, it } from "vitest";
import { CoverCard } from "@/components/ui/CoverCard";
import { CoverImg } from "@/components/ui/CoverImg";
import { CoverStrip } from "@/components/ui/CoverStrip";

// COV-2: CoverStrip and CoverCard. Synthetic data, no network.

const bucket = "demo-stall10.appspot.com";
const thumb = (id: string) => coverPresetUrl(bucket, id, "thumb");
const strip = (c: HTMLElement) => c.querySelector<HTMLElement>(".cover-strip");

describe("CoverStrip", () => {
  it("an uploaded photo wins over a design, with accent-soft behind it", () => {
    const { container } = render(<CoverStrip cover={{ headerUrl: "https://example.test/h.jpg", coverPreset: "beach", docId: "u1" }} />);
    expect(strip(container)).toHaveAttribute("data-cover", "photo");
    expect(strip(container)!.querySelector("img")).toHaveAttribute("src", "https://example.test/h.jpg");
    expect(strip(container)!.style.backgroundColor).toBe("var(--accent-soft)");
  });

  it("a chosen design draws its thumbnail on its own fallback colour", () => {
    const { container } = render(<CoverStrip cover={{ coverPreset: "grad-dusk", docId: "t1" }} />);
    const fallback = coverPresets.find((p) => p.id === "grad-dusk")!.fallback;
    expect(strip(container)).toHaveAttribute("data-cover", "design:grad-dusk");
    expect(strip(container)!.querySelector("img")).toHaveAttribute("src", thumb("grad-dusk"));
    expect(strip(container)!.style.backgroundColor).toBe(fallback ? hexToRgb(fallback) : "");
  });

  it("no design draws the default for the doc id", () => {
    const { container } = render(<CoverStrip cover={{ coverPreset: null, headerUrl: null, docId: "team-42" }} />);
    expect(strip(container)).toHaveAttribute("data-cover", `design:${defaultCoverPreset("team-42")}`);
    expect(strip(container)!.querySelector("img")).toHaveAttribute("src", thumb(defaultCoverPreset("team-42")));
  });

  it("a well-formed id this build doesn't know gets the neutral field colour, not the default", () => {
    const { container } = render(<CoverStrip cover={{ coverPreset: "scene-newer-01", docId: "t9" }} />);
    expect(strip(container)).toHaveAttribute("data-cover", "design:scene-newer-01");
    expect(strip(container)!.style.backgroundColor).toBe("var(--field)");
  });

  it("is decoration: hidden from assistive tech, empty alt", () => {
    const { container } = render(<CoverStrip cover={{ coverPreset: "beach", docId: "t1" }} />);
    expect(strip(container)).toHaveAttribute("aria-hidden", "true");
    expect(strip(container)!.querySelector("img")).toHaveAttribute("alt", "");
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("keeps its colour (and so its height) when the picture fails", () => {
    const { container } = render(<CoverStrip cover={{ coverPreset: "grad-dusk", docId: "t1" }} />);
    fireEvent.error(strip(container)!.querySelector("img")!);
    expect(strip(container)!.querySelector("img")).toBeNull();
    expect(strip(container)).toBeInTheDocument();
    expect(strip(container)!.style.backgroundColor).not.toBe("");
  });
});

describe("CoverImg", () => {
  it("loads lazily by default and eagerly for a page's own header", () => {
    const { container, rerender } = render(<CoverImg src="https://example.test/a.jpg" />);
    expect(container.querySelector("img")).toHaveAttribute("loading", "lazy");
    rerender(<CoverImg src="https://example.test/a.jpg" eager />);
    expect(container.querySelector("img")).toHaveAttribute("loading", "eager");
  });
});

describe("CoverCard", () => {
  it("draws a strip and one link named by the title, with the subtitle and trailing control outside it", () => {
    const { container } = render(
      <CoverCard href="/teams/t1" title="Haze" subtitle="Club · Open" leading={<span>L</span>} cover={{ coverPreset: "beach", docId: "t1" }} trailing={<button>Join</button>} />,
    );
    expect(strip(container)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Haze" });
    expect(link).toHaveAttribute("href", "/teams/t1");
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(link).not.toContainElement(screen.getByRole("button", { name: "Join" }));
    expect(screen.getByText("Club · Open")).toBeInTheDocument();
  });

  it("no cover data means no strip, never a guessed default", () => {
    const { container } = render(<CoverCard href="/players/p1" title="Sam" subtitle="@sam" />);
    expect(strip(container)).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("link", { name: "Sam" })).toBeInTheDocument();
    const { container: c2 } = render(<CoverCard href="/players/p1" title="Sam" cover={null} />);
    expect(strip(c2)).toBeNull();
  });

  it("the card without a trailing control renders none", () => {
    const { container } = render(<CoverCard href="/x" title="X" cover={{ docId: "x" }} />);
    expect(container.querySelector(".cover-card-trailing")).toBeNull();
  });
});

/** "#6e1a54" as the browser reports it. */
function hexToRgb(hex: string): string {
  const n = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}
