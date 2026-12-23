"use client";

// The middle of an empty canvas: three clickable ideas instead of a blank
// grid. The wrapper lets the pointer through (so the canvas can still be
// panned); only the cards catch it.

import { LitButton } from "@/components/room";

import { StarterGlyphs } from "./starter-glyphs";
import { STARTERS, type Starter } from "./starters";
import styles from "./builder.module.css";

export function EmptyStarters({ onPick }: { onPick: (starter: Starter) => void }) {
  return (
    <div className={styles.starters}>
      <div className="pointer-events-auto w-full max-w-[880px] text-center">
        <h2 className="font-display text-[30px] leading-tight text-foreground sm:text-[36px]">Where do you want to start?</h2>
        <p className="mx-auto mt-2 max-w-[48ch] text-balance text-[15px] leading-relaxed text-muted">
          Pick an idea and change it as you like. Or press Add a step at the top left.
        </p>
        <ul className="mt-6 grid gap-3 text-left sm:grid-cols-3">
          {STARTERS.map((s) => (
            <li key={s.id}>
              <LitButton onClick={() => onPick(s)} className="flex h-full w-full flex-col gap-4 rounded-2xl bg-[#14141b] p-4">
                <StarterGlyphs slugs={s.slugs} />
                <span>
                  <span className="block text-[15px] font-medium text-foreground">{s.title}</span>
                  <span className="mt-1 block text-[13px] leading-snug text-muted">{s.blurb}</span>
                </span>
              </LitButton>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
