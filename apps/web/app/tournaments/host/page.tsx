import type { Metadata } from "next";
import { MembersOnly } from "@/components/MembersOnly";
import { HostEvent } from "@/components/tournaments/HostEvent";

export const metadata: Metadata = { title: "Host an event" };

type Props = { searchParams: Promise<{ type?: string | string[] }> };

/** Pick what to host and which of your teams or groups hosts it. `?type=` picks the kind of event first. */
export default async function HostEventPage({ searchParams }: Props) {
  const q = await searchParams;
  const type = Array.isArray(q.type) ? q.type[0] : q.type;
  return (
    <div className="page">
      <header className="page-head">
        <h1>Host an event</h1>
      </header>
      <MembersOnly next="/tournaments/host" what="Sign up free or log in to host a tournament or league.">
        <HostEvent initialType={type} />
      </MembersOnly>
    </div>
  );
}
