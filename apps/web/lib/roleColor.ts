/** A Flutter ARGB color as CSS; null for none. */
export function roleCss(color: number | undefined): string | null {
  if (!color) return null;
  return `#${(color & 0xffffff).toString(16).padStart(6, "0")}`;
}

/** The color of [uid]'s highest role that has one (the app's nameColorOf); [roles] top first. */
export function nameColorOf(roles: { id: string; color?: number }[], memberRoles: Record<string, string[]> | undefined, uid: string | undefined): string | null {
  const held = new Set(memberRoles?.[uid ?? ""] ?? []);
  return roleCss(roles.find((r) => held.has(r.id) && r.color)?.color);
}
