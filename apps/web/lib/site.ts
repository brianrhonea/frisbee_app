// Site-wide constants. Store URLs are placeholders, as in
// firebase/hosting/about.html and join.html; keep them in step.

export const storeLinks = {
  appStore: "https://apps.apple.com/",
  playStore: "https://play.google.com/store/apps",
  /** False until the URLs point at the real listings; buttons say "Coming soon". */
  live: false,
} as const;

/** The app's own URL scheme (InviteLinks.scheme in the app). */
export const appScheme = "stall10";

export const siteName = "Hylite";

export const divisionLabels: Record<string, string> = {
  mixed: "Mixed",
  open: "Open",
  women: "Women",
  masters: "Masters",
};

export const levelLabels: Record<string, string> = {
  club: "Club",
  college: "College",
  youth: "Youth",
  league: "League",
  pickup: "Pickup",
};

const kindLabels: Record<string, string> = {
  team: "Team",
  community: "Pickup community",
  organization: "School or club",
};

/** "Open · Club · Austin" for a team or group. */
export function listingSubtitle(t: { kind?: string; division?: string; level?: string; city?: string }): string {
  return [listingDetails(t), t.city].filter(Boolean).join(" · ");
}

/** listingSubtitle without the city: "Mixed · Club", or "Pickup community". */
export function listingDetails(t: { kind?: string; division?: string; level?: string }): string {
  const parts = t.kind && t.kind !== "team" ? [kindLabels[t.kind]] : [divisionLabels[t.division ?? ""], levelLabels[t.level ?? ""]];
  return parts.filter(Boolean).join(" · ");
}
