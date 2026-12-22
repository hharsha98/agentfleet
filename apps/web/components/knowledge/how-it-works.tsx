"use client";

// "How it works" as one picture you click through: a page is cut into
// passages, each passage becomes a point, and a question lands near the points
// that mean something similar. The sentences and positions are invented and
// drawn by hand, and the picture says so.

import { useEffect, useRef, useState } from "react";

import { Button, Chip } from "@/components/kit";
import { LitButton, RecordedTag } from "@/components/room";
import { tapWords, useTouch } from "@/lib/touch";

import styles from "./knowledge.module.css";

type Item = { id: string; label: string; text: string; x: number; y: number };

// Positions are fractions of the picture. Similar meaning sits close together.
const ITEMS: Item[] = [
  { id: "a", label: "Espresso timing", text: "A good espresso shot takes 25 to 30 seconds.", x: 0.14, y: 0.24 },
  { id: "b", label: "Milk heat", text: "Steam milk to between 55 and 65 degrees.", x: 0.26, y: 0.44 },
  { id: "c", label: "Opening", text: "The shop opens at 7:30 on weekdays.", x: 0.6, y: 0.2 },
  { id: "d", label: "Closing", text: "It closes at 18:00, except on Sunday.", x: 0.76, y: 0.38 },
  { id: "e", label: "Cleaning", text: "Wipe the steam wand after every drink.", x: 0.17, y: 0.8 },
  { id: "f", label: "Payments", text: "Card payments are the default.", x: 0.8, y: 0.76 },
];

const QUESTIONS = [
  { id: "q1", text: "How hot should milk be?", x: 0.29, y: 0.34 },
  { id: "q2", text: "When do you close?", x: 0.7, y: 0.3 },
  { id: "q3", text: "How do I clean the machine?", x: 0.2, y: 0.64 },
];

const STEPS = [
  {
    title: "Your page is cut into passages.",
    body: "A long document is split into pieces of about a paragraph, so a question can point at the right piece and not at a whole book.",
  },
  {
    title: "Each passage becomes a point.",
    body: "The meaning of each passage is turned into a position. Passages about the same thing end up close together, even when they use different words.",
  },
  {
    title: "Your question lands near the best passages.",
    body: "The question gets a position too. The closest points are the passages your agents read before they answer. Try another question.",
  },
] as const;

function closeness(distance: number, width: number): string {
  const d = distance / width;
  if (d < 0.13) return "Very close";
  if (d < 0.26) return "Related";
  return "Loosely related";
}

export function HowItWorks({ onAdd }: { onAdd: () => void }) {
  const touch = useTouch();
  const [step, setStep] = useState(0);
  const [qid, setQid] = useState(QUESTIONS[0].id);
  const [focus, setFocus] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const { w, h } = size;
  const narrow = w > 0 && w < 520;
  const gap = 12;
  const cw = narrow ? Math.floor((w - gap * 3) / 2) : Math.min(250, Math.floor((w - gap * 4) / 3));
  const ch = narrow ? 76 : 62;
  const q = QUESTIONS.find((x) => x.id === qid) ?? QUESTIONS[0];
  const qPx = { x: q.x * w, y: q.y * h };

  // Step 1 puts the passages on a "page" in 2 or 3 columns, then they fly to their points.
  const cols = narrow ? 2 : 3;
  function cardPos(i: number) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const gridW = cols * cw + (cols - 1) * gap;
    return { x: (w - gridW) / 2 + col * (cw + gap) + cw / 2, y: 46 + row * (ch + gap) + ch / 2 };
  }

  const ranked = ITEMS.map((it) => ({ it, d: Math.hypot(it.x * w - qPx.x, it.y * h - qPx.y) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 2);
  const focused = ITEMS.find((i) => i.id === focus) ?? null;

  const caption =
    step === 0
      ? "These six passages came from one invented handbook page."
      : focused
        ? `“${focused.text}”`
        : step === 1
          ? "Point at a dot to read its passage."
          : `Closest to your question: ${ranked.map((r) => `${r.it.label.toLowerCase()} (${closeness(r.d, w).toLowerCase()})`).join(", ")}.`;

  return (
    <div className="grid gap-8 lg:grid-cols-12">
      <div className="lg:col-span-4">
        <div role="group" aria-label="The three steps" className="flex flex-col gap-2.5">
          {STEPS.map((s, i) => (
            <LitButton
              key={s.title}
              selected={step === i}
              onClick={() => setStep(i)}
              className="flex items-start gap-3 p-4"
            >
              <span
                aria-hidden
                className={`room-ink flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-[13px] font-medium ${step === i ? "border-white/30 bg-white/10" : "border-white/15"}`}
              >
                {i + 1}
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-medium leading-snug text-foreground">{s.title}</span>
                {step === i ? <span className={`${styles.rise} mt-1.5 block text-[13px] leading-relaxed text-muted`}>{s.body}</span> : null}
              </span>
            </LitButton>
          ))}
        </div>
        <div className="mt-4 flex gap-2">
          <Button variant="ghost" size="sm" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>
            Back
          </Button>
          {step < 2 ? (
            <Button size="sm" iconRight="arrow-right" onClick={() => setStep((s) => s + 1)}>
              Next
            </Button>
          ) : (
            <Button size="sm" icon="plus" onClick={onAdd}>
              Try it with your own page
            </Button>
          )}
        </div>
      </div>

      <div className="lg:col-span-8">
        <div className="room-stage">
          <div ref={boxRef} className="relative" style={{ height: narrow ? 330 : 320 }}>
            {step === 0 && w > 0 ? (
              <div className={`${styles.rise} pointer-events-none absolute inset-x-0 top-3 text-center text-[12px] text-muted`}>
                One page of a handbook
              </div>
            ) : null}
            {step >= 1 && w > 0 ? (
              <p className="pointer-events-none absolute inset-x-0 bottom-2 text-center text-[12px] text-muted">
                Similar meaning sits close together
              </p>
            ) : null}

            {w > 0 && step === 2 ? (
              <svg aria-hidden className="pointer-events-none absolute inset-0" width={w} height={h} fill="none">
                {ranked.map((r, i) => (
                  <line
                    key={r.it.id}
                    x1={qPx.x}
                    y1={qPx.y}
                    x2={r.it.x * w}
                    y2={r.it.y * h}
                    stroke="color-mix(in oklab, var(--room) 75%, white)"
                    strokeWidth={i === 0 ? 2.25 : 1.25}
                    strokeDasharray={i === 0 ? undefined : "4 5"}
                    strokeLinecap="round"
                    opacity={0.9 - i * 0.3}
                  />
                ))}
              </svg>
            ) : null}

            {w > 0
              ? ITEMS.map((it, i) => {
                  const card = cardPos(i);
                  const x = step === 0 ? card.x : it.x * w;
                  const y = step === 0 ? card.y : it.y * h;
                  const near = step === 2 && ranked.some((r) => r.it.id === it.id);
                  return (
                    <div key={it.id} className={`${styles.glide} absolute left-0 top-0`} style={{ transform: `translate(${x}px, ${y}px)` }}>
                      <div
                        className={`${styles.glide} absolute flex items-center rounded-xl border border-white/15 bg-white/[0.06] px-3 text-[12px] leading-snug text-foreground`}
                        style={{ width: cw, height: ch, left: -cw / 2, top: -ch / 2, opacity: step === 0 ? 1 : 0 }}
                        aria-hidden={step !== 0}
                      >
                        <span className="line-clamp-3">{it.text}</span>
                      </div>
                      <button
                        type="button"
                        tabIndex={step === 0 ? -1 : 0}
                        aria-label={`${it.label}. ${it.text}`}
                        onPointerEnter={() => setFocus(it.id)}
                        onPointerLeave={() => setFocus(null)}
                        onFocus={() => setFocus(it.id)}
                        onBlur={() => setFocus(null)}
                        className={`${styles.glide} kit-focus absolute -left-5 -top-5 flex h-10 w-10 items-center justify-center rounded-full ${step === 0 ? "pointer-events-none" : "cursor-pointer"}`}
                        style={{ opacity: step === 0 ? 0 : 1 }}
                      >
                        <span
                          className="block rounded-full"
                          style={{
                            width: near ? 16 : 12,
                            height: near ? 16 : 12,
                            background: "color-mix(in oklab, var(--room) 70%, white)",
                            boxShadow: `0 0 ${near ? 22 : 14}px 2px color-mix(in oklab, var(--room) ${near ? 70 : 45}%, transparent)`,
                          }}
                        />
                      </button>
                      <span
                        aria-hidden
                        className={`${styles.glide} pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 whitespace-nowrap text-[12px] text-foreground/90 sm:text-[12px]`}
                        style={{ opacity: step === 0 ? 0 : 1 }}
                      >
                        {it.label}
                      </span>
                    </div>
                  );
                })
              : null}

            {w > 0 ? (
              <div
                className={`${styles.glide} pointer-events-none absolute left-0 top-0`}
                style={{ transform: `translate(${qPx.x}px, ${step === 2 ? qPx.y : -40}px)`, opacity: step === 2 ? 1 : 0 }}
                aria-hidden
              >
                <span
                  className="absolute -left-2 -top-2 block h-4 w-4 rounded-full bg-white"
                  style={{ boxShadow: "0 0 0 4px color-mix(in oklab, var(--room) 45%, transparent), 0 0 24px 4px color-mix(in oklab, var(--room) 60%, transparent)" }}
                />
                <span
                  className="absolute left-1/2 -top-9 w-max max-w-[11rem] -translate-x-1/2 rounded-full border border-white/20 bg-[#0c0c12]/90 px-2.5 py-1 text-[12px] text-foreground"
                >
                  {q.text}
                </span>
              </div>
            ) : null}
          </div>

          <div className="flex min-h-[60px] items-center gap-3 border-t border-white/[0.07] bg-[#0a0a10]/70 px-4 py-2.5 sm:min-h-[48px]">
            <span
              aria-hidden
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ background: "var(--room)", boxShadow: "0 0 10px 1px color-mix(in oklab, var(--room) 70%, transparent)" }}
            />
            <p className={`min-w-0 flex-1 text-[13px] leading-snug sm:text-sm ${focused || step === 2 ? "text-foreground" : "text-muted"}`} aria-live="polite">
              {touch ? tapWords(caption) : caption}
            </p>
            <RecordedTag kind="sample" />
          </div>
        </div>

        {step === 2 ? (
          <div className={`${styles.rise} mt-4 flex flex-wrap items-center gap-2`} role="group" aria-label="Try another question">
            <span className="text-[13px] text-muted">Ask it</span>
            {QUESTIONS.map((x) => (
              <Chip key={x.id} selected={qid === x.id} onClick={() => setQid(x.id)}>
                {x.text}
              </Chip>
            ))}
          </div>
        ) : null}
        <p className="mt-4 max-w-[64ch] text-[13px] leading-relaxed text-muted">
          This picture uses six invented sentences and positions drawn by hand in two directions. Real search places every passage using hundreds of directions, but the idea is the same.
        </p>
      </div>
    </div>
  );
}
