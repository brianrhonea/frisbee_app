"use client";
// The preview page's stand-in member (app/dev/near-you): no account, its token means nothing to any server.
import type { User } from "firebase/auth";
import { useEffect, useState } from "react";
import { SuggestNearbyCard, suggestLine } from "../settings/SuggestNearbySetting";
import { NearYou } from "./NearYou";

const standIn = { uid: "preview", getIdToken: async () => "preview-token" } as unknown as User;

export function NearYouPreview({ location }: { location: string }) {
  // Browser only: what is shown depends on this browser's storage and permissions.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return null;
  return (
    <div className="stack">
      <NearYou user={standIn} location={location} />
      <SuggestNearbyCard user={standIn} saved={false} line={suggestLine({ hometown: location })} />
    </div>
  );
}
