import type { CSSProperties, ReactNode } from "react";

/** The line along the bottom of a stage that explains the thing under the pointer. Same look as <Stage>'s. */
export function CaptionBar({
  children,
  className = "",
  tone = "room",
  footer,
}: {
  children: ReactNode;
  className?: string;
  /** The little light on the left. */
  tone?: "room" | "green" | "amber" | "red";
  footer?: ReactNode;
}) {
  const colour = tone === "room" ? "var(--room)" : `var(--hue-${tone})`;
  return (
    <div
      className={`flex min-h-[52px] items-center gap-3 border-t border-white/[0.07] bg-[#0a0a10]/70 px-4 py-2.5 backdrop-blur-sm ${className}`}
    >
      <span
        aria-hidden
        className="h-2 w-2 shrink-0 rounded-full"
        style={{
          background: colour,
          boxShadow: `0 0 10px 1px color-mix(in oklab, ${colour} 70%, transparent)`,
        }}
      />
      <p
        key={typeof children === "string" ? children : undefined}
        aria-live="polite"
        className="room-link-in min-w-0 flex-1 text-[13px] leading-snug text-muted sm:text-sm"
        style={{ "--d": "0ms" } as CSSProperties}
      >
        {children}
      </p>
      {footer ? <div className="shrink-0">{footer}</div> : null}
    </div>
  );
}
