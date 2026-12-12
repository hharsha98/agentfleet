import Link from "next/link";

const SELF_HOST_URL = "https://github.com/hharsha98/agentfleet/blob/main/docs/DEPLOY.md";
const LINK = "underline underline-offset-4 hover:text-foreground";

// Always ONE line of a fixed height (--demo-banner-h, globals.css), so the
// chat page can subtract it exactly. The full sentence used to wrap to four
// lines on a phone and push the chat composer below the screen; narrow
// screens now get the short version.
export function DemoBanner() {
  return (
    <div
      role="status"
      className="flex h-[var(--demo-banner-h)] items-center justify-center overflow-hidden whitespace-nowrap border-b border-hairline bg-surface-2 px-4 text-xs text-muted"
    >
      {/* Phones: short enough to fit one line even on a 360 px screen. */}
      <span className="truncate sm:hidden">
        Public demo with a daily token cap.{" "}
        <Link href={SELF_HOST_URL} className={LINK}>
          Self-host
        </Link>{" "}
        your own.
      </span>
      <span className="hidden truncate sm:inline xl:hidden">
        Shared public demo with a daily token cap.{" "}
        <Link href={SELF_HOST_URL} className={LINK}>
          Self-host
        </Link>{" "}
        for a private fleet.
      </span>
      <span className="hidden truncate xl:inline">
        Shared public demo: every visitor is{" "}
        <span className="text-foreground">demo@agentfleet.local</span> with a daily
        token cap. Publish on{" "}
        <Link href="/agents" className={LINK}>
          Demo sandbox
        </Link>
        , or{" "}
        <Link href={SELF_HOST_URL} className={LINK}>
          self-host
        </Link>{" "}
        for a private fleet.
      </span>
    </div>
  );
}
