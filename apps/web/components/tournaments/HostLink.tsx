import Link from "next/link";

/** The host fields an event carries (TournamentDoc, PublicHostedCard). */
export interface HostFields {
  hostId?: string;
  hostName?: string | null;
  hostOfficial?: boolean | null;
  /** Server-set, only for a hidden official organization: it has no team page. */
  hostHidden?: boolean | null;
}

/** The "verified" mark for an official host (the same one the event lists show). */
export function VerifiedBadge() {
  return (
    <span className="hosted-official" title="Hosted by Hylite">
      {" "}
      Hylite verified
    </span>
  );
}

/**
 * An event's host. An ordinary or visible official host links to its team page; a hidden official host
 * (hostHidden) has no page, so its name and verified badge are plain text and nothing links or reads the team.
 */
export function HostName({ host }: { host: HostFields }) {
  const name = host.hostName ?? "";
  if (host.hostHidden) {
    return (
      <>
        {name}
        {host.hostOfficial ? <VerifiedBadge /> : null}
      </>
    );
  }
  return host.hostId ? <Link href={`/teams/${encodeURIComponent(host.hostId)}`}>{name}</Link> : <>{name}</>;
}

/** "Also on {host}'s page": the News tab's pointer to the host's team page. Nothing for a hidden host. */
export function AlsoOnHostPage({ host }: { host: HostFields }) {
  if (host.hostHidden || !host.hostId) return null;
  return (
    <small className="muted">
      Also on <Link href={`/teams/${encodeURIComponent(host.hostId)}`}>{host.hostName ?? "The host"}&apos;s page</Link>.
    </small>
  );
}
