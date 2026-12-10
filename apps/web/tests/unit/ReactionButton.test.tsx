import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReactionButton } from "@/components/reactions/ReactionButton";

// The reaction button: a click gives 👍 or removes the reaction; the picker opens by hover, ▾, long press and Arrow-down.

// jsdom has no PointerEvent: React reads pointerType from the event.
class TestPointerEvent extends MouseEvent {
  pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerType = init.pointerType ?? "";
  }
}

beforeEach(() => {
  (window as unknown as { PointerEvent: unknown }).PointerEvent = TestPointerEvent;
});
afterEach(() => vi.useRealTimers());

const main = (name: string | RegExp) => screen.getByRole("button", { name });

describe("ReactionButton click and labels", () => {
  it("a click on an empty button gives a like", () => {
    const onChange = vi.fn();
    render(<ReactionButton value={null} onChange={onChange} />);
    const b = main("Like");
    expect(b).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(b);
    expect(onChange).toHaveBeenCalledWith("like");
  });

  it("a click with a reaction removes it, and the name and pressed state say which one", () => {
    const onChange = vi.fn();
    render(<ReactionButton value="fire" onChange={onChange} />);
    const b = main("Reaction: Fire");
    expect(b).toHaveAttribute("aria-pressed", "true");
    expect(b).toHaveAttribute("title", "Remove your Fire reaction");
    fireEvent.click(b);
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("is disabled until its state is known", () => {
    const onChange = vi.fn();
    render(<ReactionButton value={null} disabled onChange={onChange} />);
    fireEvent.click(main("Like"));
    expect(main("Like")).toBeDisabled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("names what is reacted to", () => {
    render(<ReactionButton value={null} subject="comment" onChange={() => {}} />);
    expect(screen.getByRole("button", { name: "More reactions for this comment" })).toBeInTheDocument();
  });
});

describe("ReactionButton picker", () => {
  it("the ▾ button opens a menu of six reactions, focus on the first, and a pick sends it", () => {
    const onChange = vi.fn();
    render(<ReactionButton value={null} onChange={onChange} />);
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /More reactions/ }));
    const menu = screen.getByRole("menu", { name: "Choose a reaction" });
    const items = screen.getAllByRole("menuitemradio");
    expect(items.map((i) => i.getAttribute("aria-label"))).toEqual(["Like", "Love", "Fire", "Clap", "Haha", "Wow"]);
    expect(menu).toContainElement(items[0]!);
    expect(items[0]).toHaveFocus();
    fireEvent.click(items[2]!);
    expect(onChange).toHaveBeenCalledWith("fire");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(main("Like")).toHaveFocus();
  });

  it("opens on the current reaction", () => {
    render(<ReactionButton value="clap" onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /More reactions/ }));
    expect(screen.getByRole("menuitemradio", { name: "Clap" })).toHaveFocus();
    expect(screen.getByRole("menuitemradio", { name: "Clap" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("menuitemradio", { name: "Like" })).toHaveAttribute("aria-checked", "false");
  });

  it("Arrow-down on the button opens it; arrows move and wrap, Home and End jump, Enter picks", () => {
    const onChange = vi.fn();
    render(<ReactionButton value={null} onChange={onChange} />);
    fireEvent.keyDown(main("Like"), { key: "ArrowDown" });
    const items = screen.getAllByRole("menuitemradio");
    expect(items[0]).toHaveFocus();
    const menu = screen.getByRole("menu");
    fireEvent.keyDown(menu, { key: "ArrowRight" });
    expect(items[1]).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowLeft" });
    fireEvent.keyDown(menu, { key: "ArrowLeft" });
    expect(items[5]).toHaveFocus(); // wrapped
    fireEvent.keyDown(menu, { key: "Home" });
    expect(items[0]).toHaveFocus();
    fireEvent.keyDown(menu, { key: "End" });
    expect(items[5]).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(items[4]).toHaveFocus();
    fireEvent.keyDown(menu, { key: "Enter" });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("haha");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("Escape closes it and returns focus to the button without reacting", () => {
    const onChange = vi.fn();
    render(<ReactionButton value={null} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /More reactions/ }));
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(main("Like")).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("Tab leaves the menu closed", () => {
    render(<ReactionButton value={null} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /More reactions/ }));
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Tab" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("picking the reaction you already have changes nothing", () => {
    const onChange = vi.fn();
    render(<ReactionButton value="love" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /More reactions/ }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Love" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("the ▾ button reports the open state", () => {
    render(<ReactionButton value={null} onChange={() => {}} />);
    const more = screen.getByRole("button", { name: /More reactions/ });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    expect(more).toHaveAttribute("aria-controls", screen.getByRole("menu").id);
    fireEvent.click(more);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("a pointer press outside closes it", () => {
    render(
      <div>
        <ReactionButton value={null} onChange={() => {}} />
        <p>elsewhere</p>
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: /More reactions/ }));
    fireEvent.pointerDown(screen.getByText("elsewhere"));
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("ReactionButton hover and long press", () => {
  it("hovering with a mouse for 400 ms opens the picker, and not before", () => {
    vi.useFakeTimers();
    render(<ReactionButton value={null} onChange={() => {}} />);
    const wrap = main("Like").parentElement!;
    fireEvent.pointerEnter(wrap, { pointerType: "mouse" });
    act(() => void vi.advanceTimersByTime(399));
    expect(screen.queryByRole("menu")).toBeNull();
    act(() => void vi.advanceTimersByTime(1));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    // Opened by hover: focus stays where it was.
    expect(screen.getAllByRole("menuitemradio")[0]).not.toHaveFocus();
  });

  it("leaving before 400 ms never opens it", () => {
    vi.useFakeTimers();
    render(<ReactionButton value={null} onChange={() => {}} />);
    const wrap = main("Like").parentElement!;
    fireEvent.pointerEnter(wrap, { pointerType: "mouse" });
    act(() => void vi.advanceTimersByTime(200));
    fireEvent.pointerLeave(wrap, { pointerType: "mouse" });
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("a hover-opened picker closes shortly after the pointer leaves", () => {
    vi.useFakeTimers();
    render(<ReactionButton value={null} onChange={() => {}} />);
    const wrap = main("Like").parentElement!;
    fireEvent.pointerEnter(wrap, { pointerType: "mouse" });
    act(() => void vi.advanceTimersByTime(400));
    fireEvent.pointerLeave(wrap, { pointerType: "mouse" });
    act(() => void vi.advanceTimersByTime(300));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("touch does not hover-open it", () => {
    vi.useFakeTimers();
    render(<ReactionButton value={null} onChange={() => {}} />);
    fireEvent.pointerEnter(main("Like").parentElement!, { pointerType: "touch" });
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("a long press on touch opens it, and the click that ends it does not react", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    render(<ReactionButton value={null} onChange={onChange} />);
    const b = main("Like");
    fireEvent.pointerDown(b, { pointerType: "touch" });
    act(() => void vi.advanceTimersByTime(500));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.pointerUp(b, { pointerType: "touch" });
    fireEvent.click(b);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("a short tap on touch is a plain click", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    render(<ReactionButton value={null} onChange={onChange} />);
    const b = main("Like");
    fireEvent.pointerDown(b, { pointerType: "touch" });
    act(() => void vi.advanceTimersByTime(100));
    fireEvent.pointerUp(b, { pointerType: "touch" });
    act(() => void vi.advanceTimersByTime(1000));
    fireEvent.click(b);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(onChange).toHaveBeenCalledWith("like");
  });
});
