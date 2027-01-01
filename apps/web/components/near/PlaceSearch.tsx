"use client";
// The "City or ZIP code" combobox: searches 300 ms after typing pauses; arrows move, Enter picks, Escape closes.
import { type Place, type PlacesPage, placesMax } from "@stall10/shared";
import type { User } from "firebase/auth";
import { useEffect, useId, useRef, useState } from "react";
import { ApiError, problem } from "@/lib/client";
import { Button } from "../ui/Button";
import { pinIcon, searchIcon } from "./icons";
import { searchable, searchPlaces } from "./useNearPlace";

const pauseMs = 300;

type Found = PlacesPage["places"];

export function PlaceSearch({
  user,
  value,
  onPick,
  onMissing,
  icon = "pin",
  overlay = false,
  placeholder,
}: {
  user: User;
  /** The chosen place's label, shown when not typing. */
  value: string;
  onPick: (place: Place) => void;
  /** The server has no place search (404). */
  onMissing: () => void;
  icon?: "pin" | "search";
  /** Results float over what follows (the computer's inline field) instead of pushing it down. */
  overlay?: boolean;
  placeholder?: string;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const [typed, setTyped] = useState<string | null>(null);
  const [found, setFound] = useState<{ q: string; places: Found } | { q: string; error: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [retry, setRetry] = useState(0);
  const missing = useRef(onMissing);
  missing.current = onMissing;
  const q = (typed ?? "").trim();

  useEffect(() => {
    if (!searchable(q)) return;
    const cancel = new AbortController();
    let live = true;
    const timer = setTimeout(() => {
      searchPlaces(user, q, cancel.signal).then(
        (r) => {
          // An answer for text that has since changed is dropped.
          if (!live) return;
          setActive(-1);
          setFound(Array.isArray(r?.places) ? { q, places: r.places.slice(0, placesMax) } : { q, error: "Couldn't search. Try again." });
        },
        (e) => {
          if (!live) return;
          if (e instanceof ApiError && e.status === 404) missing.current();
          else setFound({ q, error: problem(e, "Couldn't search. Try again.") });
        },
      );
    }, pauseMs);
    return () => {
      live = false;
      clearTimeout(timer);
      cancel.abort();
    };
  }, [user, q, retry]);

  const current = found && found.q === q && searchable(q) ? found : null;
  const places = current && "places" in current ? current.places : [];
  const error = current && "error" in current ? current.error : "";
  const expanded = open && places.length > 0;

  function pick(p: Found[number]) {
    setTyped(null);
    setOpen(false);
    setFound(null);
    setActive(-1);
    onPick({ id: p.id, label: p.label });
  }

  const status = !open || !searchable(q) ? "" : !current ? "Searching…" : error ? "" : places.length === 0 ? "No places found." : `${places.length} ${places.length === 1 ? "place" : "places"} found.`;

  return (
    <div
      className={`near-search${overlay ? " near-search-overlay" : ""}`}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        setOpen(false);
        setTyped(null);
        setActive(-1);
      }}
    >
      <label htmlFor={id}>City or ZIP code</label>
      <div className="near-search-box">
        {icon === "pin" ? pinIcon(20) : searchIcon}
        <input
          id={id}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          maxLength={60}
          placeholder={placeholder}
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && active >= 0 ? `${id}-${active}` : undefined}
          value={typed ?? value}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setTyped(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              if (places.length === 0) return;
              e.preventDefault();
              if (!expanded) return setOpen(true);
              const step = e.key === "ArrowDown" ? 1 : -1;
              setActive((i) => (i < 0 ? (step > 0 ? 0 : places.length - 1) : (i + step + places.length) % places.length));
            } else if (e.key === "Enter") {
              e.preventDefault();
              const p = expanded ? places[active < 0 ? 0 : active] : undefined;
              if (p) pick(p);
              else if (error) setRetry((n) => n + 1);
            } else if (e.key === "Escape") {
              // Only the list: a dialog around this stays open.
              if (expanded) {
                e.preventDefault();
                setOpen(false);
                setActive(-1);
              } else if (typed !== null) {
                e.preventDefault();
                setTyped(null);
              }
            }
          }}
        />
      </div>
      <ul className="near-options" id={listId} role="listbox" aria-label="Places" hidden={!expanded}>
        {expanded &&
          places.map((p, i) => (
            <li
              key={p.id}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              // The input keeps focus while a result is clicked.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(p)}
            >
              {pinIcon(20)}
              <span>
                <b>{p.label}</b>
                <small>{p.detail}</small>
              </span>
            </li>
          ))}
      </ul>
      {open && error ? (
        <div className="near-search-note near-search-error">
          <p className="form-error" role="alert">
            {error}
          </p>
          <Button
            size="small"
            onClick={() => {
              setFound(null);
              setRetry((n) => n + 1);
            }}
          >
            Retry
          </Button>
        </div>
      ) : open && current && !error && places.length === 0 ? (
        <p className="near-search-note muted">No places found.</p>
      ) : null}
      <p className="sr-only" role="status">
        {status}
      </p>
    </div>
  );
}
