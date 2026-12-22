"use client";

// The visitor's saved chats, newest first. "Not there" (an older server) and
// "could not load" are different answers, so the list can hide itself in one
// case and offer a retry in the other. `refreshKey` reloads it after a chat.

import { useCallback, useEffect, useState } from "react";

import { apiFetch } from "@/lib/api";

import type { ChatListItem } from "./logic";

export type ConversationsStatus = "loading" | "ready" | "failed" | "unavailable";

export function useConversations(refreshKey: string) {
  const [items, setItems] = useState<ChatListItem[]>([]);
  const [status, setStatus] = useState<ConversationsStatus>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch("/api/v1/conversations?limit=50");
        if (cancelled) return;
        if (res.status === 404 || res.status === 405) {
          setStatus("unavailable");
          return;
        }
        if (!res.ok) {
          setStatus("failed");
          return;
        }
        const data = (await res.json()) as unknown;
        if (cancelled) return;
        const rows = Array.isArray(data) ? (data as ChatListItem[]) : [];
        setItems(rows.filter((r) => !r.sample && (r.message_count ?? 1) > 0 && r.preview));
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("failed");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshKey, attempt]);

  const reload = useCallback(() => {
    setStatus("loading");
    setAttempt((n) => n + 1);
  }, []);

  return { items, status, reload };
}
