import { allowsJoinRequests, isYouthTeam, publicPageOn, rosterIsPublic } from "@stall10/shared";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { AllTeamsLink } from "@/components/team/AllTeamsLink";
import { ForVisitors } from "@/components/ForVisitors";
import { InviteProvider } from "@/components/team/InviteDialog";
import { SectionGate } from "@/components/team/SectionGate";
import { InviteOnlyHint, TeamAbout, TeamAddress, TeamBannerActions, TeamHeadBadge, TeamMeta, TeamNameText } from "@/components/team/TeamBanner";
import { TeamProvider } from "@/components/team/TeamContext";
import { TeamNav } from "@/components/team/TeamNav";
import { TeamCoverHeader } from "@/components/team/TeamCoverHeader";
import { listingSubtitle } from "@/lib/site";
import { loadTeam } from "@/lib/teamPage";
import "@/components/team/team_hub.css";

type Props = { params: Promise<{ teamId: string }>; children: ReactNode };

export async function generateMetadata({ params }: Omit<Props, "children">): Promise<Metadata> {
  const { team } = await loadTeam((await params).teamId);
  const name = team.name || "A team";
  return {
    title: { default: name, template: `%s · ${name} — Hylite` },
    description: team.description?.slice(0, 200) || `${name} on Hylite. ${listingSubtitle(team)}`.trim(),
  };
}

/**
 * A team or group's hub (spec §4): a compact header as in the app (the
 * initials badge, the name, a meta line with the member count, a two-line
 * description; Invite for member managers, Message, Settings), its
 * sections as tabs, the open section below. Server-rendered from the public page,
 * so visitors and search engines see it; members get live sections. One
 * invite dialog (InviteProvider) serves the whole hub.
 */
export default async function TeamLayout({ params, children }: Props) {
  const { teamId } = await params;
  const { team } = await loadTeam(teamId);
  const name = team.name || "Team";
  const kind = team.kind ?? "team";
  const group = kind !== "team";
  // isPrivateGroup in the rules: a group that approves joins.
  const privateGroup = group && team.requiresApproval === true;
  // A team whose "Public team page" is off (publicPageOn): its card only.
  const privatePage = !group && !publicPageOn(team);
  const subtitle = listingSubtitle(team);
  // "Allow join requests" (F26): outsiders may ask to join this team.
  const joinRequests = !group && allowsJoinRequests(team);

  return (
    <TeamProvider teamId={teamId} name={name} kind={kind} privateGroup={privateGroup} privatePage={privatePage} joinRequests={joinRequests} youth={isYouthTeam(team)} publicRoster={rosterIsPublic(team)}>
      <InviteProvider>
        <div className="page page-wide team-hub">
          <AllTeamsLink />
          <div className="team-banner team-head">
            <TeamCoverHeader variant="team" coverPreset={team.coverPreset} avatar={<TeamHeadBadge size={152} />} title={<TeamNameText />} actions={<TeamBannerActions />}>
              <TeamMeta subtitle={subtitle} />
              <TeamAddress address={team.location?.address} />
              {team.description && <TeamAbout text={team.description} />}
              <InviteOnlyHint />
            </TeamCoverHeader>
          </div>
          <ForVisitors>
            <div className="cta-card">
              <p>{group ? "Join this community on Hylite." : "Follow this team and keep up with its season on Hylite."}</p>
              <Link className="btn btn-primary btn-small" href={`/sign-up?next=${encodeURIComponent(`/teams/${teamId}`)}`}>
                {group ? "Sign up to join" : "Sign up free"}
              </Link>
            </div>
          </ForVisitors>
          <TeamNav />
          <div className="team-section">
            <SectionGate>{children}</SectionGate>
          </div>
        </div>
      </InviteProvider>
    </TeamProvider>
  );
}
