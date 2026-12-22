// Landing teaser for the Self-Improving Lab: one honest sentence of the story,
// a four-step strip, and a link into the app. Server component.

import Link from "next/link";

import { HUE_CLASSES, Icon } from "./icons";
import { Reveal } from "./reveal";
import { SectionHeader } from "./section-header";

const STEPS = [
  { title: "The team answers", text: "Three agents reply to customer emails." },
  { title: "A judge scores", text: "The same checklist every time." },
  { title: "A coach rewrites", text: "It reads only the mistakes and improves the instructions." },
  { title: "You decide", text: "Use the new version, refuse it or go back. One click." },
] as const;

export function LabTeaser() {
  return (
    <section className="mx-auto max-w-6xl px-6 py-24">
      <Reveal className="mb-8 flex flex-col gap-3">
        <SectionHeader
          eyebrow="Lab"
          hue="violet"
          icon="trending-up"
          title="Agents that get better, with you in charge"
          tagline="A coach rewrites the team's instructions, then proves it on emails it has never seen. Nothing changes until you say so, and every version is kept."
        />
        <Link
          href="/lab"
          className="inline-flex min-h-10 w-fit cursor-pointer items-center gap-1.5 text-sm font-medium text-[color-mix(in_oklab,var(--accent)_55%,white)] underline-offset-4 transition-colors duration-200 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Open the Lab
          <Icon name="arrow-right" className="h-3.5 w-3.5" />
        </Link>
      </Reveal>

      <Reveal delay={80}>
        <Link
          href="/lab"
          aria-label="Open the Lab"
          className="block cursor-pointer rounded-xl transition-opacity duration-200 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li
                key={s.title}
                className="flex flex-col gap-2 rounded-lg border border-hairline bg-surface-1 p-3"
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-lg border text-xs font-medium tabular-nums ${HUE_CLASSES.violet.tile} ${HUE_CLASSES.violet.icon}`}
                >
                  {i + 1}
                </span>
                <span className="text-sm font-medium">{s.title}</span>
                <span className="text-xs text-muted">{s.text}</span>
              </li>
            ))}
          </ol>
        </Link>
      </Reveal>
    </section>
  );
}
