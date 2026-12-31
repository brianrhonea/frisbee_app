"use client";
import { type IdentityResult, profileLimits, throwingHands } from "@stall10/shared";
import Link from "next/link";
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { callApi, problem } from "@/lib/client";
import { useUnsavedGuard } from "@/lib/useUnsavedGuard";
import { photoProblem, uploadPhoto } from "@/lib/upload";
import { coverImage } from "@/lib/covers";
import { initials } from "@/lib/text";
import { useAuth } from "./AuthProvider";
import { NavIcon } from "./NavIcons";
import { Avatar } from "./Avatar";
import { searchTagsFor, useMyProfile } from "./settings/useMyProfile";
import { Button } from "./ui/Button";
import { useConfirm } from "./ui/ConfirmDialog";
import { CoverDesignPicker } from "./ui/CoverDesignPicker";
import { CoverImg } from "./ui/CoverImg";
import { useCoverPicker } from "./ui/CoverPicker";
import { TextField } from "./ui/Fields";
import { nextInGroup } from "./ui/roving";

const thisYear = new Date().getFullYear();
const handLabels: Record<(typeof throwingHands)[number], string> = { right: "Right", left: "Left", both: "Both" };

interface Form {
  name: string;
  bio: string;
  hometown: string;
  pronouns: string;
  school: string;
  throwingHand: "" | (typeof throwingHands)[number];
  playingSince: string;
}
type Field = keyof Form;
/** A picture waiting for Save: a new file (with a preview address) or its removal. */
type Staged = { file: File; preview: string } | { remove: true } | null;

/** Field errors the form can show before anything is sent (the API's rules, as Settings applies them). */
export function validateProfile(form: Form): Partial<Record<Field, string>> {
  const errors: Partial<Record<Field, string>> = {};
  if (!form.name.trim()) errors.name = "Enter your name.";
  const since = form.playingSince.trim() ? Number(form.playingSince) : null;
  if (since !== null && (!Number.isInteger(since) || since < 1960 || since > thisYear)) errors.playingSince = `Playing since is a year from 1960 to ${thisYear}.`;
  return errors;
}

/**
 * Your own profile header in edit mode: the cover, the picture, the name and the other fields change in
 * place (no dialog, no settings page). Every field Settings → Profile offers is here: name, bio and
 * location (hometown) in the header; pronouns, school, throwing hand and playing since under "More
 * details". The username is shown, not editable (it is claimed once, as in Settings and the app).
 * Pictures wait for Save; Save writes through the same API calls Settings uses
 * (`PUT /v1/me/identity` for name and pictures, `PUT /v1/me/profile/details` for the rest) and, on an
 * error, stays in edit mode with the error beside the field. Cancel and leaving the page ask first when
 * something changed.
 */
export function ProfileEditor({
  username,
  onClose,
  onCoverSaved,
}: {
  username?: string;
  onClose: () => void;
  /** The cover as saved (the profile page keeps showing it once this closes). */
  onCoverSaved?: (cover: { headerUrl?: string; coverPreset?: string }) => void;
}) {
  const { user } = useAuth();
  const { profile, error: loadError } = useMyProfile();
  const askConfirm = useConfirm();
  const [form, setForm] = useState<Form | null>(null);
  const [base, setBase] = useState<Form | null>(null);
  const [photo, setPhoto] = useState<Staged>(null);
  const [cover, setCover] = useState<Staged>(null);
  // A ready-made design waiting for Save (never together with a staged photo: the API refuses both).
  const [design, setDesign] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  // The saved pictures, shown until Save replaces them.
  const [saved, setSaved] = useState<{ photoUrl?: string | null; headerUrl?: string | null; coverPreset?: string | null }>({});

  // Fill the form once, then leave the member's edits alone.
  useEffect(() => {
    if (!profile || form) return;
    const f: Form = {
      name: profile.name ?? user?.displayName ?? "",
      bio: profile.bio ?? "",
      hometown: profile.hometown ?? "",
      pronouns: profile.pronouns ?? "",
      school: profile.school ?? "",
      throwingHand: profile.throwingHand ?? "",
      playingSince: profile.playingSince ? String(profile.playingSince) : "",
    };
    setForm(f);
    setBase(f);
  }, [profile, form, user]);

  // Free the previews.
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const stage = (file: File): Staged => {
    const preview = URL.createObjectURL(file);
    previews.current.push(preview);
    return { file, preview };
  };

  // A new photo replaces any chosen design (the API clears it too).
  const coverPicker = useCoverPicker({
    onCropped: (f) => {
      setDesign(null);
      setCover(stage(f));
    },
    onProblem: setFormError,
  });

  const dirty = !!form && !!base && (JSON.stringify(form) !== JSON.stringify(base) || photo !== null || cover !== null || design !== null);
  useUnsavedGuard(dirty);

  if (!user) return null;
  const me = user;
  const photoUrl = photo ? ("remove" in photo ? null : photo.preview) : (saved.photoUrl !== undefined ? saved.photoUrl : (profile?.photoUrl ?? null));
  const savedHeader = saved.headerUrl !== undefined ? saved.headerUrl : (profile?.headerUrl ?? null);
  const savedDesign = saved.coverPreset !== undefined ? saved.coverPreset : (profile?.coverPreset ?? null);
  // What the cover shows now: a staged photo (its preview), else a staged design or removal, else what is saved.
  const photoPreview = cover && !("remove" in cover) ? cover.preview : null;
  const removed = !!cover && "remove" in cover;
  const headerUrl = photoPreview ?? (removed || design ? null : savedHeader);
  const shownDesign = photoPreview ? null : design ?? (removed ? null : savedDesign);
  const hasCover = !!photoPreview || !!headerUrl || !!shownDesign;
  const hadCover = !!savedHeader || !!savedDesign;
  const name = form?.name.trim() || profile?.name || "Player";

  function set<K extends Field>(k: K, v: Form[K]) {
    setForm((f) => (f ? { ...f, [k]: v } : f));
    setErrors((e) => ({ ...e, [k]: undefined }));
    setFormError(null);
  }

  function pickPhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const bad = photoProblem(file, "avatar");
    if (bad) return setFormError(bad);
    setFormError(null);
    setPhoto(stage(file));
  }

  async function cancel() {
    if (dirty && !(await askConfirm({ title: "Discard changes?", message: "Your edits to this profile won't be saved.", confirmLabel: "Discard", cancelLabel: "Keep editing", destructive: true }))) return;
    onClose();
  }

  async function save() {
    if (!form || !base || !profile) return;
    const found = validateProfile(form);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      document.getElementById(`pe-${Object.keys(found)[0]}`)?.focus();
      return;
    }
    setBusy(true);
    let current = base;
    try {
      // 1. Name and pictures.
      const renamed = form.name.trim() !== base.name.trim();
      if (renamed || photo || cover || design) {
        const body: { name?: string; photoUploadId?: string | null; headerUploadId?: string | null; coverPreset?: string | null } = {};
        if (renamed) body.name = form.name.trim();
        try {
          if (photo) body.photoUploadId = "remove" in photo ? null : (await uploadPhoto(me, photo.file, { purpose: "avatar" })).id;
          if (cover) body.headerUploadId = "remove" in cover ? null : (await uploadPhoto(me, cover.file, { purpose: "avatar" })).id;
          // Remove clears the design too (the page falls back to its default design); a design replaces the photo.
          if (cover && "remove" in cover) body.coverPreset = null;
          else if (design) body.coverPreset = design;
          const r = await callApi<IdentityResult>(me, "/v1/me/identity", { method: "PUT", body });
          // The header and menus read the Auth record's name and photo.
          await me.reload().catch(() => undefined);
          current = { ...current, name: r.name };
          setBase(current);
          setForm((f) => (f ? { ...f, name: r.name } : f));
          setSaved({ photoUrl: r.photoUrl, headerUrl: r.headerUrl, coverPreset: r.coverPreset ?? null });
          onCoverSaved?.({ headerUrl: r.headerUrl ?? undefined, coverPreset: r.coverPreset ?? undefined });
          setPhoto(null);
          setCover(null);
          setDesign(null);
        } catch (err) {
          const text = problem(err, "Couldn't save. Try again.");
          if (renamed && !photo && !cover && !design) setErrors({ name: text });
          else setFormError(text);
          return;
        }
      }
      // 2. The details.
      const detailKeys: Field[] = ["bio", "pronouns", "hometown", "school", "throwingHand", "playingSince"];
      if (detailKeys.some((k) => form[k] !== current[k])) {
        const since = form.playingSince.trim() ? Number(form.playingSince) : null;
        const next = { ...profile, ...form, throwingHand: form.throwingHand || null, playingSince: since };
        try {
          await callApi(me, "/v1/me/profile/details", {
            method: "PUT",
            body: {
              bio: form.bio,
              pronouns: form.pronouns,
              hometown: form.hometown,
              school: form.school,
              throwingHand: form.throwingHand || null,
              playingSince: since,
              visibility: { stats: true, teams: true, games: true, ...profile.visibility },
              tags: searchTagsFor(next),
            },
          });
          setBase({ ...current, bio: form.bio, pronouns: form.pronouns, hometown: form.hometown, school: form.school, throwingHand: form.throwingHand, playingSince: form.playingSince });
        } catch (err) {
          setFormError(problem(err, "Couldn't save. Try again."));
          return;
        }
      }
      onClose();
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <p className="form-error" role="alert">
        {loadError}
      </p>
    );
  }
  const image = photoPreview ? null : coverImage({ headerUrl, coverPreset: shownDesign, docId: user.uid });
  const handChoices = ["", ...throwingHands] as const;

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      aria-label="Edit profile"
      className="pe"
    >
      <div className="pe-bar">
        <div className="pe-bar-text">
          <h1>Edit profile</h1>
          <p>Changes show on your profile after you save.</p>
        </div>
        <Button disabled={busy} onClick={() => void cancel()}>
          Cancel
        </Button>
        <Button variant="primary" loading={busy} disabled={!form} onClick={() => void save()}>
          {busy ? "Saving…" : "Save changes"}
        </Button>
      </div>
      <div className="pe-body">
        {formError && (
          <p className="form-error profile-edit-error" role="alert">
            {formError}
          </p>
        )}
        <section className="pe-card pe-photos" aria-labelledby="pe-photos-h">
          <h2 id="pe-photos-h" className="sr-only">
            Photos
          </h2>
          <div
            className={`pe-cover ui-cover-photo${!photoPreview && !image && !headerUrl ? " ui-cover-default" : ""}`}
            data-initials={!photoPreview && !image && !headerUrl ? initials(name, 2) : undefined}
            data-cover={image ? (image.kind === "photo" ? "photo" : `design:${image.id}`) : undefined}
            style={image?.fallback ? { background: image.fallback } : undefined}
          >
            {photoPreview ? (
              // eslint-disable-next-line @next/next/no-img-element -- the staged file's preview
              <img src={photoPreview} alt="" />
            ) : image ? (
              <CoverImg src={image.url} eager />
            ) : null}
            <div className="ui-cover-action">
              <button type="button" onClick={coverPicker.open} disabled={busy}>
                <NavIcon name="camera" size={18} />
                <span>Change cover</span>
              </button>
              <button type="button" onClick={() => setPicking(true)} disabled={busy}>
                <span>Choose a design</span>
              </button>
              {hasCover && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    // Back to the default design: nothing staged if nothing is saved, else the removal waits for Save.
                    setDesign(null);
                    setCover(hadCover ? { remove: true } : null);
                  }}
                >
                  Remove cover
                </button>
              )}
            </div>
          </div>
          <div className="pe-photo-row">
            <div className="pe-photo">
              <Avatar name={name} url={photoUrl ?? undefined} size={132} />
            </div>
            <div className="pe-photo-actions">
              <Button disabled={busy} onClick={() => photoInput.current?.click()}>
                Change photo
              </Button>
              {photoUrl && (
                <Button variant="ghost" className="pe-danger" disabled={busy} onClick={() => setPhoto({ remove: true })}>
                  Remove photo
                </Button>
              )}
            </div>
          </div>
        </section>

        {form ? (
          <>
            <section className="pe-card" aria-labelledby="pe-about-h">
              <h2 id="pe-about-h">About you</h2>
              <TextField id="pe-name" label="Name" value={form.name} maxLength={profileLimits.name} autoComplete="name" error={errors.name} onChange={(e) => set("name", e.target.value)} />
              <div className="ui-field">
                <span id="pe-username-l" className="pe-label">
                  Username
                </span>
                <div className="pe-readonly" role="group" aria-labelledby="pe-username-l">
                  <span>{username ? `@${username}` : "Not chosen yet"}</span>
                  <span className="pe-readonly-note">{username ? "Can\u2019t be changed" : "Pick a username from Home."}</span>
                </div>
              </div>
              <div className="ui-field">
                <div className="pe-label-row">
                  <label htmlFor="pe-bio">Bio</label>
                  <span id="pe-bio-count" className="pe-count">
                    {form.bio.length} / {profileLimits.bio}
                  </span>
                </div>
                <textarea id="pe-bio" rows={3} value={form.bio} maxLength={profileLimits.bio} aria-describedby="pe-bio-count" onChange={(e) => set("bio", e.target.value)} />
              </div>
              <TextField id="pe-hometown" label="Location" value={form.hometown} maxLength={profileLimits.hometown} onChange={(e) => set("hometown", e.target.value)} />
            </section>

            <section className="pe-card" aria-labelledby="pe-more">
              <div>
                <h2 id="pe-more">Player details</h2>
                <p className="pe-sub">Optional. Shown on your profile.</p>
              </div>
              <div className="pe-grid">
                <TextField id="pe-pronouns" label="Pronouns" placeholder="e.g. he/him" value={form.pronouns} maxLength={profileLimits.pronouns} onChange={(e) => set("pronouns", e.target.value)} />
                <TextField
                  id="pe-playingSince"
                  label="Playing since"
                  type="number"
                  inputMode="numeric"
                  min={1960}
                  max={thisYear}
                  placeholder="e.g. 2019"
                  value={form.playingSince}
                  error={errors.playingSince}
                  onChange={(e) => set("playingSince", e.target.value)}
                />
                <TextField id="pe-school" label="School" placeholder="School or university" value={form.school} maxLength={profileLimits.school} onChange={(e) => set("school", e.target.value)} />
              </div>
              <div className="ui-field">
                <span id="pe-hand-l" className="pe-label">
                  Throwing hand
                </span>
                <div
                  className="pe-radios"
                  role="radiogroup"
                  aria-labelledby="pe-hand-l"
                  onKeyDown={(e) => {
                    const next = nextInGroup(e, '[role="radio"]', true);
                    if (!next) return;
                    e.preventDefault();
                    next.focus();
                    next.click();
                  }}
                >
                  {handChoices.map((h) => (
                    <button
                      key={h || "none"}
                      type="button"
                      role="radio"
                      aria-checked={form.throwingHand === h}
                      tabIndex={form.throwingHand === h ? 0 : -1}
                      className={`pe-radio${form.throwingHand === h ? " on" : ""}`}
                      onClick={() => set("throwingHand", h)}
                    >
                      {h ? handLabels[h] : "Not set"}
                    </button>
                  ))}
                </div>
              </div>
            </section>
            <p className="pe-note">
              Your name, photo and cover show even when your profile is private. Choose who sees your stats, teams and games in <Link href="/settings/privacy">Settings › Privacy</Link>.
            </p>
          </>
        ) : (
          <p className="muted" role="status">
            Loading…
          </p>
        )}
      </div>
      <input ref={photoInput} type="file" accept="image/*,.heic,.heif" hidden data-testid="photo-file" onChange={pickPhoto} />
      {coverPicker.element}
      {picking && (
        <CoverDesignPicker
          current={shownDesign}
          onClose={() => setPicking(false)}
          onPick={(id) => {
            setPicking(false);
            setCover(null);
            setDesign(id);
          }}
        />
      )}
    </form>
  );
}
