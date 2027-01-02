"use client";
import { onAuthStateChanged, type User } from "firebase/auth";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { firebaseAuth } from "@/lib/firebase";
import { clearDrafts } from "@/lib/drafts";
import { clearNearby } from "@/lib/nearbyPrefs";
import { forgetRoutes } from "@/lib/routeCache";
import { clearMemberCaches } from "@/lib/swrCache";
import { warmApi } from "@/lib/warmApi";

interface AuthState {
  /** undefined while Firebase restores the session; null when signed out. */
  user: User | null | undefined;
}

/** Exported for the development preview pages, which supply a stand-in member. */
export const AuthContext = createContext<AuthState>({ user: undefined });

/** Who is signed in on this browser (Firebase Auth keeps the session). */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  // Wake the API while the page loads (once per 5 minutes per tab; never blocks).
  useEffect(() => warmApi(), []);
  useEffect(() => {
    const auth = firebaseAuth();
    if (!auth) {
      clearMemberCaches(null);
      clearNearby(null);
      setUser(null);
      return;
    }
    // Whoever signs out (Log out, deleting the account, a revoked session)
    // leaves no unsent drafts behind on this browser.
    let last: string | null = null;
    return onAuthStateChanged(auth, (next) => {
      if (last && last !== next?.uid) {
        clearDrafts(last);
        // Workout routes read for them are forgotten.
        forgetRoutes();
      }
      // Saved answers (lib/swrCache) of anyone but the member now signed in go too.
      clearMemberCaches(next?.uid ?? null);
      // The chosen place and distance ("Near you") too.
      clearNearby(next?.uid ?? null);
      last = next?.uid ?? null;
      setUser(next);
    });
  }, []);
  return <AuthContext.Provider value={{ user }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
