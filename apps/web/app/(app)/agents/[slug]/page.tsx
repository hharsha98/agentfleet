import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cache } from "react";

import { Lost } from "@/components/lost";
import { Room } from "@/components/room";
import { StudioClient, type StudioAgent } from "@/components/studio/studio-client";
import { findAgents } from "@/lib/agent-finder";
import { apiFetchServer } from "@/lib/api";
import { softLineFor } from "@/lib/studio-copy";

type RawAgent = {
  id?: string;
  slug?: string;
  name?: string;
  description?: string;
  model?: string;
  tools?: string[];
};

/** Every agent, asked for once per request: the title and the page both need it. */
const loadAgents = cache(async (): Promise<RawAgent[]> => {
  try {
    const res = await apiFetchServer("/api/v1/agents", { cache: "no-store" });
    if (res.ok) return (await res.json()) as RawAgent[];
  } catch {
    // API offline: the page shows a friendly message instead.
  }
  return [];
});

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ prompt?: string | string[]; open?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: (await loadAgents()).find((a) => a.slug === slug)?.name ?? "Agent not found" };
}

export default async function AgentStudioPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const query = await searchParams;
  const rawPrompt = Array.isArray(query.prompt) ? query.prompt[0] : query.prompt;
  // Prefill only: the studio never sends a prompt that arrived in the URL.
  const initialPrompt = rawPrompt ? rawPrompt.slice(0, 2000) : undefined;
  const openRun = typeof query.open === "string" && /^[\w-]{8,64}$/.test(query.open) ? query.open : undefined;

  const list = await loadAgents();
  const agents = list
    .filter((a): a is RawAgent & { id: string; slug: string; name: string } =>
      Boolean(a.id && a.slug && a.name),
    )
    .map((a) => ({ slug: a.slug, name: a.name, description: a.description ?? "" }));
  const found = list.find((a) => a.slug === slug && a.id && a.name);

  // Somebody typed the address of a builder: open it.
  if (!found && slug === "new") redirect("/agents?new=1");

  if (!found) {
    const wanted = slug.replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 40);
    // The closest names first ("data-analist" finds the Data Analyst), then the rest.
    const close = findAgents(wanted, agents).map((m) => m.slug);
    const order = [...close, ...agents.map((a) => a.slug).filter((s) => !close.includes(s))].slice(0, 6);
    return (
      <Room id="agents">
        {agents.length === 0 ? (
          <Lost
            broken
            title="The agents did not load."
            soft="They are not gone."
            lead="The server did not answer. Wait a moment and try again, or carry on in another room."
          />
        ) : (
          <Lost
            title="Nobody here has that name."
            soft="Meet someone who can help."
            lead={`There is no agent called “${wanted}”. It may have been renamed or removed. Press an agent to open it.`}
            caption="Press an agent to open it."
            places={order.flatMap((s) => {
              const a = agents.find((x) => x.slug === s);
              return a ? [{ id: s, agentSlug: s, label: a.name, href: `/agents/${s}`, caption: `${softLineFor(s, a.description)}.` }] : [];
            })}
            actions={[{ label: "See all agents", href: "/agents" }]}
          />
        )}
      </Room>
    );
  }

  const agent: StudioAgent = {
    id: found.id as string,
    slug: found.slug as string,
    name: found.name as string,
    description: found.description ?? "",
    model: found.model ?? "",
    tools: Array.isArray(found.tools) ? found.tools : [],
  };

  return <StudioClient agent={agent} agents={agents} initialPrompt={initialPrompt} openRun={openRun} />;
}
