"use client";

// "What would this cost elsewhere?" Two sliders, a price level and one big number.
// The prices are examples you can edit. They are not any vendor's real prices.

import { useState } from "react";

import { Field, Segmented, Slider, TextInput } from "@/components/kit";
import { Term } from "@/components/term";

import { LENGTH_STEPS, monthlyCost, parsePrice, PRICE_LEVELS, priceText, QUESTION_STEPS } from "./logic";

export function CostCalculator({ startQuestions }: { startQuestions: number | null }) {
  // Start near what happened today, snapped to the nearest step.
  const startIndex = startQuestions ? QUESTION_STEPS.reduce((best, v, i) => (Math.abs(v - startQuestions) < Math.abs(QUESTION_STEPS[best] - startQuestions) ? i : best), 0) : 3;
  const [qi, setQi] = useState(startIndex);
  const [len, setLen] = useState<string>("medium");
  const [level, setLevel] = useState<string>("mid");
  const [custom, setCustom] = useState<Record<string, string>>({});

  const questions = QUESTION_STEPS[qi];
  const tokens = LENGTH_STEPS.find((l) => l.id === len)?.tokens ?? 1200;
  const lvl = PRICE_LEVELS.find((p) => p.id === level) ?? PRICE_LEVELS[1];
  const typed = custom[lvl.id];
  const parsed = typed === undefined ? lvl.per1m : parsePrice(typed);
  const price = parsed ?? lvl.per1m;
  const month = monthlyCost(questions, tokens, price);
  const perQuestion = monthlyCost(1, tokens, price) / 30;

  return (
    <div className="room-panel p-5 sm:p-7" data-tour="calc">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:items-center">
        <div className="space-y-6">
          <Field label="Questions per day" hint="How busy would your agents be?">
            <Slider
              value={qi}
              min={0}
              max={QUESTION_STEPS.length - 1}
              step={1}
              onChange={setQi}
              formatValue={() => QUESTION_STEPS[qi].toLocaleString("en-US")}
              aria-label="Questions per day"
            />
          </Field>
          <div>
            <p id="calc-len" className="text-sm font-medium text-foreground">
              How long are the answers?
            </p>
            <Segmented
              className="mt-1.5"
              labelledBy="calc-len"
              value={len}
              onChange={setLen}
              options={LENGTH_STEPS.map((l) => ({ value: l.id, label: l.label }))}
              wrap
            />
          </div>
          <div>
            <p id="calc-level" className="text-sm font-medium text-foreground">
              Which kind of model?
            </p>
            <Segmented
              className="mt-1.5"
              labelledBy="calc-level"
              value={level}
              onChange={setLevel}
              options={PRICE_LEVELS.map((p) => ({ value: p.id, label: p.label }))}
              wrap
            />
            <p className="mt-1.5 text-[13px] text-muted">{lvl.hint}.</p>
          </div>
          <Field
            label={`Example price for ${lvl.label.toLowerCase()}, in dollars per million tokens`}
            hint="Change it to match a price you know. These starting numbers are examples."
            error={typed !== undefined && parsed === null ? "Use a number between 0 and 1000, like 3.50." : undefined}
          >
            <TextInput
              value={typed ?? String(lvl.per1m)}
              inputMode="decimal"
              className="max-w-[10rem] tabular-nums"
              onChange={(e) => setCustom((c) => ({ ...c, [lvl.id]: e.target.value }))}
            />
          </Field>
        </div>

        <div className="rounded-2xl border border-hairline bg-white/[0.02] p-6 text-center" aria-live="polite">
          <p className="text-[13px] text-muted">About, per month</p>
          <p className="mt-1 font-display text-[clamp(52px,7vw,76px)] leading-none text-foreground tabular-nums">{priceText(month)}</p>
          <p className="mx-auto mt-4 max-w-[34ch] text-[13px] leading-relaxed text-muted">
            {questions.toLocaleString("en-US")} questions a day, {tokens.toLocaleString("en-US")} <Term k="tokens">tokens</Term> each, for 30 days. That is about {priceText(perQuestion * 100)} for every hundred questions.
          </p>
        </div>
      </div>
    </div>
  );
}
