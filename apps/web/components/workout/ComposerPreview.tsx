"use client";
// The preview page's stand-in member (app/dev/composer): no account, its token means nothing to any server.
import type { User } from "firebase/auth";
import { useEffect, useState } from "react";
import { AuthContext } from "../AuthProvider";
import { Composer } from "../Composer";

const standIn = { uid: "preview", displayName: "Sam Rivers", getIdToken: async () => "preview-token" } as unknown as User;

export function ComposerPreview() {
  // Browser only: the composer picks a new post id and prompt each time it mounts.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return null;
  return (
    <AuthContext.Provider value={{ user: standIn }}>
      <section className="card composer-card">
        <Composer />
      </section>
    </AuthContext.Provider>
  );
}
