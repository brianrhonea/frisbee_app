import type { Metadata } from "next";
import { StaffTools } from "@/components/StaffTools";

// No title: it's in the page everyone is sent, staff or not.
export const metadata: Metadata = { robots: { index: false } };

/** Hylite staff's review queue and payments (the `staff` claim; firebase/scripts/set-staff.mjs). */
export default function StaffPage() {
  return <StaffTools />;
}
