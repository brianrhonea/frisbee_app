import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ComposerPreview } from "@/components/workout/ComposerPreview";

// The composer with a stand-in member, for the browser tests and review (the real one needs a signed-in
// member; the tests answer the API calls themselves). Development and test builds only.
// The composer only with `?member`: it calls the API, which the test that opens every page doesn't answer.
export const metadata: Metadata = { title: "Composer (preview)", robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ member?: string }> };

export default async function Page({ searchParams }: Props) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="page">
      <header className="page-head">
        <h1>Composer</h1>
      </header>
      {(await searchParams).member === undefined ? <a href="?member=1">Show the composer</a> : <ComposerPreview />}
    </div>
  );
}
