// The optional client `id` on the create routes (duplicate prevention): the
// same rule as the older copies, and additive on every schema that takes it.
import { describe, expect, it } from "vitest";
import {
  calendarRequestSchema,
  clientIdSchema,
  createCommunityTeamRequestSchema,
  createTeamRequestSchema,
  createTournamentRequestSchema,
  createVideoRequestSchema,
  meetingMessageRequestSchema,
  saveChatFolderRequestSchema,
  saveChatRoomRequestSchema,
  saveGroupTournamentRequestSchema,
  saveMeetingRequestSchema,
  savePlayRequestSchema,
  saveStatsGameSchema,
  saveStatsTournamentSchema,
  saveVideoFolderRequestSchema,
  sendChatMessageRequestSchema,
  teamPostCommentRequestSchema,
  videoCommentRequestSchema,
} from "../src/index.js";

describe("clientIdSchema", () => {
  it("takes 1 to 40 letters and digits, as the older copies do", () => {
    for (const ok of ["a", "A1", "x".repeat(40), "0123456789abcdefABCDEF"]) expect(clientIdSchema.safeParse(ok).success, ok).toBe(true);
    for (const bad of ["", "x".repeat(41), "has space", "a/b", "under_score", "dash-ed", "é", 12, null]) {
      expect(clientIdSchema.safeParse(bad).success, String(bad)).toBe(false);
    }
  });

  it("says the same thing the older copies say", () => {
    const old = sendChatMessageRequestSchema.safeParse({ id: "bad id" });
    const issue = old.success ? undefined : old.error.issues.find((i) => i.path[0] === "id");
    expect(issue?.message).toBe("Invalid id.");
    expect(clientIdSchema.safeParse("bad id").error?.issues[0]?.message).toBe("Invalid id.");
  });
});

describe("every create schema takes an optional id, and refuses a bad one", () => {
  const minimal: Array<[string, { safeParse(v: unknown): { success: boolean } }, object]> = [
    ["saveMeeting", saveMeetingRequestSchema, { title: "T", startsAt: "2026-11-20T19:00:00.000Z" }],
    ["meetingMessage", meetingMessageRequestSchema, { text: "hi" }],
    ["teamPostComment", teamPostCommentRequestSchema, { body: "hi" }],
    ["videoComment", videoCommentRequestSchema, { body: "hi" }],
    ["createVideo", createVideoRequestSchema, { youtubeId: "dQw4w9WgXcQ", title: "T" }],
    ["saveVideoFolder", saveVideoFolderRequestSchema, { name: "N" }],
    ["saveChatRoom", saveChatRoomRequestSchema, { name: "N", access: { readRoles: [], writeRoles: [] } }],
    ["saveChatFolder", saveChatFolderRequestSchema, { name: "N", access: { readRoles: [], writeRoles: [] } }],
    ["savePlay", savePlayRequestSchema, { name: "N", category: "offense", elements: [] }],
    ["saveStatsGame", saveStatsGameSchema, { opponent: "O", date: "2026-11-14T18:00:00.000Z", gameTo: 15 }],
    ["saveStatsTournament", saveStatsTournamentSchema, { name: "N", startDate: "2026-10-01T00:00:00.000Z" }],
    ["createTeam", createTeamRequestSchema, { name: "N", division: "open", level: "club" }],
    ["createCommunityTeam", createCommunityTeamRequestSchema, { name: "N", division: "open", level: "club" }],
  ];

  it.each(minimal)("%s", (name, schema, body) => {
    // The id is the only thing that changes whether the body parses: a body that
    // fails without one (these minimal bodies are not all complete) fails the same with one.
    const without = schema.safeParse(body).success;
    expect(without, `${name} minimal body`).toBe(true);
    expect(schema.safeParse({ ...body, id: "abc123" }).success, `${name} with an id`).toBe(without);
    expect(schema.safeParse({ ...body, id: "not valid" }).success, `${name} with a bad id`).toBe(false);
    expect(schema.safeParse({ ...body, id: "x".repeat(41) }).success, `${name} with a long id`).toBe(false);
  });

  // A calendar id is exactly 20 characters (calendarClientIdSchema): none is shaped like an Auth uid.
  it("calendar", () => {
    expect(calendarRequestSchema.safeParse({ name: "N" }).success).toBe(true);
    expect(calendarRequestSchema.safeParse({ name: "N", id: "abcdefghij0123456789" }).success).toBe(true);
    for (const id of ["abc123", "a".repeat(19), "a".repeat(21), "a".repeat(28), "has spaceabcdefghijk"]) {
      expect(calendarRequestSchema.safeParse({ name: "N", id }).success, id).toBe(false);
    }
  });

  // These two take long bodies (the route tests send full ones): check the field itself.
  it("createTournament and saveGroupTournament", () => {
    for (const schema of [createTournamentRequestSchema, saveGroupTournamentRequestSchema]) {
      const id = (schema as unknown as { shape: { id: { safeParse(v: unknown): { success: boolean } } } }).shape.id;
      expect(id.safeParse(undefined).success).toBe(true);
      expect(id.safeParse("abc123").success).toBe(true);
      expect(id.safeParse("not valid").success).toBe(false);
    }
  });
});
