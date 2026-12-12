"use client";

// What you see before the first message: who this agent is, a few things you
// can do with one click, a short form that writes a request for you, and a
// quiet "write your own" option. Free text is always there, just not first.

import { useState } from "react";

import { AGENT_VISUALS, hueForSlug } from "@/components/agent-visual";
import { Button, LinkButton } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { HUE_CLASSES, Icon } from "@/components/landing/icons";
import { AgentHero } from "@/components/results/agent-hero";
import { MakeItYours } from "@/components/studio/make-it-yours";
import { chatTaskCards, getFormSpec } from "@/lib/studio-presets";

import type { AgentInfo } from "./types";

export function StartScreen({
  agent,
  onSend,
  onWriteOwn,
  prefilled,
}: {
  agent: AgentInfo;
  /** Sends a prompt straight away. */
  onSend: (prompt: string) => void;
  onWriteOwn: () => void;
  /** A prompt arrived from a link and is waiting in the message box. */
  prefilled: boolean;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const hue = AGENT_VISUALS[agent.slug]?.hue ?? hueForSlug(agent.slug);
  const tone = HUE_CLASSES[hue];
  const cards = chatTaskCards(agent.slug);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-5">
      {prefilled ? (
        <p className="rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-sm" role="status">
          Your message is ready in the box below. Read it, change anything you like, then press Send.
        </p>
      ) : null}

      <AgentHero
        agent={agent}
        action={
          <LinkButton href={`/agents/${encodeURIComponent(agent.slug)}`} size="sm" iconRight="arrow-right">
            Open studio
          </LinkButton>
        }
      />

      <section aria-labelledby="chat-what">
        <h2 id="chat-what" className="text-base font-semibold tracking-tight">
          What do you want to do?
        </h2>
        <p className="mt-0.5 text-sm text-muted">Pick one. Each takes under a minute.</p>
        <ul className="m-0 mt-3 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2">
          {cards.map((c) => {
            const isForm = c.kind === "form";
            return (
              <li key={c.title} className="min-w-0">
                <button
                  type="button"
                  aria-expanded={isForm ? formOpen : undefined}
                  aria-controls={isForm ? "chat-task-form" : undefined}
                  onClick={() => (isForm ? setFormOpen((v) => !v) : onSend(c.prompt))}
                  className={cx(
                    "kit-t kit-focus kit-press kit-lift flex h-full min-h-[5.5rem] w-full items-start gap-3 rounded-xl border bg-surface-1 p-3.5 text-left",
                    isForm && formOpen ? "border-accent" : "border-hairline hover:border-white/20",
                  )}
                >
                  <span className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border", tone.tile)}>
                    <Icon name={isForm ? "sliders" : "zap"} className={cx("h-4 w-4", tone.icon)} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-foreground">{c.title}</span>
                    <span className="mt-0.5 line-clamp-2 block text-xs leading-relaxed text-muted">
                      {isForm ? c.description : c.prompt}
                    </span>
                    <span className="mt-1.5 block text-[11px] text-[var(--accent-soft)]">
                      {isForm ? (formOpen ? "Hide the form" : "Opens a short form") : "Starts right away"}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {formOpen ? (
          <div id="chat-task-form" className="af-card kit-slide-up mt-3 bg-surface-1 p-4 sm:p-5">
            <h3 className="text-sm font-semibold">{getFormSpec(agent.slug).title}</h3>
            <p className="mb-4 mt-0.5 text-xs text-muted">Choose a few options and we write the request for you.</p>
            <MakeItYours key={agent.slug} spec={getFormSpec(agent.slug)} disabled={false} onStart={onSend} />
          </div>
        ) : null}
      </section>

      <section aria-labelledby="chat-own" className="rounded-xl border border-hairline p-4">
        <h2 id="chat-own" className="text-base font-semibold tracking-tight">
          Or write your own
        </h2>
        <p className="mt-0.5 text-sm text-muted">
          Ask {agent.name} anything in your own words, or press the microphone and talk.
        </p>
        <div className="mt-3">
          <Button variant="secondary" size="sm" icon="chat" onClick={onWriteOwn}>
            Write my own
          </Button>
        </div>
      </section>
    </div>
  );
}
