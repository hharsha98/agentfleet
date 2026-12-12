// The Chat UI now lives in components/chat/ (start screen, agent rail,
// composer, transcript) and components/results/ (the reply renderer shared
// with the agent studio). This file keeps the old import path working for
// app/(app)/chat/page.tsx and components/agent-board.tsx.
export { ChatUI } from "@/components/chat/chat-client";
export type { AgentInfo } from "@/components/chat/types";
