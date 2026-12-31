import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider, useNotify } from "@/components/ui/ConfirmDialog";

function Trigger({ text }: { text: string }) {
  const notify = useNotify();
  return <button onClick={() => notify(text)}>go</button>;
}

describe("useNotify (the window.alert replacement)", () => {
  afterEach(() => vi.useRealTimers());

  it("shows the message announced as an alert, never calling window.alert", () => {
    const native = vi.spyOn(window, "alert").mockImplementation(() => undefined);
    render(
      <ConfirmProvider>
        <Trigger text="Couldn't change that. Try again." />
      </ConfirmProvider>,
    );
    fireEvent.click(screen.getByText("go"));
    expect(screen.getByRole("alert").textContent).toContain("Couldn't change that. Try again.");
    expect(native).not.toHaveBeenCalled();
  });

  it("dismisses on the button and by itself after a few seconds", () => {
    vi.useFakeTimers();
    render(
      <ConfirmProvider>
        <Trigger text="One" />
      </ConfirmProvider>,
    );
    fireEvent.click(screen.getByText("go"));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByText("go"));
    expect(screen.getByRole("alert")).toBeTruthy();
    act(() => void vi.advanceTimersByTime(8100));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("without a provider it does not throw", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    render(<Trigger text="x" />);
    fireEvent.click(screen.getByText("go"));
    expect(warn).toHaveBeenCalledWith("x");
  });
});
