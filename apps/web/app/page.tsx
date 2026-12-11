import Link from "next/link";

import { Wordmark } from "@/components/brand/logo";
import { AutomationsSecurity } from "@/components/landing/automations-security";
import { DeepDives } from "@/components/landing/deep-dives";
import { FeatureGrid } from "@/components/landing/feature-grid";
import { Icon } from "@/components/landing/icons";
import { HeroOrbital } from "@/components/landing/hero-orbital";
import { HowItWorks } from "@/components/landing/how-it-works";
import { LabTeaser } from "@/components/landing/lab-teaser";
import { OpsLayer } from "@/components/landing/ops-layer";
import { Reveal } from "@/components/landing/reveal";
import { Roster } from "@/components/landing/roster";
import { SectionHeader } from "@/components/landing/section-header";
import { StatsStrip } from "@/components/landing/stats-strip";
import { Workflows } from "@/components/landing/workflows";
import { UserMenu } from "@/components/user-menu";

const GITHUB_URL = "https://github.com/hharsha98/agentfleet";

const STACK = [
  "FastAPI",
  "LangGraph",
  "Postgres + pgvector",
  "fastembed",
  "Next.js",
  "Auth.js",
  "Langfuse",
  "MCP",
  "Docker",
  "Kubernetes",
];

const NAV_LINKS = [
  { href: "#features", label: "Features" },
  { href: "#ops", label: "Ops" },
];

export default function Home() {
  return (
    <>
      {/* Page-scoped background: an ultra-subtle dot texture, fixed so it
          reads as one continuous surface behind every section. */}
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10">
        <div className="bg-dot-texture absolute inset-0 opacity-[0.03]" />
      </div>

      <header className="sticky top-0 z-50 border-b border-hairline bg-background/70 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
          <Link href="/" className="cursor-pointer">
            <Wordmark />
          </Link>

          <nav className="hidden items-center gap-6 text-[13px] text-muted sm:flex">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="cursor-pointer rounded-sm transition-colors duration-200 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {link.label}
              </a>
            ))}
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener"
              className="cursor-pointer rounded-sm transition-colors duration-200 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              GitHub
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <UserMenu />
            {/* Hidden on phones: the hero CTA covers this journey there, and
                the header must not crowd the wordmark at 375px. */}
            <Link
              href="/chat"
              className="hidden cursor-pointer rounded-md bg-accent px-4 py-1.5 text-sm font-medium text-white transition-opacity duration-200 hover:opacity-90 sm:inline-flex"
            >
              Launch app
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* HERO — split layout (UI-5 Chunk B, later revised in Chunk C):
            copy left, orbital "fleet" visual right. HeroOrbital carries
            its own rings/starfield, so no separate backdrop layer — one
            orbit story, nothing competing behind it. */}
        <section
          className="relative overflow-hidden"
          style={{ perspective: "1200px" }}
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,var(--hairline)_1px,transparent_1px),linear-gradient(to_bottom,var(--hairline)_1px,transparent_1px)] bg-[size:32px_32px] opacity-[0.12]"
          />

          <div className="relative mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-6 py-20 sm:py-28 lg:grid-cols-2 lg:gap-14 lg:py-32">
            {/* LEFT: heading, subcopy, CTAs (left-aligned). */}
            <div className="flex flex-col items-start gap-6 text-left">
              {/* font-display (Instrument Serif) is scoped to the landing
                  page — this h1 and SectionHeader's h2. font-normal, not
                  font-medium: Instrument Serif ships weight 400 only, so any
                  heavier weight would synthesise a fake bold and smear the
                  high-contrast strokes that are the whole point of the face.
                  leading tightened because a serif at display size sets
                  looser than Geist did at the same line-height. */}
              <h1 className="font-display text-4xl font-normal leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">
                <span className="block text-foreground">
                  Run a team of AI agents
                </span>
                <span className="block text-muted">
                  that research, build, and ship for you.
                </span>
              </h1>

              <p className="max-w-md text-muted">
                Seventeen specialist agents, a mission board that turns goals
                into tasks, and guardrails you can check, open source and
                self-hosted.
              </p>

              <div className="flex flex-wrap items-center gap-5">
                <Link
                  href="/chat"
                  className="group inline-flex cursor-pointer items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-[opacity,transform] duration-200 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  Launch the fleet
                  <Icon
                    name="arrow-right"
                    className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none"
                  />
                </Link>
                <Link
                  href="/changelog"
                  className="cursor-pointer text-sm font-medium text-muted underline underline-offset-4 transition-colors duration-200 hover:text-foreground"
                >
                  View changelog
                </Link>
              </div>
            </div>

            {/* RIGHT — orbital "fleet" visual: a dispatching core with
                nine flagship agents riding three spinning orbit rings,
                pointer tilt kept. Collapses below the text on mobile
                since the grid is single-column there. */}
            <HeroOrbital />
          </div>
        </section>

        {/* STATS STRIP */}
        <StatsStrip />

        {/* HOW IT WORKS */}
        <HowItWorks />

        {/* BENTO FEATURES GRID */}
        <section id="features" className="mx-auto max-w-6xl px-6 py-24">
          <Reveal className="mb-12">
            <SectionHeader
              eyebrow="Core features"
              hue="blue"
              title="A full stack for running AI agents"
              tagline="From streaming chat to Kubernetes deployment, with real tools and real guardrails."
            />
          </Reveal>
          <FeatureGrid />
        </section>

        {/* DEEP DIVES — BIG alternating blocks for Chat, Orchestration
            (rich Kanban vignette + explainer cards), Observability
            (HeroTrace lives here now); COMPACT cards for Builder, Document
            Intelligence, Publish. */}
        <DeepDives />

        {/* WORKFLOWS — NEW (UI-5 Chunk B): real recorded mission shown as a
            chain of agent steps, extending the orchestration idea above. Links to /missions. */}
        <Workflows />

        {/* SELF-IMPROVING LAB teaser — links to /lab. */}
        <LabTeaser />

        {/* BUILT-IN AGENTS (renamed from "roster") */}
        <Roster />

        {/* OPS LAYER */}
        <section id="ops" className="mx-auto max-w-6xl px-6 py-24">
          <OpsLayer />
        </section>

        {/* AUTOMATIONS + SECURITY */}
        <AutomationsSecurity />

        {/* STACK ROW */}
        <section className="border-y border-hairline">
          <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-6 py-8">
            <span className="text-xs font-medium text-muted">Built with</span>
            <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-[13px] text-muted">
              {STACK.map((item) => (
                <span key={item}>{item}</span>
              ))}
            </div>
          </div>
        </section>

        {/* FINAL CTA */}
        <section className="mx-auto max-w-6xl px-6 py-24">
          <div className="relative overflow-hidden rounded-xl border border-hairline bg-surface-1 px-6 py-12 text-center sm:p-12">
            <div className="relative flex flex-col items-center gap-6">
              <h2 className="text-2xl font-medium tracking-tight sm:text-3xl">
                Ready to put agents to work?
              </h2>
              <p className="max-w-md text-muted">
                Self-host it with Docker Compose. MIT licensed.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-5">
                <Link
                  href="/chat"
                  className="group inline-flex cursor-pointer items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-opacity duration-200 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  Launch the fleet
                  <Icon
                    name="arrow-right"
                    className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none"
                  />
                </Link>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener"
                  className="cursor-pointer text-sm font-medium text-muted underline underline-offset-4 transition-colors duration-200 hover:text-foreground"
                >
                  Read the docs
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-hairline">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-6 py-10 text-center sm:flex-row sm:justify-between sm:text-left">
          <p className="text-sm text-muted">Built by Hanumanthu Harsha Vardhan. MIT licensed.</p>
          <nav className="flex items-center gap-5 text-[13px] text-muted">
            <Link
              href="/changelog"
              className="cursor-pointer rounded-sm transition-colors duration-200 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Changelog
            </Link>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener"
              className="cursor-pointer rounded-sm transition-colors duration-200 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              GitHub
            </a>
          </nav>
        </div>
      </footer>
    </>
  );
}
