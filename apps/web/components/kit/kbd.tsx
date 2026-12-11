import type { ReactNode } from "react";

import { cx } from "./kit-logic";

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cx(
        "inline-flex h-5 min-w-5 items-center justify-center rounded border border-hairline bg-surface-2 px-1.5 font-mono text-[11px] leading-none text-muted shadow-[var(--e1)]",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
