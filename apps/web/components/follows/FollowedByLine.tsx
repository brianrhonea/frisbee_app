"use client";
import type { FollowedBy, FollowPerson } from "@stall10/shared";
import Link from "next/link";
import { useEffect, useState } from "react";
import { followListHref, noteListOpened } from "@/lib/followList";
import { callApi } from "@/lib/client";
import { useAuth } from "../AuthProvider";
import { Avatar } from "../Avatar";
import "./follows.css";

/**
 * "Followed by a, b and N others you follow" under someone else's name (`/v1/players/:uid/followed-by`).
 * Opens their followers when [canOpen], else plain text (a private profile the member can't open). Shows
 * nothing while loading, when there is nobody and on any error (a block, or a server without the route).
 */
export function FollowedByLine({ uid, canOpen }: { uid: string; canOpen: boolean }) {
  const { user } = useAuth();
  const key = user && user.uid !== uid ? `${user.uid}|${uid}` : null;
  const [found, setFound] = useState<{ key: string; value: FollowedBy } | null>(null);
  useEffect(() => {
    setFound(null);
    if (!user || !key) return;
    let live = true;
    (async () => {
      const value = await callApi<FollowedBy>(user, `/v1/players/${encodeURIComponent(uid)}/followed-by`);
      if (live && Array.isArray(value?.people)) setFound({ key, value });
      // Any failure leaves the line out.
    })().catch(() => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- [key] stands for the member and the player.
  }, [key]);

  if (!found || found.key !== key || found.value.people.length === 0) return null;
  const { people, count } = found.value;
  const names = people.slice(0, 2);
  const others = count - names.length;
  const name = (p: FollowPerson) => <b key={p.uid}>{p.username || p.name}</b>;
  const inner = (
    <>
      <span className="followed-by-faces" aria-hidden="true">
        {people.slice(0, 3).map((p) => (
          <Avatar key={p.uid} name={p.name} url={p.photoUrl ?? undefined} size={24} />
        ))}
      </span>
      <span>
        Followed by {name(names[0]!)}
        {names[1] && (
          <>
            {others > 0 ? ", " : " and "}
            {name(names[1])}
          </>
        )}
        {others > 0 && (
          <>
            {" "}
            and <b>{others === 1 ? "1 other" : `${others} others`}</b> you follow
          </>
        )}
      </span>
    </>
  );
  return canOpen ? (
    <Link className="followed-by" href={followListHref(uid, "followers", false)} scroll={false} onClick={() => noteListOpened(uid)}>
      {inner}
    </Link>
  ) : (
    <p className="followed-by">{inner}</p>
  );
}
