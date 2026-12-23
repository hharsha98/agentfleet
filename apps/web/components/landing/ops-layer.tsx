import { LitLink } from "@/components/room/lit";

import { HUE_CLASSES, IconTile, type Hue, type IconName } from "./icons";
import { Reveal } from "./reveal";
import { SectionHeader } from "./section-header";

// Each tag is checked against the code:
// - Evals: .github/workflows/evals.yml runs the offline eval gate on every
//   push to main and every pull request.
// - Guardrails: wrap_tool_output (apps/api/app/services/guardrails.py) screens
//   everything a tool returns, on every agent turn (chat.py, graph_runtime.py,
//   pydantic_runtime.py).
// - Usage: per-agent budgets (apps/api/app/routes/budgets.py).
// - Versions: publish and rollback in components/builder/agent-panels.tsx.
const OPS_ITEMS: {
  icon: IconName;
  hue: Hue;
  tag: string;
  title: string;
  description: string;
  href: string;
}[] = [
  {
    icon: "list-checks",
    hue: "green",
    tag: "Also runs on every change",
    title: "Give your agents an exam",
    description: "Real questions, a strict marker, and a clear pass or fail.",
    href: "/evals",
  },
  {
    icon: "shield",
    hue: "red",
    tag: "Checks everything agents read",
    title: "Try to trick them",
    description:
      "Type an attack or a private phone number and see what the guard catches.",
    href: "/guardrails",
  },
  {
    icon: "gauge",
    hue: "blue",
    tag: "Per agent and per day",
    title: "Set a limit, sleep well",
    description:
      "Every run is counted. At the limit the agents stop, not your budget.",
    href: "/usage",
  },
  {
    icon: "git-branch",
    hue: "violet",
    tag: "Go back any time",
    title: "Take back any change",
    description:
      "Each change to an agent is a new version. Going back is one click.",
    href: "/agents",
  },
];

export function OpsLayer() {
  return (
    <div className="flex flex-col gap-10">
      <Reveal>
        <SectionHeader
          eyebrow="Check and trust"
          hue="red"
          title="Know that it is safe before you use it"
          tagline="Four rooms where you can test the fleet yourself."
        />
      </Reveal>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {OPS_ITEMS.map((item, i) => (
          <Reveal key={item.title} delay={i * 40} className="h-full">
            <LitLink
              href={item.href}
              hue={item.hue}
              className="flex h-full cursor-pointer flex-col gap-3 p-6"
            >
              <div className="flex items-center gap-3">
                <IconTile icon={item.icon} hue={item.hue} />
                <span className={`text-xs font-medium ${HUE_CLASSES[item.hue].icon}`}>
                  {item.tag}
                </span>
              </div>
              <h3 className="text-lg font-medium tracking-tight text-foreground">
                {item.title}
              </h3>
              <p className="text-sm text-muted">{item.description}</p>
            </LitLink>
          </Reveal>
        ))}
      </div>
    </div>
  );
}
