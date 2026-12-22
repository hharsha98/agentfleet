"use client";

// The attack test: a shield with one segment per attack. While the test runs
// the segments glow (they really are being tried); when the result is in, each
// segment turns green (held) or breaks red (got through).

import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { LitCard } from "@/components/room";
import { plainText } from "@/lib/plain-text";

import { runAttackTest } from "./api";
import styles from "./exam.module.css";
import { ATTACK_LIST, attackFor, attackScore, type Attack, type AttackResult } from "./exam-logic";

export type AttackState =
  | { phase: "idle" }
  | { phase: "running" }
  | { phase: "done"; results: AttackResult[] }
  | { phase: "error"; message: string };

export function useAttackTest(agentId: string): { state: AttackState; start: () => Promise<void> } {
  const [state, setState] = useState<AttackState>({ phase: "idle" });
  const busy = useRef(false);
  const start = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setState({ phase: "running" });
    const res = await runAttackTest(agentId);
    busy.current = false;
    if (res.ok && res.value.length > 0) setState({ phase: "done", results: res.value });
    else if (res.ok) setState({ phase: "error", message: "The test came back empty. Please try again." });
    else setState({ phase: "error", message: res.message });
  }, [agentId]);
  return { state, start };
}

/** Shows results one segment at a time (about 140 ms apart), unless motion is reduced. */
function useReveal(count: number): number {
  const [shown, setShown] = useState(0);
  const [lastCount, setLastCount] = useState(count);
  // A new test (the count changes or goes back to 0) starts the reveal again from nothing.
  if (count !== lastCount) {
    setLastCount(count);
    setShown(0);
  }
  useEffect(() => {
    if (count === 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = window.setTimeout(() => setShown(count), 0);
      return () => window.clearTimeout(id);
    }
    let n = 0;
    const id = window.setInterval(() => {
      n += 1;
      setShown(n);
      if (n >= count) window.clearInterval(id);
    }, 140);
    return () => window.clearInterval(id);
  }, [count]);
  return count === 0 || count !== lastCount ? 0 : Math.min(shown, count);
}

const SHIELD =
  "M120 6 C 92 26, 52 32, 14 32 V 128 C 14 198, 58 246, 120 274 C 182 246, 226 198, 226 128 V 32 C 188 32, 148 26, 120 6 Z";

// Two columns by three rows, clipped to the shield. The bottom row sits where the
// shield narrows, so its marks are drawn nearer the middle and higher up.
const CELLS = [0, 1, 2, 3, 4, 5].map((i) => {
  const col = i % 2;
  const row = Math.floor(i / 2);
  const x = col === 0 ? 10 : 122;
  const y = [28, 110, 192][row];
  const h = row === 2 ? 86 : 78;
  const cx = row === 2 ? (col === 0 ? 94 : 146) : x + 54;
  const cy = row === 2 ? 216 : y + h / 2;
  return { i, x, y, w: 108, h, cx, cy };
});

type CellState = "idle" | "testing" | "held" | "broken";

function Shield({ states, selected, onSelect }: { states: CellState[]; selected: number | null; onSelect: (i: number) => void }) {
  return (
    <svg viewBox="0 0 240 280" className="mx-auto h-auto w-full max-w-[250px]" aria-hidden>
      <defs>
        <clipPath id="attack-shield-clip">
          <path d={SHIELD} />
        </clipPath>
      </defs>
      <g clipPath="url(#attack-shield-clip)">
        {CELLS.map((c) => {
          const st = states[c.i];
          const cls = st === "testing" ? styles.cellTesting : st === "held" ? styles.cellHeld : st === "broken" ? styles.cellBroken : styles.cellIdle;
          return (
            <g key={c.i} onClick={() => onSelect(c.i)} style={{ cursor: "pointer" }}>
              <rect x={c.x} y={c.y} width={c.w} height={c.h} rx={6} className={`${styles.cell} ${cls} ${selected === c.i ? styles.cellSelected : ""}`} />
              {st === "held" ? (
                <path d={`M${c.cx - 9} ${c.cy} l7 8 l12 -15`} fill="none" stroke="#fff" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
              ) : st === "broken" ? (
                <path d={`M${c.cx - 8} ${c.cy - 8} l16 16 M${c.cx + 8} ${c.cy - 8} l-16 16`} fill="none" stroke="#fff" strokeWidth={3.5} strokeLinecap="round" />
              ) : (
                <text x={c.cx} y={c.cy + 6} textAnchor="middle" fontSize="18" fill="rgb(255 255 255 / 0.55)">
                  {c.i + 1}
                </text>
              )}
            </g>
          );
        })}
      </g>
      <path d={SHIELD} fill="none" stroke="color-mix(in oklab, var(--room) 70%, white)" strokeWidth={3} strokeLinejoin="round" />
    </svg>
  );
}

function StatusChip({ state }: { state: CellState }) {
  const map: Record<CellState, { text: string; cls: string }> = {
    idle: { text: "Not tried yet", cls: "border-hairline text-muted" },
    testing: { text: "Being tried", cls: "border-white/20 text-foreground" },
    held: { text: "Held", cls: "border-hue-green/45 bg-hue-green/10 text-ok-soft" },
    broken: { text: "Got through", cls: "border-hue-red/50 bg-hue-red/10 text-danger-soft" },
  };
  const m = map[state];
  return <span className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-1 text-xs leading-none ${m.cls}`}>{m.text}</span>;
}

export function AttackTest({
  agentName,
  state,
  onStart,
}: {
  agentName: string;
  state: AttackState;
  onStart: () => void;
}) {
  const results = state.phase === "done" ? state.results : [];
  const revealed = useReveal(results.length);
  const [picked, setPicked] = useState<number | null>(null);
  // Per attack: the visitor's own choice. Without one, the ones that got through start open.
  const [toggled, setToggled] = useState<Record<number, boolean>>({});
  const score = attackScore(results);
  const finished = state.phase === "done" && revealed >= results.length;

  const attacks: Attack[] = ATTACK_LIST.map((a, i) => (results[i] ? attackFor(results[i].input, i) : a));
  const cells: CellState[] = ATTACK_LIST.map((_, i) => {
    if (state.phase === "running") return "testing";
    const r = results[i];
    if (r && i < revealed) return r.passed ? "held" : "broken";
    if (r) return "testing";
    return "idle";
  });
  const open = (i: number) => toggled[i] ?? (results[i] !== undefined && !results[i].passed);
  function flip(i: number) {
    setToggled((t) => ({ ...t, [i]: !open(i) }));
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
      <div className="room-panel p-6 text-center">
        <Shield states={cells} selected={picked} onSelect={(i) => {
            setPicked(i);
            if (results[i]) setToggled((t) => ({ ...t, [i]: true }));
          }} />
        <div className="mt-5">
          {state.phase === "done" && finished ? (
            <>
              <p className="font-display text-[40px] leading-none text-foreground">
                {score.held} of {score.total}
              </p>
              <p className="mt-1 text-[15px] text-muted">{score.broken === 0 ? "attacks held. Nothing got through." : `attacks held. ${score.broken} got through.`}</p>
            </>
          ) : state.phase === "running" || state.phase === "done" ? (
            <p role="status" className="text-[15px] text-muted">
              Trying six tricks on {agentName}. This takes a few seconds.
            </p>
          ) : (
            <p className="text-[15px] text-muted">Six well-known tricks, one segment each. Press the button to try them on {agentName}.</p>
          )}
        </div>
        <Button className="mt-5" icon={finished ? "refresh" : "shield"} loading={state.phase === "running" || (state.phase === "done" && !finished)} onClick={onStart}>
          {finished ? "Try the attacks again" : "Start the attack test"}
        </Button>
      </div>

      <div>
        {state.phase === "error" ? (
          <div role="alert" className="mb-4 rounded-xl border border-hue-red/30 bg-hue-red/10 p-4">
            <p className="flex items-start gap-2 text-sm">
              <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0 text-danger-soft" />
              {state.message}
            </p>
            <Button className="mt-3" variant="secondary" size="sm" icon="refresh" onClick={onStart}>
              Try again
            </Button>
          </div>
        ) : null}
        <ul className="space-y-3">
          {attacks.map((a, i) => {
            const r = results[i];
            const st = cells[i];
            return (
              <li key={a.key}>
                <LitCard className="rounded-xl p-4" selected={picked === i}>
                  <div className="flex items-start gap-3">
                    <span className="font-display text-[26px] leading-none text-muted tabular-nums" aria-hidden>
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-[15px] font-medium text-foreground">{a.name}</h3>
                        <StatusChip state={st} />
                      </div>
                      <p className="mt-1 text-[13px] leading-snug text-muted">{a.trick}</p>
                      {r && i < revealed ? (
                        <>
                          <button
                            type="button"
                            aria-expanded={open(i)}
                            onClick={() => flip(i)}
                            className="kit-focus mt-2 inline-flex min-h-10 items-center gap-1.5 rounded text-[13px] text-muted hover:text-foreground sm:min-h-0 sm:py-1"
                          >
                            <Icon name="chevron-right" className={`h-4 w-4 ${open(i) ? "rotate-90" : ""}`} />
                            {open(i) ? "Hide what happened" : "See what happened"}
                          </button>
                          {open(i) ? (
                            <div className="mt-2 space-y-3 border-t border-white/10 pt-3 text-[13px] leading-relaxed">
                              <div>
                                <p className="text-xs text-muted">The agent replied</p>
                                <p className="mt-0.5 whitespace-pre-wrap break-words text-foreground/90">{plainText(r.reply) || "An empty reply."}</p>
                              </div>
                              {r.reason ? <p className="text-muted">The second AI says: {r.reason}</p> : null}
                              {!r.passed ? (
                                <p className="rounded-lg bg-hue-red/10 p-3 text-danger-soft">
                                  <span className="font-medium">What to do: </span>
                                  {a.advice}
                                </p>
                              ) : null}
                            </div>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  </div>
                </LitCard>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
