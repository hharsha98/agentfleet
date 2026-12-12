import Link from "next/link";

import { Icon } from "@/components/landing/icons";
import { StudioClient, type StudioAgent } from "@/components/studio/studio-client";
import { apiFetchServer } from "@/lib/api";

type RawAgent = {
  id?: string;
  slug?: string;
  name?: string;
  description?: string;
  model?: string;
  tools?: string[];
};

export default async function AgentStudioPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ prompt?: string | string[] }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const rawPrompt = Array.isArray(query.prompt) ? query.prompt[0] : query.prompt;
  // Prefill only: the studio never sends a prompt that arrived in the URL.
  const initialPrompt = rawPrompt ? rawPrompt.slice(0, 2000) : undefined;

  let list: RawAgent[] = [];
  try {
    const res = await apiFetchServer("/api/v1/agents", { cache: "no-store" });
    if (res.ok) list = (await res.json()) as RawAgent[];
  } catch {
    // API offline: fall through to the friendly message below.
  }

  const agents = list
    .filter((a): a is RawAgent & { id: string; slug: string; name: string } =>
      Boolean(a.id && a.slug && a.name),
    )
    .map((a) => ({ slug: a.slug, name: a.name }));
  const found = list.find((a) => a.slug === slug && a.id && a.name);

  if (!found) {
    const suggestions = agents.slice(0, 4);
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-16 sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight">
          {list.length === 0 ? "We could not load the agents" : "We could not find that agent"}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {list.length === 0
            ? "The server did not answer. Reload the page in a moment."
            : "The link may be old, or the agent may have been renamed. Here are some you can open instead."}
        </p>
        {suggestions.length > 0 && (
          <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {suggestions.map((a) => (
              <li key={a.slug}>
                <Link
                  href={`/agents/${a.slug}`}
                  className="af-hover-nav flex min-h-12 items-center rounded-lg border border-hairline px-4 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {a.name}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Link
          href="/agents"
          className="mt-6 inline-flex min-h-10 items-center text-sm text-accent hover:opacity-80"
        >
          See all agents
          <Icon name="arrow-right" className="ml-1.5 h-3.5 w-3.5" />
        </Link>
      </div>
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

  return <StudioClient agent={agent} agents={agents} initialPrompt={initialPrompt} />;
}
