import {
  type CreateTeamInput,
  createTeamRequestSchema,
  nameTakenMessage,
  teamNameClashes,
  teamNameProbe,
} from "@stall10/shared";
import { type Caller, callerLabel, type UserLookup } from "../auth.js";
import { ApiError, fromZod } from "../errors.js";
import { AlreadyExists } from "../store.js";
import { ClubAgeGate } from "./club_age.js";
import type { TeamRepository } from "./repository.js";

/** How many listings the name check looks through, as the app does. */
const nameCheckLimit = 200;

/** "You're going too fast…", as RateLimitedException says in the app. */
export function tooFastMessage(until: number, now: number): string {
  const minutes = Math.floor((until - now) / 60_000) + 1;
  return `You're going too fast. Try again in ${minutes <= 1 ? "a minute" : `${minutes} minutes`}.`;
}

/**
 * Team rules. The Admin SDK skips firestore.rules, so everything the rules
 * check on a team create is checked here: the body's shape and limits
 * (schema), the owner (the caller, never the body), the flood mute
 * (notMuted), a league spot only in a league taking teams (validLeagueRef),
 * plus the unique-name check the app runs before writing, and the club
 * age rule (16 and over) for the creator of a club team.
 */
export class TeamService {
  constructor(
    private readonly repo: TeamRepository,
    private readonly users: UserLookup,
    private readonly now: () => number = Date.now,
    /** Club teams' age rule: the creator is a club team's first member. */
    private readonly clubAges: ClubAgeGate = new ClubAgeGate(undefined, now),
  ) {}

  async createTeam(caller: Caller, body: unknown): Promise<string> {
    const parsed = createTeamRequestSchema.safeParse(body);
    if (!parsed.success) throw fromZod(parsed.error);
    const input: CreateTeamInput = parsed.data;

    // A client-chosen id: a replay by whoever made the team answers the same id and
    // writes nothing (before the name check, which would find the team's own listing).
    // Anyone else's is a 409 that says nothing about the team.
    if (input.id) {
      const found = await this.repo.createdBy(input.id);
      if (found) return this.replayOf(found.by, caller.uid, input.id);
    }

    const [until, leagueOk, listings, user] = await Promise.all([
      this.repo.mutedUntil(caller.uid),
      input.leagueId == null ? true : this.repo.leagueTakesTeams(input.leagueId),
      this.repo.listingsWithKeywords(teamNameProbe(input.name), nameCheckLimit),
      this.users.lookup(caller.uid),
    ]);
    const now = this.now();
    if (until != null && until > now) {
      throw new ApiError("resource_exhausted", tooFastMessage(until, now));
    }
    if (!leagueOk) {
      throw new ApiError("failed_precondition", "That league isn't taking teams.");
    }
    const clash = listings.find((l) =>
      teamNameClashes(l, { name: input.name, kind: input.kind, division: input.division, ...(input.id && { excludeId: input.id }) }),
    );
    if (clash) {
      throw new ApiError("already_exists", nameTakenMessage(clash.name, input.kind, input.division));
    }

    await this.clubAges.check({ kind: input.kind, level: input.level }, caller.uid);

    const label = callerLabel({ uid: caller.uid, ...(user ?? { name: caller.name, email: caller.email }) });
    try {
      return await this.repo.createTeam(input, { uid: caller.uid, label });
    } catch (e) {
      // Two requests with the same id raced: the loser answers like a replay.
      if (e instanceof AlreadyExists && input.id) {
        const found = await this.repo.createdBy(input.id);
        if (found) return this.replayOf(found.by, caller.uid, input.id);
      }
      throw e;
    }
  }

  private replayOf(by: string | null, uid: string, id: string): string {
    if (by !== null && by === uid) return id;
    throw new ApiError("already_exists", "That id is already taken.");
  }
}
