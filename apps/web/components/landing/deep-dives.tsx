import Link from "next/link";
import type { ReactNode } from "react";

import { NumberedCard } from "@/components/explainer";
import { RoomPreview } from "@/components/room/previews";
import { HUE_CLASS } from "@/lib/rooms";

import { BoardExample } from "./board-example";
import { ChatExample } from "./chat-example";
import { HeroTrace } from "./hero-trace";
import { HUE_CLASSES, Icon, IconTile, type Hue, type IconName } from "./icons";
import { Reveal } from "./reveal";

// --- Shared section shells -----------------------------------------------

type DeepDive = {
  eyebrow: string;
  title: string;
  description: string;
  bullets: string[];
  /** One quiet line for engineers. No sentence above may need it to be understood. */
  underTheHood?: string;
  hue: Hue;
  icon: IconName;
  href: string;
  linkLabel: string;
};

function DeepDiveCopy({ dive }: { dive: DeepDive }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <IconTile icon={dive.icon} hue={dive.hue} />
        <span
          className={`text-[13px] font-medium ${HUE_CLASSES[dive.hue].icon}`}
        >
          {dive.eyebrow}
        </span>
      </div>
      <h3 className="text-balance text-2xl font-medium tracking-tight text-foreground sm:text-3xl">
        {dive.title}
      </h3>
      <p className="max-w-md text-sm leading-relaxed text-muted">
        {dive.description}
      </p>
      {dive.bullets.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {dive.bullets.map((bullet) => (
            <li
              key={bullet}
              className="rounded-full border border-hairline px-3 py-1 text-xs text-muted"
            >
              {bullet}
            </li>
          ))}
        </ul>
      ) : null}
      {dive.underTheHood ? (
        <p className="max-w-md text-xs text-muted">Under the hood: {dive.underTheHood}</p>
      ) : null}
      <Link
        href={dive.href}
        className="inline-flex min-h-10 w-fit cursor-pointer items-center gap-1.5 text-sm font-medium text-[color-mix(in_oklab,var(--accent)_55%,white)] underline-offset-4 transition-colors duration-200 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {dive.linkLabel}
        <Icon name="arrow-right" className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

function BigDeepDive({
  dive,
  flip,
  vignette,
}: {
  dive: DeepDive;
  flip: boolean;
  vignette: ReactNode;
}) {
  return (
    <Reveal className="grid grid-cols-1 items-center gap-10 py-14 lg:grid-cols-2 lg:gap-16">
      <div className={flip ? "lg:order-2" : "lg:order-1"}>
        <DeepDiveCopy dive={dive} />
      </div>
      <div className={flip ? "lg:order-1" : "lg:order-2"}>{vignette}</div>
    </Reveal>
  );
}

// The small cards are lit cards: the picture inside plays while the card is
// pointed at, the same way it does in the room picker.
function CompactDeepDive({
  dive,
  vignette,
  delay,
}: {
  dive: DeepDive;
  vignette: ReactNode;
  delay: number;
}) {
  return (
    <Reveal delay={delay} className="h-full">
      <div className={`lit ${HUE_CLASS[dive.hue]} flex h-full flex-col gap-5 p-6`}>
        <DeepDiveCopy dive={dive} />
        <div className="mt-auto">{vignette}</div>
      </div>
    </Reveal>
  );
}

// --- Pictures ---------------------------------------------------------------

function RoomPicture({ room }: { room: "agents" | "documents" }) {
  return (
    <div className="flex justify-center py-1">
      <RoomPreview room={room} className="h-auto w-full max-w-[220px]" />
    </div>
  );
}

function PublishVignette() {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-hairline bg-surface-1 p-3 text-xs">
      <span className="flex w-fit items-center gap-1.5 rounded border border-hairline bg-surface-2 px-1.5 py-0.5 text-muted">
        <Icon name="key" className="h-3 w-3 text-hue-green" />
        Example key: <span className="font-mono">example_key_••••</span>
      </span>
      <span className="font-mono text-foreground/70">
        curl your-fleet.example/api/v1/
        <wbr />public/agents/
        <wbr />your-agent/invoke
        <span
          aria-hidden
          className="ml-0.5 inline-block h-3 w-[2px] translate-y-0.5 animate-blink-caret bg-accent align-middle"
        />
      </span>
    </div>
  );
}

// --- Section data ------------------------------------------------------

const CHAT: DeepDive = {
  eyebrow: "Chat",
  hue: "blue",
  icon: "chat",
  title: "Ask, and see how it found out",
  description:
    "Talk to any agent in one place. While it works you see what it looks up, where it reads and how long it takes. Not just the final answer.",
  bullets: ["Answers as they are written", "Every step visible", "Switch agents any time"],
  href: "/chat",
  linkLabel: "Open Chat",
};

const MISSIONS: DeepDive = {
  eyebrow: "Missions",
  hue: "violet",
  icon: "rocket",
  title: "One goal, a whole team on it",
  description:
    "Say what you need. The fleet makes a plan, shares out the steps and shows you each card as it moves. When something needs your yes, it waits.",
  bullets: ["A plan in seconds", "Watch it move", "You approve"],
  href: "/missions",
  linkLabel: "Open Missions",
};

const USAGE: DeepDive = {
  eyebrow: "Nothing hidden",
  hue: "red",
  icon: "gauge",
  title: "See every step, and what it used",
  description:
    "Each run keeps its own story: what the agent looked up, how long it took and how much it used. Add your own daily limits, and it stops there.",
  bullets: ["Time per step", "Use per agent and per day", "Daily limits"],
  underTheHood:
    "Langfuse tracing when you host it yourself. 95 of 100 list requests answer within 94 ms (k6, measured locally).",
  href: "/usage",
  linkLabel: "Open Usage",
};

const BUILDER: DeepDive = {
  eyebrow: "Builder",
  hue: "amber",
  icon: "bot",
  title: "Build your own agent",
  description:
    "Say who it is, what it knows and which tools it may use. Try it on the same page. No code.",
  bullets: ["Four quick steps", "Go back to any version"],
  underTheHood: "Any MCP server can be added as a tool.",
  href: "/agents?new=1",
  linkLabel: "Build an agent",
};

const DOCUMENTS: DeepDive = {
  eyebrow: "Documents",
  hue: "cyan",
  icon: "file-text",
  title: "Give them something to read",
  description:
    "Drop in a PDF, paste a text or a web address. Agents answer from it and show you the exact passage.",
  bullets: [],
  underTheHood: "Postgres with pgvector, embeddings computed on the server itself.",
  href: "/documents",
  linkLabel: "Open Documents",
};

const PUBLISH: DeepDive = {
  eyebrow: "Publish",
  hue: "green",
  icon: "plug",
  title: "Let other apps use them",
  description:
    "Give an agent its own key and call it from your app, or plug the whole fleet into another assistant.",
  bullets: [],
  underTheHood: "REST with versioned keys, or the fleet as an MCP server.",
  href: "/agents",
  linkLabel: "Open Agents",
};

// Whole-picture Link wrapper shared by every picture below: the pictures
// themselves stay plain (no anchors), so wrapping here keeps each one a single
// clickable region without nesting <a> inside <a>.
function VignetteLink({
  href,
  label,
  children,
}: {
  href: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="block cursor-pointer rounded-xl transition-opacity duration-200 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      {children}
    </Link>
  );
}

export function DeepDives() {
  return (
    <section className="mx-auto max-w-6xl px-6">
      <div className="flex flex-col divide-y divide-hairline">
        <BigDeepDive
          dive={CHAT}
          flip={false}
          vignette={
            <VignetteLink href={CHAT.href} label={CHAT.linkLabel}>
              <ChatExample />
            </VignetteLink>
          }
        />
        <div className="flex flex-col">
          <BigDeepDive
            dive={MISSIONS}
            flip={true}
            vignette={
              <VignetteLink href={MISSIONS.href} label={MISSIONS.linkLabel}>
                <BoardExample />
              </VignetteLink>
            }
          />
          <div className="grid grid-cols-1 gap-4 pb-14 sm:grid-cols-3">
            <NumberedCard
              n={1}
              hue="violet"
              title="Say what you need"
              description="A report, a comparison, a launch plan. In your own words."
            />
            <NumberedCard
              n={2}
              hue="violet"
              title="Let them work"
              description="Steps that do not depend on each other run at the same time."
            />
            <NumberedCard
              n={3}
              hue="violet"
              title="Step in when you like"
              description="Approve a step, run one again, or stop. The board tells you when it needs you."
            />
          </div>
        </div>
        <BigDeepDive
          dive={USAGE}
          flip={false}
          vignette={
            <VignetteLink href={USAGE.href} label={USAGE.linkLabel}>
              <HeroTrace />
            </VignetteLink>
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-4 py-14 sm:grid-cols-3">
        <CompactDeepDive
          dive={BUILDER}
          vignette={
            <VignetteLink href={BUILDER.href} label={BUILDER.linkLabel}>
              <RoomPicture room="agents" />
            </VignetteLink>
          }
          delay={0}
        />
        <CompactDeepDive
          dive={DOCUMENTS}
          vignette={
            <VignetteLink href={DOCUMENTS.href} label={DOCUMENTS.linkLabel}>
              <RoomPicture room="documents" />
            </VignetteLink>
          }
          delay={80}
        />
        <CompactDeepDive
          dive={PUBLISH}
          vignette={
            <VignetteLink href={PUBLISH.href} label={PUBLISH.linkLabel}>
              <PublishVignette />
            </VignetteLink>
          }
          delay={160}
        />
      </div>
    </section>
  );
}
