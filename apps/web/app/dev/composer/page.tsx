import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ComposerPreview } from "@/components/workout/ComposerPreview";

// The composer with a stand-in member, for the browser tests and review (the real one needs a signed-in
// member; the tests answer the API calls themselves). Development and test builds only.
export const metadata: Metadata = { title: "Composer (preview)", robots: { index: false, follow: false } };

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="page">
      <header className="page-head">
        <h1>Composer</h1>
      </header>
      <ComposerPreview />
    </div>
  );
}
