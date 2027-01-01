import { act, fireEvent, render, screen } from "@testing-library/react";
import type { User } from "firebase/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Opening Discover with an unfinished account never sends the person anywhere by itself: the section shows the
// server's refusal, and only "Finish setting up" opens the missing step. The real API client, a stubbed network.

vi.mock("@/lib/online", () => ({ useOnline: () => true, checkOnline: async () => true, offlineRetryText: "offline" }));
vi.mock("@/lib/swrCache", () => ({ isCurrentMember: () => true }));

import { NearYou } from "@/components/near/NearYou";
import { clearIncomplete, subscribeIncomplete } from "@/lib/accountGate";
import { savePrefs } from "@/lib/nearbyPrefs";

const me = { uid: "me", getIdToken: async () => "t" } as unknown as User;
const refusal = "Finish setting up your account first.";
const asked: string[] = [];
/** The missing steps the page was told to open (PersonalGate takes over on these). */
const told: string[][] = [];

beforeEach(() => {
  asked.length = 0;
  told.length = 0;
  localStorage.clear();
  clearIncomplete();
  savePrefs("me", { mode: "chosen", place: { id: "p-den", label: "Denver, CO" }, miles: 25, at: 0 });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("fetch", async (url: URL | string) => {
    const path = new URL(url).pathname;
    asked.push(path);
    if (path === "/v1/me/nearby") {
      return new Response(JSON.stringify({ error: { code: "account_incomplete", message: refusal, fields: { age: "Add your birth date." } } }), { status: 403 });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  });
});

describe("Near you with an unfinished account", () => {
  it("shows the refusal and opens nothing until Finish setting up is pressed", async () => {
    const stop = subscribeIncomplete((missing) => missing && told.push(missing));
    render(<NearYou user={me} location="" />);
    expect(await screen.findByText(refusal)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(told).toEqual([]);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Finish setting up" })));
    await screen.findByText(refusal);
    expect(told).toEqual([["age"]]);
    expect(asked.filter((p) => p === "/v1/me/nearby")).toHaveLength(2);
    stop();
  });
});
