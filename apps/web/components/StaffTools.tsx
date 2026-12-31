"use client";
import { StaffPayments } from "./payments/StaffPayments";
import { StaffOnly } from "./StaffOnly";
import { StaffQueue } from "./StaffQueue";

/** The staff page. A client component whole: written in the server page, its headings would be in the HTML everyone is sent. */
export function StaffTools() {
  return (
    <StaffOnly next="/staff">
      <div className="page">
        <header className="page-head">
          <h1>Reports</h1>
        </header>
        <StaffQueue />
        <h2 className="section-title">Payments</h2>
        <StaffPayments />
      </div>
    </StaffOnly>
  );
}
