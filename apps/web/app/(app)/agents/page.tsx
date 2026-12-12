"use client";

import { useState } from "react";

import { AgentCard, type CardAction } from "@/components/builder/agent-card";
import { AgentEditDrawer } from "@/components/builder/agent-edit-drawer";
import { KeysDrawer, RedTeamDrawer, VersionsDrawer } from "@/components/builder/agent-panels";
import { deleteAgent, failureText, runRedTeam, useAgents } from "@/components/builder/agents-api";
import {
  DEMO_SANDBOX_SLUG,
  matchesFilter,
  sortAgents,
  type AgentFilter,
  type RedTeamRun,
} from "@/components/builder/builder-logic";
import { NewAgentWizard } from "@/components/builder/new-agent-wizard";
import { StatCard } from "@/components/dash/stat-card";
import { EmptyState } from "@/components/empty-state";
import { HowItWorks, type ExplainerStep } from "@/components/explainer";
import { Button, Chip, Skeleton, TextInput, useToast } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { PageHeader } from "@/components/page-header";
import { Term } from "@/components/term";

type Panel = { kind: CardAction; agentId: string };

export default function AgentsPage() {
  const { toast } = useToast();
  const { agents, total, toolNames, failed, loading, refresh } = useAgents();

  const [filter, setFilter] = useState<AgentFilter>("all");
  const [query, setQuery] = useState("");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Red-team results live here (not inside the panel) so a run keeps going,
  // and its score stays on the card, if the panel is closed.
  const [redByAgent, setRedByAgent] = useState<Record<string, RedTeamRun>>({});
  const [redBusy, setRedBusy] = useState<Record<string, boolean>>({});
  const [redError, setRedError] = useState<Record<string, string | null>>({});

  const sandbox = agents.find((a) => a.slug === DEMO_SANDBOX_SLUG);
  const builtinCount = agents.filter((a) => a.is_builtin).length;
  const customCount = agents.length - builtinCount;
  const runtimes = Array.from(new Set(agents.map((a) => a.runtime || "langgraph"))).sort();

  const visible = sortAgents(agents).filter((a) => matchesFilter(a, filter, query));
  const panelAgent = panel ? agents.find((a) => a.id === panel.agentId) : undefined;

  async function runRed(agentId: string) {
    if (redBusy[agentId]) return;
    setRedBusy((b) => ({ ...b, [agentId]: true }));
    setRedError((e) => ({ ...e, [agentId]: null }));
    const r = await runRedTeam(agentId);
    if (r.ok && r.data) {
      const run = r.data;
      setRedByAgent((all) => ({ ...all, [agentId]: run }));
    } else if (!r.ok) {
      setRedError((e) => ({ ...e, [agentId]: failureText(r, "The red-team run failed. Please try again.") }));
    } else {
      setRedError((e) => ({ ...e, [agentId]: "The server sent back something we could not read." }));
    }
    setRedBusy((b) => ({ ...b, [agentId]: false }));
  }

  async function confirmDelete(agentId: string, name: string) {
    setDeletingId(agentId);
    const r = await deleteAgent(agentId);
    setDeletingId(null);
    setConfirmDeleteId(null);
    if (!r.ok) {
      toast({ title: "Could not delete", description: failureText(r, `${name} was not deleted.`), tone: "error" });
      return;
    }
    toast({ title: "Agent deleted", description: `${name} is gone.`, tone: "success" });
    void refresh();
  }

  function clearFilters() {
    setFilter("all");
    setQuery("");
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        icon={<Icon name="blocks" />}
        hue="amber"
        title="Agent builder"
        description="Build a new agent in minutes: instructions, tools, model. Publish versions, roll back bad ones, and red-team it before it ships."
      >
        <Button icon="plus" onClick={() => setWizardOpen(true)}>
          New agent
        </Button>
      </PageHeader>

      {failed ? (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-hairline bg-surface-1 p-3.5 text-sm"
        >
          <Icon name="alert-triangle" className="h-4 w-4 shrink-0 text-hue-amber" />
          <p className="min-w-0 flex-1 text-muted">
            The server is not answering. It may be waking up from sleep (about 10 to 20 seconds on the hosted demo).
          </p>
          <Button size="sm" variant="secondary" icon="refresh" onClick={() => void refresh()}>
            Retry
          </Button>
        </div>
      ) : null}

      {sandbox ? (
        <p className="mt-4 max-w-3xl text-sm text-muted">
          Hosted demo: publish, version, MCP, and prompt edits belong on{" "}
          <button
            type="button"
            onClick={() => setPanel({ kind: "edit", agentId: sandbox.id })}
            className="kit-focus cursor-pointer rounded font-medium text-foreground underline underline-offset-4"
          >
            {sandbox.name}
          </button>
          . Built-in roster cards are read-only, so they only offer View.
        </p>
      ) : null}

      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard
          label="Total agents"
          value={total ?? agents.length}
          sub={total != null && total > agents.length ? `${agents.length} shown` : undefined}
          icon={<Icon name="blocks" />}
          hue="amber"
        />
        <StatCard
          label="Built-in / custom"
          value={`${builtinCount} / ${customCount}`}
          sub="builtin / custom"
          icon={<Icon name="shield" />}
          hue="blue"
          delay={40}
        />
        <StatCard
          label="Runtimes"
          value={runtimes.length}
          sub={runtimes.length > 0 ? runtimes.join(", ") : "No agents yet"}
          icon={<Icon name="git-branch" />}
          hue="violet"
          delay={80}
        />
      </div>

      <section aria-labelledby="fleet-heading" className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="fleet-heading" className="text-lg font-semibold text-foreground">
            Your fleet
          </h2>
          <div className="relative w-full sm:w-72">
            <Icon
              name="search"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            />
            <TextInput
              type="search"
              aria-label="Search agents"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name or purpose"
              autoComplete="off"
              className="h-10 pl-9"
            />
          </div>
        </div>

        <div role="group" aria-label="Show" className="mt-3 flex flex-wrap gap-2">
          <Chip selected={filter === "all"} onClick={() => setFilter("all")}>
            All ({agents.length})
          </Chip>
          <Chip selected={filter === "builtin"} onClick={() => setFilter("builtin")}>
            Built-in ({builtinCount})
          </Chip>
          <Chip selected={filter === "custom"} onClick={() => setFilter("custom")}>
            Custom ({customCount})
          </Chip>
        </div>

        {/* One legend for the card actions, instead of the same sentence on every card. */}
        {agents.length > 0 ? (
          <p className="mt-3 max-w-3xl text-[13px] leading-relaxed text-muted">
            <span className="text-foreground">API keys</span> lets your own code call an agent over HTTP.{" "}
            <span className="text-foreground">Red-team</span> throws attacks at it and counts how many it refuses (
            <Term k="red_team">red-teaming</Term>). <span className="text-foreground">Versions</span> is where you
            freeze a numbered <Term k="version">version</Term> and <Term k="rollback">roll back</Term> to an earlier
            one.
          </p>
        ) : null}

        <div className="mt-4" aria-busy={loading}>
          {loading ? (
            <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <li key={i}>
                  <Skeleton height={176} className="rounded-xl" />
                </li>
              ))}
            </ul>
          ) : agents.length === 0 && !failed ? (
            <EmptyState
              glyph={<Icon name="bot" className="h-7 w-7" />}
              title="No agents yet"
              description="Create one to give it instructions, tools and a model."
              action={{ label: "Create your first agent", onClick: () => setWizardOpen(true) }}
            />
          ) : visible.length === 0 && agents.length > 0 ? (
            <div className="rounded-xl border border-hairline bg-surface-1 p-6 text-center">
              <p className="text-sm font-medium text-foreground">No agents match</p>
              <p className="mt-1 text-sm text-muted">Try a different word, or show all agents.</p>
              <Button className="mt-3" size="sm" variant="secondary" onClick={clearFilters}>
                Show all
              </Button>
            </div>
          ) : (
            <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {visible.map((a) => (
                <li key={a.id}>
                  <AgentCard
                    agent={a}
                    redTeam={redByAgent[a.id]}
                    confirmingDelete={confirmDeleteId === a.id}
                    deleting={deletingId === a.id}
                    onAction={(kind) => setPanel({ kind, agentId: a.id })}
                    onAskDelete={() => setConfirmDeleteId(a.id)}
                    onCancelDelete={() => setConfirmDeleteId(null)}
                    onConfirmDelete={() => void confirmDelete(a.id, a.name)}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <HowItWorks title="How it works" className="mt-8" delay={20} steps={AGENT_STEPS} hue="amber" />

      {wizardOpen ? (
        <NewAgentWizard
          open
          onClose={() => setWizardOpen(false)}
          toolNames={toolNames}
          onCreated={() => void refresh()}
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
    </main>
  );
}

// Four beats rather than the usual three, because "publish" and "red-team"
// are separate decisions and collapsing them hid the one that matters: you
// attack the agent before it ships, not after.
const AGENT_STEPS: ExplainerStep[] = [
  {
    hue: "amber",
    title: "Describe the agent",
    description:
      "Name it, then write the instructions. They are the whole job description: what this agent does, how it answers, and what it should refuse.",
  },
  {
    hue: "amber",
    title: "Give it tools",
    description:
      "Switch on the built-in tools it may use, or point it at an MCP server to borrow tools from outside. Either way it gains them without a code change.",
  },
  {
    hue: "amber",
    title: "Publish a version",
    description:
      "Publishing freezes the current prompt, model and tools as a numbered snapshot behind an API key. Your later edits stay invisible to callers until you publish again.",
  },
  {
    hue: "amber",
    title: "Red-team it before it ships",
    description:
      "Run the jailbreak and injection suite and read the score. If something bad does get out, roll back to the last version that behaved.",
  },
];
