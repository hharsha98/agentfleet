// Static, honest changelog, summarized from git history + docs/PRODUCTION_PLAN.md
// status log. Plain server-rendered content.
import Link from "next/link";

import { LitCard, Room, RoomHeader, RoomPreview } from "@/components/room";
import { Icon } from "@/components/landing/icons";
import { roomMetadata } from "@/lib/room-metadata";
import type { RoomId } from "@/lib/rooms";

export const metadata = roomMetadata("changelog");

type Release = {
  /** A short plain title; the version name stays as a quiet tag. */
  title: string;
  room: RoomId;
  /** Where to try it. */
  href?: string;
  version: string;
  date: string; // "Unreleased" for work still in flight
  summary: string;
  changes: string[];
};

const RELEASES: Release[] = [
  {
    title: "Every room rebuilt",
    room: "home",
    href: "/home",
    version: "Rooms",
    date: "2026-12-22",
    summary: "Every page is now a room you can touch, with its own colour, a live picture and one clear first step.",
    changes: [
      "A new Home page: say what you need, and the right agents step forward",
      "A map of the whole fleet that lights up the rooms that work together",
      "Chat opens with the agent you picked, shows how it found each answer, and keeps your past chats in a list",
      "Templates is a shelf of ready-made agents with a preview of each one",
      "Every room has a short tour, a plain caption under its picture and a calm empty state",
    ],
  },
  {
    title: "A safer public demo",
    room: "usage",
    href: "/usage",
    version: "Hardening-1",
    date: "2026-12-12",
    summary: "One fair allowance for every visitor, and safer building blocks underneath.",
    changes: [
      "Missions, workflows, exams, Lab cycles, duels and incoming calls share one allowance per visitor: 30 an hour and 100 a day. When it runs out, the page says how long to wait",
      "Chat keeps its own limit of 30 messages a minute",
      "Daily caps are fixed in the public demo, so one visitor cannot stop everyone else. A copy you run yourself can still change them",
      "The shared demo holds at most 25 schedules and 25 incoming links",
      "Saved runs and history show your local time, with its time zone",
      "The Fact Checker's tools go through the same safety check as the other agents, and its chat shows when the check fires",
      "Many libraries were updated to fix known security problems",
      "The phone header fits a small screen, and chart dates are no longer cut off",
    ],
  },
  {
    title: "Guided starts and schedules that run",
    room: "automations",
    href: "/automations",
    version: "UI-3",
    date: "2026-12-11",
    summary: "Every page starts with a guided choice instead of an empty box, and schedules now run on their own.",
    changes: [
      "Pick an example or a mission type, answer two or three questions, then run",
      "Schedules start on their own in the live demo, at most 3 missions a day because the free AI allowance is shared. Every schedule also has Run now",
      "Incoming links have Send test, which tries the link with a sample message",
      "The safety check highlights the exact words that matched",
      "Exams show each question's result the moment it finishes",
      "Documents: load two sample files, search them the way an agent would, and delete a file",
      "Sample runs, exams and chats are labelled as samples, and Usage leaves them out",
      "A shared set of buttons and fields, calmer type, real icons and phone layouts that fit the screen",
    ],
  },
  {
    title: "The self-improving Lab and Agent Studio",
    room: "lab",
    href: "/lab",
    version: "Lab-1",
    date: "2026-12-10",
    summary: "An agent that improves itself, a studio page for every agent, and honest handling of busy AI models.",
    changes: [
      "Lab: a team of three agents answers customer emails, a judge scores them, a coach rewrites the instructions, and you decide whether they ship. The new version is tested on emails the coach never saw, and every generation is kept",
      "Agent Studio: a page for every agent, with its own step timeline, sources and history",
      "Live missions: each task on the board shows what its agent is doing right now, in plain words, with the real time it has taken",
      "When a free AI model is busy, the app switches to another one and tells you so, instead of going silent",
      "Agents can search YouTube and read a video's title, channel, length and description",
    ],
  },
  {
    title: "One menu and cleaner pages",
    room: "home",
    version: "UI-2",
    date: "2026-07-18",
    summary: "One menu on every page, real icons instead of emoji, and a polish pass.",
    changes: [
      "A single menu bar replaces eleven copies, and it shows which page you are on",
      "A key hint in the menu opens the quick jump box",
      "Quick jump box, empty pages and result chips use drawn icons instead of emoji",
      "Matching page headers, card hover states and focus rings across the pages",
      "Chat: a coloured tile for each agent, cleaner message bubbles and small tool cards",
    ],
  },
  {
    title: "A new front page",
    room: "home",
    version: "UI-1",
    date: "2026-07-18",
    summary: "The public front page was redesigned around the product.",
    changes: [
      "A new top section with a live picture of agents at work",
      "Six feature blocks with small pictures of chat, the mission board and a trend line",
      "A strip of honest numbers and a section about running it yourself",
    ],
  },
  {
    title: "Sign-in and fair limits",
    room: "usage",
    version: "Phase 12",
    date: "2026-07-16",
    summary: "The app is ready to be used by more than one person.",
    changes: [
      "Every page asks you to sign in, except the front page and this one",
      "Each visitor has their own limits, so nobody can use up everyone's share",
      "Safer updates of the database, and a check that says whether the app is ready",
      "Automatic tests grew from 98 to 106, and all 21 browser tests pass",
    ],
  },
  {
    title: "Tests, paging and error watching",
    room: "evals",
    version: "Phase 11",
    date: "2026-07-16",
    summary: "A quality pass: more tests, long lists in pages, and a way to notice errors.",
    changes: [
      "20 automatic browser tests, with an option to skip the ones that need a live AI model",
      "Every long list now loads in pages, always in the same order",
      "Errors can be reported to a monitoring service once a key is added",
      "A load test of about 48,000 requests ran with no errors",
    ],
  },
  {
    title: "Talk to an agent by voice",
    room: "voice",
    href: "/voice",
    version: "Phase 10 N",
    date: "2026-07-16",
    summary: "A voice page that works with a phone-call service.",
    changes: [
      "A new Voice page: a live call when a key is added, and a clear explanation when not",
      "The secret key stays on the server and is never sent to your browser",
    ],
  },
  {
    title: "A second engine and the Fact Checker",
    room: "agents",
    href: "/agents",
    version: "Phase 10 M",
    date: "2026-07-16",
    summary: "Agents can now run on a second engine.",
    changes: [
      "A second way of running agents, with answers that appear word by word",
      "You can pick the engine per agent, and the new Fact Checker uses the second one",
    ],
  },
  {
    title: "The Playground",
    room: "playground",
    href: "/playground",
    version: "Phase 10 L",
    date: "2026-07-16",
    summary: "Put two AI models head to head on the same task.",
    changes: [
      "Run one task on two setups at once and compare cost, speed and the answer",
      "Load a model and instructions straight from an agent, and save your duels",
    ],
  },
  {
    title: "Quick jump menu and this page",
    room: "home",
    version: "Phase 10 K",
    date: "2026-07-12",
    summary: "A jump box, calmer empty pages and this list of changes.",
    changes: [
      "Press Command or Control and K to jump to any page without the mouse",
      "Empty pages now explain what to do next",
      "This page",
    ],
  },
  {
    title: "Charts and code beside the chat",
    room: "chat",
    href: "/chat",
    version: "Phase 10 J",
    date: "2026-07-12",
    summary: "Code, notes and charts in an answer open in a panel next to the chat.",
    changes: [
      "Code, text and charts in an answer become small chips that open in a side panel you can resize",
      "Charts load only when you open one, so the rest of the app stays fast",
    ],
  },
  {
    title: "Schedules and incoming links",
    room: "automations",
    href: "/automations",
    version: "Phase 10 I",
    date: "2026-07-11",
    summary: "Agents can work on a schedule or when something calls them.",
    changes: [
      "Schedules that run missions at the times you choose",
      "Incoming links that start a mission when another tool calls them, with a secret for safety",
      "Both live on the new Automations page",
    ],
  },
  {
    title: "Four more agents",
    room: "agents",
    href: "/agents",
    version: "Phase 10 H",
    date: "2026-07-11",
    summary: "The team grew by four.",
    changes: [
      "SQL Analytics: turns a question into a read-only database query on a sample database",
      "Competitor Monitor, Meeting Notes and Outreach, each with a test question",
      "Posting to Slack and filing notes to a CRM work when set up, and stay quiet when not",
    ],
  },
  {
    title: "A sturdier foundation",
    room: "workflows",
    version: "Phase 9",
    date: "2026-07-11",
    summary: "More reliable, with better access to the web.",
    changes: [
      "Web search from several services, and a tool that reads a web page",
      "Agent memory is now kept in the database, so it survives a restart",
      "Running missions survive a restart of the server",
      "Ready-made test questions run automatically before every release",
      "Clearer logs and settings for allowed websites",
    ],
  },
  {
    title: "The first full release",
    room: "missions",
    href: "/missions",
    version: "Phase 8",
    date: "2026-07-11",
    summary: "The agent engine, the front page and everything needed to run it.",
    changes: [
      "A new engine for agents became the default",
      "A front page with a live picture of agents at work and a grid of features",
      "A README and a demo guide",
      "Ready-to-run packages to start the whole app with one command",
    ],
  },
];

function dayText(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

const SHOWN = 3;

export default function ChangelogPage() {
  return (
    <Room id="changelog">
      <RoomHeader lead="The latest changes, newest first. Each one says what you can do now." />

      <ol className="relative mt-14 list-none space-y-6 p-0 pl-8 sm:pl-10">
        <span aria-hidden className="absolute bottom-2 left-[7px] top-2 w-px bg-gradient-to-b from-[var(--room)] via-white/15 to-transparent sm:left-[9px]" />
        {RELEASES.map((release, i) => {
          const rest = release.changes.slice(SHOWN);
          return (
            <li key={release.version} className="relative">
              <span
                aria-hidden
                className="absolute -left-8 top-6 h-[15px] w-[15px] rounded-full border-2 border-background bg-[var(--room)] sm:-left-10 sm:h-[19px] sm:w-[19px]"
                style={{ boxShadow: "0 0 14px 2px color-mix(in oklab, var(--room) 55%, transparent)" }}
              />
              <LitCard className="grid gap-5 rounded-2xl p-5 sm:grid-cols-[1fr_168px] sm:p-6" hue={i === 0 ? "violet" : undefined}>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h2 className="font-display text-[28px] font-normal leading-tight text-foreground">{release.title}</h2>
                    <time dateTime={release.date} className="text-[13px] tabular-nums text-muted">
                      {dayText(release.date)}
                    </time>
                    <span className="rounded-full border border-white/15 px-2 py-0.5 text-xs text-muted">{release.version}</span>
                  </div>
                  <p className="mt-2 max-w-[62ch] text-sm leading-relaxed text-muted">{release.summary}</p>
                  <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm leading-relaxed marker:text-muted">
                    {release.changes.slice(0, SHOWN).map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                  {rest.length > 0 ? (
                    <details className="mt-2">
                      <summary className="room-ink cursor-pointer py-2 text-sm">Show {rest.length} more</summary>
                      <ul className="mt-1 list-disc space-y-1.5 pl-5 text-sm leading-relaxed marker:text-muted">
                        {rest.map((c) => (
                          <li key={c}>{c}</li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                  {release.href ? (
                    <Link
                      href={release.href}
                      className="room-ink kit-focus mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-md text-sm font-medium"
                    >
                      Try it
                      <Icon name="arrow-right" className="h-4 w-4" />
                    </Link>
                  ) : null}
                </div>
                <div aria-hidden className="hidden items-start justify-center sm:flex">
                  <RoomPreview room={release.room} className="h-auto w-full" />
                </div>
              </LitCard>
            </li>
          );
        })}
      </ol>
    </Room>
  );
}
