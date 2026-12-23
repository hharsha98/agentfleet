import { HomeClient } from "@/components/home/home-client";
import type { FinderAgent } from "@/lib/agent-finder";
import { apiFetchServer } from "@/lib/api";
import { roomMetadata } from "@/lib/room-metadata";

export const metadata = roomMetadata("home");

export default async function HomePage() {
  // The agents feed the question field's suggestions. If the server is offline
  // the page still opens; the field then offers a mission instead.
  let agents: FinderAgent[] = [];
  try {
    const res = await apiFetchServer("/api/v1/agents", { cache: "no-store" });
    if (res.ok) {
      const rows = (await res.json()) as FinderAgent[];
      agents = rows.map((a) => ({ slug: a.slug, name: a.name, description: a.description, is_builtin: a.is_builtin }));
    }
  } catch {
    // offline: fall through with an empty team
  }
  return <HomeClient agents={agents} />;
}
