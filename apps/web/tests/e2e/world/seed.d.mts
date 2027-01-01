export const password: string;
export function api(user: { token: string }, method: string, path: string, body?: unknown): Promise<any>;
export function resetEmulators(): Promise<void>;
export function seedWorld(): Promise<{
  password: string;
  teamId: string;
  users: Record<"ada" | "ben" | "cam", { email: string; uid: string }>;
}>;
/** A synthetic adult account (birth date saved, so it is confirmed as an adult and can be listed). */
export function user(email: string, name: string, birthDate: string, handle: string): Promise<{ uid: string; email: string; name: string; token: string }>;
/** Writes one document straight to the Firestore emulator. */
export function fsSet(path: string, data: Record<string, unknown>): Promise<void>;
