"use client";
import { type IdentityResult, profileLimits } from "@stall10/shared";
import type { User } from "firebase/auth";
import Link from "next/link";
import { type ChangeEvent, type FormEvent, useRef, useState } from "react";
import { callApi, problem } from "@/lib/client";
import { photoProblem, uploadPhoto } from "@/lib/upload";
import { coverImage } from "@/lib/covers";
import { Avatar } from "../Avatar";
import { CoverDesignPicker } from "../ui/CoverDesignPicker";
import { useCoverPicker } from "../ui/CoverPicker";

interface Props {
  me: User;
  name: string;
  username?: string;
  photoUrl: string | null;
  headerUrl: string | null;
  /** The chosen ready-made cover design, if any. */
  coverPreset?: string | null;
}

/**
 * The name everyone sees, the profile picture and the header photo
 * (`PUT /v1/me/identity`; pictures upload as `avatar` first).
 */
export function IdentitySettings({ me, name: initialName, username, photoUrl, headerUrl, coverPreset = null }: Props) {
  const [name, setName] = useState(initialName);
  const [savedName, setSavedName] = useState(initialName);
  const [shown, setShown] = useState<{ photoUrl: string | null; headerUrl: string | null; coverPreset: string | null }>({ photoUrl, headerUrl, coverPreset });
  const [busy, setBusy] = useState<null | "name" | "photo" | "header">(null);
  const [picking, setPicking] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);

  async function save(what: "name" | "photo" | "header", body: object, done: string) {
    setBusy(what);
    setMessage(null);
    try {
      const r = await callApi<IdentityResult>(me, "/v1/me/identity", { method: "PUT", body });
      setShown({ photoUrl: r.photoUrl, headerUrl: r.headerUrl, coverPreset: r.coverPreset ?? null });
      setName(r.name);
      setSavedName(r.name);
      // The header and menus read the Auth record's name and photo.
      await me.reload().catch(() => undefined);
      setMessage({ ok: true, text: done });
    } catch (err) {
      setMessage({ ok: false, text: problem(err, "Couldn't save. Try again.") });
    } finally {
      setBusy(null);
    }
  }

  /**
   * A design pick or "Remove cover": the cover changes at once and goes back to what it was if the API
   * refuses. A design replaces the photo (and a photo, the design) on the server.
   */
  async function setDesign(next: string | null, done: string) {
    const before = shown;
    setShown({ ...shown, headerUrl: null, coverPreset: next });
    setBusy("header");
    setMessage(null);
    try {
      const r = await callApi<IdentityResult>(me, "/v1/me/identity", { method: "PUT", body: next ? { coverPreset: next } : { headerUploadId: null, coverPreset: null } });
      setShown({ photoUrl: r.photoUrl, headerUrl: r.headerUrl, coverPreset: r.coverPreset ?? null });
      setMessage({ ok: true, text: done });
    } catch (err) {
      setShown(before);
      setMessage({ ok: false, text: problem(err, "Couldn't save. Try again.") });
    } finally {
      setBusy(null);
    }
  }

  /** Uploads [file] (already checked) as the profile picture or the header, then saves it. */
  async function send(kind: "photo" | "header", file: File) {
    setBusy(kind);
    setMessage(null);
    try {
      const up = await uploadPhoto(me, file, { purpose: "avatar" });
      await save(kind, kind === "photo" ? { photoUploadId: up.id } : { headerUploadId: up.id }, kind === "photo" ? "Profile picture updated." : "Header photo updated.");
    } catch (err) {
      setMessage({ ok: false, text: problem(err, "Couldn't upload that picture. Try again.") });
      setBusy(null);
    }
  }

  // The header photo is chosen, cropped to 1500×500 and only then uploaded, as in the profile editor. Cancel uploads nothing.
  const headerPicker = useCoverPicker({
    onCropped: (f) => void send("header", f),
    onProblem: (text) => setMessage({ ok: false, text }),
  });

  function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const bad = photoProblem(file, "avatar");
    if (bad) return setMessage({ ok: false, text: bad });
    void send("photo", file);
  }

  function rename(e: FormEvent) {
    e.preventDefault();
    const next = name.trim();
    if (!next) return setMessage({ ok: false, text: "Enter your name." });
    void save("name", { name: next }, "Name saved.");
  }

  const cover = coverImage({ headerUrl: shown.headerUrl, coverPreset: shown.coverPreset, docId: me.uid });
  return (
    <section className="card identity-card" aria-labelledby="identity-title">
      <div
        className="identity-header"
        data-cover={cover.kind === "photo" ? "photo" : `design:${cover.id}`}
        style={{ ...(cover.fallback ? { backgroundColor: cover.fallback } : {}), backgroundImage: `url(${JSON.stringify(cover.url)})` }}
      >
        <div className="identity-header-actions">
          <button type="button" className="btn btn-small" disabled={busy !== null} onClick={headerPicker.open}>
            {busy === "header" ? "Saving…" : shown.headerUrl ? "Change header" : "Add a header photo"}
          </button>
          <button type="button" className="btn btn-small" disabled={busy !== null} onClick={() => setPicking(true)}>
            Choose a design
          </button>
          {(shown.headerUrl || shown.coverPreset) && (
            <button type="button" className="btn btn-small" disabled={busy !== null} onClick={() => void setDesign(null, "Cover removed.")}>
              Remove cover
            </button>
          )}
        </div>
      </div>
      <div className="identity-body">
        <div className="identity-photo">
          <Avatar name={name || "You"} url={shown.photoUrl ?? undefined} size={88} />
          <div className="identity-photo-actions">
            <button type="button" className="link-button small" disabled={busy !== null} onClick={() => photoInput.current?.click()}>
              {busy === "photo" ? "Uploading…" : shown.photoUrl ? "Change photo" : "Add a photo"}
            </button>
            {shown.photoUrl && (
              <button type="button" className="link-button small" disabled={busy !== null} onClick={() => void save("photo", { photoUploadId: null }, "Profile picture removed.")}>
                Remove
              </button>
            )}
          </div>
        </div>
        <form className="settings-form identity-name" onSubmit={rename}>
          <h2 id="identity-title" className="card-title">
            Name and pictures
          </h2>
          <label>
            Name
            <input value={name} maxLength={profileLimits.name} autoComplete="name" onChange={(e) => { setName(e.target.value); setMessage(null); }} />
          </label>
          <div className="home-actions">
            <button className="btn btn-primary btn-small" disabled={busy !== null || name.trim() === savedName}>
              {busy === "name" ? "Saving…" : "Save name"}
            </button>
            {username && <span className="muted small">@{username}</span>}
            <Link className="btn btn-small" href={`/players/${encodeURIComponent(me.uid)}`}>
              View profile
            </Link>
          </div>
          <p className="muted small">Your name, photo and header show on your profile even when it&apos;s private.</p>
          {message && <p className={message.ok ? "form-ok" : "form-error"} role="status">{message.text}</p>}
        </form>
      </div>
      {picking && (
        <CoverDesignPicker
          current={shown.headerUrl ? null : shown.coverPreset}
          onClose={() => setPicking(false)}
          onPick={(id) => {
            setPicking(false);
            void setDesign(id, "Cover design updated.");
          }}
        />
      )}
      <input ref={photoInput} type="file" accept="image/*,.heic,.heif" hidden onChange={pick} />
      {headerPicker.element}
    </section>
  );
}
