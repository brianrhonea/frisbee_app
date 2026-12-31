"use client";
import type { ModerationAccess } from "@stall10/shared";
import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { ApiError, callApi, problem } from "@/lib/client";
import { useAuth } from "./AuthProvider";
import { PageNotFound } from "./PageNotFound";
import { ErrorNote } from "./StatusViews";

type Check = { uid: string; result: "staff" | "denied" | { error: string } };

/**
 * Its children for Hylite's staff only (the API reads the token's `staff`
 * claim). A visitor goes to log in and comes back to [next]; anyone else
 * gets the page an unknown address shows. Nothing about the page renders
 * until the API has said yes. This only hides the page: the API refuses
 * non-staff itself on every staff route.
 */
export function StaffOnly({ children, next }: { children: ReactNode; next: string }) {
  const { user } = useAuth();
  const router = useRouter();
  const [check, setCheck] = useState<Check | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (user === null) router.replace(`/sign-in?next=${encodeURIComponent(next)}`);
  }, [user, router, next]);

  useEffect(() => {
    if (!user) return;
    let live = true;
    const done = (result: Check["result"]) => live && setCheck({ uid: user.uid, result });
    callApi<ModerationAccess>(user, "/v1/me/moderation").then(
      (access) => done(access.staff === true ? "staff" : "denied"),
      // Refused is a no. Unreachable isn't: staff can try again.
      (e: unknown) => done(e instanceof ApiError && (e.status === 401 || e.status === 403) ? "denied" : { error: problem(e, "Couldn't open this page. Try again.") }),
    );
    return () => {
      live = false;
    };
  }, [user, tries]);

  const retry = useCallback(() => {
    setCheck(null);
    setTries((n) => n + 1);
  }, []);

  // An answer for whoever was signed in before doesn't count.
  const result = user && check?.uid === user.uid ? check.result : null;
  if (result === "staff") return <>{children}</>;
  if (result === "denied") return <PageNotFound />;
  return (
    <div className="page">
      {result ? <ErrorNote onRetry={retry}>{result.error}</ErrorNote> : <p className="muted" aria-busy="true">Loading…</p>}
    </div>
  );
}
