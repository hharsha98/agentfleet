"use client";

// What you see before the first message: the chosen agent as a big glowing
// tile, a friendly hello in its own words, the tools it can use, and a few
// starter cards. Changing the agent changes the colour and the starters, with
// a short fade. Free text is always there in the message box below.

import { useState } from "react";

import { AGENT_VISUALS, hueForSlug } from "@/components/agent-visual";
import { Icon } from "@/components/landing/icons";
import { LitButton } from "@/components/room";
import { agentValueLine } from "@/components/results/agent-hero";
import { MakeItYours } from "@/components/studio/make-it-yours";
import { chatTaskCards, getFormSpec, toolWords } from "@/lib/studio-presets";
import { HUE_CLASS } from "@/lib/rooms";

import type { AgentInfo } from "./types";

// One plain sentence per tool, shown when the tile is pointed at.
const TOOL_HINT: Record<string, string> = {
  web_search: "Looks things up on the live web.",
  fetch_url: "Opens a web page and reads it.",
  search_documents: "Searches the files you added to Documents.",
  sql_query: "Asks questions of a small sample database.",
  send_slack: "Posts a message to Slack, if it is set up.",
  push_to_crm: "Files notes into a CRM, if it is set up.",
  youtube_search: "Finds videos on YouTube.",
  youtube_video: "Reads a video's title, length and description.",
};

const TOOL_ICON: Record<string, "search" | "globe" | "file-text" | "database" | "send" | "briefcase" | "play"> = {
  web_search: "search",
  fetch_url: "globe",
  search_documents: "file-text",
  sql_query: "database",
  send_slack: "send",
  push_to_crm: "briefcase",
  youtube_search: "play",
  youtube_video: "play",
};

export function StartScreen({
  agent,
  onSend,
  prefilled,
}: {
  agent: AgentInfo;
  /** Sends a prompt straight away. */
  onSend: (prompt: string) => void;
  /** A prompt arrived from a link and is waiting in the message box. */
  prefilled: boolean;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [toolNote, setToolNote] = useState<string | null>(null);
  const hue = AGENT_VISUALS[agent.slug]?.hue ?? hueForSlug(agent.slug);
  const icon = AGENT_VISUALS[agent.slug]?.icon ?? "bot";
  const cards = chatTaskCards(agent.slug).slice(0, 4);
  const tools = agent.tools ?? [];

  return (
    <div className={`${HUE_CLASS[hue]} mx-auto flex w-full max-w-3xl flex-col items-center px-4 pb-6 pt-5 text-center sm:pt-7`}>
      {prefilled ? (
        <p className="mb-5 rounded-lg border border-white/15 bg-white/[0.05] px-3 py-2 text-sm" role="status">
          Your message is ready in the box below. Read it, change anything you like, then press Send.
        </p>
      ) : null}

      <div className="room-rise flex w-full flex-col items-center" style={{ "--d": "0ms" } as React.CSSProperties}>
        <span
          aria-hidden
          className="stage-tile flex h-[72px] w-[72px] items-center justify-center rounded-[22px]"
          style={{
            "--node": `var(--hue-${hue})`,
            boxShadow: "0 0 60px 6px color-mix(in oklab, var(--node) 35%, transparent), inset 0 1px 0 rgb(255 255 255 / 0.14)",
          } as React.CSSProperties}
        >
          <Icon name={icon} className="h-9 w-9 text-[color-mix(in_oklab,var(--node)_55%,white)]" />
        </span>
        <h2 className="font-display mt-4 text-[44px] font-normal leading-[1.05] tracking-[-0.015em] text-foreground sm:text-[52px]">
          {agent.name}
        </h2>
        <p className="mt-3 max-w-[48ch] text-base leading-relaxed text-muted">{agentValueLine(agent)}</p>

        {tools.length > 0 ? (
          <div className="mt-4 w-full">
            <ul aria-label="What it can use" className="flex list-none flex-wrap justify-center gap-2 p-0">
              {tools.map((tool) => (
                <li key={tool}>
                  <button
                    type="button"
                    onPointerEnter={() => setToolNote(TOOL_HINT[tool] ?? toolWords(tool))}
                    onPointerLeave={() => setToolNote(null)}
                    onFocus={() => setToolNote(TOOL_HINT[tool] ?? toolWords(tool))}
                    onBlur={() => setToolNote(null)}
                    className="kit-t kit-focus kit-press inline-flex h-10 cursor-default items-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 text-[13px] text-foreground hover:border-[color-mix(in_oklab,var(--room)_60%,transparent)]"
                  >
                    <Icon name={TOOL_ICON[tool] ?? "plug"} className="room-ink h-4 w-4" />
                    {toolWords(tool)}
                  </button>
                </li>
              ))}
            </ul>
            <p aria-live="polite" className="mt-2 min-h-5 text-[13px] text-muted">
              {toolNote ?? ""}
            </p>
          </div>
        ) : null}
      </div>

      <section aria-labelledby="chat-what" className="room-rise mt-6 w-full" style={{ "--d": "60ms" } as React.CSSProperties}>
        <h3 id="chat-what" className="text-sm font-medium text-muted">
          Start with one of these
        </h3>
        <ul className="mt-3 grid list-none grid-cols-1 gap-3 p-0 text-left sm:grid-cols-2">
          {cards.map((c) => {
            const isForm = c.kind === "form";
            return (
              <li key={c.title} className="min-w-0">
                <LitButton
                  hue={hue}
                  selected={isForm ? formOpen : undefined}
                  aria-expanded={isForm ? formOpen : undefined}
                  aria-controls={isForm ? "chat-task-form" : undefined}
                  onClick={() => (isForm ? setFormOpen((v) => !v) : onSend(c.prompt))}
                  className="flex h-full min-h-[96px] w-full items-start gap-3 rounded-xl p-4"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-foreground">{c.title}</span>
                    <span className="mt-1 line-clamp-2 block text-[13px] leading-relaxed text-muted">
                      {isForm ? c.description : c.prompt}
                    </span>
                  </span>
                  <Icon name={isForm ? "sliders" : "arrow-right"} className="room-ink mt-0.5 h-4 w-4 shrink-0" />
                </LitButton>
              </li>
            );
          })}
        </ul>

        {formOpen ? (
          <div id="chat-task-form" className="room-panel mt-3 p-4 text-left sm:p-5">
            <h3 className="text-sm font-semibold">{getFormSpec(agent.slug).title}</h3>
            <p className="mb-4 mt-0.5 text-xs text-muted">Choose a few options and we write the request for you.</p>
            <MakeItYours key={agent.slug} spec={getFormSpec(agent.slug)} disabled={false} onStart={onSend} />
          </div>
        ) : null}
      </section>
    </div>
  );
}
