"use client";

// A short example conversation for the Chat block. Its lines appear one after
// the other, once, when it scrolls into view. No loop. Under reduced motion
// everything is simply there.

import type { ReactNode } from "react";

import { Icon, type IconName } from "./icons";
import { useReveal } from "./use-reveal";

const STEP_MS = 700;

function Line({
  index,
  visible,
  className = "",
  children,
}: {
  index: number;
  visible: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`transition-[opacity,transform] duration-[400ms] ease-out motion-reduce:transition-none ${
        visible ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
      } ${className}`}
      style={{ transitionDelay: visible ? `${index * STEP_MS}ms` : "0ms" }}
    >
      {children}
    </div>
  );
}

function StepLine({ icon, text }: { icon: IconName; text: string }) {
  return (
    <span className="flex items-center gap-2 px-1 text-xs text-muted">
      <Icon name={icon} className="h-3.5 w-3.5 shrink-0 text-hue-blue" />
      {text}
    </span>
  );
}

export function ChatExample() {
  const { ref, visible } = useReveal<HTMLDivElement>();
  return (
    <div ref={ref} className="flex flex-col gap-3 rounded-xl border border-hairline bg-surface-1 p-4 sm:p-5">
      <span className="mx-auto w-fit rounded-full border border-hairline bg-surface-2 px-2.5 py-1 text-xs text-muted">
        Example
      </span>

      <Line index={0} visible={visible} className="ml-auto w-fit max-w-[85%] rounded-lg rounded-tr-sm bg-accent/15 px-3.5 py-2 text-sm text-foreground/90">
        Which of our stores sold the most in October?
      </Line>

      <Line index={1} visible={visible}>
        <StepLine icon="database" text="Looked in the sales data" />
      </Line>
      <Line index={2} visible={visible}>
        <StepLine icon="chart-column" text="Compared the regions" />
      </Line>

      <Line index={3} visible={visible} className="w-fit max-w-[90%] rounded-lg rounded-tl-sm border border-hairline bg-surface-2 px-3.5 py-2 text-sm text-foreground/90">
        Hamburg, with 1,240 orders. That is 18% more than Berlin.
      </Line>
    </div>
  );
}
