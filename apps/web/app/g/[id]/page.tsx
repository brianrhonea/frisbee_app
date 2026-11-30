import type { Metadata } from "next";
import { OpenInApp } from "@/components/OpenInApp";

export const metadata: Metadata = {
  title: { absolute: "You're invited to a community on Hylite" },
  description: "Open it in the Hylite app.",
  robots: { index: false },
};

type Props = { params: Promise<{ id: string }> };

export default async function Page({ params }: Props) {
  return <OpenInApp kind="g" id={(await params).id} />;
}
