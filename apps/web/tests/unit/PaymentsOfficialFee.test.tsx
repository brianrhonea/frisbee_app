import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// PAY3: no Hylite fee on the official organization's events (display only).
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: () => Promise.resolve({ available: true, platform: { percentBps: 300, fixedCents: 0 }, card: { percentBps: 290, fixedCents: 30 } }) };
});

import { FeeBreakdownNote, feeNote, includesFeesNote, payRefundNote, payerFeesNote } from "@/components/payments/Payments";

const fees = { available: true, platform: { percentBps: 300, fixedCents: 0 }, card: { percentBps: 290, fixedCents: 30 } };

describe("pay sheet wording", () => {
  it("official event: card processing fee only", () => {
    expect(includesFeesNote({ feeCents: 0, processingCents: 180 })).toBe("Includes $1.80 card processing fee.");
  });
  it("other host: unchanged", () => {
    expect(includesFeesNote({ feeCents: 150, processingCents: 335 })).toBe("Includes $3.35 in service and processing fees.");
  });
});

describe("pay sheet refund line", () => {
  it("official event: only the card fee is kept", () => {
    expect(payRefundNote({ feeCents: 0 })).toBe("A refund returns the fee. The card processing fee isn't refunded.");
  });
  it("other host: unchanged", () => {
    expect(payRefundNote({ feeCents: 150 })).toBe("A refund returns the fee. The service and processing fees aren't refunded.");
  });
});

describe("host fee preview", () => {
  it("non-official $50: Hylite line, $53.35", () => {
    expect(feeNote(fees, 5000, "USD")).toBe(
      "Paid online, they pay $53.35: $50, plus $1.50 for Hylite (3%) and about $1.85 for Stripe's card fee. You get the whole $50. Paid your own way, they pay $50.",
    );
    expect(feeNote(fees, 5000, "USD", true)).toBe("On a $50 fee, payers pay $53.35 online and you get the whole $50.");
  });
  it("official $50: no Hylite line, $51.80", () => {
    const n = feeNote(fees, 5000, "USD", false, true)!;
    expect(n).toBe("Paid online, they pay $51.80: $50, plus about $1.80 for Stripe's card fee. You get the whole $50. Paid your own way, they pay $50.");
    expect(n).not.toContain("Hylite");
    expect(feeNote(fees, 5000, "USD", true, true)).toBe("On a $50 fee, payers pay $51.80 online and you get the whole $50.");
  });
  it("renders for official and not", async () => {
    const a = render(<FeeBreakdownNote user={{ uid: "u" } as never} amountCents={5000} currency="USD" official />);
    expect(await screen.findByText(/they pay \$51\.80/)).toBeTruthy();
    a.unmount();
    render(<FeeBreakdownNote user={{ uid: "u" } as never} amountCents={5000} currency="USD" />);
    expect(await screen.findByText(/for Hylite \(3%\)/)).toBeTruthy();
  });
  it("payout card sentence", () => {
    expect(payerFeesNote("3%")).toBe("Payers also pay Hylite's 3% and Stripe's card fee.");
    expect(payerFeesNote("0%")).toBe("Payers only pay Stripe's card fee.");
    expect(payerFeesNote("3%", true)).toBe("Payers only pay Stripe's card fee.");
  });
});
