import { ChatUI, type AgentInfo } from "@/components/chat-ui";
import { clampPrompt, queryValue } from "@/components/chat/logic";
import { RoomLight } from "@/components/room-light";
import { apiFetchServer } from "@/lib/api";
import { roomMetadata } from "@/lib/room-metadata";

export const metadata = roomMetadata("chat");

export default async function ChatPage({
  searchParams,
}: {
  searchParams: Promise<{ agent?: string | string[]; prompt?: string | string[]; conversation?: string | string[] }>;
}) {
  // /chat?agent=<slug>&prompt=<text> opens that agent with the text waiting in
  // the message box. It is only ever prefilled, never sent.
  const query = await searchParams;
  const wantedAgent = queryValue(query.agent) || undefined;
  const wantedPrompt = clampPrompt(queryValue(query.prompt)) || undefined;
  const wantedConversation = queryValue(query.conversation) || undefined;

  let agents: AgentInfo[] = [];
  try {
    const res = await apiFetchServer("/api/v1/agents", { cache: "no-store" });
    if (res.ok) agents = await res.json();
  } catch {
    // API offline — ChatUI renders the empty-state hint.
  }

  return (
    // Bounded to the viewport minus the app nav's own height (--app-nav-h,
    // globals.css), NOT `flex-1` on a `min-h-full` ancestor — every ancestor
    // up to <body> only sets a MINIMUM height (see app/(app)/layout.tsx and
    // app/layout.tsx), on purpose, so the other 12 app pages keep scrolling
    // as a normal document behind the sticky nav. flex-1 in that chain has
    // nothing bounded to grow into, so this page's content used to just
    // keep growing the whole document — which is exactly why the composer
    // rendered ~450px below the fold (see the chat UX pass this fixed).
    // Giving THIS ONE route a real height, instead, makes ChatUI's own
    // `overflow-y-auto` message pane (chat-ui.tsx) the thing that scrolls,
    // so the composer stays on screen without touching the shared layout
    // every other page relies on. `var(..., 59px)` repeats the CSS var's own
    // fallback so this still degrades sanely if the var is ever missing.
    // The demo banner (shown by app/(app)/layout.tsx under the same env
    // check) sits above the nav, so its fixed height comes off as well.
    <div
      className={`flex ${
        process.env.DEMO_LOGIN_ENABLED === "1"
          ? "h-[calc(100dvh-var(--app-nav-h,59px)-var(--demo-banner-h,33px))]"
          : "h-[calc(100dvh-var(--app-nav-h,59px))]"
      } flex-col overflow-hidden`}
    >
      <RoomLight hue="blue" />
      {/* The agent row inside the chat reads as the header; every page still gets a real h1. */}
      <h1 className="sr-only">Talk to an agent. Ask anything, see every step.</h1>
      {/* The key remounts the chat when the link changes (for example a
          hand-off chip from another agent), so the new agent and prompt apply. */}
      <ChatUI
        key={`${wantedAgent ?? ""}:${wantedPrompt ?? ""}:${wantedConversation ?? ""}`}
        agents={agents}
        initialAgentSlug={wantedAgent}
        initialPrompt={wantedPrompt}
        initialConversation={wantedConversation}
      />
    </div>
  );
}
