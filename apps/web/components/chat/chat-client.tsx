"use client";

// The Chat page body. Laptop: your past chats on the left, the conversation in
// the middle (the agent you talk to is always shown on top, with "Switch"), and
// the file panel on the right when a file is open. Phones: the chat list and
// the agent picker are sheets.
//
// Before the first message the middle column is the greeting (the agent as a
// big glowing tile and a few starter cards). After it, it is the transcript:
// each reply is the shared AssistantTurn (live steps, answer, sources, actions).

import { Fragment, useEffect, useRef, useState } from "react";

import { AGENT_VISUALS, AgentGlyph, hueForSlug } from "@/components/agent-visual";
import { Button, Drawer, LinkButton, useToast } from "@/components/kit";
import { AssistantTurn } from "@/components/results/assistant-turn";
import { FilePanel } from "@/components/results/file-panel";
import type { MessageFile } from "@/components/results/message-parts";
import { modelName } from "@/lib/model-name";
import { HUE_CLASS } from "@/lib/rooms";
import { followUpsFor, getStudioConfig } from "@/lib/studio-presets";
import { encodeText } from "@/lib/text-cut";

import { AgentRail } from "./agent-rail";
import { COMPOSER_ID, Composer } from "./composer";
import { HistoryList } from "./history-list";
import { pickInitialAgent, type ChatListItem } from "./logic";
import { StartScreen } from "./start-screen";
import type { AgentInfo } from "./types";
import { useChat } from "./use-chat";
import { useConversations } from "./use-conversations";

function chatHandoffHref(slug: string, prompt: string): string {
  return `/chat?agent=${encodeURIComponent(slug)}&prompt=${encodeText(prompt, 4000)}`;
}

export function ChatUI({
  agents,
  initialAgentSlug,
  initialPrompt,
  initialConversation,
}: {
  agents: AgentInfo[];
  /** From /chat?agent=<slug>. */
  initialAgentSlug?: string;
  /** From /chat?prompt=<text>. Prefilled in the message box, never sent. */
  initialPrompt?: string;
  /** From /chat?conversation=<id>: opens that saved chat. */
  initialConversation?: string;
}) {
  const [agent, setAgent] = useState<AgentInfo | null>(() => pickInitialAgent(agents, initialAgentSlug));
  const [input, setInput] = useState(initialPrompt ?? "");
  const [agentsOpen, setAgentsOpen] = useState(false);
  const [chatsOpen, setChatsOpen] = useState(false);
  const [openFile, setOpenFile] = useState<MessageFile | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  // True when there is more to read below, for example after a drawing appeared.
  const [away, setAway] = useState(false);
  const turnCount = useRef(0);
  const { toast } = useToast();
  const chat = useChat(agent?.id ?? null);

  const answered = chat.turns.filter((t) => t.run.status !== "running").length;
  const saved = useConversations(`${chat.conversationId ?? ""}:${answered}`);

  const hasTurns = chat.turns.length > 0;
  const config = getStudioConfig(agent?.slug ?? "");
  const handoffs = config.handoffs.filter((h) => agents.some((a) => a.slug === h.slug));
  const nameOf = (slug: string) => agents.find((a) => a.slug === slug)?.name ?? slug;
  const hue = agent ? (AGENT_VISUALS[agent.slug]?.hue ?? hueForSlug(agent.slug)) : "blue";

  // A prompt that came from a link is ready in the box: put the cursor there.
  useEffect(() => {
    if (initialPrompt) document.getElementById(COMPOSER_ID)?.focus();
  }, [initialPrompt]);

  // /chat?conversation=<id>: open that chat once, then tidy the address.
  const openedFromLink = useRef(false);
  useEffect(() => {
    if (!initialConversation || openedFromLink.current) return;
    openedFromLink.current = true;
    void openById(initialConversation);
    window.history.replaceState(null, "", "/chat");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on arrival
  }, [initialConversation]);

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

  // The newest reply also grows by itself (a drawing or a chart is drawn a moment later).
  const measure = () => {
    const el = scrollRef.current;
    if (el) setAway(el.scrollHeight - el.scrollTop - el.clientHeight > 160);
  };
  const turnTotal = chat.turns.length;
  useEffect(() => {
    const newest = scrollRef.current?.lastElementChild;
    if (!newest) return;
    const watch = new ResizeObserver(measure);
    watch.observe(newest);
    return () => watch.disconnect();
  }, [turnTotal]);

  function toTheEnd() {
    const el = scrollRef.current;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el?.scrollTo({ top: el.scrollHeight, behavior: calm ? "auto" : "smooth" });
  }

  function selectAgent(next: AgentInfo) {
    if (chat.streaming || next.id === agent?.id) return;
    if (hasTurns) toast({ title: `New chat with ${next.name}`, tone: "info" });
    setOpenFile(null);
    setAgent(next);
    chat.reset();
  }

  async function openById(conversationId: string, agentId?: string) {
    const owner = agentId ? agents.find((a) => a.id === agentId) : undefined;
    setOpenFile(null);
    const loadedAgentId = await chat.load(conversationId);
    // undefined: a newer chat took the screen while this one was loading.
    if (loadedAgentId === undefined) return;
    if (!loadedAgentId) {
      toast({ title: "That chat could not be opened", description: "It may have been removed.", tone: "error" });
      return;
    }
    const next = owner ?? agents.find((a) => a.id === loadedAgentId);
    if (next) setAgent(next);
  }

  function openChat(item: ChatListItem) {
    if (chat.streaming) return;
    setChatsOpen(false);
    void openById(item.id, item.agent_id);
  }

  function newChat() {
    if (chat.streaming) return;
    setChatsOpen(false);
    setOpenFile(null);
    chat.reset();
    // With a keyboard at hand, start typing right away. On a phone the on-screen
    // keyboard would cover the ideas.
    if (window.matchMedia("(pointer: fine)").matches) document.getElementById(COMPOSER_ID)?.focus();
  }

  async function submit(text: string, opts: { clearInput?: boolean } = {}) {
    const t = text.trim();
    if (!t || !agent || chat.streaming) return;
    if (opts.clearInput) setInput("");
    await chat.send(t);
  }

  if (agents.length === 0 || !agent) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-4 px-4 text-center">
        <div>
          <p className="font-display text-3xl">No agents to show yet</p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
            The server did not send any agents. Check that it is running, then reload this page.
          </p>
        </div>
        <Button variant="secondary" icon="refresh" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </main>
    );
  }

  // The newest step that is really running, for the live line.
  const lastTurn = chat.turns[chat.turns.length - 1];
  const liveStep = chat.streaming ? [...(lastTurn?.run.steps ?? [])].reverse().find((s) => s.status === "running") : undefined;

  const history = (
    <HistoryList
      items={saved.items}
      status={saved.status}
      agents={agents}
      activeId={chat.conversationId}
      disabled={chat.streaming}
      onOpen={openChat}
      onNew={newChat}
      onRetry={saved.reload}
    />
  );

  return (
    <div className={`${HUE_CLASS[hue]} flex min-h-0 w-full flex-1 overflow-hidden`}>
      <aside aria-label="Your chats" className="hidden min-h-0 w-72 shrink-0 flex-col border-r border-white/[0.08] px-3 py-3 lg:flex">
        {history}
        <p className="shrink-0 pt-3 text-xs tabular-nums text-muted">{agents.length} agents online</p>
      </aside>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center gap-3 border-b border-white/[0.08] px-4 py-2">
          <AgentGlyph slug={agent.slug} name={agent.name} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{agent.name}</p>
            <p className="truncate text-xs text-muted">AI model: {modelName(agent.model)}</p>
          </div>
          <Button size="sm" variant="secondary" icon="chat" className="lg:hidden" onClick={() => setChatsOpen(true)}>
            Chats
          </Button>
          <Button size="sm" variant="secondary" icon="bot" disabled={chat.streaming} onClick={() => setAgentsOpen(true)}>
            Switch
          </Button>
          {hasTurns ? (
            <>
              <LinkButton href={`/agents/${encodeURIComponent(agent.slug)}`} size="sm" variant="ghost" className="max-sm:hidden">
                Open its page
              </LinkButton>
              <Button size="sm" variant="ghost" icon="plus" disabled={chat.streaming} onClick={newChat} className="max-sm:hidden">
                New chat
              </Button>
            </>
          ) : null}
        </div>

        {!hasTurns ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <StartScreen
              key={agent.id}
              agent={agent}
              prefilled={!!initialPrompt && input === initialPrompt}
              onSend={(p) => void submit(p)}
            />
          </div>
        ) : (
          <div ref={scrollRef} onScroll={measure} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-5">
            {chat.turns.map((t, i) => (
              <Fragment key={t.id}>
                <div className="mx-auto flex w-full max-w-3xl justify-end">
                  <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl border border-white/[0.14] bg-white/[0.06] px-4 py-3 text-[15px] leading-relaxed">
                    {t.prompt}
                  </div>
                </div>
                <div className="mx-auto flex w-full max-w-3xl justify-start">
                  <div className="w-full min-w-0 text-[15px] leading-relaxed">
                    <AssistantTurn
                      agent={agent}
                      turn={t}
                      isLatest={i === chat.turns.length - 1}
                      followUps={followUpsFor(agent.slug)}
                      handoffs={handoffs}
                      nameOf={nameOf}
                      onOpenFile={setOpenFile}
                      onFollowUp={(text) => void submit(text)}
                      onRetry={chat.retry}
                      onAskAgain={(text) => void submit(text)}
                      chatHandoffHref={chatHandoffHref}
                      studioHref={`/agents/${encodeURIComponent(agent.slug)}?prompt=${encodeText(t.prompt, 2000)}`}
                    />
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
        )}

        {hasTurns && away ? (
          <div className="relative z-10 h-0">
            <Button
              size="sm"
              variant="secondary"
              icon="chevron-down"
              onClick={toTheEnd}
              className="absolute! bottom-3 left-1/2 [transform:translateX(-50%)] shadow-[var(--e2)]"
            >
              To the end
            </Button>
          </div>
        ) : null}

        {chat.streaming ? (
          <p role="status" className="mx-auto flex w-full max-w-3xl shrink-0 items-center gap-2.5 px-4 pb-2 text-[13px] text-muted">
            <AgentGlyph slug={agent.slug} name={agent.name} size="sm" />
            <span className="truncate">{liveStep ? `${liveStep.label}...` : `${agent.name} is working on it...`}</span>
          </p>
        ) : null}

        <Composer
          agent={agent}
          value={input}
          onChange={setInput}
          onSubmit={() => void submit(input, { clearInput: true })}
          onStop={chat.stop}
          streaming={chat.streaming}
          onExample={newChat}
        />
      </main>

      {openFile ? <FilePanel file={openFile} onClose={() => setOpenFile(null)} /> : null}

      <Drawer
        open={agentsOpen}
        onClose={() => setAgentsOpen(false)}
        title="Who do you want to talk to?"
        description="Each agent is good at something different. Switching starts a new chat."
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

      <Drawer open={chatsOpen} onClose={() => setChatsOpen(false)} title="Your chats">
        <div className="flex h-[60vh] min-h-0 flex-col">{history}</div>
      </Drawer>
    </div>
  );
}
