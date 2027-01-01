import type { Metadata } from "next";

// The list opens over the profile (layout.tsx). Never indexed.
export const metadata: Metadata = { title: "Following on Hylite", robots: { index: false, follow: false } };

export default function Following() {
  return null;
}
