"use client";
// "Suggest me to players nearby" (users/{uid}.suggestNearby, off unless turned on), saved through the API.
import type { User } from "firebase/auth";
import { useEffect, useState } from "react";
import { callApi, problem } from "@/lib/client";
import { useLiveDoc } from "@/lib/live";
import { useAuth } from "../AuthProvider";
import { pinIcon } from "../near/icons";
import { ErrorNote } from "@/components/StatusViews";
import { useMyProfile } from "./useMyProfile";

/** What being on means for this profile: where it shows, or why it won't. */
export function suggestLine(profile: { private?: boolean; hometown?: string }): string {
  if (profile.private === true) return "Your profile is private, so you won't be suggested.";
  const location = profile.hometown?.trim();
  return location ? `Shown in ${location}` : "Add a Location to your profile to be suggested.";
}

/** The switch itself; [saved] is the stored value, shown ahead of the save and back again if it fails. */
export function SuggestNearbyCard({ user, saved, line }: { user: User; saved: boolean; line: string | null }) {
  const [asked, setAsked] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Saved: follow the stored value again.
  useEffect(() => {
    if (!busy && asked === saved) setAsked(null);
  }, [busy, asked, saved]);
  const on = asked ?? saved;
  async function set(next: boolean) {
    setAsked(next);
    setBusy(true);
    setError("");
    try {
      await callApi(user, "/v1/me/suggest-nearby", { method: "PUT", body: { on: next } });
    } catch (e) {
      setAsked(null);
      setError(problem(e, "Couldn't save. Try again."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card">
      <label className="switch-row">
        <span>
          <b>Suggest me to players nearby</b>
          <small className="muted">
            Other players near your city can find and follow you in Discover. They see your name, photo and city, never your exact location or how far away you are.
          </small>
        </span>
        <input type="checkbox" role="switch" checked={on} disabled={busy} onChange={(e) => void set(e.target.checked)} />
      </label>
      {on && line && (
        <p className="suggest-line small">
          {pinIcon()}
          <span>{line}</span>
        </p>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}

export function SuggestNearbySetting() {
  const { user } = useAuth();
  const doc = useLiveDoc<{ suggestNearby?: unknown }>(user ? `users/${user.uid}` : null);
  const { profile } = useMyProfile();
  if (!user || doc.data === undefined) return null;
  return <SuggestNearbyCard user={user} saved={doc.data?.suggestNearby === true} line={profile ? suggestLine(profile) : null} />;
}
