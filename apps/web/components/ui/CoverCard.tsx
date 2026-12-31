import Link from "next/link";
import type { ReactNode } from "react";
import type { CoverSource } from "@/lib/covers";
import { CoverStrip } from "./CoverStrip";
import "./cover-card.css";

/**
 * A person, team, group or club on a search or list page, with its cover across the top (the app's
 * CoverCard). The name, picture, line under it and action sit on the card surface, never on the artwork.
 *
 * The whole card is one link (its name is the link's text; the strip is decoration). A [trailing] control
 * (Join, Joined, Requested) keeps its own target above the link and wraps below the text at large text sizes.
 *
 * [cover] is given only where the data carries the cover fields; without it the card has no strip and the
 * same body, so a list can mix both. Use ListRow for compact lists (members, following, pickers).
 */
export interface CoverCardProps {
  href: string;
  title: ReactNode;
  subtitle?: ReactNode;
  /** The picture: an Avatar or TeamLogo. */
  leading?: ReactNode;
  /** A control or pill at the end (kept outside the link). */
  trailing?: ReactNode;
  cover?: CoverSource | null;
}

export function CoverCard({ href, title, subtitle, leading, trailing, cover }: CoverCardProps) {
  return (
    <div className="cover-card">
      {cover ? <CoverStrip cover={cover} /> : null}
      <div className="cover-card-body">
        {leading ? <span className="cover-card-lead">{leading}</span> : null}
        <span className="cover-card-text">
          <Link className="cover-card-link" href={href}>
            {title}
          </Link>
          {subtitle ? <span className="cover-card-sub">{subtitle}</span> : null}
        </span>
        {trailing ? <span className="cover-card-trailing">{trailing}</span> : null}
      </div>
    </div>
  );
}
