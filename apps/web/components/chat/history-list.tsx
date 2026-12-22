"use client";

// The list of past chats: grouped Today, Yesterday, Earlier, with a search box.
// It is the left column on a laptop and a drawer on a phone.

import { useEffect, useMemo, useState } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { Button, Skeleton, TextInput } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";

import { chatTitle, filterChats, groupByDay, type ChatListItem } from "./logic";
import type { ConversationsStatus } from "./use-conversations";
import type { AgentInfo } from "./types";

export function HistoryList({
  items,
  status,
  agents,
  activeId,
  disabled,
  onOpen,
  onNew,
  onRetry,
}: {
  items: ChatListItem[];
  status: ConversationsStatus;
  agents: AgentInfo[];
  activeId: string | null;
  disabled: boolean;
  onOpen: (item: ChatListItem) => void;
  onNew: () => void;
  onRetry: () => void;
}) {
  const [query, setQuery] = useState("");
  // The clock is read in the browser only, so the day groups match what the visitor sees.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock may only be read in the browser
    setNow(Date.now());
  }, [items]);
  const groups = useMemo(
    () => (now === null ? [] : groupByDay(filterChats(items, query), now)),
    [items, query, now],
  );
  const slugOf = (agentId: string) => agents.find((a) => a.id === agentId);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Button variant="secondary" icon="plus" onClick={onNew} disabled={disabled} className="w-full">
        New chat
      </Button>
      {items.length > 4 || query ? (
        <div className="mt-3">
          <TextInput
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search your chats"
            aria-label="Search your chats"
          />
        </div>
      ) : null}

      <nav aria-label="Your chats" className="mt-2 min-h-0 flex-1 overflow-y-auto pr-0.5">
        {status === "loading" ? (
          <div aria-busy="true" className="space-y-2 pt-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-11 w-full rounded-lg" />
            ))}
          </div>
        ) : status === "failed" ? (
          <div className="pt-4 text-sm text-muted" role="status">
            <p>Your chats did not load.</p>
            <Button size="sm" variant="ghost" icon="refresh" onClick={onRetry} className="mt-1">
              Try again
            </Button>
          </div>
        ) : status === "unavailable" ? null : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-2 pb-2 pt-8 text-center">
            <Icon name="chat" className="h-7 w-7 text-muted" />
            <p className="text-sm font-medium text-foreground">No chats yet</p>
            <p className="text-[13px] leading-snug text-muted">Ask something and your chat will be kept here.</p>
          </div>
        ) : groups.length === 0 && now !== null ? (
          <p className="px-2 py-4 text-sm text-muted" role="status">
            No chat matches &ldquo;{query.trim()}&rdquo;.
          </p>
        ) : (
          groups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <h3 className="px-2 pb-1 pt-4 text-xs font-medium text-muted">{g.label}</h3>
              <ul className="list-none space-y-0.5 p-0">
                {g.items.map((it) => {
                  const agent = slugOf(it.agent_id);
                  const active = it.id === activeId;
                  return (
                    <li key={it.id}>
                      <button
                        type="button"
                        aria-current={active ? "true" : undefined}
                        disabled={disabled}
                        onClick={() => onOpen(it)}
                        className={cx(
                          "kit-t kit-focus kit-press flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left disabled:cursor-not-allowed disabled:opacity-50",
                          active ? "bg-white/[0.09]" : "hover:bg-white/[0.05]",
                        )}
                      >
                        {agent ? <AgentGlyph slug={agent.slug} name={agent.name} size="sm" /> : <span className="h-5 w-5 shrink-0" />}
                        <span className="min-w-0 flex-1 truncate text-sm text-foreground">{chatTitle(it)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </nav>
    </div>
  );
}
