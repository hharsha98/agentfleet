import Link from "next/link";

const SELF_HOST_URL = "https://github.com/hharsha98/agentfleet/blob/main/docs/DEPLOY.md";
const LINK = "underline underline-offset-4 hover:text-foreground";

// Always ONE line of a fixed height (--demo-banner-h, globals.css), so the
// chat page can subtract it exactly. Narrow screens get the short sentence.
export function DemoBanner() {
  return (
    <div
      role="status"
      className="flex h-[var(--demo-banner-h)] items-center justify-center overflow-hidden whitespace-nowrap border-b border-hairline bg-surface-2 px-4 text-xs text-muted"
    >
      <span className="truncate sm:hidden">Open demo. Tap anything, nothing can break.</span>
      <span className="hidden truncate sm:inline lg:hidden">
        This is the open demo. Click anything, nothing can break.{" "}
        <Link href={SELF_HOST_URL} className={LINK}>
          Run your own copy
        </Link>
      </span>
      <span className="hidden truncate lg:inline">
        This is the open demo. Click anything, nothing can break. Everyone shares one daily AI allowance.{" "}
        <Link href={SELF_HOST_URL} className={LINK}>
          Run your own copy
        </Link>
      </span>
    </div>
  );
}
