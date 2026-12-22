"use client";

// The Agents room: "Meet your agents." A finder, a line-up of tiles and one
// agent in the spotlight. Technical actions sit behind the spotlight's menu;
// "Build your own" opens the workshop.

import { useEffect, useMemo, useState } from "react";

import { AgentFinder } from "@/components/agents/finder";
import { Lineup, type LineupItem } from "@/components/agents/lineup";
import { Spotlight, type AgentAction } from "@/components/agents/spotlight";
import { TeamPicture } from "@/components/agents/team-picture";
import { useLastUsed, useRecordedSample } from "@/components/agents/use-agent-extras";
import { hueOf } from "@/components/agents/agent-orb";
import { promiseFor } from "@/components/agents/agent-copy";
import { Workshop, type WorkshopStart } from "@/components/agents/workshop";
import { AgentEditDrawer } from "@/components/builder/agent-edit-drawer";
import { ConfirmDeleteDrawer, KeysDrawer, RedTeamDrawer, VersionsDrawer } from "@/components/builder/agent-panels";
import { deleteAgent, failureText, runRedTeam, useAgents } from "@/components/builder/agents-api";
import { forget } from "@/lib/trail";
import { DEMO_SANDBOX_SLUG, type Agent, type RedTeamRun } from "@/components/builder/builder-logic";
import { Button, Drawer, LinkButton, Skeleton, useToast } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import {
  EmptyRoom,
  Room,
  RoomHeader,
  RoomSection,
  RoomTabPanel,
  RoomTabs,
  useRoomTab,
  type RoomTabItem,
} from "@/components/room";
import { findAgents } from "@/lib/agent-finder";
import { HUE_CLASS } from "@/lib/rooms";
import { AGENT_GROUPS, agentGroup } from "@/lib/studio-presets";

type Panel = { kind: Exclude<AgentAction, "delete">; agentId: string } | { kind: "delete"; agentId: string };

const TAB_IDS = ["all", ...AGENT_GROUPS.map((g) => g.toLowerCase()), "yours"] as const;
const DEFAULT_SPOT = "deep-research";

/** Built-ins in team order, then the visitor-made ones by name. */
function lineupOrder(agents: Agent[]): Agent[] {
  const first = (a: Agent) => (a.slug === DEFAULT_SPOT ? 0 : 1);
  const groupIndex = (a: Agent) => AGENT_GROUPS.indexOf(agentGroup(a.slug) as (typeof AGENT_GROUPS)[number]);
  return [...agents].sort((a, b) => {
    if (a.is_builtin !== b.is_builtin) return a.is_builtin ? -1 : 1;
    if (a.is_builtin) return first(a) - first(b) || groupIndex(a) - groupIndex(b) || a.name.localeCompare(b.name);
    return a.name.localeCompare(b.name);
  });
}

export default function AgentsPage() {
  const { toast } = useToast();
  const { agents: rawAgents, toolNames, failed, loading, refresh } = useAgents();
  // A built-in name may carry a text arrow ("Meeting Notes → CRM"): say it in words here.
  const agents = useMemo(
    () => rawAgents.map((a) => (a.is_builtin ? { ...a, name: a.name.replace(/\s*\u2192\s*/g, " to ") } : a)),
    [rawAgents],
  );
  const lastUsed = useLastUsed();

  const [tab, setTab] = useRoomTab(TAB_IDS, "all");
  const [query, setQuery] = useState("");
  const [spotSlug, setSpotSlugRaw] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const setSpotSlug = setSpotSlugRaw;
  const [sheetSlug, setSheetSlug] = useState<string | null>(null);
  const [workshop, setWorkshop] = useState<WorkshopStart | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Red-team results live here (not inside the drawer) so a run keeps going if the drawer is closed.
  const [redByAgent, setRedByAgent] = useState<Record<string, RedTeamRun>>({});
  const [redBusy, setRedBusy] = useState<Record<string, boolean>>({});
  const [redError, setRedError] = useState<Record<string, string | null>>({});

  // Links from other rooms: ?find=<text>, ?new=1, ?new=1&from=<slug>. Read once, then clean the address.
  useEffect(() => {
    const url = new URL(window.location.href);
    const find = url.searchParams.get("find");
    const isNew = url.searchParams.get("new") === "1";
    const from = url.searchParams.get("from");
    if (find === null && !isNew) return;
    url.searchParams.delete("find");
    url.searchParams.delete("new");
    url.searchParams.delete("from");
    window.history.replaceState(window.history.state, "", url);
    /* eslint-disable react-hooks/set-state-in-effect -- one-time read of the incoming link */
    if (find) setQuery(find.slice(0, 200));
    if (isNew) setWorkshop({ fromSlug: from ?? undefined });
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const ordered = useMemo(() => lineupOrder(agents), [agents]);
  const sandbox = agents.find((a) => a.slug === DEMO_SANDBOX_SLUG);
  const text = query.trim();
  const matches = useMemo(() => findAgents(text, agents), [text, agents]);
  const matchBySlug = useMemo(() => new Map(matches.map((m) => [m.slug, m])), [matches]);

  const yours = agents.filter((a) => !a.is_builtin);
  const tabs: RoomTabItem[] = [
    { id: "all", label: "All", count: agents.length },
    ...AGENT_GROUPS.map((g) => ({
      id: g.toLowerCase(),
      label: g,
      count: agents.filter((a) => agentGroup(a.slug) === g).length,
    })),
    { id: "yours", label: "Yours", count: yours.length },
  ];
  const activeTab = text ? "all" : tab;

  const items: LineupItem[] = useMemo(() => {
    if (text && matches.length > 0) {
      const rank = new Map(matches.map((m, i) => [m.slug, i]));
      return [...ordered]
        .sort((a, b) => (rank.get(a.slug) ?? 999) - (rank.get(b.slug) ?? 999))
        .map((agent) => {
          const match = matchBySlug.get(agent.slug);
          return { agent, match, best: match === matches[0], dim: !match };
        });
    }
    const inTab = ordered.filter((a) =>
      activeTab === "all" ? true : activeTab === "yours" ? !a.is_builtin : agentGroup(a.slug).toLowerCase() === activeTab,
    );
    return inTab.map((agent) => ({ agent }));
  }, [ordered, text, matches, matchBySlug, activeTab]);

  const spotAgent =
    (spotSlug ? items.find((i) => i.agent.slug === spotSlug)?.agent : undefined) ??
    (text && matches.length > 0 ? items[0]?.agent : undefined) ??
    items.find((i) => i.agent.slug === DEFAULT_SPOT)?.agent ??
    items[0]?.agent;
  const sample = useRecordedSample(spotAgent?.slug ?? null);
  const sheetAgent = sheetSlug ? agents.find((a) => a.slug === sheetSlug) : undefined;
  const sheetSample = useRecordedSample(sheetAgent?.slug ?? null);
  const panelAgent = panel ? agents.find((a) => a.id === panel.agentId) : undefined;

  function changeQuery(next: string) {
    setQuery(next);
    const best = findAgents(next.trim(), agents)[0];
    if (best) setSpotSlug(best.slug);
  }

  function act(agent: Agent, action: AgentAction) {
    setSheetSlug(null);
    setPanel({ kind: action, agentId: agent.id });
  }

  async function runRed(agentId: string) {
    if (redBusy[agentId]) return;
    setRedBusy((b) => ({ ...b, [agentId]: true }));
    setRedError((e) => ({ ...e, [agentId]: null }));
    const r = await runRedTeam(agentId);
    if (r.ok && r.data) {
      const run = r.data;
      setRedByAgent((all) => ({ ...all, [agentId]: run }));
    } else if (!r.ok) {
      setRedError((e) => ({ ...e, [agentId]: failureText(r, "The test did not finish. Please try again.") }));
    } else {
      setRedError((e) => ({ ...e, [agentId]: "The server sent back something we could not read." }));
    }
    setRedBusy((b) => ({ ...b, [agentId]: false }));
  }

  async function confirmDelete(agent: Agent) {
    setDeleting(true);
    const r = await deleteAgent(agent.id);
    setDeleting(false);
    if (!r.ok) {
      toast({ title: "Could not delete", description: failureText(r, `${agent.name} was not deleted.`), tone: "error" });
      return;
    }
    forget("agent", agent.slug);
    setPanel(null);
    setSpotSlug((s) => (s === agent.slug ? null : s));
    toast({ title: "Agent deleted", description: `${agent.name} is gone.`, tone: "success" });
    void refresh();
  }

  function onCreated(agent: Agent | null) {
    void refresh();
    if (agent) {
      setQuery("");
      setTab("yours");
      setSpotSlug(agent.slug);
    }
  }

  const workshopFrom = workshop?.fromSlug ? agents.find((a) => a.slug === workshop.fromSlug) : undefined;
  const workshopReady = workshop !== null && (!workshop.fromSlug || workshopFrom !== undefined || (!loading && agents.length > 0));

  return (
    <Room id="agents">
      <RoomHeader
        lead="A team of specialists, ready to work. Tell us the job and we point you to the right one, or build an agent of your own."
        actions={
          <Button icon="plus" size="lg" onClick={() => setWorkshop({})} data-tour="build">
            Build your own
          </Button>
        }
        tour={{
          id: "agents",
          steps: [
            { target: "finder", title: "Say what you need", body: "Type a job in your own words, or tap an example. The best fit moves to the front." },
            { target: "tile", title: "Point at an agent", body: "Each tile is one agent. Point at it to see what it is good at, or click it to open it." },
            { target: "open", title: "Open it and give it a job", body: "This opens the agent's room, where you ask it things and watch it work." },
            { target: "menu", title: "The technical bits", body: "Settings, keys for other programs, the safety test and older versions are all in this menu." },
            { target: "build", title: "Or build your own", body: "Four short steps. You can try it before you keep it." },
          ],
        }}
      >
        <AgentFinder query={query} onQuery={changeQuery} matches={matches} agents={agents} onBuild={(idea) => setWorkshop({ idea })} />
      </RoomHeader>

      {failed ? (
        <div
          role="alert"
          className="room-panel mt-10 flex flex-wrap items-center gap-3 p-4 text-sm"
        >
          <Icon name="alert-triangle" className="h-4 w-4 shrink-0 text-hue-amber" />
          <p className="min-w-0 flex-1 text-muted">
            The team is not answering. The server may be waking up, which takes about 10 to 20 seconds on the hosted demo.
          </p>
          <Button size="sm" variant="secondary" icon="refresh" onClick={() => void refresh()}>
            Try again
          </Button>
        </div>
      ) : null}

      <section aria-label="The line-up" className="mt-14 sm:mt-16">
        <RoomTabs
          tabs={tabs}
          value={activeTab}
          onChange={(id) => {
            setQuery("");
            setTab(id);
          }}
          ariaLabel="Teams"
        />
        <RoomTabPanel id={activeTab} active>
          <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="min-w-0 lg:col-span-7" aria-busy={loading}>
              {loading ? (
                <ul className="grid grid-cols-2 gap-3 xl:grid-cols-3" aria-hidden>
                  {Array.from({ length: 6 }).map((_, i) => (
                    <li key={i}>
                      <Skeleton height={168} className="rounded-xl" />
                    </li>
                  ))}
                </ul>
              ) : items.length === 0 ? (
                activeTab === "yours" ? (
                  <EmptyRoom
                    icon="sparkle"
                    title="You have not built an agent yet"
                    body="Pick an idea, give it a job and a personality, and it appears here."
                    action={
                      <Button icon="plus" onClick={() => setWorkshop({})}>
                        Build your own
                      </Button>
                    }
                  />
                ) : (
                  <EmptyRoom
                    icon="bot"
                    title={failed ? "The team could not be loaded" : "No agents here yet"}
                    body={failed ? "Try again in a moment." : "Build one and it will show up in this team."}
                    action={
                      failed ? (
                        <Button icon="refresh" variant="secondary" onClick={() => void refresh()}>
                          Try again
                        </Button>
                      ) : (
                        <Button icon="plus" onClick={() => setWorkshop({})}>
                          Build your own
                        </Button>
                      )
                    }
                  />
                )
              ) : (
                <Lineup
                  items={items}
                  selectedSlug={spotAgent?.slug ?? null}
                  onSpot={(slug) => {
                    setTouched(true);
                    setSpotSlug(slug);
                  }}
                  onSheet={(slug) => {
                    setSpotSlug(slug);
                    setSheetSlug(slug);
                  }}
                />
              )}
            </div>

            <aside
              aria-label="Agent in the spotlight"
              className="hidden min-w-0 lg:col-span-5 lg:block [@media(min-height:900px)]:sticky [@media(min-height:900px)]:top-20"
            >
              {spotAgent ? (
                <Spotlight
                  key={spotAgent.slug}
                  agent={spotAgent}
                  lastUsed={lastUsed[spotAgent.id]}
                  sample={sample}
                  hint={touched ? undefined : "Point at a card to meet that agent. Click it to start."}
                  onAction={(a) => act(spotAgent, a)}
                  onCopy={() => setWorkshop({ fromSlug: spotAgent.slug })}
                />
              ) : loading ? (
                <Skeleton height={520} className="rounded-3xl" />
              ) : null}
            </aside>
          </div>
        </RoomTabPanel>
      </section>

      <RoomSection title="How a team works together" hint="One goal, several specialists, one finished answer.">
        <TeamPicture />
      </RoomSection>

      {sheetAgent ? (
        <Drawer
          open
          onClose={() => setSheetSlug(null)}
          title={sheetAgent.name}
          description={promiseFor(sheetAgent)}
          className={`${HUE_CLASS[hueOf(sheetAgent.slug)]} sm:w-[32rem]!`}
          footer={
            <LinkButton
              href={`/agents/${sheetAgent.slug}`}
              size="lg"
              iconRight="arrow-right"
              className="w-full justify-center"
            >
              Open {sheetAgent.name}
            </LinkButton>
          }
        >
          <Spotlight
            agent={sheetAgent}
            lastUsed={lastUsed[sheetAgent.id]}
            sample={sheetSample}
            stageHeight="270px"
            hideOpen
            onAction={(a) => act(sheetAgent, a)}
            onCopy={() => {
              setSheetSlug(null);
              setWorkshop({ fromSlug: sheetAgent.slug });
            }}
          />
        </Drawer>
      ) : null}

      {workshop && workshopReady ? (
        <Workshop
          start={{ ...workshop, fromSlug: workshopFrom?.slug }}
          agents={agents}
          toolNames={toolNames}
          onClose={() => setWorkshop(null)}
          onCreated={onCreated}
        />
      ) : null}

      {panel && panelAgent && panel.kind === "edit" ? (
        <AgentEditDrawer
          key={panelAgent.id}
          agent={panelAgent}
          sandbox={sandbox}
          toolNames={toolNames}
          onClose={() => setPanel(null)}
          onSaved={() => void refresh()}
          onCopy={() => {
            setPanel(null);
            setWorkshop({ fromSlug: panelAgent.slug });
          }}
        />
      ) : null}
      {panel && panelAgent && panel.kind === "keys" ? (
        <KeysDrawer key={panelAgent.id} agent={panelAgent} onClose={() => setPanel(null)} />
      ) : null}
      {panel && panelAgent && panel.kind === "redteam" ? (
        <RedTeamDrawer
          key={panelAgent.id}
          agent={panelAgent}
          run={redByAgent[panelAgent.id]}
          busy={!!redBusy[panelAgent.id]}
          error={redError[panelAgent.id] ?? null}
          onRun={() => void runRed(panelAgent.id)}
          onClose={() => setPanel(null)}
        />
      ) : null}
      {panel && panelAgent && panel.kind === "versions" ? (
        <VersionsDrawer
          key={panelAgent.id}
          agent={panelAgent}
          sandbox={sandbox}
          onClose={() => setPanel(null)}
          onChanged={() => void refresh()}
        />
      ) : null}
      {panel && panelAgent && panel.kind === "delete" ? (
        <ConfirmDeleteDrawer
          agent={panelAgent}
          busy={deleting}
          onConfirm={() => void confirmDelete(panelAgent)}
          onClose={() => setPanel(null)}
        />
      ) : null}
    </Room>
  );
}
