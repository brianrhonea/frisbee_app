import type { ReactNode } from "react";
import { type CoverSource, coverImage } from "@/lib/covers";
import { CoverImg } from "./CoverImg";
import "./ui.css";

/**
 * A profile or team header (the app's CoverHeader): a cover photo with the
 * picture or logo sitting on its lower edge, then the name, a line under it
 * and the actions (Edit profile, Follow). Without a cover photo a plain
 * token gradient stands in, so the layout never jumps.
 *
 * The cover is decoration (empty alt). Pass the picture as [avatar], an
 * Avatar or TeamLogo from this folder, ideally 88 px or more.
 */
export interface CoverHeaderProps {
  coverUrl?: string | null;
  /**
   * The effective cover: the photo, else the chosen design, else the default design for `docId`. Wins over
   * [coverUrl]. Pages without one (events) keep the plain band.
   */
  cover?: CoverSource;
  /** Without a cover photo: letters (initials) drawn faintly across the default band. Decoration only. */
  watermark?: string;
  avatar: ReactNode;
  title: ReactNode;
  /** @handle, place, kind. */
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** A CoverMenu drawn over the cover's top right corner. */
  menu?: ReactNode;
  /** Heading level of the name; the page's own h1 is the default. */
  as?: "h1" | "h2" | "h3";
  /** One compact card to the right of the name (it wraps under the name on narrow widths). */
  stats?: ReactNode;
  /** Edit mode: buttons over the cover's lower right ("Change cover"). */
  coverAction?: ReactNode;
  /** Edit mode: replaces the name and line under it (the inline inputs). */
  identity?: ReactNode;
  /** Under the name: a bio, a row of SummaryTiles. */
  children?: ReactNode;
}

export function CoverHeader({ coverUrl, cover, watermark, avatar, title, subtitle, actions, menu, stats, coverAction, identity, as: Heading = "h1", children }: CoverHeaderProps) {
  const image = cover ? coverImage(cover) : null;
  const plain = !image && !coverUrl;
  return (
    <header className="ui-cover">
      <div
        className={`ui-cover-photo${plain && watermark ? " ui-cover-default" : ""}`}
        data-initials={plain ? watermark : undefined}
        data-cover={image ? (image.kind === "photo" ? "photo" : `design:${image.id}`) : undefined}
        style={image?.fallback ? { background: image.fallback } : undefined}
      >
        {image ? (
          <CoverImg src={image.url} eager />
        ) : coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- a user's uploaded cover, already sized
          <img src={coverUrl} alt="" loading="lazy" />
        ) : null}
        {coverAction ? <div className="ui-cover-action">{coverAction}</div> : null}
      </div>
      {menu}
      <div className="ui-cover-body">
        <div className="ui-cover-avatar">{avatar}</div>
        <div className="ui-cover-actions">{actions}</div>
        <div className="ui-cover-id">
          {identity ? (
            <div className="ui-cover-text ui-cover-identity">{identity}</div>
          ) : (
            <div className="ui-cover-text">
              <Heading className="ui-cover-title">{title}</Heading>
              {subtitle ? <p className="ui-cover-sub">{subtitle}</p> : null}
            </div>
          )}
          {stats ? <div className="ui-cover-stats">{stats}</div> : null}
        </div>
        {children ? <div className="ui-cover-extra">{children}</div> : null}
      </div>
    </header>
  );
}
