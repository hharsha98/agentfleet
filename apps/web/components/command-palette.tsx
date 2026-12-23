"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { Kbd } from "@/components/kit/kbd";
import { trapTarget } from "@/components/kit/kit-logic";
import { Icon, type IconName } from "@/components/landing/icons";
import { findAgents, type FinderAgent } from "@/lib/agent-finder";
import { apiFetch } from "@/lib/api";
import { rankEntry, ROOM_WORDS } from "@/lib/palette-search";
import { HUE_CLASS, ROOMS, roomByHref, type RoomInfo } from "@/lib/rooms";

type Command = {
  key: string;
  group: "Go to" | "Open an agent" | "Do something";
  label: string;
  hint: string;
  href: string;
  /** A room (icon tile in its colour) or an agent (its own glyph). */
  room?: RoomInfo;
  agent?: { slug: string; name: string };
  icon?: IconName;
  /** Other words that should find it. */
  words?: readonly string[];
};

const GO_TO: Command[] = [
  ...ROOMS.map<Command>((room) => ({
    key: `room-${room.id}`,
    group: "Go to",
    label: room.label,
    hint: room.blurb,
    href: room.href,
    room,
    words: ROOM_WORDS[room.id],
  })),
  { key: "front", group: "Go to", label: "Front page", hint: "The public welcome page", href: "/", icon: "home" },
];

const ACTIONS: Command[] = [
  { key: "do-agent", group: "Do something", label: "New agent", hint: "Build your own agent", href: "/agents?new=1", icon: "plus", words: ["builder", "create", "workshop"] },
  { key: "do-mission", group: "Do something", label: "Start a mission", hint: "Give the fleet a goal", href: "/missions", icon: "rocket" },
  { key: "do-workflow", group: "Do something", label: "New workflow", hint: "Chain agents together", href: "/workflows?new=1", icon: "workflow" },
  { key: "do-document", group: "Do something", label: "Add a document", hint: "Give your agents something to read", href: "/documents", icon: "file-up", words: ["upload", "file", "pdf"] },
  { key: "do-exam", group: "Do something", label: "Give an exam", hint: "Test your agents with questions", href: "/evals", icon: "list-checks" },
];

function CommandTile({ command }: { command: Command }) {
  if (command.agent) {
    return <AgentGlyph slug={command.agent.slug} name={command.agent.name} size="md" className="!h-8 !w-8" />;
  }
  const icon = command.room?.icon ?? command.icon ?? "chevron-right";
  return (
    <span
      aria-hidden
      className={`stage-tile ${command.room ? HUE_CLASS[command.room.hue] : "room-hue-accent"} flex h-8 w-8 shrink-0 items-center justify-center`}
      style={{ borderRadius: 10 }}
    >
      <span className="room-ink h-4 w-4">
        <Icon name={icon} className="block h-full w-full" />
      </span>
    </span>
  );
}

// Global ⌘K / Ctrl+K launcher, mounted once in the root layout. Renders
// nothing (not even a hidden DOM node) while closed — the only always-on
// cost is a single window keydown listener.
export function CommandPalette() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const [prevQuery, setPrevQuery] = useState(query);
  const [agents, setAgents] = useState<FinderAgent[]>([]);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const fetchedAgents = useRef(false);

  const q = query.trim().toLowerCase();
  const agentCommands: Command[] = agents.map((a) => ({
    key: `agent-${a.slug}`,
    group: "Open an agent",
    label: a.name,
    hint: "Open this agent",
    href: `/agents/${a.slug}`,
    agent: a,
  }));
  const ranked = [...GO_TO, ...agentCommands, ...ACTIONS].map((command, order) => ({ command, order, r: rankEntry(command, q) }));
  // Not a name on any button: maybe it is a job ("make a chart"). Then the
  // agents that can do it come up, each with the reason why, and a whole
  // sentence is taken along to the agent.
  if (q.length > 2 && !ranked.some((x) => x.r === 0 || x.r === 1)) {
    const job = q.split(/\s+/).length > 2 ? `?prompt=${encodeURIComponent(query.trim())}` : "";
    findAgents(q, agents).slice(0, 4).forEach((match, i) => {
      const hit = ranked.find((x) => x.command.agent?.slug === match.slug);
      if (hit) Object.assign(hit, { r: 4 + i, command: { ...hit.command, hint: match.reason, href: hit.command.href + job } });
    });
  }
  const filtered = ranked
    .filter((x) => x.r >= 0)
    .sort((a, b) => {
      // Keep the groups together; inside a group, better matches first.
      if (a.command.group !== b.command.group) return a.order - b.order;
      return a.r - b.r || a.order - b.order;
    })
    .map((x) => x.command);

  // Reset the highlighted row whenever the query changes. Adjusting state
  // during render (React's documented pattern for "reset on prop change")
  // instead of in a useEffect avoids an extra render pass.
  if (query !== prevQuery) {
    setPrevQuery(query);
    setHighlighted(0);
  }

  function close() {
    setOpen(false);
    setQuery("");
    setHighlighted(0);
    // Restore focus to whatever had it before the palette opened, falling
    // back to the body so focus never gets stranded on a removed node.
    (previouslyFocused.current ?? document.body).focus();
  }

  function run(command: Command) {
    close();
    const [path, query] = command.href.split("?");
    // "New agent" while already on Agents: the page reads its address only on
    // arrival, so arrive again instead of changing the address under it.
    if (query && path === pathname) window.location.assign(command.href);
    else router.push(command.href);
  }

  // Global open/close shortcut. preventDefault stops the browser's own
  // Ctrl+K (focus address bar) / Cmd+K from firing alongside ours. Also
  // fires when components/app-nav.tsx's "⌘K" chip dispatches this same
  // synthetic keydown on window.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const isModK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
      if (isModK) {
        e.preventDefault();
        if (open) {
          close();
        } else {
          previouslyFocused.current = document.activeElement as HTMLElement | null;
          setOpen(true);
        }
        return;
      }
      if (e.key === "Escape" && open) {
        e.preventDefault();
        close();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  // Autofocus the input whenever the palette opens.
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // The agent list is fetched once, the first time the palette opens, and only
  // on signed-in pages (the front page has no session). A failure is silent
  // (the rooms and actions still work) and the next opening tries again.
  useEffect(() => {
    if (!open || fetchedAgents.current || !roomByHref(pathname)) return;
    fetchedAgents.current = true;
    (async () => {
      try {
        const res = await apiFetch("/api/v1/agents");
        const body: unknown = res.ok ? await res.json() : null;
        if (!Array.isArray(body)) {
          fetchedAgents.current = false;
          return;
        }
        const list = body.flatMap((item): FinderAgent[] => {
          if (typeof item !== "object" || item === null) return [];
          const { slug, name, description } = item as { slug?: unknown; name?: unknown; description?: unknown };
          if (typeof slug !== "string" || typeof name !== "string") return [];
          return [{ slug, name, description: typeof description === "string" ? description : "" }];
        });
        setAgents(list);
      } catch {
        fetchedAgents.current = false;
      }
    })();
  }, [open, pathname]);

  // Keep the highlighted row visible while arrowing through a long list.
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [open, highlighted]);

  if (!open) return null;

  // Tab walks from the field to the last result and back, never out of the window.
  function onDialogKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "Tab") return;
    const items = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>("input, button") ?? []);
    const target = trapTarget(items.length, items.indexOf(document.activeElement as HTMLElement), e.shiftKey);
    if (target === null) return;
    e.preventDefault();
    items[target].focus();
  }

  function onInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlighted((i) => (filtered.length === 0 ? 0 : (i + 1) % filtered.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlighted((i) =>
        filtered.length === 0 ? 0 : (i - 1 + filtered.length) % filtered.length,
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      const command = filtered[highlighted];
      if (command) run(command);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-black/65 px-3 pt-[12vh] backdrop-blur-[2px]"
      onClick={close}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        data-command-palette
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onDialogKeyDown}
        className="kit-pop-in w-full max-w-xl overflow-hidden rounded-2xl border border-white/[0.14] bg-[#0f0f15] shadow-[0_40px_100px_-24px_rgb(0_0_0/0.9)]"
      >
        <div className="flex items-center gap-3 border-b border-hairline px-4">
          <Icon name="search" className="h-[18px] w-[18px] shrink-0 text-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="Jump to… or say what you need"
            aria-label="Jump to"
            className="w-full bg-transparent py-3.5 text-[15px] outline-none placeholder:text-muted"
          />
        </div>
        <ul ref={listRef} role="listbox" aria-label="Results" className="max-h-[min(26rem,60vh)] overflow-y-auto p-2">
          {filtered.map((command, i) => (
            <li key={command.key} role="presentation">
              {i === 0 || filtered[i - 1].group !== command.group ? (
                <p className="px-2.5 pb-1 pt-2 text-xs text-muted">{command.group}</p>
              ) : null}
              <button
                type="button"
                role="option"
                aria-selected={i === highlighted}
                onMouseEnter={() => setHighlighted(i)}
                onClick={() => run(command)}
                className={`kit-t flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm ${
                  i === highlighted ? "bg-white/[0.09] text-foreground" : "text-muted"
                }`}
              >
                <CommandTile command={command} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-foreground">{command.label}</span>
                  <span className="block truncate text-[13px] text-muted">{command.hint}</span>
                </span>
                {i === highlighted ? <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-muted" /> : null}
              </button>
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="px-4 py-8 text-center text-sm text-muted">
              Nothing matches that. Try a room, like Chat, or a job, like chart.
            </li>
          )}
        </ul>
        {/* The palette has handled ↑↓ / Enter / Escape since it shipped and
            advertised none of them. This strip is a plain <div> OUTSIDE the
            listbox, deliberately: e2e/palette.spec.ts counts role="option",
            so anything with that role, or any extra option inside the <ul>,
            would change the count. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-hairline px-4 py-2 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            to move
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>Enter</Kbd>
            to open
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>Esc</Kbd>
            to close
          </span>
        </div>
      </div>
    </div>
  );
}
