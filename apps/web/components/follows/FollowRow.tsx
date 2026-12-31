"use client";
import type { FollowPerson, FollowRelation } from "@stall10/shared";
import Link from "next/link";
import { profileHref } from "@/lib/followList";
import { Avatar } from "../Avatar";
import { Button } from "../ui/Button";
import { CoverMenu } from "../ui/CoverMenu";

function Lock() {
  return (
    <>
      <svg className="follow-lock" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="5" y="11" width="14" height="10" rx="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
      <span className="sr-only">, private profile</span>
    </>
  );
}

/**
 * One person: photo, name, lock and @username (the row opens their profile), then what the member can do.
 * [remove] is for your own followers: a Remove button when you follow each other, else a "…" menu beside Follow.
 */
export function FollowRow({
  person,
  relation,
  remove,
  onFollow,
  onUnfollow,
  onCancelRequest,
  onRemove,
}: {
  person: FollowPerson;
  relation: FollowRelation;
  remove?: "button" | "menu";
  onFollow: () => void;
  onUnfollow: () => void;
  onCancelRequest: () => void;
  onRemove: () => void;
}) {
  const name = person.name || person.username || "Player";
  return (
    <li className="follow-row">
      <Link className="follow-who" href={profileHref(person.uid)}>
        <Avatar name={name} url={person.photoUrl ?? undefined} size={44} />
        <span className="follow-names">
          <b>
            {name}
            {person.private && <Lock />}
          </b>
          {person.username && <small>@{person.username}</small>}
        </span>
      </Link>
      <span className="follow-row-actions">
        {remove === "button" ? (
          <Button size="small" aria-label={`Remove ${name}`} onClick={onRemove}>
            Remove
          </Button>
        ) : relation === "self" ? null : (
          // One button that changes, so the keyboard stays on it.
          <Button
            size="small"
            variant={relation === "none" ? "primary" : undefined}
            className={relation === "requested" ? "follow-requested" : undefined}
            aria-label={`${relation === "none" ? "Follow" : relation === "following" ? "Following" : "Requested"} ${name}`}
            title={relation === "requested" ? "Take back your request" : relation === "following" ? "Unfollow" : undefined}
            onClick={relation === "none" ? onFollow : relation === "following" ? onUnfollow : onCancelRequest}
          >
            {relation === "none" ? "Follow" : relation === "following" ? "Following" : "Requested"}
          </Button>
        )}
        {remove === "menu" && <CoverMenu variant="inline" label={`More options for ${name}`} items={[{ id: "remove", label: "Remove follower", danger: true, onSelect: onRemove }]} />}
      </span>
    </li>
  );
}
