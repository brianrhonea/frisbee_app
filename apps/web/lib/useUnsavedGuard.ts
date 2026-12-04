"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useConfirm } from "@/components/ui/ConfirmDialog";

/**
 * While [dirty], asks before the page is left and the edits lost: closing or reloading the tab and
 * typing another address (the browser's own prompt, `beforeunload`), following a link inside the site,
 * and the Back button (asked through the site dialog). Next's router has no "leaving" event,
 * so in-site links are caught in the capture phase and sent on with `router.push` once allowed.
 */
export function useUnsavedGuard(dirty: boolean, message = "You have unsaved changes. Leave without saving them?"): void {
  const router = useRouter();
  const askConfirm = useConfirm();
  const ask = useRef(askConfirm);
  ask.current = askConfirm;
  const push = useRef(router.push);
  push.current = router.push;

  useEffect(() => {
    if (!dirty) return;
    const leave = () => ask.current({ title: "Discard changes?", message, confirmLabel: "Discard", cancelLabel: "Keep editing", destructive: true });

    const beforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      e.preventDefault();
      e.stopPropagation();
      void leave().then((ok) => ok && push.current(`${url.pathname}${url.search}${url.hash}`));
    };
    // Back: park one extra history entry, so a Back press stays on this page until the member agrees. (After saving, that entry stays: one extra Back press lands on this same page.)
    window.history.pushState(null, "", window.location.href);
    const popState = () => {
      void leave().then((ok) => {
        if (ok) {
          window.removeEventListener("popstate", popState);
          window.history.back();
        } else {
          window.history.pushState(null, "", window.location.href);
        }
      });
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    window.addEventListener("popstate", popState);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
      window.removeEventListener("popstate", popState);
    };
  }, [dirty, message]);
}
