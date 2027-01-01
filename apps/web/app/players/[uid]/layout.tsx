import type { Metadata } from "next";
import { type ReactNode, Suspense } from "react";
import { MembersOnly } from "@/components/MembersOnly";
import { LivePlayer } from "@/components/PlayerPage";

type Props = { children: ReactNode; params: Promise<{ uid: string }> };

// Members only: profiles are read in the browser with the member's token
// (`/v1/players/:uid`), so nothing about a player ships to visitors.
// The profile lives here so it stays mounted (and keeps its scroll) while
// /followers and /following open over it; their pages render nothing.
export const metadata: Metadata = { title: "A player on Hylite", robots: { index: false } };

export default async function PlayerLayout({ children, params }: Props) {
  const { uid } = await params;
  return (
    <>
      <MembersOnly what="Sign up free or log in to see players' profiles.">
        {/* The Team filter reads ?team=. */}
        <Suspense>
          <LivePlayer uid={uid} />
        </Suspense>
      </MembersOnly>
      {children}
    </>
  );
}
