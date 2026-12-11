"use client";
import { useState } from "react";
import { NavIcon } from "./NavIcons";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

/** A post's address on this site, for sharing outside Hylite. */
export const postUrl = (id: string) => new URL(`/posts/${encodeURIComponent(id)}`, siteUrl).toString();

/** A player's page on this site, for sharing (the app shares the same link). */
export const playerUrl = (uid: string) => new URL(`/players/${encodeURIComponent(uid)}`, siteUrl).toString();

/** A hosted tournament or league's public page, for sharing (the app shares the same link). */
export const tournamentUrl = (id: string) => new URL(`/tournaments/${encodeURIComponent(id)}`, siteUrl).toString();

/**
 * Shares [url] with the device's share sheet where there is one (phones,
 * some desktops), otherwise copies it. Says what happened: "copied" when
 * the link went to the clipboard (or a prompt), so the caller can tell the
 * person.
 */
export async function shareLink(url: string, title: string): Promise<"shared" | "copied" | "cancelled"> {
  try {
    if (typeof navigator.share === "function") {
      await navigator.share({ title, url });
      return "shared";
    }
  } catch (e) {
    // Closing the share sheet isn't an error worth showing.
    if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
  }
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    window.prompt("Copy this link:", url);
  }
  return "copied";
}

/**
 * Shares [url] with the device's share sheet where there is one (phones,
 * some desktops), otherwise copies it.
 */
export function ShareButton({
  url,
  title = "A post on Hylite",
  className = "post-action",
  label = "Share",
  iconOnly = false,
  iconSize = 18,
}: {
  url: string;
  title?: string;
  className?: string;
  /** The button's word ("Send" in a post's footer). */
  label?: string;
  /** The icon alone (a narrow footer); the name stays in aria-label. */
  iconOnly?: boolean;
  /** The icon's size in px (a post footer's actions all use 20). */
  iconSize?: number;
}) {
  const [copied, setCopied] = useState(false);

  async function share() {
    if ((await shareLink(url, title)) === "copied") {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <button type="button" className={className} onClick={() => void share()} title="Share or copy the link" aria-label={iconOnly ? (copied ? "Link copied" : label) : undefined}>
      <NavIcon name="share" size={iconSize} />
      {iconOnly ? null : <span className="post-action-label">{copied ? "Link copied" : label}</span>}
    </button>
  );
}
