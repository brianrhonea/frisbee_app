"use client";
// The preview page's stand-in member (app/dev/near-you): no account, its token means nothing to any server.
import type { User } from "firebase/auth";
import { useEffect, useState } from "react";
import { SuggestNearbyCard, SuggestNearbyUnread, suggestLine } from "../settings/SuggestNearbySetting";
import { NearYou } from "./NearYou";

const standIn = { uid: "preview", getIdToken: async () => "preview-token" } as unknown as User;

/** [unread]: the switch's card as it is when the account can't be read. */
export function NearYouPreview({ location, unread = false }: { location: string; unread?: boolean }) {
  // Browser only: what is shown depends on this browser's storage and permissions.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return null;
  return (
    <div className="stack">
      <NearYou user={standIn} location={location} />
      {unread ? (
        <SuggestNearbyUnread user={standIn} onOff={() => {}} onRetry={() => {}} />
      ) : (
        <SuggestNearbyCard user={standIn} saved={false} line={suggestLine({ hometown: location })} />
      )}
    </div>
  );
}
