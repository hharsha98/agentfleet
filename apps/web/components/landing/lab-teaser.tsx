// Landing teaser for the Self-Improving Lab: one honest sentence of the story,
// a four-step strip, and a link into the app. Server component.

import Link from "next/link";

import { HUE_CLASSES, Icon } from "./icons";
import { Reveal } from "./reveal";
import { SectionHeader } from "./section-header";

const STEPS = [
  { title: "Team answers", text: "Three agents reply to customer emails." },
  { title: "Evaluator scores", text: "A fixed rubric, checked the same way every time." },
  { title: "Coach proposes", text: "It reads only the mistakes and rewrites the playbook." },
  { title: "You decide", text: "Promote, reject or roll back in one click." },
] as const;

export function LabTeaser() {
  return (
    <section className="mx-auto max-w-6xl px-6 py-24">
      <Reveal className="mb-8 flex flex-col gap-3">
        <SectionHeader
          eyebrow="Self-improving lab"
          hue="green"
          icon="trending-up"
          title="Agents that get better, with you in charge"
          tagline="A coach rewrites the team's playbook, then proves it on emails it never saw. Nothing ships until you say so, and every version is kept."
        />
        <Link
          href="/lab"
          className="inline-flex w-fit cursor-pointer items-center gap-1.5 text-sm font-medium text-accent underline-offset-4 transition-colors duration-200 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Try the lab
          <Icon name="arrow-right" className="h-3.5 w-3.5" />
        </Link>
      </Reveal>

      <Reveal delay={80}>
        <Link
          href="/lab"
          aria-label="Open the Self-Improving Lab"
          className="block cursor-pointer rounded-xl transition-opacity duration-200 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li
                key={s.title}
                className="flex flex-col gap-2 rounded-lg border border-hairline bg-surface-1 p-3"
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-lg border text-xs font-medium tabular-nums ${HUE_CLASSES.green.tile} ${HUE_CLASSES.green.icon}`}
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
