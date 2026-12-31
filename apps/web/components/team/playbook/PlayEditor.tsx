"use client";
import {
  type DrawingColor,
  type FieldPoint,
  fieldYards,
  pathIn,
  type PlayCategory,
  playCategories,
  playCategoryLabels,
  type PlayDoc,
  type PlayElement,
  type PlayElementKind,
  playLimits,
  positionsAfter,
  positionsAt,
} from "@stall10/shared";
import { useRouter } from "next/navigation";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { callApi } from "@/lib/client";
import { postWithId } from "@/lib/createOnce";
import { useClientId } from "@/lib/useClientId";
import { useAuth } from "../../AuthProvider";
import { Dialog } from "../../Dialog";
import { type FieldHit, PlayField } from "./PlayField";
import { arrowsFull, decimate, isBlank, maxHistory, nextLabel, penColors, playBody, type Snapshot, strokesFull, withStroke } from "./play_editor_state";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { ErrorNote } from "@/components/StatusViews";
import "./playbook.css";

type Tool = "select" | "pen" | PlayElementKind | "cut" | "throw_" | "erase";
const tools: Array<[Tool, string, string]> = [
  ["select", "Move", "Drag pieces. In a step, dragging records where they go."],
  ["pen", "Pen", "Draw freehand on the field. Lines stay for the whole play."],
  ["offense", "Offense", "Click the field to add an offensive player."],
  ["defense", "Defense", "Click the field to add a defender."],
  ["disc", "Disc", "Click to place the disc."],
  ["cone", "Cone", "Click to place a cone."],
  ["cut", "Cut", "Drag to draw a cut."],
  ["throw_", "Throw", "Drag to draw a throw (drawn straight)."],
  ["erase", "Erase", "Click a piece, arrow or pen line to remove it, or drag across pen lines; in a step, a piece's movement."],
];
/** What works inside a step: pieces are placed and arrows drawn in the setup only. */
const stepTools: Tool[] = ["select", "pen", "erase"];

/** How many follow-up PUTs a new play's first save makes while the person keeps editing, before it stops and stays. */
const maxCatchUpPuts = 20;

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
const far = (a: FieldPoint, b: FieldPoint) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 >= 0.0004;
/** Whether the pen moved far enough (in yards) to count as a drag. */
const penFar = (a: FieldPoint, b: FieldPoint) => Math.hypot((a.x - b.x) * fieldYards.width, (a.y - b.y) * fieldYards.length) > 0.8;

/** Plays a play's steps in order, one a second and a bit, easing each. */
function usePlayback(play: Pick<PlayDoc, "elements" | "steps">) {
  const [t, setT] = useState<number | null>(null);
  const frame = useRef(0);
  const steps = play.steps?.length ?? 0;
  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    setT(null);
  }, []);
  const start = useCallback(() => {
    cancelAnimationFrame(frame.current);
    const began = performance.now();
    const tick = (now: number) => {
      const next = (now - began) / 1200;
      if (next >= steps + 0.5) {
        setT(null);
        return;
      }
      setT(Math.min(next, steps));
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [steps]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return { t, start, stop, positions: t === null ? null : positionsAt(play, t), step: t === null ? null : Math.min(Math.floor(t), steps - 1) };
}

/**
 * The one play utility: a field to draw on with the pen (a whiteboard),
 * place pieces and arrows on (the setup) and animate in steps, with undo,
 * playback and the play's name, kind and notes. Team admins (`canSave`) save
 * through the API (`/v1/teams/:id/plays`, always as a "play"); everyone else
 * can draw, place pieces, add steps and play back, but nothing is saved.
 * [board] opens a blank field with the pen selected.
 */
export function PlayEditor({ teamId, id, initial, canSave, board = false }: { teamId: string; id: string | null; initial?: PlayDoc; canSave: boolean; board?: boolean }) {
  const askConfirm = useConfirm();
  const { user } = useAuth();
  const router = useRouter();
  const [name, setName] = useState(initial?.name ?? "");
  const [category, setCategory] = useState<PlayCategory>(initial?.category ?? "offense");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [play, setPlay] = useState<Snapshot>({
    elements: initial?.elements ?? [],
    arrows: initial?.arrows ?? [],
    steps: initial?.steps ?? [],
    drawings: initial?.drawings ?? [],
  });
  const [past, setPast] = useState<Snapshot[]>([]);
  const [future, setFuture] = useState<Snapshot[]>([]);
  const [tool, setTool] = useState<Tool>(board && !id ? "pen" : "select");
  const [color, setColor] = useState<DrawingColor>("white");
  const [step, setStep] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [drawing, setDrawing] = useState<FieldPoint[] | null>(null);
  // The pen stroke being drawn: a ref for the pointer handlers (several moves can arrive between renders), state for painting it.
  const [draft, setDraftState] = useState<FieldPoint[] | null>(null);
  const draftRef = useRef<FieldPoint[] | null>(null);
  const setDraft = (d: FieldPoint[] | null) => {
    draftRef.current = d;
    setDraftState(d);
  };
  const erasing = useRef(false);
  const [dirty, setDirty] = useState(false);
  // Counts every edit, so a save that finishes can tell whether the person drew while it was in flight.
  const edits = useRef(0);
  const touch = () => {
    edits.current += 1;
    setDirty(true);
  };
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<{ kind: "save" } | { kind: "discard"; then: () => void } | null>(null);
  // A new play's id: made once, sent on every try. `working` is the synchronous one-write-at-a-time guard behind
  // `busy`, which stays on once a new play is created because the page changes to it next.
  const newPlayId = useClientId();
  const working = useRef(false);
  // What the next save would send, kept current each render (a save in flight reads it when it finishes), and
  // (see save).
  const latest = useRef({ play, name, category, notes });
  latest.current = { play, name, category, notes };
  const [error, setError] = useState<string | null>(null);
  const drag = useRef<{ id: string } | null>(null);
  const playback = usePlayback(play);
  const setup = step === 0;
  // Changes not saved. A blank field drawn on and then wiped has nothing to lose.
  const unsaved = dirty && !(id === null && isBlank(play));

  // Leaving the site with changes asks the browser's own question (for everyone: a sketch is lost too).
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  // Any link on the page (hub tabs, the header, "Playbook") asks first too while there are changes. Browser Back can't be caught.
  useEffect(() => {
    if (!unsaved) return;
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      e.preventDefault();
      e.stopPropagation();
      setAsk({ kind: "discard", then: () => router.push(url.pathname + url.search + url.hash) });
    };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, [unsaved, router]);

  function change(next: Snapshot) {
    setPast((p) => [...p.slice(-(maxHistory - 1)), play]);
    setFuture([]);
    setPlay(next);
    touch();
  }
  const undo = () => {
    const prev = past[past.length - 1];
    if (!prev) return;
    setPast(past.slice(0, -1));
    setFuture([play, ...future]);
    setPlay(prev);
    touch();
  };
  const redo = () => {
    const next = future[0];
    if (!next) return;
    setFuture(future.slice(1));
    setPast([...past, play]);
    setPlay(next);
    touch();
  };

  function remove(id: string) {
    // A pen stroke belongs to the whole play, so it goes in a step too.
    const stroke = play.drawings.some((d) => d.id === id);
    if (!setup && !stroke) {
      // In a step, erasing takes back that piece's movement.
      const s = play.steps[step - 1]!;
      if (!s.paths[id]) return;
      const paths = { ...s.paths };
      delete paths[id];
      change({ ...play, steps: play.steps.map((x, i) => (i === step - 1 ? { ...x, paths } : x)) });
      return;
    }
    change({
      elements: play.elements.filter((e) => e.id !== id),
      arrows: play.arrows.filter((a) => a.id !== id),
      drawings: play.drawings.filter((d) => d.id !== id),
      steps: play.steps.map((s) => {
        const paths = { ...s.paths };
        delete paths[id];
        return { ...s, paths };
      }),
    });
    if (selected === id) setSelected(null);
  }

  /** In a step, a drag of [id] to [p] extends its path there (_recordPoint). */
  function record(snapshot: Snapshot, id: string, p: FieldPoint): Snapshot {
    const index = step - 1;
    const s = snapshot.steps[index]!;
    const disc = snapshot.elements.find((e) => e.id === id)?.kind === "disc";
    let path = [...(s.paths[id] ?? [])];
    if (disc) path = [p];
    else {
      const prev = path.length >= 2 ? path[path.length - 2]! : (positionsAfter(snapshot, index)[id] ?? p);
      if (path.length > 0 && !far(p, prev)) path[path.length - 1] = p;
      else path.push(p);
      if (path.length > playLimits.pathPoints) path = path.filter((_, i) => i % 2 === 0 || i === path.length - 1);
    }
    return { ...snapshot, steps: snapshot.steps.map((x, i) => (i === index ? { ...x, paths: { ...x.paths, [id]: path } } : x)) };
  }

  /** Opens step [n] (0 = setup). In a step only Move, Pen and Erase work, so a setup-only tool falls back to Move (the app's _stepTool). */
  function openStep(n: number) {
    playback.stop();
    setStep(n);
    setSelected(null);
    if (n > 0) setTool((t) => (stepTools.includes(t) ? t : "select"));
  }

  function onDown(h: FieldHit) {
    if (playback.t !== null) playback.stop();
    setError(null);
    if (tool === "pen") {
      if (!strokesFull(play)) setDraft([h.at]);
      return;
    }
    if (tool === "erase") {
      erasing.current = true;
      if (h.kind !== "field") remove(h.id);
      return;
    }
    if (tool === "cut" || tool === "throw_") {
      if (setup && play.arrows.length < playLimits.arrows) setDrawing([h.at]);
      return;
    }
    if (tool === "select") {
      if (h.kind === "element") {
        setSelected(h.id);
        // One drag is one undo step.
        setPast((p) => [...p.slice(-(maxHistory - 1)), play]);
        setFuture([]);
        drag.current = { id: h.id };
      } else setSelected(h.kind === "arrow" ? h.id : null);
      return;
    }
    // Placing a piece (the setup only).
    if (!setup || play.elements.length >= playLimits.elements) return;
    const el: PlayElement = { id: uid(), kind: tool, position: h.at, label: nextLabel(play.elements, tool) };
    change({ ...play, elements: [...play.elements, el] });
  }
  function onMove(at: FieldPoint, stroke: string | null) {
    const d0 = draftRef.current;
    if (d0) {
      const last = d0[d0.length - 1]!;
      const dx = at.x - last.x;
      const dy = at.y - last.y;
      if (dx * dx + dy * dy > 0.0001) setDraft([...d0, at]);
      return;
    }
    if (erasing.current) {
      // Dragging the eraser wipes the pen lines it crosses (not pieces).
      if (stroke && play.drawings.some((d) => d.id === stroke)) remove(stroke);
      return;
    }
    if (drawing) {
      const last = drawing[drawing.length - 1]!;
      if ((at.x - last.x) ** 2 + (at.y - last.y) ** 2 > 0.00008 && drawing.length < playLimits.arrowPoints) setDrawing([...drawing, at]);
      return;
    }
    const d = drag.current;
    if (!d) return;
    setPlay((cur) => (setup ? { ...cur, elements: cur.elements.map((e) => (e.id === d.id ? { ...e, position: at } : e)) } : record(cur, d.id, at)));
    touch();
  }
  function onUp(at: FieldPoint) {
    drag.current = null;
    erasing.current = false;
    const d0 = draftRef.current;
    if (d0) {
      const pts = penFar(d0[d0.length - 1]!, at) ? [...d0, at] : d0;
      setDraft(null);
      const drawings = withStroke(play.drawings, uid(), color, pts);
      if (drawings !== play.drawings) change({ ...play, drawings });
      return;
    }
    if (!drawing) return;
    // Past the rule's limit a long cut is thinned, its first and last points kept.
    const pts = decimate([...drawing, at], playLimits.arrowPoints);
    setDrawing(null);
    const kind = tool === "throw_" ? "throw_" : "cut";
    if (!far(pts[0]!, pts[pts.length - 1]!)) return;
    const points = kind === "throw_" ? [pts[0]!, pts[pts.length - 1]!] : pts;
    change({ ...play, arrows: [...play.arrows, { id: uid(), kind, points }] });
  }

  // Keys: Delete removes the selection, Ctrl/Cmd+Z undoes, Shift too redoes.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.("input, textarea, select, dialog");
      if (typing) return;
      if ((e.key === "Delete" || e.key === "Backspace") && selected) {
        e.preventDefault();
        remove(selected);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  /** Saves (team admins only). A play with no name yet asks for its name and kind first. */
  async function save(over?: { name: string; category: PlayCategory }) {
    // Never reaches the API for a member who can't save.
    if (!canSave || !user || working.current) return;
    const useName = (over?.name ?? name).trim();
    const useCategory = over?.category ?? category;
    if (!useName) {
      setAsk({ kind: "save" });
      return;
    }
    if (over) {
      setName(over.name);
      setCategory(over.category);
    }
    working.current = true;
    setBusy(true);
    setError(null);
    let leaving = false;
    // Edits made while this save is in flight must stay unsaved: clear `dirty` only if nothing changed since.
    const gen = edits.current;
    try {
      const body = playBody(play, { name: useName, category: useCategory, notes });
      const base = `/v1/teams/${encodeURIComponent(teamId)}/plays`;
      if (id) {
        await callApi(user, `${base}/${encodeURIComponent(id)}`, { method: "PUT", body });
      } else {
        const sent = JSON.stringify(body);
        const r = await postWithId(user, base, body, newPlayId.current, { conflictIsSuccess: true });
        // A real 201 stored exactly `sent`. A 409 replay means an EARLIER try landed, and which body it stored is
        // unknown (not necessarily the first try's), so the current body always goes up once as a normal update.
        let lastSent: string | null = r.replayed ? null : sent;
        const current = () => {
          const c = latest.current;
          return playBody(c.play, { name: c.name.trim() ? c.name : useName, category: c.category, notes: c.notes });
        };
        // The person may keep drawing while this runs: keep PUTting until the stored body is the current one.
        // Leaving while it differs would remount the editor from server data and drop those edits.
        for (let n = 0; n < maxCatchUpPuts; n++) {
          const next = current();
          const json = JSON.stringify(next);
          if (json === lastSent) break;
          await callApi(user, `${base}/${encodeURIComponent(r.id)}`, { method: "PUT", body: next });
          lastSent = json;
        }
        if (JSON.stringify(current()) !== lastSent) {
          // Still changing: stay here, unsaved, and say so. Saving again updates the play just made.
          setAsk(null);
          setError("The play was created, but you kept editing while it saved. Save again to keep your latest changes.");
          return;
        }
        setDirty(false);
        setAsk(null);
        leaving = true;
        router.replace(`/teams/${encodeURIComponent(teamId)}/plays/${encodeURIComponent(r.id)}`);
        return;
      }
      if (edits.current === gen) setDirty(false);
      setAsk(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      if (!leaving) {
        working.current = false;
        setBusy(false);
      }
    }
  }
  async function destroy() {
    if (!canSave || !user || !id || !(await askConfirm({ message: `Delete ${name || "this play"}?`, confirmLabel: "Delete", destructive: true }))) return;
    setBusy(true);
    try {
      await callApi(user, `/v1/teams/${encodeURIComponent(teamId)}/plays/${encodeURIComponent(id)}`, { method: "DELETE" });
      setDirty(false);
      router.push(`/teams/${encodeURIComponent(teamId)}/playbook`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const shown = playback.positions ?? (setup ? undefined : positionsAfter(play, step));
  const trails =
    playback.t === null && !setup
      ? Object.keys(play.steps[step - 1]?.paths ?? {}).map((eid) => ({
          id: eid,
          points: pathIn(play, step - 1, eid),
          disc: play.elements.find((e) => e.id === eid)?.kind === "disc",
        }))
      : undefined;
  const caption = playback.step !== null ? play.steps[playback.step]?.note : null;
  const active = setup ? tool : stepTools.includes(tool) ? tool : "select";
  const title = id ? name || "Untitled play" : board ? name || "Blank field" : name || "New play";
  const full = strokesFull(play);
  const note = full
    ? "The field is full of lines: erase one to draw another."
    : setup && (tool === "cut" || tool === "throw_") && arrowsFull(play)
      ? "The play has all the arrows it can hold: erase one to draw another."
      : !canSave
        ? "Sketch away. Only the team's admins can save plays, so nothing here is kept."
        : null;

  return (
    <div className="play-editor">
      <div className="card play-editor-main">
        <div className="play-head">
          <div className="play-title">
            <h2 className="card-title">{title}</h2>
            <p className="muted small">{!canSave ? "Not saved" : unsaved ? "Unsaved changes" : id ? "Saved play" : "Not saved"}</p>
          </div>
          {canSave && (
            <button type="button" className="btn btn-primary btn-small" disabled={busy || (id ? !dirty : isBlank(play))} onClick={() => void save()}>
              {busy ? "Saving…" : !id || dirty ? "Save" : "Saved"}
            </button>
          )}
        </div>
        <div className="play-tools" role="toolbar" aria-label="Tools">
          {tools.map(([t, label, hint]) => (
            <button
              key={t}
              type="button"
              className={`play-tool${active === t ? " on" : ""}`}
              aria-pressed={active === t}
              aria-label={label}
              title={hint}
              disabled={!setup && !stepTools.includes(t)}
              onClick={() => setTool(t)}
            >
              <span className={`play-tool-icon ${t}${t === "pen" ? ` ${color}` : ""}`} aria-hidden="true" />
              {label}
            </button>
          ))}
          <span className="play-tools-gap" />
          <button type="button" className="text-btn" disabled={past.length === 0} onClick={undo} title="Undo (Ctrl+Z)">
            Undo
          </button>
          <button type="button" className="text-btn" disabled={future.length === 0} onClick={redo} title="Redo (Ctrl+Shift+Z)">
            Redo
          </button>
        </div>
        <p className="muted small play-hint">{tools.find(([t]) => t === active)?.[2]}</p>
        <PlayField
          className={`play-field tool-${active}`}
          elements={play.elements}
          arrows={setup || playback.t !== null ? play.arrows : []}
          drawings={play.drawings}
          draft={draft ? { color, points: draft } : null}
          positions={shown}
          trails={trails}
          ghost={drawing ? { kind: tool === "throw_" ? "throw_" : "cut", points: drawing } : null}
          selected={selected}
          label={`${name || "Play"} diagram`}
          handlers={playback.t === null ? { onDown, onMove, onUp } : undefined}
        />
        {note && (
          <p className="muted small play-note" role="status">
            {note}
          </p>
        )}
        <div className="play-pens">
          <div className="pen-colors" role="group" aria-label="Pen colour">
            {penColors.map(([c, label]) => {
              const on = active === "pen" && color === c;
              return (
                <button
                  key={c}
                  type="button"
                  className={`pen-dot ${c}${on ? " on" : ""}`}
                  aria-pressed={on}
                  aria-label={label}
                  title={label}
                  onClick={() => {
                    // Picking a colour picks the pen too.
                    setColor(c);
                    setTool("pen");
                  }}
                />
              );
            })}
          </div>
        </div>
        {caption && (
          <p className="play-caption">
            <small>Step {(playback.step ?? 0) + 1} note</small>
            {caption}
          </p>
        )}

        <div className="play-steps" role="tablist" aria-label="Steps">
          <button type="button" role="tab" aria-selected={setup} className={`play-step${setup ? " on" : ""}`} onClick={() => openStep(0)}>
            Setup
          </button>
          {play.steps.map((s, i) => (
            <button key={s.id} type="button" role="tab" aria-selected={step === i + 1} className={`play-step${step === i + 1 ? " on" : ""}`} onClick={() => openStep(i + 1)}>
              Step {i + 1}
            </button>
          ))}
          <button
            type="button"
            className="btn btn-small"
            disabled={play.steps.length >= playLimits.steps || play.elements.length === 0}
            onClick={() => {
              change({ ...play, steps: [...play.steps, { id: uid(), note: "", paths: {} }] });
              openStep(play.steps.length + 1);
            }}
          >
            Add step
          </button>
          {play.steps.length > 0 && (
            <button type="button" className="btn btn-small btn-primary play-btn" onClick={() => (playback.t === null ? playback.start() : playback.stop())}>
              {playback.t === null ? "▶ Play" : "■ Stop"}
            </button>
          )}
        </div>
        {!setup && (
          <div className="play-step-edit">
            <label>
              Step {step} caption
              <input
                value={play.steps[step - 1]?.note ?? ""}
                maxLength={playLimits.stepNote}
                placeholder="e.g. Break-side swing"
                onChange={(e) => {
                  setPlay({ ...play, steps: play.steps.map((s, i) => (i === step - 1 ? { ...s, note: e.target.value } : s)) });
                  touch();
                }}
              />
            </label>
            <button
              type="button"
              className="text-btn"
              onClick={() => {
                change({ ...play, steps: play.steps.filter((_, i) => i !== step - 1) });
                openStep(step - 1);
              }}
            >
              Delete step
            </button>
          </div>
        )}
      </div>

      <aside className="card settings-form play-details">
        <h2 className="card-title">{canSave ? (id ? "Edit play" : "Play details") : "Play"}</h2>
        {canSave ? (
          <>
            <label>
              Name
              <input value={name} maxLength={playLimits.name} onChange={(e) => { setName(e.target.value); touch(); }} />
            </label>
            <label>
              Kind
              <select value={category} onChange={(e) => { setCategory(e.target.value as PlayCategory); touch(); }}>
                {playCategories.map((c) => (
                  <option key={c} value={c}>
                    {playCategoryLabels[c]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Notes
              <textarea rows={5} value={notes} maxLength={playLimits.notes} onChange={(e) => { setNotes(e.target.value); touch(); }} />
            </label>
          </>
        ) : (
          <>
            {initial && <p className="muted small">{playCategoryLabels[category] ?? ""}</p>}
            {notes && <p className="play-notes-full">{notes}</p>}
          </>
        )}
        <div className="home-actions">
          {id && canSave && (
            <button type="button" className="btn btn-small btn-quiet" disabled={busy} onClick={() => void destroy()}>
              Delete play
            </button>
          )}
          <button
            type="button"
            className="text-btn"
            disabled={isBlank(play)}
            onClick={async () => {
              if ((await askConfirm({ message: "Clear the whole field, lines and steps included?", confirmLabel: "Clear", destructive: true }))) {
                // Through undo, so a slip comes back.
                change({ elements: [], arrows: [], steps: [], drawings: [] });
                setStep(0);
                setSelected(null);
              }
            }}
          >
            Clear field
          </button>
        </div>
        {error && !ask && <ErrorNote>{error}</ErrorNote>}
      </aside>

      {ask?.kind === "save" && (
        <SaveDialog initialName={name} initialCategory={category} busy={busy} error={error} onCancel={() => setAsk(null)} onSave={(n, c) => void save({ name: n, category: c })} />
      )}
      {ask?.kind === "discard" && (
        <Dialog label={canSave ? "Discard changes?" : "Discard sketch?"} onClose={() => setAsk(null)} className="card play-dialog" dismissOnBackdrop>
          <h2 className="card-title">{canSave ? "Discard changes?" : "Discard sketch?"}</h2>
          <p className="muted">{canSave ? "You have unsaved changes to this play." : <>What you drew here won&apos;t be kept.</>}</p>
          <div className="form-actions">
            <button type="button" className="btn btn-quiet btn-small" onClick={() => setAsk(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-ink btn-small"
              onClick={() => {
                const then = ask.then;
                setAsk(null);
                // Leaving on purpose: the unsaved guard stands down.
                setDirty(false);
                then();
              }}
            >
              Discard
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/** Names a new play and picks its kind, when saving it for the first time. */
function SaveDialog({
  initialName,
  initialCategory,
  busy,
  error,
  onCancel,
  onSave,
}: {
  initialName: string;
  initialCategory: PlayCategory;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (name: string, category: PlayCategory) => void;
}) {
  const [name, setName] = useState(initialName);
  const [category, setCategory] = useState<PlayCategory>(initialCategory);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) onSave(name, category);
  };
  return (
    <Dialog label="Save play" onClose={() => !busy && onCancel()} className="card play-dialog">
      <form className="settings-form" onSubmit={submit}>
        <h2 className="card-title">Save play</h2>
        <label>
          Play name
          <input autoFocus value={name} maxLength={playLimits.name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value as PlayCategory)}>
            {playCategories.map((c) => (
              <option key={c} value={c}>
                {playCategoryLabels[c]}
              </option>
            ))}
          </select>
        </label>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="form-actions">
          <button type="button" className="btn btn-quiet btn-small" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary btn-small" disabled={busy || !name.trim()}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
