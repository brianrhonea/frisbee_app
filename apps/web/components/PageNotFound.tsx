import Link from "next/link";
import { GetTheApp } from "./GetTheApp";

/** What an unknown address shows, and a page the viewer may not know about (StaffOnly), so the two look the same. */
export function PageNotFound() {
  return (
    <GetTheApp title="Page not found">
      <p className="lead">It may have been removed, or it&apos;s only in the Hylite app.</p>
      <p>
        <Link className="btn btn-primary" href="/">
          Return home
        </Link>
      </p>
    </GetTheApp>
  );
}
