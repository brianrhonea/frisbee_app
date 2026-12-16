import { describe, expect, it } from "vitest";
import { noPlatformFee, officialFeeLabel, onlinePaymentProblem, chargeCoveringFees, defaultPlatformFee, feeBreakdown, onlineCharge, platformFeeLabel, stripeCardFeeEstimate } from "../src/index.js";

describe("feeBreakdown: where a fee paid online goes", () => {
  it("splits $100 into Hylite's $3, Stripe's $3.20 and the rest", () => {
    expect(feeBreakdown(10_000, defaultPlatformFee)).toEqual({ amountCents: 10_000, platformCents: 300, stripeCents: 320, hostCents: 9_380 });
  });

  it("rounds each fee to the cent", () => {
    // $37.50: 3% = 112.5¢ → 113¢; 2.9% = 108.75¢ → 109¢ + 30¢.
    expect(feeBreakdown(3_750, defaultPlatformFee)).toEqual({ amountCents: 3_750, platformCents: 113, stripeCents: 139, hostCents: 3_498 });
  });

  it("never leaves the host less than nothing", () => {
    expect(feeBreakdown(30, defaultPlatformFee).hostCents).toBe(0);
  });

  it("reads Stripe's rate as people say it", () => {
    expect(platformFeeLabel(stripeCardFeeEstimate)).toBe("2.9% + $0.30");
  });
});

describe("onlineCharge: the payer pays the fees, the host gets the whole fee", () => {
  it("is 3% of the fee for Hylite", () => {
    expect(defaultPlatformFee).toEqual({ percentBps: 300, fixedCents: 0 });
    expect(platformFeeLabel(defaultPlatformFee)).toBe("3%");
  });

  it("adds Hylite's 3% of the fee and just enough for Stripe's fee on the whole charge", () => {
    // Same cases as apps/mobile/test/ui/payments_test.dart.
    expect(onlineCharge({ amountCents: 10_000 }, defaultPlatformFee)).toEqual({ chargeCents: 10_639, processingCents: 639, platformCents: 300 });
    expect(onlineCharge({ amountCents: 40_000 }, defaultPlatformFee)).toEqual({ chargeCents: 42_461, processingCents: 2_461, platformCents: 1_200 });
    expect(chargeCoveringFees(40_000, defaultPlatformFee)).toBe(42_461);
    for (const amount of [50, 999, 3_750, 6_000, 10_000, 40_000, 123_457]) {
      const c = onlineCharge({ amountCents: amount }, defaultPlatformFee);
      const stripe = Math.round((c.chargeCents * stripeCardFeeEstimate.percentBps) / 10_000) + stripeCardFeeEstimate.fixedCents;
      const host = c.chargeCents - c.platformCents - stripe;
      // The whole fee, and not a cent more than rounding needs.
      expect(host).toBeGreaterThanOrEqual(amount);
      expect(host).toBeLessThanOrEqual(amount + 1);
    }
  });

  it("always: an old event's payerCoversFees switch changes nothing", () => {
    const old = { amountCents: 10_000, payerCoversFees: false } as { amountCents: number };
    expect(onlineCharge(old, defaultPlatformFee).chargeCents).toBe(10_639);
  });

  it("nothing for a free event", () => {
    expect(onlineCharge({ amountCents: 0 }, defaultPlatformFee)).toEqual({ chargeCents: 0, processingCents: 0, platformCents: 0 });
  });
});

describe("official hosts: no Hylite service fee, Stripe's card fee still covered", () => {
  it("noPlatformFee is zero", () => {
    expect(noPlatformFee).toEqual({ percentBps: 0, fixedCents: 0 });
    expect(officialFeeLabel).toBe("0%");
  });

  it("$50 is charged $51.80: the card fee only", () => {
    expect(onlineCharge({ amountCents: 5_000 }, noPlatformFee)).toEqual({ chargeCents: 5_180, processingCents: 180, platformCents: 0 });
  });

  it("the card fee on the charge never leaves Hylite short of the listed fee", () => {
    for (const amount of [50, 1_000, 5_000, 12_345, 40_000, 99_999]) {
      const c = onlineCharge({ amountCents: amount }, noPlatformFee);
      expect(c.platformCents).toBe(0);
      expect(c.processingCents).toBe(c.chargeCents - amount);
      const card = Math.round((c.chargeCents * stripeCardFeeEstimate.percentBps) / 10_000) + stripeCardFeeEstimate.fixedCents;
      expect(c.chargeCents - card).toBeGreaterThanOrEqual(amount);
      expect(c.chargeCents - 1 - Math.round(((c.chargeCents - 1) * 290) / 10_000) - 30).toBeLessThan(amount);
      // Cheaper than the same fee with the 3% added.
      expect(c.chargeCents).toBeLessThan(onlineCharge({ amountCents: amount }, defaultPlatformFee).chargeCents);
    }
  });

  it("a zero fee never makes a payable amount too small", () => {
    expect(onlinePaymentProblem(50, "USD", noPlatformFee)).toBeNull();
    expect(onlinePaymentProblem(49, "USD", noPlatformFee)).not.toBeNull();
  });
});
