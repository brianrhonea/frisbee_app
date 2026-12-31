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

  it("names what is reacted to, and has no visible ▾ button (only the focus-only More reactions)", () => {
    render(<ReactionButton value={null} subject="comment" onChange={() => {}} />);
    expect(main("Like")).toHaveAttribute("title", "Like this comment. Hold for more reactions");
    expect(screen.getAllByRole("button")).toHaveLength(2);
    expect(screen.queryByText("▾")).toBeNull();
  });

  // S10: touch screen readers have no arrow keys and no long press: a button, invisible until focused, opens the picker.
  it("More reactions is a focusable menu button that opens the picker with focus inside it", () => {
    render(<ReactionButton value="fire" onChange={() => {}} />);
    const more = screen.getByRole("button", { name: "More reactions" });
    expect(more).toHaveClass("reaction-more");
    expect(more).toHaveAttribute("aria-haspopup", "menu");
    expect(more).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(more);
    expect(screen.getByRole("menu", { name: "Choose a reaction" })).toBeInTheDocument();
    expect(more).toHaveAttribute("aria-expanded", "true");
    // Focus went to the current reaction (Fire), as with the arrow keys.
    expect(screen.getByRole("menuitemradio", { name: /^Fire/ })).toHaveFocus();
  });

  it("More reactions picks like any choice, and is disabled with the button", () => {
    const onChange = vi.fn();
    const { rerender } = render(<ReactionButton value={null} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "More reactions" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Love" }));
    expect(onChange).toHaveBeenCalledWith("love");
    rerender(<ReactionButton value={null} disabled onChange={onChange} />);
    expect(screen.getByRole("button", { name: "More reactions" })).toBeDisabled();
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

  it("a long press on touch opens it; lifting without sliding leaves it open for a tap, and the click that ends it does not react", () => {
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
    // A tap on an emoji picks it.
    fireEvent.click(screen.getByRole("menuitemradio", { name: /^Fire/ }));
    expect(onChange).toHaveBeenCalledWith("fire");
    expect(screen.queryByRole("menu")).toBeNull();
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

describe("ReactionButton hold and drag (touch)", () => {
  // jsdom has no layout: the element under the finger is whatever the test says.
  let under: Element | null = null;
  const at = (el: Element | null) => (under = el);
  const emoji = (name: string) => screen.getByRole("menuitemradio", { name: new RegExp(`^${name}`) });
  const hold = (b: HTMLElement) => {
    fireEvent.pointerDown(b, { pointerType: "touch", clientX: 5, clientY: 5 });
    act(() => void vi.advanceTimersByTime(500));
  };
  beforeEach(() => {
    vi.useFakeTimers();
    under = null;
    (document as unknown as { elementFromPoint: unknown }).elementFromPoint = () => under;
  });
  afterEach(() => {
    delete (document as unknown as Record<string, unknown>).elementFromPoint;
    delete (navigator as unknown as Record<string, unknown>).vibrate;
  });

  it("hold, slide onto an emoji and lift reacts with it", () => {
    const onChange = vi.fn();
    render(<ReactionButton value={null} onChange={onChange} />);
    const b = main("Like");
    hold(b);
    at(emoji("Fire").firstElementChild);
    fireEvent.pointerMove(b, { pointerType: "touch", clientX: 40, clientY: -30 });
    fireEvent.pointerUp(b, { pointerType: "touch", clientX: 40, clientY: -30 });
    fireEvent.click(b);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("fire");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("lifting on the reaction you have removes it", () => {
    const onChange = vi.fn();
    render(<ReactionButton value="love" onChange={onChange} />);
    const b = main("Reaction: Love");
    hold(b);
    at(emoji("Love"));
    fireEvent.pointerMove(b, { pointerType: "touch", clientX: 40, clientY: -30 });
    fireEvent.pointerUp(b, { pointerType: "touch", clientX: 40, clientY: -30 });
    expect(onChange).toHaveBeenCalledWith(null);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("lifted without sliding, a tap outside closes it and so does Escape, with no change", () => {
    const onChange = vi.fn();
    render(
      <>
        <button type="button">elsewhere</button>
        <ReactionButton value={null} onChange={onChange} />
      </>,
    );
    const b = main("Like");
    hold(b);
    fireEvent.pointerUp(b, { pointerType: "touch", clientX: 5, clientY: 5 });
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByText("elsewhere"));
    expect(screen.queryByRole("menu")).toBeNull();
    hold(b);
    fireEvent.pointerUp(b, { pointerType: "touch" });
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("slid over the bar, then lifted off it, closes it with no change", () => {
    const onChange = vi.fn();
    render(<ReactionButton value={null} onChange={onChange} />);
    const b = main("Like");
    hold(b);
    at(emoji("Haha"));
    fireEvent.pointerMove(b, { pointerType: "touch", clientX: 40, clientY: -30 });
    at(null);
    fireEvent.pointerUp(b, { pointerType: "touch", clientX: 40, clientY: 300 });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("the hit zone has 8 px of slack above and below the bar and snaps to the nearest emoji across the gaps", () => {
    const onChange = vi.fn();
    render(<ReactionButton value={null} onChange={onChange} />);
    const b = main("Like");
    hold(b);
    const rect = (l: number, t: number, w: number, h: number) => ({ left: l, top: t, right: l + w, bottom: t + h, width: w, height: h, x: l, y: t, toJSON: () => ({}) }) as DOMRect;
    const menu = screen.getByRole("menu");
    menu.getBoundingClientRect = () => rect(100, 100, 280, 52);
    screen.getAllByRole("menuitemradio").forEach((el, i) => (el.getBoundingClientRect = () => rect(104 + i * 46, 104, 44, 44)));
    at(menu); // not on an emoji: the gap, or the bar's padding
    // Over the 2 px gap between Like (104-148) and Love (150-194): the nearer one wins.
    fireEvent.pointerMove(b, { pointerType: "touch", clientX: 149, clientY: 126 });
    expect(document.querySelectorAll(".reaction-choice.hot")).toHaveLength(1);
    // 6 px above the bar's top edge is still in the zone, over Fire (the 3rd cell: 196-240).
    fireEvent.pointerMove(b, { pointerType: "touch", clientX: 220, clientY: 94 });
    expect(emoji("Fire")).toHaveClass("hot");
    // 12 px below the bottom is out.
    fireEvent.pointerMove(b, { pointerType: "touch", clientX: 220, clientY: 164 });
    expect(document.querySelector(".reaction-choice.hot")).toBeNull();
    // Beyond the bar's sides is out too.
    fireEvent.pointerMove(b, { pointerType: "touch", clientX: 90, clientY: 126 });
    expect(document.querySelector(".reaction-choice.hot")).toBeNull();
    fireEvent.pointerMove(b, { pointerType: "touch", clientX: 220, clientY: 94 });
    fireEvent.pointerUp(b, { pointerType: "touch", clientX: 220, clientY: 94 });
    expect(onChange).toHaveBeenCalledWith("fire");
  });

  it("lifting outside the picker closes it with no change", () => {
    const onChange = vi.fn();
    render(<ReactionButton value={null} onChange={onChange} />);
    const b = main("Like");
    hold(b);
    at(emoji("Haha"));
    fireEvent.pointerMove(b, { pointerType: "touch", clientX: 40, clientY: -30 });
    at(document.body);
    fireEvent.pointerMove(b, { pointerType: "touch", clientX: 300, clientY: 300 });
    fireEvent.pointerUp(b, { pointerType: "touch", clientX: 300, clientY: 300 });
    fireEvent.click(b);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("a cancelled gesture (the browser took it) closes it with no change", () => {
    const onChange = vi.fn();
    render(<ReactionButton value={null} onChange={onChange} />);
    const b = main("Like");
    hold(b);
    at(emoji("Wow"));
    fireEvent.pointerCancel(b, { pointerType: "touch", clientX: 40, clientY: -30 });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("the emoji under the finger is highlighted, and the highlight follows it", () => {
    render(<ReactionButton value={null} onChange={() => {}} />);
    const b = main("Like");
    hold(b);
    expect(document.querySelector(".reaction-choice.hot")).toBeNull();
    at(emoji("Clap"));
    fireEvent.pointerMove(b, { pointerType: "touch", clientX: 40, clientY: -30 });
    expect(emoji("Clap")).toHaveClass("hot");
    at(emoji("Wow"));
    fireEvent.pointerMove(b, { pointerType: "touch", clientX: 80, clientY: -30 });
    expect(emoji("Wow")).toHaveClass("hot");
    expect(emoji("Clap")).not.toHaveClass("hot");
    expect(document.querySelectorAll(".reaction-choice.hot")).toHaveLength(1);
    at(null);
    fireEvent.pointerMove(b, { pointerType: "touch", clientX: 200, clientY: 200 });
    expect(document.querySelector(".reaction-choice.hot")).toBeNull();
  });

  it("buzzes once each time the emoji under the finger changes, where the device can", () => {
    const vibrate = vi.fn();
    (navigator as unknown as { vibrate: unknown }).vibrate = vibrate;
    render(<ReactionButton value={null} onChange={() => {}} />);
    const b = main("Like");
    hold(b);
    at(emoji("Clap"));
    fireEvent.pointerMove(b, { pointerType: "touch" });
    fireEvent.pointerMove(b, { pointerType: "touch" });
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith(10);
    at(emoji("Wow"));
    fireEvent.pointerMove(b, { pointerType: "touch" });
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it("works without navigator.vibrate (iOS Safari has none)", () => {
    render(<ReactionButton value={null} onChange={() => {}} />);
    const b = main("Like");
    hold(b);
    at(emoji("Clap"));
    expect(() => fireEvent.pointerMove(b, { pointerType: "touch" })).not.toThrow();
    expect(emoji("Clap")).toHaveClass("hot");
  });

  it("blocks the page scroll for the held gesture only", () => {
    render(<ReactionButton value={null} onChange={() => {}} />);
    const b = main("Like");
    const move = () => {
      const e = new Event("touchmove", { bubbles: true, cancelable: true });
      b.dispatchEvent(e);
      return e.defaultPrevented;
    };
    // Before the hold fires the finger is scrolling: not blocked.
    fireEvent.pointerDown(b, { pointerType: "touch" });
    expect(move()).toBe(false);
    act(() => void vi.advanceTimersByTime(500));
    expect(move()).toBe(true);
    fireEvent.pointerUp(b, { pointerType: "touch" });
    expect(move()).toBe(false);
  });

  it("a scroll that starts before the hold (pointercancel) opens nothing and blocks nothing", () => {
    const onChange = vi.fn();
    render(<ReactionButton value={null} onChange={onChange} />);
    const b = main("Like");
    fireEvent.pointerDown(b, { pointerType: "touch" });
    act(() => void vi.advanceTimersByTime(200));
    fireEvent.pointerCancel(b, { pointerType: "touch" });
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("the mouse path is unchanged: hover opens, a click on an emoji picks, leaving the button does not drag", () => {
    const onChange = vi.fn();
    render(<ReactionButton value={null} onChange={onChange} />);
    fireEvent.pointerEnter(main("Like").parentElement!, { pointerType: "mouse" });
    act(() => void vi.advanceTimersByTime(400));
    at(emoji("Fire"));
    fireEvent.pointerMove(main("Like"), { pointerType: "mouse" });
    expect(document.querySelector(".reaction-choice.hot")).toBeNull();
    fireEvent.pointerUp(main("Like"), { pointerType: "mouse" });
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.click(emoji("Fire"));
    expect(onChange).toHaveBeenCalledWith("fire");
  });

  it("the keyboard path is unchanged: Arrow-down opens it with focus, Arrow-right moves, Enter picks", () => {
    const onChange = vi.fn();
    render(<ReactionButton value={null} onChange={onChange} />);
    fireEvent.keyDown(main("Like"), { key: "ArrowDown" });
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(emoji("Like")).toHaveFocus();
    fireEvent.keyDown(emoji("Like"), { key: "ArrowRight" });
    expect(emoji("Love")).toHaveFocus();
    fireEvent.keyDown(emoji("Love"), { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("love");
  });

  it("when no click follows a lift, the next real click still reacts", () => {
    const onChange = vi.fn();
    render(<ReactionButton value={null} onChange={onChange} />);
    const b = main("Like");
    hold(b);
    fireEvent.pointerUp(b, { pointerType: "touch" });
    act(() => void vi.advanceTimersByTime(600));
    fireEvent.click(b);
    expect(onChange).toHaveBeenCalledWith("like");
  });

  it("the picker's items carry their reaction for the finger to find", () => {
    render(<ReactionButton value={null} onChange={() => {}} />);
    fireEvent.keyDown(main("Like"), { key: "ArrowDown" });
    expect(screen.getAllByRole("menuitemradio").map((e) => e.getAttribute("data-reaction"))).toHaveLength(6);
  });
});
