import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReactionButton } from "@/components/reactions/ReactionButton";
import { placePicker, type Rect, visibleBounds } from "@/components/reactions/ReactionPicker";

// Where the picker goes: flush with the button, moved inside the window (both edges), flipped below when the top has no room,
// and placed again on resize.

const rect = (left: number, top: number, w: number, h: number): Rect => ({ left, top, right: left + w, bottom: top + h });
const screenBox = rect(0, 0, 320, 640);
const picker = { width: 290, height: 52 };
const box = (r = picker) => rect(0, 0, r.width, r.height);

describe("placePicker", () => {
  it("stays on the button's left edge when it fits", () => {
    expect(placePicker(rect(16, 300, 70, 44), box(), screenBox)).toEqual({ dx: 0, below: false });
  });

  it("shifts left from the right edge so the right side keeps 8 px", () => {
    // Button at x=200: the picker would end at 490 > 320.
    const p = placePicker(rect(200, 300, 70, 44), box(), screenBox);
    expect(200 + p.dx + picker.width).toBe(320 - 8);
  });

  it("shifts right from the left edge so the left side keeps 8 px", () => {
    const p = placePicker(rect(-20, 300, 70, 44), box(), screenBox);
    expect(-20 + p.dx).toBe(8);
  });

  it("on a 320 px screen the picker fits between the edges", () => {
    for (const x of [0, 40, 120, 250]) {
      const p = placePicker(rect(x, 300, 70, 44), box(), screenBox);
      const left = x + p.dx;
      expect(left).toBeGreaterThanOrEqual(8);
      expect(left + picker.width).toBeLessThanOrEqual(312);
    }
  });

  it("opens above when there is room, below when the top has none", () => {
    expect(placePicker(rect(16, 300, 70, 44), box(), screenBox).below).toBe(false);
    expect(placePicker(rect(16, 20, 70, 44), box(), screenBox).below).toBe(true);
  });

  it("stays above when there is room on neither side", () => {
    expect(placePicker(rect(16, 20, 70, 44), box(), rect(0, 0, 320, 100)).below).toBe(false);
  });

  it("a picker wider than the area sits on the left margin", () => {
    expect(placePicker(rect(100, 300, 70, 44), box({ width: 400, height: 52 }), screenBox)).toEqual({ dx: -92, below: false });
  });
});

describe("visibleBounds", () => {
  beforeEach(() => {
    Object.defineProperty(document.documentElement, "clientWidth", { configurable: true, value: 320 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 640 });
  });
  it("is the window, cut down by a clipping (overflow: hidden) card", () => {
    document.body.innerHTML = `<div id="card" style="overflow:hidden"><span id="anchor"></span></div>`;
    const card = document.getElementById("card")!;
    card.getBoundingClientRect = () => ({ ...rect(20, 100, 200, 300), x: 20, y: 100, width: 200, height: 300, toJSON() {} }) as DOMRect;
    const b = visibleBounds(document.getElementById("anchor")!);
    expect(b.left).toBe(20);
    expect(b.top).toBe(100);
    expect(b.right).toBe(220);
    expect(b.bottom).toBe(400);
  });

  it("keeps clear of the shell's sticky top bar and fixed tab bar", () => {
    document.body.innerHTML = `<header class="top-bar"></header><nav class="tab-bar" style="position:fixed"></nav><span id="anchor"></span>`;
    const at = (sel: string, top: number, bottom: number) => {
      document.querySelector(sel)!.getBoundingClientRect = () => ({ ...rect(0, top, 320, bottom - top), x: 0, y: top, width: 320, height: bottom - top, toJSON() {} }) as DOMRect;
    };
    at(".top-bar", 0, 64);
    at(".tab-bar", 580, 640);
    const b = visibleBounds(document.getElementById("anchor")!);
    expect(b.top).toBe(64);
    expect(b.bottom).toBe(580);
  });

  it("ignores ancestors that do not clip", () => {
    document.body.innerHTML = `<div><span id="anchor"></span></div>`;
    const b = visibleBounds(document.getElementById("anchor")!);
    expect(b).toEqual({ left: 0, top: 0, right: 320, bottom: 640 });
  });
});

// jsdom has no PointerEvent: React reads pointerType from the event.
class TestPointerEvent extends MouseEvent {
  pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerType = init.pointerType ?? "";
  }
}

describe("ReactionButton picker placement in the page", () => {
  const original = Element.prototype.getBoundingClientRect;
  let anchorAt = rect(200, 300, 70, 44);
  beforeEach(() => {
    (window as unknown as { PointerEvent: unknown }).PointerEvent = TestPointerEvent;
    anchorAt = rect(200, 300, 70, 44);
    Object.defineProperty(document.documentElement, "clientWidth", { configurable: true, value: 320 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 640 });
    Element.prototype.getBoundingClientRect = function (this: Element) {
      const r = this.classList.contains("reaction-menu") ? box() : this.classList.contains("reaction-wrap") ? anchorAt : rect(0, 0, 0, 0);
      return { ...r, x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top, toJSON() {} } as DOMRect;
    };
  });
  afterEach(() => {
    Element.prototype.getBoundingClientRect = original;
  });

  const open = () => fireEvent.keyDown(screen.getByRole("button", { name: "Like" }), { key: "ArrowDown" });

  it("moves left from the right edge", () => {
    render(<ReactionButton value={null} onChange={() => {}} />);
    open();
    const menu = screen.getByRole("menu");
    expect(menu.style.left).toBe(`${320 - 8 - picker.width - 200}px`);
    expect(menu).not.toHaveClass("below");
  });

  it("flips below near the top of the window", () => {
    anchorAt = rect(16, 10, 70, 44);
    render(<ReactionButton value={null} onChange={() => {}} />);
    open();
    expect(screen.getByRole("menu")).toHaveClass("below");
  });

  it("is placed again when the window is resized", () => {
    render(<ReactionButton value={null} onChange={() => {}} />);
    open();
    expect(screen.getByRole("menu").style.left).not.toBe("");
    anchorAt = rect(16, 300, 70, 44);
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(screen.getByRole("menu").style.left).toBe("");
  });
});
