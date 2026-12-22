"use client";

// A code box with line numbers: a plain textarea next to a gutter, no library.
// The box grows with the code, so the page scrolls instead of the box.

import { useId } from "react";

export function CodeBox({
  value,
  onChange,
  max,
  label = "Your code",
}: {
  value: string;
  onChange: (v: string) => void;
  max: number;
  label?: string;
}) {
  const id = useId();
  const lines = Math.max(value.split("\n").length, 10);
  return (
    <div className="rounded-xl border border-hairline bg-[#0d0d13] focus-within:border-white/30">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="flex w-0 min-w-full overflow-x-auto py-3 font-mono text-[13px] leading-[20px]">
        <pre aria-hidden className="shrink-0 select-none border-r border-hairline px-3 text-right text-white/55">
          {Array.from({ length: lines }, (_, i) => i + 1).join("\n")}
        </pre>
        <textarea
          id={id}
          value={value}
          rows={lines}
          wrap="off"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          maxLength={max}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Paste code here, or pick a sample above."
          className="min-w-[24rem] flex-1 resize-none overflow-hidden whitespace-pre bg-transparent px-3 text-foreground outline-none placeholder:text-white/30"
        />
      </div>
      <div className="flex justify-end border-t border-hairline px-3 py-1.5 text-[12px] tabular-nums text-muted">
        {value.length.toLocaleString("en-US")} of {max.toLocaleString("en-US")} characters
      </div>
    </div>
  );
}
