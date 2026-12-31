"use client";
import { useState } from "react";

/**
 * A cover picture (decoration, empty alt). If it can't load (offline, a missing file) it is hidden, so the
 * colour behind it stays; a new address tries again. It loads lazily (cards far down a list), unless
 * [eager] (a page's own header, above the fold).
 */
export function CoverImg({ src, eager = false }: { src: string; eager?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === src) return null;
  // eslint-disable-next-line @next/next/no-img-element -- a hosted cover, already sized
  return <img src={src} alt="" decoding="async" loading={eager ? "eager" : "lazy"} onError={() => setFailed(src)} />;
}
