"use client";

// Today in words: how much is left, and the three numbers behind the ring.

import { Term } from "@/components/term";

import { formatUsd, gauge, gaugeWords, moreQuestions, type Budget, type UsageToday } from "./logic";

const RESET = "The count starts again at midnight UTC.";

export function TodayFacts({ today, budgets }: { today: UsageToday; budgets: Budget[] | null }) {
  const cap = budgets?.find((b) => b.agent_id === null)?.daily_token_limit ?? null;
  const words = gaugeWords(gauge(today.tokens, cap), moreQuestions(today.tokens, cap, today.messages), today.tokens, RESET);
  const facts = [
    {
      name: <Term k="tokens">Tokens</Term>,
      value: today.tokens.toLocaleString("en-US"),
      note: cap !== null ? `of ${cap.toLocaleString("en-US")} a day` : "no daily limit",
    },
    { name: "Questions", value: today.messages.toLocaleString("en-US"), note: "answered today" },
    {
      name: "Cost",
      value: today.cost_usd > 0 ? formatUsd(today.cost_usd) : today.messages > 0 ? "Not priced" : "$0.00",
      note:
        today.cost_usd > 0
          ? today.unpriced_messages > 0
            ? `${today.unpriced_messages} not priced`
            : "today"
          : today.messages > 0
            ? "these models have no price here"
            : "today",
    },
  ];

  return (
    <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center" data-tour="today">
      <div>
        <h2 className="font-display text-[clamp(30px,3.4vw,42px)] leading-[1.05] text-foreground">{words.headline}</h2>
        <p className="mt-2 max-w-[46ch] text-[15px] leading-relaxed text-muted">{words.detail}</p>
      </div>
      <dl className="grid grid-cols-1 divide-y divide-white/[0.08] border-y border-white/[0.08] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {facts.map((f, i) => (
          <div key={i} className="flex items-baseline justify-between gap-4 py-3 sm:block sm:px-5 sm:py-4 sm:first:pl-0 lg:first:pl-5">
            <dt className="text-[13px] text-muted">{f.name}</dt>
            <dd className="text-right sm:text-left">
              <span className="font-display text-[26px] leading-tight text-foreground tabular-nums sm:text-[30px]">{f.value}</span>
              <span className="block text-xs text-muted">{f.note}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
