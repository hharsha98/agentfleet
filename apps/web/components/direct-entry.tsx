"use client";

// On the open demo there is nothing to sign in to, so a link into the app opens
// it right away: the click signs the visitor in as the shared guest and goes to
// the page the link names. A new tab, or a browser without scripts, still takes
// the normal way through the sign-in page.

import { useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";

import { isInsidePath } from "@/lib/inside-path";

export function DirectEntry({ enter }: { enter: (form: FormData) => Promise<void> }) {
  const form = useRef<HTMLFormElement>(null);
  const to = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest("a[href]") : null;
      const href = link?.getAttribute("href") ?? "";
      if (!isInsidePath(href) || !form.current || !to.current) return;
      e.preventDefault();
      to.current.value = href;
      form.current.requestSubmit();
    }
    // Capture phase: before the link's own handler.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return (
    <form ref={form} action={enter}>
      <input ref={to} type="hidden" name="to" defaultValue="/home" />
      <Opening />
    </form>
  );
}

function Opening() {
  const { pending } = useFormStatus();
  return (
    <p
      role="status"
      className={
        pending
          ? "fixed bottom-8 left-1/2 z-[60] flex items-center gap-2.5 rounded-full border border-white/15 bg-surface-2 px-5 py-2.5 text-sm text-foreground shadow-lg [transform:translateX(-50%)]"
          : "sr-only"
      }
    >
      {pending ? (
        <>
          <span aria-hidden className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/25 border-t-white motion-reduce:animate-none" />
          Opening the demo
        </>
      ) : null}
    </p>
  );
}
