import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HostPicker, type HostOption } from "@/components/tournaments/HostEvent";

// The Host an event page with synthetic hosts, for the browser tests and review
// (the real page needs a signed-in member). Development and test builds only.
// `?hosts=none` shows the empty state, `?official=0` leaves out the official host.
export const metadata: Metadata = { title: "Host an event (preview)", robots: { index: false, follow: false } };

const hosts: HostOption[] = [
  { id: "hylite", name: "Hylite Events", kind: "organization", official: true, subtitle: "Official event" },
  { id: "t1", name: "Atlas Ultimate", kind: "team", official: false, subtitle: "Club team · Open" },
  { id: "t2", name: "Brickyard", kind: "team", official: false, subtitle: "College team · Women" },
  { id: "o1", name: "Lincoln High", kind: "organization", official: false, subtitle: "School or club" },
  { id: "c1", name: "Sunday Pickup", kind: "community", official: false, subtitle: "Pickup community" },
];

type Props = { searchParams: Promise<{ hosts?: string; official?: string; type?: string }> };

export default async function Page({ searchParams }: Props) {
  if (process.env.NODE_ENV === "production") notFound();
  const q = await searchParams;
  const list = q.hosts === "none" ? [] : q.official === "0" ? hosts.filter((h) => !h.official) : hosts;
  return (
    <div className="page">
      <header className="page-head">
        <h1>Host an event</h1>
      </header>
      <HostPicker hosts={list} initialType={q.type} />
    </div>
  );
}
