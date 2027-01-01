import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NearYouPreview } from "@/components/near/NearYouPreview";

// "Near you" and its privacy switch with a stand-in member, for the browser tests and review (the real ones
// need a signed-in member; the tests answer the API calls themselves). Development and test builds only.
// `?location=Denver, CO` is the stand-in's profile Location.
export const metadata: Metadata = { title: "Near you (preview)", robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ location?: string }> };

export default async function Page({ searchParams }: Props) {
  if (process.env.NODE_ENV === "production") notFound();
  const { location = "" } = await searchParams;
  return (
    <div className="page">
      <header className="page-head">
        <h1>Discover</h1>
      </header>
      <NearYouPreview location={location} />
    </div>
  );
}
