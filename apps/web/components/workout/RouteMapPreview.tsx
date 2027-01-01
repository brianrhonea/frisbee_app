"use client";
// The preview page's made-up recorded workouts (app/dev/route-map): no member, no database.
import { useState } from "react";
import type { Point, RouteData } from "@/lib/routeMap";
import { RecordedBox, useNear } from "./RecordedWorkout";

const loop: Point[] = Array.from({ length: 49 }, (_, i) => {
  const a = (i / 52) * 2 * Math.PI;
  return [39.7024 + 0.0068 * Math.cos(a), -104.9697 + 0.0031 * Math.sin(a)];
});

const samples: Array<{ id: string; route: RouteData; workout: { activity: string; durationSeconds: number; distanceKm?: number; effort?: number } }> = [
  { id: "loop", route: { points: loop, elevationGainM: 42 }, workout: { activity: "run", durationSeconds: 1458, distanceKm: 3.56, effort: 7 } },
  { id: "short", route: { points: [[39.7, -104.97], [39.70003, -104.97002]] }, workout: { activity: "walk", durationSeconds: 12 } },
  { id: "long", route: { points: [[39.74, -104.99], [39.1, -94.58], [41.88, -87.63], [40.71, -74.0]] }, workout: { activity: "ride", durationSeconds: 86000, distanceKm: 990 } },
  { id: "dateline", route: { points: [[-16.78, 179.97], [-16.79, 179.995], [-16.8, -179.99], [-16.81, -179.965]] }, workout: { activity: "hike", durationSeconds: 5400, distanceKm: 8 } },
];

function Sample({ route, workout }: (typeof samples)[number]) {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const near = useNear(slot);
  return <RecordedBox workout={workout} route={route} near={near} slot={setSlot} />;
}

export function RouteMapPreview() {
  return (
    <div className="stack">
      {samples.map((s) => (
        <article key={s.id} className="card post" data-sample={s.id}>
          <Sample {...s} />
        </article>
      ))}
      {/* Far enough down that its tiles wait until it is scrolled near. */}
      <div style={{ height: 1600 }} />
      <article className="card post" data-sample="far">
        <Sample {...samples[0]!} />
      </article>
    </div>
  );
}
