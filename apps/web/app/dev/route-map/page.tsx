import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RouteMapPreview } from "@/components/workout/RouteMapPreview";

// Route maps on made-up routes, for the browser tests and review. Development and test builds only.
// The maps only with `?show`: they ask OpenStreetMap for tiles, which the test that opens every page mustn't.
export const metadata: Metadata = { title: "Route maps (preview)", robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ show?: string }> };

export default async function Page({ searchParams }: Props) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="page">
      <header className="page-head">
        <h1>Route maps</h1>
      </header>
      {(await searchParams).show === undefined ? <a href="?show=1">Show the maps</a> : <RouteMapPreview />}
    </div>
  );
}
