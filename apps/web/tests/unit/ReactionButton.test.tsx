import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReactionButton } from "@/components/reactions/ReactionButton";

// The reaction button: a click gives 👍 or removes the reaction; the picker opens by hover, long press, Arrow-down and Arrow-up (there is no ▾ button).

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
// The picker opens with Arrow-down on the Like button (there is no separate ▾ button).
const open = () => fireEvent.keyDown(screen.getByRole("button", { name: /^(Like|Reaction: )/ }), { key: "ArrowDown" });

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

  it("names what is reacted to, and has no separate ▾ button", () => {
    render(<ReactionButton value={null} subject="comment" onChange={() => {}} />);
    expect(main("Like")).toHaveAttribute("title", "Like this comment. Hold for more reactions");
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByText("▾")).toBeNull();
  });

  it("is a menu button with a hint for screen readers", () => {
    render(<ReactionButton value={null} onChange={() => {}} />);
    const b = main("Like");
    expect(b).toHaveAttribute("aria-haspopup", "menu");
    expect(b).toHaveAttribute("aria-expanded", "false");
    const hint = screen.getByText("Press down arrow for more reactions");
    expect(hint).toHaveClass("sr-only");
    expect(b.getAttribute("aria-describedby")).toBe(hint.id);
  });

  it("Enter and Space on the button do not open the picker; the click they cause toggles the like", () => {
    const onChange = vi.fn();
    render(<ReactionButton value={null} onChange={onChange} />);
    fireEvent.keyDown(main("Like"), { key: "Enter" });
    fireEvent.keyDown(main("Like"), { key: " " });
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(main("Like")); // what the browser does for either key
    expect(onChange).toHaveBeenCalledWith("like");
  });

  it("a reacted button shows the emoji and the name in the reaction's tone: like accent, love error, the rest the highlight ink", () => {
    for (const t of ["like", "love", "fire", "clap", "haha", "wow"] as const) {
      const { unmount } = render(<ReactionButton value={t} onChange={() => {}} />);
      const b = screen.getByRole("button", { name: /^Reaction: / });
      expect(b).toHaveClass(`reaction-tone-${t}`);
      expect(b).toHaveTextContent(new RegExp(`${t[0]!.toUpperCase()}${t.slice(1)}$`));
      unmount();
    }
  });

  it("icon-only keeps the emoji and drops the word; the name stays in aria-label", () => {
    render(<ReactionButton value="fire" iconOnly onChange={() => {}} />);
    const b = main("Reaction: Fire");
    expect(b).toHaveTextContent("🔥");
    expect(b).not.toHaveTextContent("Fire");
  });

  it("a comment's compact Like turns into the reaction name, without the emoji", () => {
    const { rerender } = render(<ReactionButton compact subject="comment" value={null} onChange={() => {}} />);
    expect(main("Like")).toHaveTextContent(/^Like$/);
    rerender(<ReactionButton compact subject="comment" value="love" onChange={() => {}} />);
    const b = main("Reaction: Love");
    expect(b).toHaveTextContent(/^Love$/);
    expect(b).toHaveClass("reaction-tone-love");
  });

  it("a comment's Like opens the picker on hover and on long press too", () => {
    vi.useFakeTimers();
    const { unmount } = render(<ReactionButton compact subject="comment" value={null} onChange={() => {}} />);
    fireEvent.pointerEnter(main("Like").parentElement!, { pointerType: "mouse" });
    act(() => void vi.advanceTimersByTime(400));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    unmount();
    render(<ReactionButton compact subject="comment" value={null} onChange={() => {}} />);
    fireEvent.pointerDown(main("Like"), { pointerType: "touch" });
    act(() => void vi.advanceTimersByTime(500));
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });
});

describe("ReactionButton picker", () => {
  it("Arrow-down opens a menu of six reactions, focus on the first, and a pick sends it", () => {
    const onChange = vi.fn();
    render(<ReactionButton value={null} onChange={onChange} />);
    expect(screen.queryByRole("menu")).toBeNull();
    open();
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
    open();
    expect(screen.getByRole("menuitemradio", { name: /^Clap/ })).toHaveFocus();
    expect(screen.getByRole("menuitemradio", { name: /^Clap/ })).toHaveAttribute("aria-checked", "true");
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
    open();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(main("Like")).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("Tab leaves the menu closed", () => {
    render(<ReactionButton value={null} onChange={() => {}} />);
    open();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Tab" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("picking the reaction you already have removes it (as on the app), and the checked item says so", () => {
    const onChange = vi.fn();
    render(<ReactionButton value="love" onChange={onChange} />);
    open();
    const checked = screen.getByRole("menuitemradio", { name: /^Love, your reaction, choose again to remove$/ });
    expect(checked).toHaveAttribute("aria-checked", "true");
    // The others keep their plain names.
    expect(screen.getByRole("menuitemradio", { name: "Fire" })).toHaveAttribute("aria-checked", "false");
    fireEvent.click(checked);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(null);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("the button reports the open state; ArrowUp opens it too and Escape on the button closes it", () => {
    render(<ReactionButton value={null} onChange={() => {}} />);
    const b = main("Like");
    expect(b).toHaveAttribute("aria-expanded", "false");
    fireEvent.keyDown(b, { key: "ArrowUp" });
    expect(b).toHaveAttribute("aria-expanded", "true");
    expect(b).toHaveAttribute("aria-controls", screen.getByRole("menu").id);
    // Opened by keyboard, focus is on the first choice; Escape from the button itself also closes it.
    fireEvent.keyDown(b, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(b).toHaveAttribute("aria-expanded", "false");
  });

  it("a pointer press outside closes it", () => {
    render(
      <div>
        <ReactionButton value={null} onChange={() => {}} />
        <p>elsewhere</p>
      </div>,
    );
    open();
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
