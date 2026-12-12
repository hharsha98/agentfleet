import { cx } from "./kit-logic";

export type SkeletonProps = {
  /** CSS width, e.g. "100%" or 120. Default: full width. */
  width?: string | number;
  /** CSS height, e.g. 16 or "2rem". Default: 16px. */
  height?: string | number;
  /** Use rounded-full for avatars and dots. */
  round?: boolean;
  className?: string;
};

// Only show skeletons while a REAL request is pending. They are decorative, so
// hidden from screen readers: put aria-busy on the region that is loading.
export function Skeleton({ width = "100%", height = 16, round = false, className }: SkeletonProps) {
  return (
    <div
      aria-hidden
      style={{ width, height }}
      className={cx("kit-skeleton bg-white/[0.08]", round ? "rounded-full" : "rounded-md", className)}
    />
  );
}

/** A few lines of text. The last line is shorter, like a real paragraph. */
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div aria-hidden className={cx("flex flex-col gap-2", className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} height={12} width={i === lines - 1 && lines > 1 ? "60%" : "100%"} />
      ))}
    </div>
  );
}
