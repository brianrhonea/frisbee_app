"use client";
import type { User } from "firebase/auth";
import { useState } from "react";
import { useMyProfile } from "../settings/useMyProfile";
import { NearYou } from "./NearYou";

/**
 * Discover's "Near you" for the signed-in member. Nothing starts (no location question) until it is first
 * shown, and it is kept, hidden, while a chip or search text is in the way.
 */
export function NearYouMember({ user, active }: { user: User; active: boolean }) {
  const [shown, setShown] = useState(active);
  if (active && !shown) setShown(true);
  return shown ? <Started user={user} active={active} /> : null;
}

function Started({ user, active }: { user: User; active: boolean }) {
  const { profile, error } = useMyProfile();
  const location = profile ? (profile.hometown ?? "") : error ? "" : undefined;
  return <NearYou user={user} location={location} active={active} />;
}
