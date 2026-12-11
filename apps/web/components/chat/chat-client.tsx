"use client";

// The Chat page body. Desktop: agent rail on the left, one column in the
// middle, the artifact panel on the right when one is open. Phones: the rail
// becomes a sheet opened from the agent pill in the message box.
//
// Before the first message the middle column is the start screen (hero card,
// task cards, "write your own"). After it, it is the transcript: each reply is
// the shared AssistantTurn (live steps, answer, sources, actions).

import { Fragment, useEffect, useRef, useState } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { ArtifactPanel } from "@/components/artifact-panel";
import { Button, Drawer, LinkButton, useToast } from "@/components/kit";
import { modelText } from "@/components/results/format";
import { AssistantTurn } from "@/components/results/assistant-turn";
import type { Artifact } from "@/lib/artifacts";
import { followUpsFor, getStudioConfig } from "@/lib/studio-presets";

import { AgentRail } from "./agent-rail";
import { COMPOSER_ID, Composer } from "./composer";
import { pickInitialAgent } from "./logic";
import { StartScreen } from "./start-screen";
import type { AgentInfo } from "./types";
import { useChat } from "./use-chat";

function chatHandoffHref(slug: string, prompt: string): string {
  return `/chat?agent=${encodeURIComponent(slug)}&prompt=${encodeURIComponent(prompt)}`;
}

export function ChatUI({
  agents,
  initialAgentSlug,
  initialPrompt,
}: {
  agents: AgentInfo[];
  /** From /chat?agent=<slug>. */
  initialAgentSlug?: string;
  /** From /chat?prompt=<text>. Prefilled in the message box, never sent. */
  initialPrompt?: string;
}) {
  const [agent, setAgent] = useState<AgentInfo | null>(() => pickInitialAgent(agents, initialAgentSlug));
  const [input, setInput] = useState(initialPrompt ?? "");
  const [agentsOpen, setAgentsOpen] = useState(false);
  const [activeArtifact, setActiveArtifact] = useState<Artifact | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const turnCount = useRef(0);
  const { toast } = useToast();
  const chat = useChat(agent?.id ?? null);

  const hasTurns = chat.turns.length > 0;
  const config = getStudioConfig(agent?.slug ?? "");
  const handoffs = config.handoffs.filter((h) => agents.some((a) => a.slug === h.slug));
  const nameOf = (slug: string) => agents.find((a) => a.slug === slug)?.name ?? slug;

  // A prompt that came from a link is ready in the box: put the cursor there.
  useEffect(() => {
    if (initialPrompt) document.getElementById(COMPOSER_ID)?.focus();
  }, [initialPrompt]);

  // Follow the stream only while the reader is already near the bottom (never
  // pull someone who scrolled up to re-read). A new message always scrolls down.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const grew = chat.turns.length !== turnCount.current;
    turnCount.current = chat.turns.length;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (grew || nearBottom) el.scrollTop = el.scrollHeight;
  }, [chat.turns]);

  function selectAgent(next: AgentInfo) {
    if (chat.streaming || next.id === agent?.id) return;
    if (hasTurns) toast({ title: `New chat with ${next.name}`, tone: "info" });
    setAgent(next);
    chat.reset();
  }

  async function submit(text: string, opts: { clearInput?: boolean } = {}) {
    const t = text.trim();
    if (!t || !agent || chat.streaming) return;
    if (opts.clearInput) setInput("");
    await chat.send(t);
  }

  if (agents.length === 0 || !agent) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 text-center">
        <div>
          <p className="text-base font-medium">No agents to show yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
            The server did not send any agents. Check that it is running, then reload this page.
          </p>
        </div>
        <Button variant="secondary" icon="refresh" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 w-full flex-1 overflow-hidden">
      <aside
        aria-label="Choose an agent"
        className="hidden min-h-0 w-72 shrink-0 flex-col border-r border-hairline px-3 py-3 lg:flex"
      >
        <AgentRail
          agents={agents}
          selectedId={agent.id}
          onSelect={selectAgent}
          disabled={chat.streaming}
          disabledReason="Wait for the answer, or press Stop, to switch agent."
        />
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {hasTurns ? (
          <div className="flex shrink-0 items-center gap-3 border-b border-hairline px-4 py-2">
            <AgentGlyph slug={agent.slug} name={agent.name} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{agent.name}</p>
              <p className="truncate text-xs text-muted">{modelText(agent.model)}</p>
            </div>
            <LinkButton href={`/agents/${encodeURIComponent(agent.slug)}`} size="sm" variant="ghost">
              Open studio
            </LinkButton>
            <Button size="sm" variant="secondary" icon="plus" disabled={chat.streaming} onClick={chat.reset}>
              New chat
            </Button>
          </div>
        ) : null}

        {!hasTurns ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <StartScreen
              key={agent.id}
              agent={agent}
              prefilled={!!initialPrompt && input === initialPrompt}
              onSend={(p) => void submit(p)}
              onWriteOwn={() => document.getElementById(COMPOSER_ID)?.focus()}
            />
          </div>
        ) : (
          <div ref={scrollRef} className="flex-1 min-h-0 space-y-4 overflow-y-auto px-4 py-4">
            {chat.turns.map((t, i) => (
              <Fragment key={t.id}>
                <div className="mx-auto flex w-full max-w-3xl justify-end">
                  <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-xl border border-accent/40 bg-accent/10 px-3.5 py-2.5 text-sm leading-relaxed">
                    {t.prompt}
                  </div>
                </div>
                <div className="mx-auto flex w-full max-w-3xl justify-start">
                  <div className="w-full min-w-0 rounded-xl border border-hairline bg-surface-1 p-3.5 sm:p-4">
                    <AssistantTurn
                      agent={agent}
                      turn={t}
                      isLatest={i === chat.turns.length - 1}
                      followUps={followUpsFor(agent.slug)}
                      handoffs={handoffs}
                      nameOf={nameOf}
                      onOpenArtifact={setActiveArtifact}
                      onFollowUp={(text) => void submit(text)}
                      onRetry={chat.retry}
                      chatHandoffHref={chatHandoffHref}
                      studioHref={`/agents/${encodeURIComponent(agent.slug)}?prompt=${encodeURIComponent(t.prompt.slice(0, 2000))}`}
                    />
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
        )}

        <Composer
          agent={agent}
          value={input}
          onChange={setInput}
          onSubmit={() => void submit(input, { clearInput: true })}
          onStop={chat.stop}
          streaming={chat.streaming}
          onOpenAgents={() => setAgentsOpen(true)}
        />
      </div>

      {activeArtifact ? <ArtifactPanel artifact={activeArtifact} onClose={() => setActiveArtifact(null)} /> : null}

      <Drawer
        open={agentsOpen}
        onClose={() => setAgentsOpen(false)}
        title="Choose an agent"
        description="Each agent has its own skills and tools. Switching starts a new chat."
      >
        <AgentRail
          agents={agents}
          selectedId={agent.id}
          disabled={chat.streaming}
          disabledReason="Wait for the answer, or press Stop, to switch agent."
          onSelect={(a) => {
            setAgentsOpen(false);
            selectAgent(a);
          }}
        />
      </Drawer>
    </div>
  );
}
