import { readFileSync } from "node:fs";
import { loadSeed } from "./world/loadSeed";

type Seed = typeof import("./world/seed.mjs");

// Helpers for the signed-in (world) specs: the seeded ids, and a few emulator-only calls (synthetic data,
// demo-stall10, never a real project). Hosts come from the same env the seed uses.
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.E2E_AUTH_HOST || "127.0.0.1:9099";
const FS = process.env.FIRESTORE_EMULATOR_HOST || process.env.E2E_FIRESTORE_HOST || "127.0.0.1:8080";

export type World = { password: string; teamId: string; users: Record<"ada" | "ben" | "cam", { email: string; uid: string }> };
export const world = () => JSON.parse(readFileSync("review/web/.auth/world.json", "utf8")) as World;

/** A signed-in synthetic person for API calls (token only). */
export async function personFor(email: string) {
  const res = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: world().password, returnSecureToken: true }),
  });
  const json = (await res.json()) as { idToken: string };
  if (!res.ok) throw new Error(`sign in ${email}: ${JSON.stringify(json)}`);
  return { token: json.idToken };
}

/** The id of the team or group named [name] (an emulator read as the owner; the API has no by-name lookup). */
export async function teamIdByName(name: string): Promise<string> {
  const res = await fetch(`http://${FS}/v1/projects/demo-stall10/databases/(default)/documents:runQuery`, {
    method: "POST",
    headers: { authorization: "Bearer owner", "content-type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "teams" }], where: { fieldFilter: { field: { fieldPath: "name" }, op: "EQUAL", value: { stringValue: name } } }, limit: 1 } }),
  });
  const rows = (await res.json()) as { document?: { name: string } }[];
  const doc = rows.find((r) => r.document)?.document?.name;
  if (!doc) throw new Error(`no team named ${name}`);
  return doc.split("/").pop()!;
}

/** A youth team (Cam owns it; Ada is not on it), made once. Its roster must stay private to visitors and non-members. */
export async function ensureYouthTeam(): Promise<string> {
  const name = "Cascade Youth Team";
  const have = await teamIdByName(name).catch(() => null);
  if (have) return have;
  const cam = await personFor(world().users.cam.email);
  const t = await api(cam, "POST", "/v1/teams", { name, division: "open", level: "youth", city: "Tacoma" });
  return t.id as string;
}

/** Takes the youth team away again: the Teams search tests count the teams a member can find, so it must not outlive the specs that use it. */
export async function removeYouthTeam(): Promise<void> {
  const id = await teamIdByName("Cascade Youth Team").catch(() => null);
  if (!id) return;
  const cam = await personFor(world().users.cam.email);
  await api(cam, "DELETE", `/v1/teams/${id}`, { name: "Cascade Youth Team" });
}

/** The uids the roster spots of [teamId] are linked to now (an emulator read as the owner), so a test can say who the link picker offers whatever ran before it. */
export async function linkedRosterUids(teamId: string): Promise<Set<string>> {
  const res = await fetch(`http://${FS}/v1/projects/demo-stall10/databases/(default)/documents/teams/${teamId}:runQuery`, {
    method: "POST",
    headers: { authorization: "Bearer owner", "content-type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "roster" }] } }),
  });
  if (!res.ok) throw new Error(`read roster: ${await res.text()}`);
  const rows = (await res.json()) as { document?: { fields?: { userId?: { stringValue?: string } } } }[];
  return new Set(rows.flatMap((r) => (r.document?.fields?.userId?.stringValue ? [r.document.fields.userId.stringValue] : [])));
}

/** Sets a team's city in the emulator. */
export async function setTeamCity(teamId: string, city: string): Promise<void> {
  const res = await fetch(`http://${FS}/v1/projects/demo-stall10/databases/(default)/documents/teams/${teamId}?updateMask.fieldPaths=city`, {
    method: "PATCH",
    headers: { authorization: "Bearer owner", "content-type": "application/json" },
    body: JSON.stringify({ fields: { city: { stringValue: city } } }),
  });
  if (!res.ok) throw new Error(`set city: ${await res.text()}`);
}

/** Sets a community's linked teams in the emulator (names only; null takes them away again). */
export async function setLinkedTeams(teamId: string, teams: Record<string, string> | null): Promise<void> {
  const linked = Object.fromEntries(Object.entries(teams ?? {}).map(([id, name]) => [id, { mapValue: { fields: { name: { stringValue: name }, division: { stringValue: "mixed" } } } }]));
  const res = await fetch(`http://${FS}/v1/projects/demo-stall10/databases/(default)/documents/teams/${teamId}?updateMask.fieldPaths=linkedTeams`, {
    method: "PATCH",
    headers: { authorization: "Bearer owner", "content-type": "application/json" },
    body: JSON.stringify({ fields: teams ? { linkedTeams: { mapValue: { fields: linked } } } : {} }),
  });
  if (!res.ok) throw new Error(`set linked teams: ${await res.text()}`);
}

export const api: Seed["api"] = async (...args) => (await loadSeed()).api(...args);
