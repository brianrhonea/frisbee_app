import type { ReactNode } from "react";
import { StatusPill, type StatusTone } from "@/components/ui/StatusPill";
import "./dashboard.css";

/** Dashboard status pill: the shared StatusPill with a dot, check or alert option. */
export function DashStatusPill({ tone = "neutral", children, icon }: { tone?: StatusTone; children: ReactNode; icon?: "check" | "dot" | "alert" }) {
  return (
    <StatusPill tone={tone} icon={icon}>
      {children}
    </StatusPill>
  );
}

/** "Live" with a pulsing dot (the dot is decorative; the word carries it). */
export function LivePill({ label = "Live" }: { label?: string }) {
  return (
    <StatusPill tone="live" icon="dot" className="dash-live-pill">
      {label}
    </StatusPill>
  );
}

/** "You're hosting" badge for the organiser. */
export function HostBadge({ label = "You're hosting" }: { label?: string }) {
  return (
    <StatusPill tone="accent" icon="check">
      {label}
    </StatusPill>
  );
}
