import { ApiError } from "./errors.js";

/**
 * [v] as one document id from a URL or body, or a 400. Ids are joined into
 * document paths ("teams/" + id), so one holding "/" (even sent as %2F)
 * could point at another document.
 */
export function docIdParam(v: unknown): string {
  if (typeof v !== "string" || v.length === 0 || v.length > 128 || v.includes("/") || v === "." || v === ".." || /^__.*__$/.test(v)) {
    throw new ApiError("invalid_argument", "Invalid id.");
  }
  return v;
}

/**
 * An edit that names an id (the create routes' optional client `id`, now in
 * the same body schema) may only name the document being edited.
 */
export function sameIdOnly(bodyId: string | undefined, id: string, noun: string): void {
  if (bodyId !== undefined && bodyId !== id) throw new ApiError("invalid_argument", `${noun}'s id can't be changed.`);
}

/** A stored id that is safe to put in a path (as docIdParam allows), or null. */
export function storedId(v: unknown): string | null {
  try {
    return docIdParam(v);
  } catch {
    return null;
  }
}

/** Whether [v] is an id docIdParam accepts. */
export const isDocId = (v: unknown): v is string => storedId(v) !== null;
