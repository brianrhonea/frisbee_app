"use client";
// A workout recorded with GPS, as the app's post shows it: the route map (members only), the activity and the
// numbers. [children]: the exercises.
import { type PublicWorkout, type WorkoutActivity, workoutActivityLabels } from "@stall10/shared";
import { type ReactNode, useEffect, useState } from "react";
import { useAuth } from "../AuthProvider";
import { useBlocks } from "@/lib/moderation";
import { type DistanceUnit, mapLabel, mapHeight, type RouteData, unitFor, workoutStats } from "@/lib/routeMap";
import { RouteMap } from "./RouteMap";
import { useRoute } from "./useRoute";
import "./route_map.css";

/** True once [el] is on the screen or close to it. */
export function useNear(el: Element | null): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!el || near) return;
    if (typeof IntersectionObserver === "undefined") return setNear(true);
    const watch = new IntersectionObserver((seen) => seen.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "200px" });
    watch.observe(el);
    return () => watch.disconnect();
  }, [el, near]);
  return near;
}

export function RecordedWorkout({ postId, workout, children }: { postId: string; workout: PublicWorkout & { durationSeconds: number }; children?: ReactNode }) {
  const { user } = useAuth();
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const near = useNear(slot);
  // Only ever what this reads, never anything on the post the server sent: a visitor gets no route.
  // The rules don't know about blocks, and a card can show before the block list arrives (the post page's public
  // copy): read nothing until it has, so a blocked author's route is never fetched. The card hides itself then.
  const { loaded } = useBlocks(user);
  const route = useRoute(user?.uid, postId, near && loaded);
  return (
    <RecordedBox workout={workout} route={route} near={near} slot={setSlot}>
      {children}
    </RecordedBox>
  );
}

/** The box itself. The map's space is kept from the start, so nothing moves when it arrives. */
export function RecordedBox({
  workout,
  route,
  near,
  slot,
  children,
}: {
  workout: PublicWorkout & { durationSeconds: number };
  route: RouteData | null | undefined;
  near: boolean;
  slot?: (el: HTMLDivElement | null) => void;
  children?: ReactNode;
}) {
  // The visitor's region is known in the browser only.
  const [unit, setUnit] = useState<DistanceUnit>("km");
  useEffect(() => setUnit(unitFor(navigator.language)), []);
  const activity = workout.activity ? (workoutActivityLabels[workout.activity as WorkoutActivity] ?? workout.activity) : "Workout";
  return (
    <div className="post-box recorded">
      {route !== null && (
        <div ref={slot} className="route-slot" style={{ height: mapHeight }}>
          {route && near && <RouteMap points={route.points} label={mapLabel(workout, unit)} />}
        </div>
      )}
      <div className="recorded-body">
        <span className="recorded-kind">{activity}</span>
        <dl className="recorded-stats">
          {workoutStats(workout, unit, route?.elevationGainM).map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {children}
      </div>
    </div>
  );
}
