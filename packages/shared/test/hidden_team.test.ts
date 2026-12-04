import { describe, expect, it } from "vitest";
import { isHiddenTeam, type PublicHostedCard, type TournamentDoc } from "../src/index.js";

describe("isHiddenTeam", () => {
  it("is true only for official and hidden together, both exactly true", () => {
    expect(isHiddenTeam({ official: true, hidden: true })).toBe(true);
    expect(isHiddenTeam({ official: true })).toBe(false);
    expect(isHiddenTeam({ hidden: true })).toBe(false);
    expect(isHiddenTeam({ official: true, hidden: false })).toBe(false);
    expect(isHiddenTeam({ official: "true", hidden: true })).toBe(false);
    expect(isHiddenTeam({ official: true, hidden: 1 })).toBe(false);
    expect(isHiddenTeam({})).toBe(false);
  });

  it("is false for no team", () => {
    expect(isHiddenTeam(null)).toBe(false);
    expect(isHiddenTeam(undefined)).toBe(false);
  });
});

describe("hostHidden on the event contracts", () => {
  it("is an optional boolean on the tournament document and the public card", () => {
    const base = { hostId: "h", hostName: "Hylite", hostKind: "organization" as const, hostOfficial: true };
    const doc: Pick<TournamentDoc, "hostId" | "hostName" | "hostKind" | "hostOfficial" | "hostHidden"> = { ...base, hostHidden: true };
    const plain: Pick<TournamentDoc, "hostId" | "hostName" | "hostKind" | "hostOfficial" | "hostHidden"> = base;
    const card: Pick<PublicHostedCard, "hostName" | "hostOfficial" | "hostHidden"> = { hostName: "Hylite", hostOfficial: true, hostHidden: true };
    expect(doc.hostHidden).toBe(true);
    expect(plain.hostHidden).toBeUndefined();
    expect(card.hostHidden).toBe(true);
  });
});
