"use client";

// The wide "machine" at the top of the Workflows page: one example chain from
// left to right, an agent tile per step with its plain job below, and light
// that runs through it. "Play a preview" moves the light once, with a caption
// for each round, and calls nothing. It says so on the stage.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Stage, waves, type StageLink, type StageNode } from "@/components/room";
import { Button } from "@/components/kit";
import type { WorkflowExample } from "@/lib/workflow-examples";

import { chainRounds, previewCaptions, stepCaption } from "./chain-logic";
import { agentDisplayName } from "./format";
import styles from "./chains.module.css";
import type { WorkflowGraph } from "./graph-model";
import { AGENT_VISUALS, hueForSlug } from "@/components/agent-visual";

const ROUND_MS = 1500;

export function HeroMachine({ example, busy, onRun, onOpen }: {
  example: WorkflowExample;
  busy: "run" | "open" | null;
  onRun: () => void;
  onOpen: () => void;
}) {
  const graph = example.graph as unknown as WorkflowGraph;
  const rounds = useMemo(() => chainRounds(graph, example.jobs), [graph, example.jobs]);
  const captions = useMemo(() => previewCaptions(rounds, agentDisplayName), [rounds]);

  // -1 = resting, 0..n-1 = that round is lit, n = finished.
  const [at, setAt] = useState(-1);
  const timer = useRef<number | null>(null);
  const stop = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);

  // Another example, or leaving the page, ends the preview.
  useEffect(() => {
    return () => stop();
  }, [stop]);
  const [shownFor, setShownFor] = useState(example.id);
  if (shownFor !== example.id) {
    setShownFor(example.id);
    setAt(-1);
  }
  useEffect(() => {
    stop();
  }, [example.id, stop]);

  const play = useCallback(() => {
    stop();
    const last = rounds.length;
    const tick = (n: number) => {
      setAt(n);
      if (n >= last) {
        timer.current = null;
        return;
      }
      // A hidden tab holds the preview where it is instead of racing ahead.
      timer.current = window.setTimeout(() => {
        if (document.hidden) {
          const wait = () => {
            if (document.hidden) timer.current = window.setTimeout(wait, 400);
            else tick(n + 1);
          };
          wait();
        } else tick(n + 1);
      }, ROUND_MS);
    };
    tick(0);
  }, [rounds.length, stop]);

  // The first time the machine scrolls into view it plays the preview once by
  // itself, unless the visitor asked for less motion.
  const section = useRef<HTMLElement>(null);
  const autoPlayed = useRef(false);
  useEffect(() => {
    const el = section.current;
    if (!el || autoPlayed.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (autoPlayed.current || !entries.some((e) => e.isIntersecting)) return;
        autoPlayed.current = true;
        io.disconnect();
        play();
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [play]);

  const playing = at >= 0 && at < rounds.length;
  const positions = useMemo(
    () => waves(rounds.map((r) => r.map((s) => s.id)), { from: 14, to: 86, top: 30, bottom: 70 }),
    [rounds],
  );
  const stateOf = (id: string): "idle" | "active" | "done" => {
    if (at < 0) return "idle";
    const r = rounds.findIndex((round) => round.some((s) => s.id === id));
    if (at >= rounds.length) return "done";
    return r < at ? "done" : r === at ? "active" : "idle";
  };

  const nodes: StageNode[] = rounds.flat().map((s) => {
    const visual = AGENT_VISUALS[s.slug];
    const p = positions[s.id];
    return {
      id: s.id,
      label: agentDisplayName(s.slug),
      agentSlug: s.slug,
      hue: visual?.hue ?? hueForSlug(s.slug),
      x: p.x,
      y: p.y,
      size: "lg",
      state: stateOf(s.id),
      caption: `${s.number}. ${stepCaption(s, agentDisplayName)}`,
    };
  });
  const links: StageLink[] = graph.edges.map((e) => {
    const to = stateOf(e.target);
    return { from: e.source, to: e.target, state: to === "active" ? "active" : to === "done" ? "done" : "idle" };
  });

  return (
    <section ref={section} aria-label="One chain, step by step" className="mt-10">
      <Stage
        ariaLabel={`${example.name}: ${rounds.flat().length} steps from left to right`}
        nodes={nodes}
        links={links}
        caption={playing ? captions[at] : at >= rounds.length ? "Done. That is the whole chain." : example.promise}
        height="clamp(280px, 30vw, 380px)"
        rings={0}
        footer={<span className="whitespace-nowrap text-[12px] text-muted">{playing || at >= rounds.length ? "Preview, nothing is running" : null}</span>}
      />

      <ol className={`${styles.steps} mt-3`}>
        {rounds.flat().map((s) => {
          const state = stateOf(s.id);
          return (
            <li key={s.id} className={styles.step} data-lit={state === "active"} data-dim={playing && state === "idle"}>
              <span className="block text-[12px] tabular-nums text-muted">Step {s.number}</span>
              <span className="mt-0.5 block text-[14px] leading-snug text-foreground">{stepCaption(s, agentDisplayName)}</span>
            </li>
          );
        })}
      </ol>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button icon="play" loading={busy === "run"} disabled={busy !== null} onClick={onRun}>
          Run this one
        </Button>
        <Button variant="secondary" icon="pencil" loading={busy === "open"} disabled={busy !== null} onClick={onOpen}>
          Open and change it
        </Button>
        <Button variant="ghost" icon="eye" disabled={playing} onClick={play}>
          {at >= rounds.length ? "Play the preview again" : "Play a preview"}
        </Button>
      </div>
    </section>
  );
}
