"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { Panel } from "@/components/dash/panel";
import { HowItWorks, type ExplainerStep } from "@/components/explainer";
import { AgentPicker } from "@/components/evals/agent-picker";
import { listAgents } from "@/components/evals/api";
import type { EvalAgent } from "@/components/evals/logic";
import { AgentSuite } from "@/components/evals/suite";
import { Button, Skeleton } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { PageHeader } from "@/components/page-header";
import { Term } from "@/components/term";

export default function EvalsPage() {
  const [agents, setAgents] = useState<EvalAgent[]>([]);
  const [agentId, setAgentId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshAgents = useCallback(async () => {
    const res = await listAgents();
    if (res.ok) {
      setAgents(res.value);
      // Keep the current pick if it still exists, otherwise start on the first agent.
      setAgentId((current) => (res.value.some((a) => a.id === current) ? current : (res.value[0]?.id ?? "")));
      setError(null);
    } else {
      setError(res.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    // refreshAgents() only sets state after `await` resolves: the fetch-on-mount idiom.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshAgents();
  }, [refreshAgents]);

  const agent = agents.find((a) => a.id === agentId) ?? null;

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        icon={<Icon name="list-checks" />}
        hue="red"
        title="Eval Center"
        description="Give each agent a test suite. Run it and watch every case pass or fail, so a prompt change that breaks behaviour gets caught."
      />

      <div className="mt-6">
        <Panel
          title="Pick an agent"
          description="A test suite belongs to one agent. Everything below is for the agent you pick."
          delay={0}
          hue="red"
        >
          {loading ? (
            <div aria-busy="true" className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <Skeleton height={56} className="rounded-xl" />
              <Skeleton height={56} className="rounded-xl" />
              <Skeleton height={56} className="rounded-xl" />
            </div>
          ) : error ? (
            <div role="alert" className="rounded-xl border border-hue-red/30 bg-hue-red/10 p-4">
              <p className="flex items-start gap-2 text-sm">
                <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0 text-danger-soft" />
                {error}
              </p>
              <Button
                className="mt-3"
                variant="secondary"
                size="sm"
                icon="refresh"
                onClick={() => {
                  setLoading(true);
                  void refreshAgents();
                }}
              >
                Retry
              </Button>
            </div>
          ) : agents.length === 0 ? (
            <p className="text-sm text-muted">
              Nothing to test yet. Build an agent on{" "}
              <Link
                href="/agents"
                className="cursor-pointer text-accent transition-opacity duration-200 hover:opacity-80"
              >
                the agent builder
              </Link>{" "}
              first, then come back and give it a suite.
            </p>
          ) : (
            <AgentPicker agents={agents} value={agentId} onChange={setAgentId} />
          )}
        </Panel>
      </div>

      {agent && (
        <div className="mt-4">
          <AgentSuite key={agent.id} agent={agent} />
        </div>
      )}

      <HowItWorks title="How it works" className="mt-4" delay={0} steps={EVAL_STEPS} hue="red" />

      <p className="mt-4 text-sm text-muted">
        Evals check whether this agent is <em>right</em>. To see what gets caught when text tries to hijack it (an{" "}
        <Term k="injection_flag">injection flag</Term>) or when a reply carries personal data,{" "}
        <Link
          href="/guardrails"
          className="cursor-pointer text-accent transition-opacity duration-200 hover:opacity-80"
        >
          open the Guardrails sandbox
        </Link>
        .
      </p>
    </main>
  );
}

// Three beats, in the order a newcomer actually meets them: write a case, run
// the suite, then let CI run it for you.
const EVAL_STEPS: ExplainerStep[] = [
  {
    hue: "red",
    title: "Write a golden case",
    description:
      "Save an input together with the answer you already know is good: words the reply must or must not contain, or a rubric a second model grades against.",
  },
  {
    hue: "red",
    title: "Run the suite",
    description:
      "Every case is replayed against the agent's current prompt, model, and tools. You see each case pass or fail as it finishes, with the reply it produced.",
  },
  {
    hue: "red",
    title: "Let CI hold the line",
    description:
      "Point your pipeline at the same suite and a prompt change that quietly breaks behaviour stops being something you find out about in production.",
  },
];
