import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/Rankings", () => ({ Rankings: () => <div /> }));
vi.mock("@/lib/rankingsPage", () => ({ loadRankings: async () => null }));

import RankingsPage from "@/app/rankings/page";

describe("Rankings", () => {
  for (const kind of ["teams", "players"]) {
    it(`goes back to Discover from ${kind}, signed in or not`, async () => {
      render(await RankingsPage({ searchParams: Promise.resolve({ kind }) }));
      expect(screen.getByRole("link", { name: /Discover/ })).toHaveAttribute("href", "/explore");
    });
  }
});
