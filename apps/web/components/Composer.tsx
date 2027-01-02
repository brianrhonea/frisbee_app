"use client";
import {
  postPrompt,
  postBodyMax,
  postImagesMax,
  type PublicImage,
  type SavePostResult,
  type SaveTeamPostRequest,
  type TagTournament,
  type TagTournaments,
  teamPostImagesMax,
} from "@stall10/shared";
import { type ClipboardEvent, type DragEvent, type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { where } from "firebase/firestore";
import Link from "next/link";
import { callApi, problem } from "@/lib/client";
import { queuedNotice, submitOutbox } from "@/lib/outbox";
import { useLiveQuery } from "@/lib/live";
import { newId, photoProblem, uploadPhoto } from "@/lib/upload";
import { blankWorkout, boxInUse, commitBox, type WorkoutDraft, workoutOf } from "@/lib/workoutDraft";
import { useRecentExercises } from "./workout/useRecentExercises";
import { WorkoutFields } from "./workout/WorkoutFields";
import { useAuth } from "./AuthProvider";
import { Avatar } from "./Avatar";
import { ComposerPhotos } from "./ComposerPhotos";
import { NavIcon } from "./NavIcons";
import "./composer_tag.css";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/States";

/** Which prompt the next composer shows; goes round within a visit. */
let promptTurn = 0;

/**
 * A photo on the post: already saved, or chosen now (uploading, then
 * ready). [target] is who it was uploaded for ("" for the member's own
 * post, else the team's id): changing the audience uploads it again.
 */
type Photo =
  | { kind: "saved"; image: PublicImage }
  | { kind: "new"; key: string; file: File; target: string; preview: string; uploadId?: string; error?: string };

/** A team or group the member can post on from Home (manageTeam). */
export interface Audience {
  id: string;
  name: string;
  /** A group that approves who joins: its posts stay inside (no Public). */
  privateGroup: boolean;
}

/** The post being edited, when not writing a new one. */
interface EditingPost {
  id: string;
  body: string;
  links: string[];
  images: PublicImage[];
  /** A repost only has a note; workout and event posts keep their details. */
  kind?: string;
  /** Its "At a tournament" tag, if any. */
  tournament?: { key: string; name: string } | null;
}

/**
 * Writing a post, or editing one: words, up to 4 photos (choose, drop or
 * paste them; they upload while you type). There's no link tool: web
 * addresses in the words show as links. A new post
 * can be a workout, typed in (GPS recordings are made in the app).
 * Ctrl+Enter (⌘+Enter) posts.
 *
 * With [audiences] (Home), a "To" chip posts to Everyone (the member's own
 * post) or to one of those teams: a team post as the team page's composer
 * (and the app's Team post) writes it, with a title, a place and whether
 * outsiders see it, on the team's feed.
 */
export function Composer({
  editing,
  onSaved,
  onTeamPosted,
  onCancel,
  autoFocus = false,
  audiences = [],
  postedWorkout,
}: {
  editing?: EditingPost;
  /** A team post was saved, on [teamId]. */
  onTeamPosted?: (teamId: string) => void;
  /** Teams the member may post to from here; none, just their own posts. */
  audiences?: Audience[];
  /** With what was saved: the words and links as sent. */
  onSaved?: (result: SavePostResult, saved: { body: string; links: string[]; tournament?: { key: string; name: string } | null }) => void;
  onCancel?: () => void;
  autoFocus?: boolean;
  /** The workout of a post being edited, as the card shows it: read-only, and never sent. */
  postedWorkout?: ReactNode;
}) {
  const { user } = useAuth();
  const [postId, setPostId] = useState(() => editing?.id ?? newId());
  // The empty body's hint: the next prompt each time the composer opens.
  const [prompt] = useState(() => postPrompt(promptTurn++));
  const [body, setBody] = useState(editing?.body ?? "");
  // Links from before the link tool went (editing an older post): kept, and
  // can be removed. New ones go in the text, which shows them as links.
  const [links, setLinks] = useState<string[]>(editing?.links ?? []);
  const [photos, setPhotos] = useState<Photo[]>(
    () => editing?.images.map((image) => ({ kind: "saved" as const, image })) ?? [],
  );
  const [workout, setWorkout] = useState<WorkoutDraft | null>(null);
  const recentExercises = useRecentExercises(user?.uid, workout !== null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The team posted to (null: Everyone), and a team post's own fields.
  const [teamId, setTeamId] = useState<string | null>(null);
  const team = editing ? undefined : audiences.find((a) => a.id === teamId);
  const [title, setTitle] = useState("");
  const [place, setPlace] = useState("");
  const [isPublic, setPublic] = useState(false);
  const [posted, setPosted] = useState<Audience | null>(null);
  const [queued, setQueued] = useState<string | null>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const repost = editing?.kind === "repost";
  // "At a tournament": followed tournaments from a week before they start to
  // their last day (GET /v1/me/tag-tournaments, as in the app), asked again
  // when the follows change. An edited post keeps its own tag on offer.
  const [tag, setTag] = useState<{ key: string; name: string } | null>(editing?.tournament ?? null);
  const followed = useLiveQuery<{ key?: string; name?: string; type?: string }>(
    user && !repost ? `users/${user.uid}/follows` : null,
    [where("type", "==", "tournament")],
    `${user?.uid ?? ""}-tournaments`,
  );
  const followKeys = (followed.data ?? []).map((f) => f.key ?? f.id).sort().join(",");
  const [taggable, setTaggable] = useState<TagTournament[]>([]);
  useEffect(() => {
    if (!user || repost) return;
    let live = true;
    callApi<TagTournaments>(user, "/v1/me/tag-tournaments")
      .then((r) => live && setTaggable(r.tournaments))
      .catch(() => live && setTaggable([]));
    return () => {
      live = false;
    };
  }, [user, repost, followKeys]);
  const tagOptions = taggable.map((t) => ({ key: t.key, name: t.name.slice(0, 100) }));
  if (tag && !tagOptions.some((o) => o.key === tag.key)) tagOptions.push(tag);

  // Grow the box with what's written.
  useEffect(() => {
    const el = text.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [body]);

  useEffect(() => {
    if (autoFocus) text.current?.focus();
  }, [autoFocus]);

  // Previews are object URLs; free them when they go (the ref sees the
  // photos at unmount, not the first render's).
  const photosRef = useRef(photos);
  photosRef.current = photos;
  useEffect(() => () => photosRef.current.forEach((p) => p.kind === "new" && URL.revokeObjectURL(p.preview)), []);

  if (!user) return null;
  const me = user;
  const imagesMax = team ? teamPostImagesMax : postImagesMax;

  /** Uploads [file] for a post to [target] ("" for Everyone); a result for an older target is dropped. */
  function upload(key: string, file: File, target: string) {
    const opts = target ? { purpose: "teamImage" as const, targetId: target, itemId: postId } : { itemId: postId };
    const settle = (patch: { uploadId?: string; error?: string }) =>
      setPhotos((ps) => ps.map((p) => (p.kind === "new" && p.key === key && p.target === target ? { ...p, ...patch } : p)));
    uploadPhoto(me, file, opts).then(
      (done) => settle({ uploadId: done.id }),
      (e) => settle({ error: problem(e) }),
    );
  }

  function addFiles(list: FileList | File[]) {
    setError(null);
    const room = imagesMax - photos.length;
    const chosen = Array.from(list).slice(0, Math.max(room, 0));
    if (list.length > room) setError(`Add at most ${imagesMax} photos.`);
    const target = team?.id ?? "";
    for (const file of chosen) {
      const bad = photoProblem(file, target ? "teamImage" : "post");
      if (bad) {
        setError(bad);
        continue;
      }
      const key = newId();
      setPhotos((ps) => [...ps, { kind: "new", key, file, target, preview: URL.createObjectURL(file) }]);
      upload(key, file, target);
    }
  }

  /** Changes who the post is for: a team post has no workout or tournament tag, and photos upload again for it. */
  function pickAudience(id: string | null) {
    if (id === teamId) return;
    setTeamId(id);
    setError(null);
    setPosted(null);
    const target = id ?? "";
    if (id) {
      setWorkout(null);
      setTag(null);
    }
    for (const p of photos) if (p.kind === "new") upload(p.key, p.file, target);
    setPhotos((ps) => ps.map((p) => (p.kind === "new" ? { ...p, target, uploadId: undefined, error: undefined } : p)));
  }

  function removePhoto(i: number) {
    setPhotos((ps) => {
      const p = ps[i];
      if (p?.kind === "new") URL.revokeObjectURL(p.preview);
      return ps.filter((_, j) => j !== i);
    });
  }

  const uploading = photos.some((p) => p.kind === "new" && !p.uploadId && !p.error);
  const failedPhoto = photos.some((p) => p.kind === "new" && p.error);
  const empty = !body.trim() && photos.length === 0;
  const tooLong = body.length > postBodyMax;
  // Workout, event and repost posts have more than their words.
  const mayBeEmpty = (!!editing?.kind && editing.kind !== "text") || workout !== null;
  const canPost = !busy && !uploading && !failedPhoto && !tooLong && (mayBeEmpty || !empty);

  function reset() {
    photos.forEach((p) => p.kind === "new" && URL.revokeObjectURL(p.preview));
    setBody("");
    setLinks([]);
    setPhotos([]);
    setWorkout(null);
    setTag(null);
    setTitle("");
    setPlace("");
    setPublic(false);
    setPostId(newId());
  }

  /** A team post, as TeamPostComposer saves it (POST /v1/teams/{id}/posts). */
  async function submitTeam(to: Audience, links: string[]) {
    setBusy(true);
    setError(null);
    setQueued(null);
    const req: SaveTeamPostRequest = {
      title: title.trim(),
      body,
      location: place.trim(),
      links,
      public: !to.privateGroup && isPublic,
      uploadIds: photos.flatMap((p) => (p.kind === "new" && p.uploadId ? [p.uploadId] : [])),
    };
    try {
      const done = await submitOutbox(me, {
        kind: "teamPost",
        id: postId,
        target: to.id,
        label: "Team post",
        path: `/v1/teams/${encodeURIComponent(to.id)}/posts`,
        body: { ...req },
        preview: req.title || body.trim(),
        files: req.uploadIds?.length ?? 0,
      });
      reset();
      if (done === "queued") setQueued(queuedNotice("Team post"));
      else setPosted(to);
      onTeamPosted?.(to.id);
    } catch (err) {
      setError(problem(err));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!canPost) return;
    // The team picked left the list (no longer managed, or left): never fall
    // back to Everyone, so a members-only post isn't made public.
    if (teamId && !team && !editing) {
      return setError("You can no longer post on that team. Choose who to post to.");
    }
    if (team) return submitTeam(team, links);
    // A name still in the add box goes on the list first; numbers without one stop the post.
    let draft = workout;
    if (draft && boxInUse(draft.box)) {
      const done = commitBox(draft);
      draft = done.draft;
      setWorkout(draft);
      if (!done.ok) return setError(null);
    }
    const w = draft ? workoutOf(draft) : undefined;
    if (typeof w === "string") return setError(w);
    setBusy(true);
    setError(null);
    setQueued(null);
    const payload = {
      body,
      links: repost ? [] : links,
      uploadIds: photos.flatMap((p) => (p.kind === "new" && p.uploadId ? [p.uploadId] : [])),
      ...(editing && { keepImages: photos.flatMap((p) => (p.kind === "saved" ? [p.image.path] : [])) }),
      // An edit sends the tag either way (null removes it); a new post only when tagged.
      ...(!repost && (editing || tag) && { tournament: tag }),
    };
    try {
      // Only new posts wait offline; an edit needs the post as it stands.
      let result: SavePostResult;
      if (editing) {
        result = await callApi<SavePostResult>(me, `/v1/posts/${encodeURIComponent(editing.id)}`, {
          method: "PATCH",
          body: payload,
        });
      } else {
        const done = await submitOutbox(me, {
          kind: "userPost",
          id: postId,
          target: "posts",
          label: "Post",
          path: "/v1/posts",
          body: { ...payload, ...(w && { workout: w }) },
          preview: body.trim(),
          files: payload.uploadIds.length,
        });
        if (done === "queued") setQueued(queuedNotice("Post"));
        result = { id: postId, images: [] };
      }
      if (!editing) {
        reset();
        setPosted(null);
      }
      onSaved?.(result, { body: body.trim(), links: payload.links, ...(!repost && { tournament: tag }) });
    } catch (e) {
      setError(problem(e));
    } finally {
      setBusy(false);
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (!repost && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  };
  const onPaste = (e: ClipboardEvent) => {
    const pasted = Array.from(e.clipboardData.files);
    if (!repost && pasted.length) {
      e.preventDefault();
      addFiles(pasted);
    }
  };

  const left = postBodyMax - body.length;
  return (
    <form
      className={`composer${editing ? "" : " composer-stacked"}${dragging ? " dragging" : ""}`}
      // The new-post composer (not a post being edited): what `n` and #compose focus.
      data-compose={editing ? undefined : "new"}
      onSubmit={(e) => void submit(e)}
      onDragOver={(e) => {
        if (repost) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      {!editing && (
        // Header: who's posting (the avatar opens their profile) and who to.
        <div className="composer-head">
          <Link href={`/players/${encodeURIComponent(me.uid)}`} className="composer-avatar" aria-label="Your profile">
            <Avatar name={me.displayName ?? "You"} url={me.photoURL ?? undefined} />
          </Link>
          <div className="composer-who">
            <b>{me.displayName || "You"}</b>
            <span className="composer-to">
              Posting to{" "}
              {audiences.length > 0 ? (
                <label className="audience-chip">
                  <span className="sr-only">Who sees this post</span>
                  <select value={teamId ?? ""} onChange={(e) => pickAudience(e.target.value || null)} disabled={busy}>
                    <option value="">Everyone</option>
                    {audiences.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <b>Everyone</b>
              )}
            </span>
          </div>
        </div>
      )}
      <div className="composer-main">
        {team && (
          <input
            className="composer-title"
            aria-label="Title"
            placeholder="Title (optional)"
            value={title}
            maxLength={100}
            onChange={(e) => setTitle(e.target.value)}
          />
        )}
        {editing && postedWorkout && (
          <>
            {postedWorkout}
            <p className="muted small">A workout can&apos;t be changed after it&apos;s posted.</p>
          </>
        )}
        <label className="sr-only" htmlFor={`composer-${postId}`}>
          {repost ? "Your note" : team ? `Post to ${team.name}` : "Write a post"}
        </label>
        <textarea
          id={`composer-${postId}`}
          ref={text}
          value={body}
          rows={editing ? 3 : 2}
          placeholder={repost ? "Add a note" : team ? `What's the news for ${team.name}?` : workout ? "How did it go? (optional)" : prompt}
          onChange={(e) => {
            setBody(e.target.value);
            if (posted) setPosted(null);
          }}
          onPaste={onPaste}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void submit();
            if (e.key === "Escape" && onCancel) onCancel();
          }}
        />

        {team && (
          <input
            className="composer-place"
            aria-label="Where"
            placeholder="Where (optional)"
            value={place}
            maxLength={200}
            onChange={(e) => setPlace(e.target.value)}
          />
        )}

        {workout && <WorkoutFields draft={workout} recent={recentExercises} onChange={setWorkout} onRemove={() => setWorkout(null)} />}

        <ComposerPhotos
          photos={photos.map((p) =>
            p.kind === "saved"
              ? { kind: "saved", key: p.image.path, path: p.image.path, url: p.image.url, alt: "" }
              : { kind: "new", key: p.key, preview: p.preview, uploading: !p.uploadId && !p.error, error: p.error },
          )}
          onRemove={removePhoto}
        />

        {links.length > 0 && (
          <ul className="composer-links">
            {links.map((l) => (
              <li key={l}>
                <span>{l.replace(/^https?:\/\//, "")}</span>
                <button type="button" aria-label={`Remove ${l}`} onClick={() => setLinks(links.filter((x) => x !== l))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        {!repost && !team && tagOptions.length > 0 && (
          <label className="composer-tag small">
            At a tournament
            <select
              value={tag?.key ?? ""}
              onChange={(e) => setTag(tagOptions.find((o) => o.key === e.target.value) ?? null)}
            >
              <option value="">None</option>
              {tagOptions.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {error && <ErrorState>{error}</ErrorState>}
        {queued && (
          <p className="muted small" role="status">
            {queued}
          </p>
        )}
        {posted && (
          <p className="form-ok" role="status">
            Posted to <Link href={`/teams/${encodeURIComponent(posted.id)}`}>{posted.name}</Link>.
          </p>
        )}

        <div className="composer-bar">
          {!repost && (
            <>
              <input
                ref={files}
                type="file"
                accept="image/*,.heic,.heif"
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files) addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                className="composer-tool"
                title="Add photos (or drop or paste them)"
                disabled={photos.length >= imagesMax}
                onClick={() => files.current?.click()}
              >
                <PhotoIcon />
                <span>Photo</span>
              </button>
              {!editing && !team && (
                <button
                  type="button"
                  className={`composer-tool${workout ? " on" : ""}`}
                  title={workout ? "Remove the workout" : "Add a workout"}
                  aria-pressed={workout !== null}
                  onClick={() => setWorkout(workout ? null : blankWorkout())}
                >
                  <WorkoutIcon />
                  <span>Workout</span>
                </button>
              )}
            </>
          )}
          {team && !team.privateGroup && (
            <label className="composer-public small" title="Public posts show on the team page to everyone">
              <input type="checkbox" checked={isPublic} onChange={(e) => setPublic(e.target.checked)} /> Public
            </label>
          )}
          <span className="composer-spacer" />
          {left < 300 && <span className={`composer-count${left < 0 ? " over" : ""}`}>{left}</span>}
          {onCancel && (
            <Button size="small" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button variant="primary" size="small" type="submit" disabled={!canPost} title="Ctrl+Enter" className="composer-send">
            {busy ? (editing ? "Saving…" : "Sending…") : editing ? "Save" : "Send"}
            {!busy && !editing && <NavIcon name="arrow" size={16} />}
          </Button>
        </div>
      </div>
    </form>
  );
}

function WorkoutIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
      <path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12" />
    </svg>
  );
}

function PhotoIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="m21 16-5-5-8 8" />
    </svg>
  );
}

