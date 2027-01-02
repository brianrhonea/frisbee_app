"use client";
// The preview page's made-up recorded workouts (app/dev/route-map): real post cards for a stand-in member who
// isn't signed in anywhere, with their routes put where a read would have left them. No database.
import type { PublicPost } from "@stall10/shared";
import type { User } from "firebase/auth";
import { useEffect, useState } from "react";
import type { Point, RouteData } from "@/lib/routeMap";
import { AuthContext } from "../AuthProvider";
import { PostCard } from "../PostCard";
import { keepRoute } from "@/lib/routeCache";
import "../member.css";

const loop: Point[] = Array.from({ length: 49 }, (_, i) => {
  const a = (i / 52) * 2 * Math.PI;
  return [39.7024 + 0.0068 * Math.cos(a), -104.9697 + 0.0031 * Math.sin(a)];
});

const samples: Array<{ id: string; route: RouteData | null; workout: { activity: string; durationSeconds: number; distanceKm?: number; effort?: number } }> = [
  { id: "loop", route: { points: loop, elevationGainM: 42 }, workout: { activity: "run", durationSeconds: 1458, distanceKm: 3.56, effort: 7 } },
  { id: "short", route: { points: [[39.7, -104.97], [39.70003, -104.97002]] }, workout: { activity: "walk", durationSeconds: 12 } },
  { id: "long", route: { points: [[39.74, -104.99], [39.1, -94.58], [41.88, -87.63], [40.71, -74.0]] }, workout: { activity: "ride", durationSeconds: 86000, distanceKm: 990 } },
  { id: "noroute", route: null, workout: { activity: "run", durationSeconds: 95, distanceKm: 0.31 } },
  { id: "dateline", route: { points: [[-16.78, 179.97], [-16.79, 179.995], [-16.8, -179.99], [-16.81, -179.965]] }, workout: { activity: "hike", durationSeconds: 5400, distanceKm: 8 } },
];

const standIn = { uid: "preview", displayName: "Sam Rivers", getIdToken: async () => "preview-token" } as unknown as User;

const post = (id: string, workout: (typeof samples)[number]["workout"]): PublicPost => ({
  id,
  authorId: "ada",
  authorName: "Ada Okafor",
  kind: "workout",
  body: "Morning out.",
  likeCount: 0,
  repostCount: 0,
  createdAt: "2027-01-01T12:00:00.000Z",
  workout: { ...workout, durationMinutes: Math.ceil(workout.durationSeconds / 60) },
});

function Cards() {
  const repost: PublicPost = {
    id: "again",
    authorId: "ben",
    authorName: "Ben Reyes",
    kind: "repost",
    likeCount: 0,
    repostCount: 0,
    createdAt: "2027-01-01T13:00:00.000Z",
    repostOf: { postId: "loop", authorId: "ada", authorName: "Ada Okafor" },
    original: post("loop", samples[0]!.workout),
  };
  return (
    <div className="stack">
      {samples.map((s) => (
        <div key={s.id} className="dash" data-sample={s.id}>
          <PostCard post={post(s.id, s.workout)} commentsIn="sheet" />
        </div>
      ))}
      <div className="post-page" data-sample="page">
        <PostCard post={post("loop", samples[0]!.workout)} commentsIn="sheet" />
      </div>
      <div data-sample="repost">
        <PostCard post={repost} commentsIn="sheet" />
      </div>
      {/* The stand-in's own, to see a workout post being edited. */}
      <div className="dash" data-sample="mine">
        <PostCard post={{ ...post("mine", samples[0]!.workout), authorId: standIn.uid, authorName: "Sam Rivers" }} commentsIn="sheet" />
      </div>
      {/* Far enough down that its tiles wait until it is scrolled near. */}
      <div style={{ height: 1600 }} />
      <div className="dash" data-sample="far">
        <PostCard post={post("dateline", samples.find((s) => s.id === "dateline")!.workout)} commentsIn="sheet" />
      </div>
    </div>
  );
}

export function RouteMapPreview() {
  // Browser only: the cards show the reader's own units and times.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    for (const s of samples) keepRoute(standIn.uid, s.id, s.route);
    keepRoute(standIn.uid, "mine", samples[0]!.route);
    setReady(true);
  }, []);
  if (!ready) return null;
  return (
    <AuthContext.Provider value={{ user: standIn }}>
      <Cards />
    </AuthContext.Provider>
  );
}
