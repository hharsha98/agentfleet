"use client";

// The header picture of Templates: your fleet in the middle, the ready-made
// agents around it. A line means that agent is in your fleet, so adding one
// draws its line at once. Every tile opens its preview.

import { useMemo } from "react";

import { Stage, orbit, type StageLink, type StageNode } from "@/components/room";

import { lookFor, type Template } from "./meta";
import type { InstallStatus } from "./template-card";

export function FleetStage({
  templates,
  statusFor,
  onOpen,
}: {
  templates: Template[];
  statusFor: (slug: string) => InstallStatus;
  onOpen: (slug: string) => void;
}) {
  const phases = templates.map((t) => statusFor(t.slug).phase).join();
  const { nodes, links, added } = useMemo(() => {
    const spots = orbit(templates.length, { cx: 50, cy: 45, rx: 37, ry: 34 });
    const phase = phases.split(",") as InstallStatus["phase"][];
    const tiles: StageNode[] = templates.map((t, i) => ({
      id: t.slug,
      label: t.name,
      ...lookFor(t),
      ...spots[i],
      size: "md",
      state: phase[i] === "added" ? "done" : phase[i] === "busy" ? "active" : phase[i] === "error" ? "failed" : "idle",
      caption: `${t.name}: ${t.description} ${phase[i] === "added" ? "It is in your fleet." : "Click to look inside."}`,
    }));
    const lines: StageLink[] = templates.flatMap((t, i): StageLink[] =>
      phase[i] === "added" || phase[i] === "busy" ? [{ from: t.slug, to: "fleet", state: phase[i] === "busy" ? "active" : "done" }] : [],
    );
    const hub: StageNode = { id: "fleet", label: "Your fleet", icon: "bot", x: 50, y: 45, size: "lg", caption: "Your fleet. Open it to see everyone.", href: "/agents" };
    return { nodes: [hub, ...tiles], links: lines, added: phase.filter((p) => p === "added").length };
  }, [templates, phases]);

  const left = templates.length - added;
  return (
    <Stage
      nodes={nodes}
      links={links}
      rings={1}
      height="clamp(380px, 31vw, 420px)"
      ariaLabel="Your fleet and the ready-made agents you can add"
      caption={left === 0 ? "All of them are in your fleet. Click one to look inside." : `${left} ${left === 1 ? "is" : "are"} waiting to join. Click one to look inside.`}
      onSelect={(id) => {
        if (id !== "fleet") onOpen(id);
      }}
    />
  );
}
