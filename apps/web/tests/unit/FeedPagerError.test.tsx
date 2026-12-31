import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FeedPager } from "@/components/home/useInfiniteFeed";

// The end of Home's feed: a failed page is the shared ErrorState with Try again, which asks for the page again.

describe("FeedPager failure", () => {
  it("shows the shared ErrorState and Try again loads the page again", () => {
    const loadMore = vi.fn();
    render(<FeedPager hasMore busy={false} error count={5} loadMore={loadMore} />);
    expect(screen.getByRole("alert")).toHaveClass("ui-error");
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load more posts.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(loadMore).toHaveBeenCalledTimes(1);
  });

  it("no error, no alert", () => {
    render(<FeedPager hasMore busy={false} error={false} count={5} loadMore={() => {}} />);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
