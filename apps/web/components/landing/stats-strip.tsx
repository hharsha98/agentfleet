import { Reveal } from "./reveal";

// Honest, verifiable numbers — no invented metrics. Kept in one place so
// they're easy to audit against the actual test suites/agent registry.
const STATS: { value: string; label: string }[] = [
  { value: "17", label: "built-in agents" },
  { value: "2", label: "runtimes: LangGraph and Pydantic AI" },
  { value: "497", label: "backend tests, all passing" },
  { value: "35", label: "end-to-end tests" },
  { value: "94 ms", label: "p95 on list endpoints (k6, local)" },
];

export function StatsStrip() {
  return (
    <Reveal className="border-y border-hairline">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-6 px-6 py-8 sm:grid-cols-3 lg:grid-cols-5 lg:gap-x-8">
        {STATS.map((stat) => (
          <div key={stat.label} className="flex flex-col gap-1">
            <span className="text-2xl font-medium tabular-nums tracking-tight text-foreground sm:text-3xl">
              {stat.value}
            </span>
            <span className="text-xs text-muted">{stat.label}</span>
          </div>
        ))}
      </div>
    </Reveal>
  );
}
