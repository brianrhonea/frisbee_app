"use client";
// "Suggest me to players nearby" (users/{uid}.suggestNearby, off unless turned on), saved through the API.
import type { User } from "firebase/auth";
import { useEffect, useRef, useState } from "react";
import { callApi, problem } from "@/lib/client";
import { useLiveDoc } from "@/lib/live";
import { useAuth } from "../AuthProvider";
import { pinIcon } from "../near/icons";
import { Button } from "../ui/Button";
import { ErrorNote } from "@/components/StatusViews";
import { useMyProfile } from "./useMyProfile";

/** What being on means for this profile: where it shows, or why it won't. */
export function suggestLine(profile: { private?: boolean; hometown?: string }): string {
  if (profile.private === true) return "Your profile is private, so you won't be suggested.";
  const location = profile.hometown?.trim();
  return location ? `Shown in ${location}` : "Add a Location to your profile to be suggested.";
}

const title = "Suggest me to players nearby";
const explanation =
  "Other players near your city can find and follow you in Discover. They see your name, photo and city, never your exact location or how far away you are.";

const save = (user: User, on: boolean) => callApi(user, "/v1/me/suggest-nearby", { method: "PUT", body: { on } });
const saveFailed = (e: unknown) => problem(e, "Couldn't save. Try again.");

const About = () => (
  <span>
    <b>{title}</b>
    <small className="muted">{explanation}</small>
  </span>
);

/**
 * The switch itself; [saved] is the stored value, shown ahead of the save and back again if it fails.
 * [loading] holds it off and disabled while the account is read again; [takeFocus] puts the cursor on it when
 * the button that brought it here is gone.
 */
export function SuggestNearbyCard({ user, saved, line, loading = false, takeFocus = false }: { user: User; saved: boolean; line: string | null; loading?: boolean; takeFocus?: boolean }) {
  const [asked, setAsked] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (takeFocus && !loading && document.activeElement === document.body) input.current?.focus();
  }, [takeFocus, loading]);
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
      await save(user, next);
    } catch (e) {
      setAsked(null);
      setError(saveFailed(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card">
      <label className="switch-row">
        <About />
        <input ref={input} type="checkbox" role="switch" checked={on} disabled={busy || loading} onChange={(e) => void set(e.target.checked)} />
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

/** The account couldn't be read, so the switch's state is unknown: turning it off must still be possible. */
export function SuggestNearbyUnread({ user, retried = false, onOff, onRetry }: { user: User; retried?: boolean; onOff: () => void; onRetry: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // A Retry that failed again: back to the button that was pressed.
  const retry = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (retried && document.activeElement === document.body) retry.current?.focus();
  }, [retried]);
  async function turnOff() {
    setBusy(true);
    setError("");
    try {
      await save(user, false);
      onOff();
    } catch (e) {
      setError(saveFailed(e));
      setBusy(false);
    }
  }
  return (
    <div className="card stack">
      <div className="switch-row">
        <About />
      </div>
      <ErrorNote>Couldn&apos;t check whether you&apos;re being suggested.</ErrorNote>
      <div className="form-actions">
        <Button loading={busy} onClick={() => void turnOff()}>
          Turn off
        </Button>
        <Button ref={retry} onClick={onRetry}>
          Retry
        </Button>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}

/** One read of the account; [retried] keeps the card in place while it is read again. */
function SuggestNearbyAccount({ user, retried, onRetry }: { user: User; retried: boolean; onRetry: () => void }) {
  const doc = useLiveDoc<{ suggestNearby?: unknown }>(`users/${user.uid}`);
  const { profile } = useMyProfile();
  // Turned off without having been read: known to be off from then on.
  const [turnedOff, setTurnedOff] = useState(false);
  const line = profile ? suggestLine(profile) : null;
  if (doc.data !== undefined) return <SuggestNearbyCard user={user} saved={doc.data?.suggestNearby === true} line={line} takeFocus={retried} />;
  if (turnedOff) return <SuggestNearbyCard user={user} saved={false} line={line} takeFocus />;
  if (doc.error) return <SuggestNearbyUnread user={user} retried={retried} onOff={() => setTurnedOff(true)} onRetry={onRetry} />;
  return retried ? <SuggestNearbyCard user={user} saved={false} line={null} loading takeFocus /> : null;
}

export function SuggestNearbySetting() {
  const { user } = useAuth();
  // A failed listener is over: reading again is a fresh mount.
  const [attempt, setAttempt] = useState(0);
  if (!user) return null;
  return <SuggestNearbyAccount key={`${user.uid}:${attempt}`} user={user} retried={attempt > 0} onRetry={() => setAttempt((n) => n + 1)} />;
}
