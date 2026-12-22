import { STATS } from "./copy";
import { Reveal } from "./reveal";

// Five honest numbers. They live in ./copy (STATS) so they can be updated in
// one place and checked against the room list and the agent list.
export function StatsStrip() {
  return (
    <Reveal className="border-y border-hairline">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-6 px-6 py-8 sm:grid-cols-3 lg:grid-cols-5 lg:gap-x-8">
        {STATS.map((stat) => (
          <div key={stat.label} className="flex flex-col gap-1">
            <span className="font-display text-4xl font-normal tabular-nums tracking-tight text-foreground sm:text-5xl">
              {stat.value}
            </span>
            <span className="text-xs text-muted">{stat.label}</span>
          </div>
        ))}
      </div>
    </Reveal>
  );
}
