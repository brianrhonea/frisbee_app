"use client";
// An event's news as the registration dashboard reads it: the host's public posts tagged with the event, newest
// first, without the automatic score posts (those are the live dashboard's and the News tab's). Members read
// them live (the News tab's query); a visitor's come with the public page.
import { tournamentFollowKey } from "@stall10/shared";
import { where } from "firebase/firestore";
import type { TeamPostView } from "@/components/team/TeamPostCard";
import { useLiveQuery } from "@/lib/live";
import { withoutScorePosts } from "@/lib/scorePosts";
import type { TournamentState } from "./useTournament";

export function useEventNews(s: Pick<TournamentState, "t" | "id" | "visitor" | "publicNews">): { posts: TeamPostView[]; loaded: boolean; error: string | null } {
  const hostId = s.t?.hostId ?? "";
  const key = hostId ? tournamentFollowKey(hostId, s.id) : "";
  const live = useLiveQuery<TeamPostView>(!s.visitor && hostId ? `teams/${hostId}/posts` : null, [where("public", "==", true), where("tournamentKey", "==", key)], key);
  const raw: TeamPostView[] | undefined = s.visitor ? (s.publicNews ?? []) : live.data;
  const posts = withoutScorePosts(raw ?? []).sort((a, b) => (b.createdAt ?? "￿").localeCompare(a.createdAt ?? "￿"));
  return { posts, loaded: raw !== undefined, error: s.visitor ? null : (live.error ?? null) };
}
