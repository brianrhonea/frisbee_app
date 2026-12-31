"use client";
import { profileLimits, throwingHands } from "@stall10/shared";
import { type FormEvent, useEffect, useState } from "react";
import { callApi, problem } from "@/lib/client";
import { useAuth } from "../AuthProvider";
import { IdentitySettings } from "./IdentitySettings";
import { searchTagsFor, useMyProfile } from "./useMyProfile";
import { ErrorNote } from "@/components/StatusViews";

const thisYear = new Date().getFullYear();
const handLabels: Record<(typeof throwingHands)[number], string> = { right: "Right", left: "Left", both: "Both" };

/** What the player writes about themselves (`PUT /v1/me/profile/details`). */
export function ProfileSettings() {
  const { user } = useAuth();
  const { profile, error: loadError } = useMyProfile();
  const [form, setForm] = useState({
    bio: "",
    pronouns: "",
    hometown: "",
    school: "",
    throwingHand: "" as "" | (typeof throwingHands)[number],
    playingSince: "",
  });
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // Fill the form once, then leave the member's edits alone.
  useEffect(() => {
    if (!profile || loaded) return;
    setForm({
      bio: profile.bio ?? "",
      pronouns: profile.pronouns ?? "",
      hometown: profile.hometown ?? "",
      school: profile.school ?? "",
      throwingHand: profile.throwingHand ?? "",
      playingSince: profile.playingSince ? String(profile.playingSince) : "",
    });
    setLoaded(true);
  }, [profile, loaded]);

  if (!user) return null;
  if (loadError) return <ErrorNote>{loadError}</ErrorNote>;
  if (!profile) return <p className="muted">Loading…</p>;
  const me = user;

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setMessage(null);
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    const since = form.playingSince ? Number(form.playingSince) : null;
    if (since !== null && (!Number.isInteger(since) || since < 1960 || since > thisYear)) {
      return setMessage({ ok: false, text: `Playing since is a year from 1960 to ${thisYear}.` });
    }
    setBusy(true);
    try {
      const next = { ...profile, ...form, throwingHand: form.throwingHand || null, playingSince: since };
      await callApi(me, "/v1/me/profile/details", {
        method: "PUT",
        body: {
          bio: form.bio,
          pronouns: form.pronouns,
          hometown: form.hometown,
          school: form.school,
          throwingHand: form.throwingHand || null,
          playingSince: since,
          visibility: { stats: true, teams: true, games: true, ...profile?.visibility },
          tags: searchTagsFor(next),
        },
      });
      setMessage({ ok: true, text: "Saved." });
    } catch (err) {
      setMessage({ ok: false, text: problem(err, "Couldn't save. Try again.") });
    } finally {
      setBusy(false);
    }
  }

  const name = profile.name || me.displayName || "";
  return (
    <div className="settings-stack">
    <IdentitySettings
      me={me}
      name={name}
      username={profile.username}
      photoUrl={profile.photoUrl ?? me.photoURL ?? null}
      headerUrl={profile.headerUrl ?? null}
      coverPreset={profile.coverPreset ?? null}
    />
    <form className="card settings-form" onSubmit={(e) => void save(e)}>
      <h2 className="card-title">About you</h2>

      <label>
        Bio
        <textarea value={form.bio} maxLength={profileLimits.bio} rows={3} onChange={set("bio")} />
        <small className="muted">
          {form.bio.length}/{profileLimits.bio}
        </small>
      </label>
      <div className="form-grid">
        <label>
          Pronouns
          <input value={form.pronouns} maxLength={profileLimits.pronouns} onChange={set("pronouns")} />
        </label>
        <label>
          Playing since
          <input
            type="number"
            inputMode="numeric"
            min={1960}
            max={thisYear}
            placeholder="e.g. 2019"
            value={form.playingSince}
            onChange={set("playingSince")}
          />
        </label>
        <label>
          Hometown
          <input value={form.hometown} maxLength={profileLimits.hometown} onChange={set("hometown")} />
        </label>
        <label>
          School
          <input value={form.school} maxLength={profileLimits.school} onChange={set("school")} />
        </label>
      </div>
      <fieldset>
        <legend>Throwing hand</legend>
        <div className="segmented">
          {(["", ...throwingHands] as const).map((h) => (
            <button
              key={h || "none"}
              type="button"
              className={form.throwingHand === h ? "on" : ""}
              aria-pressed={form.throwingHand === h}
              onClick={() => set("throwingHand")({ target: { value: h } })}
            >
              {h ? handLabels[h] : "Not set"}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="form-actions">
        {message && <span className={message.ok ? "form-ok" : "form-error"}>{message.text}</span>}
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
    </div>
  );
}
