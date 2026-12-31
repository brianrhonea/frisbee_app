import type { ReactionSummary } from "@stall10/shared";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PostFooter } from "@/components/reactions/PostFooter";

// The shared post footer: counts line, divider, equal-width labelled action row.

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "me" } }) }));
vi.mock("@/lib/client", async () => ({ ...(await vi.importActual<typeof import("@/lib/client")>("@/lib/client")), callApi: () => new Promise(() => {}) }));

const none: ReactionSummary = { counts: {}, total: 0, top: [] };
const some = (counts: ReactionSummary["counts"]): ReactionSummary => {
  const total = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);
  return { counts, total, top: Object.keys(counts) as ReactionSummary["top"] };
};
const like = (value: "like" | "fire" | null = null) => ({ value, ready: true, onChange: () => {} });

describe("PostFooter counts line", () => {
  it("is hidden when every count is zero (the divider and the buttons stay)", () => {
    const { container } = render(<PostFooter summary={none} like={like()} onComment={() => {}} />);
    expect(container.querySelector(".post-counts")).toBeNull();
    expect(container.querySelector("hr.post-footer-rule")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Like" })).toBeInTheDocument();
  });

  it("renders nothing at all with nothing to count and nothing to do", () => {
    const { container } = render(<PostFooter summary={none} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("comments only: the right side alone, no reaction summary", () => {
    const { container } = render(<PostFooter summary={none} commentCount={4} onComment={() => {}} />);
    expect(container.querySelector(".post-counts-reactions button, .post-counts-reactions [role=img]")).toBeNull();
    expect(screen.getByRole("button", { name: "4 comments" })).toBeInTheDocument();
  });

  it("shows each part only above zero: '4 comments · 2 reposts', '1 comment', '1 repost'", () => {
    const { container, rerender } = render(<PostFooter summary={none} commentCount={4} repostCount={2} onComment={() => {}} />);
    expect(container.querySelector(".post-counts-more")).toHaveTextContent("4 comments · 2 reposts");
    rerender(<PostFooter summary={none} commentCount={1} onComment={() => {}} />);
    expect(container.querySelector(".post-counts-more")).toHaveTextContent(/^1 comment$/);
    rerender(<PostFooter summary={none} repostCount={1} />);
    expect(container.querySelector(".post-counts-more")).toHaveTextContent(/^1 repost$/);
  });

  it("the comments count opens the comments, like the Comment button, and reports expanded", () => {
    const onComment = vi.fn();
    render(<PostFooter summary={none} commentCount={2} onComment={onComment} commentsOpen={false} />);
    fireEvent.click(screen.getByRole("button", { name: "2 comments" }));
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect(onComment).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Comment" })).toHaveAttribute("aria-expanded", "false");
  });

  it("without a way to open comments the count is plain text", () => {
    render(<PostFooter summary={none} commentCount={2} />);
    expect(screen.queryByRole("button", { name: "2 comments" })).toBeNull();
    expect(screen.getByText("2 comments")).toBeInTheDocument();
  });

  it("the total, when I have not reacted", () => {
    render(<PostFooter summary={some({ like: 8, fire: 4 })} listPath="/v1/posts/p1" like={like()} />);
    const b = screen.getByRole("button", { name: /12 reactions.*See who reacted/ });
    expect(b).toHaveTextContent("👍🔥12");
    expect(b.getAttribute("aria-label")).not.toContain("including yours");
  });

  it("'You' alone, then 'You and N others' (singular for one)", () => {
    const { rerender } = render(<PostFooter summary={some({ fire: 1 })} listPath="/v1/posts/p1" like={like("fire")} />);
    expect(screen.getByRole("button", { name: /1 reaction.*See who reacted/ })).toHaveTextContent("🔥You");
    expect(screen.getByRole("button", { name: /1 reaction.*See who reacted/ })).toHaveTextContent(/^🔥You$/);
    rerender(<PostFooter summary={some({ fire: 2 })} listPath="/v1/posts/p1" like={like("fire")} />);
    expect(screen.getByRole("button", { name: /2 reactions/ })).toHaveTextContent("You and 1 other");
    rerender(<PostFooter summary={some({ fire: 3, like: 9 })} listPath="/v1/posts/p1" like={like("fire")} />);
    expect(screen.getByRole("button", { name: /12 reactions/ })).toHaveTextContent("You and 11 others");
  });

  it("the accessible name starts with the visible text (label in name)", () => {
    const { rerender } = render(<PostFooter summary={some({ like: 8, fire: 4 })} listPath="/v1/posts/p1" like={like("fire")} />);
    expect(screen.getByRole("button", { name: /^You and 11 others, 12 reactions/ })).toBeInTheDocument();
    rerender(<PostFooter summary={some({ like: 8, fire: 4 })} listPath="/v1/posts/p1" like={like()} />);
    expect(screen.getByRole("button", { name: /^12 reactions/ })).toBeInTheDocument();
  });

  it("opens who reacted", () => {
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
      this.removeAttribute("open");
    };
    render(<PostFooter summary={some({ like: 2 })} listPath="/v1/posts/p1" like={like()} />);
    fireEvent.click(screen.getByRole("button", { name: /See who reacted/ }));
    expect(screen.getByRole("dialog", { name: "Who reacted" })).toBeInTheDocument();
  });

  it("the counts targets carry the classes that give them a 48 px height (reactions.css; measured in the world spec)", () => {
    render(<PostFooter summary={some({ like: 2 })} listPath="/v1/posts/p1" commentCount={1} onComment={() => {}} like={like()} />);
    expect(screen.getByRole("button", { name: /See who reacted/ })).toHaveClass("reaction-summary-button");
    expect(screen.getByRole("button", { name: "1 comment" })).toHaveClass("post-count-link");
  });
});

describe("PostFooter action row", () => {
  it("player post: Like, Comment, then the extra actions, each with its word", () => {
    render(
      <PostFooter
        summary={none}
        like={like()}
        onComment={() => {}}
        actions={(iconOnly) => (
          <>
            <button type="button" className="post-action">{iconOnly ? "r" : "Repost"}</button>
            <button type="button" className="post-action">{iconOnly ? "s" : "Send"}</button>
          </>
        )}
      />,
    );
    const row = document.querySelector(".post-footer-row")!;
    expect(Array.from(row.querySelectorAll("button:not(.reaction-more)")).map((b) => b.textContent?.trim())).toEqual(["Like", "Comment", "Repost", "Send"]);
  });

  it("team post for a non-member: Like alone", () => {
    render(<PostFooter summary={none} like={like()} />);
    expect(document.querySelectorAll(".post-footer-row button:not(.reaction-more)")).toHaveLength(1);
  });

  it("reacted: the emoji and the reaction's name, in its tone, and aria-pressed", () => {
    render(<PostFooter summary={some({ fire: 1 })} like={like("fire")} />);
    const b = screen.getByRole("button", { name: "Reaction: Fire" });
    expect(b).toHaveTextContent("🔥Fire");
    expect(b).toHaveClass("reaction-tone-fire");
    expect(b).toHaveAttribute("aria-pressed", "true");
  });
});

describe("PostFooter icon-only", () => {
  const original = Element.prototype.getBoundingClientRect;
  afterEach(() => {
    Element.prototype.getBoundingClientRect = original;
    document.documentElement.style.fontSize = "";
  });
  const widthOf = (w: number) => {
    Element.prototype.getBoundingClientRect = function (this: Element) {
      return { left: 0, top: 0, right: w, bottom: 40, x: 0, y: 0, width: w, height: 40, toJSON() {} } as DOMRect;
    };
  };

  it("words stay at 320 px and over", () => {
    widthOf(320);
    render(<PostFooter summary={none} like={like()} onComment={() => {}} />);
    expect(screen.getByRole("button", { name: "Comment" })).toHaveTextContent("Comment");
    expect(screen.getByRole("button", { name: "Like" })).toHaveTextContent("Like");
  });

  it("under 320 px the words drop, every button keeps its name, the emoji stays", () => {
    widthOf(319);
    render(<PostFooter summary={some({ fire: 1 })} like={like("fire")} onComment={() => {}} actions={(iconOnly) => <span data-icon-only={String(iconOnly)} />} />);
    expect(document.querySelector(".post-footer")).toHaveClass("icon-only");
    const comment = screen.getByRole("button", { name: "Comment" });
    expect(comment).not.toHaveTextContent("Comment");
    const fire = screen.getByRole("button", { name: "Reaction: Fire" });
    expect(fire).toHaveTextContent("🔥");
    expect(fire).not.toHaveTextContent("Fire");
    expect(document.querySelector("[data-icon-only]")).toHaveAttribute("data-icon-only", "true");
  });

  it("with the text enlarged 1.5 times or more the words drop at any width", () => {
    widthOf(600);
    document.documentElement.style.fontSize = "24px";
    render(<PostFooter summary={none} like={like()} onComment={() => {}} />);
    expect(screen.getByRole("button", { name: "Comment" })).not.toHaveTextContent("Comment");
  });

  it("measures the card, not the footer inside its padding: a 330 px card keeps its words though the footer is 298 px", () => {
    Element.prototype.getBoundingClientRect = function (this: Element) {
      const w = this.classList.contains("post") ? 330 : 298;
      return { left: 0, top: 0, right: w, bottom: 40, x: 0, y: 0, width: w, height: 40, toJSON() {} } as DOMRect;
    };
    render(
      <article className="post">
        <PostFooter summary={none} like={like()} onComment={() => {}} />
      </article>,
    );
    expect(screen.getByRole("button", { name: "Comment" })).toHaveTextContent("Comment");
  });

  it("the unreacted Like shows the thumb outline, not a heart", () => {
    render(<PostFooter summary={none} like={like()} />);
    expect(screen.getByRole("button", { name: "Like" }).querySelector("svg path")).toHaveAttribute("d", expect.stringMatching(/^M7 11v9H4/));
  });

  it("follows a resize of the window", () => {
    widthOf(500);
    render(<PostFooter summary={none} like={like()} onComment={() => {}} />);
    expect(screen.getByRole("button", { name: "Comment" })).toHaveTextContent("Comment");
    widthOf(300);
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(screen.getByRole("button", { name: "Comment" })).not.toHaveTextContent("Comment");
  });
});

describe("PostFooter comments that open in a dialog", () => {
  it("both the Comment button and the count hand over the button used, and say they open a dialog (no aria-expanded)", () => {
    const onComment = vi.fn();
    render(<PostFooter summary={none} commentCount={2} onComment={onComment} commentsDialog />);
    const comment = screen.getByRole("button", { name: "Comment" });
    const count = screen.getByRole("button", { name: "2 comments" });
    for (const b of [comment, count]) {
      expect(b).toHaveAttribute("aria-haspopup", "dialog");
      expect(b).not.toHaveAttribute("aria-expanded");
    }
    fireEvent.click(comment);
    fireEvent.click(count);
    expect(onComment.mock.calls).toEqual([[comment], [count]]);
  });

  it("without it neither button claims a popup", () => {
    render(<PostFooter summary={none} commentCount={2} onComment={() => {}} />);
    expect(screen.getByRole("button", { name: "Comment" })).not.toHaveAttribute("aria-haspopup");
  });
});
