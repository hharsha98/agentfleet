// Made-up, neutral sample answers, one per lens. They exist so the gallery
// page (/kit/lenses) and the tests can show every lens without a live run.
// Nothing here is real data.

import type { RunState } from "@/components/studio/use-studio-run";

export function fixtureRun(answer: string, prompt = "Sample request", extra: Partial<RunState> = {}): RunState {
  return {
    status: "done",
    mode: "history",
    prompt,
    steps: [],
    answer,
    finishedMs: 9000,
    ...extra,
  };
}

export const ARCHITECT_ANSWER = `## The plan

Here is a small, safe design for a support chat inside a charging app.

\`\`\`mermaid
flowchart TD
  subgraph Users["People and apps"]
    P[Phone app]
    W[Web app]
  end
  subgraph Door["Front door"]
    L[Login]
    G[API gateway]
  end
  subgraph Services
    B[Backend]
    AI[AI assistant]
  end
  subgraph Data
    C[(Cache)]
    DB[(Database)]
    S[Search index]
  end
  P --> L
  W --> L
  L --> G
  G --> B
  B --> AI
  AI -->|looks up answers| S
  B --> C
  C --> DB
  B -.->|slow work| J[Background jobs]
  J --> DB
\`\`\`

## Why each part is there
- **Login** checks who is asking before anything else happens.
- **API gateway** is the single front door, so limits and logging live in one place.
- **AI assistant** answers in plain language, using only what Search finds.

## Main risks
1. **Wrong answers:** the assistant may guess when Search finds nothing, so show sources.
2. **Cost spike:** every chat calls a model, so cap how long a chat can run.
3. Private data in chats needs a clear deletion rule.

## What to build first
1. Login and the Backend with a plain question box
2. **Search** over the help articles
3. The AI assistant, with sources shown under each answer
`;

export const DATA_ANSWER = "AMER leads on revenue, followed by EMEA. Here is the SQL I used and the numbers.";

/** A run whose first step returned a table (the studio keeps `data` on steps). */
export function dataRun(): RunState {
  const step = {
    id: 1,
    kind: "tool" as const,
    tool: "sql_query",
    label: "Ran a query",
    status: "done" as const,
    startedAt: 0,
    endedAt: 1200,
    args: { query: "SELECT region, SUM(quantity * unit_price) AS revenue\nFROM analytics_sales\nGROUP BY region\nORDER BY revenue DESC" },
    data: {
      kind: "table" as const,
      columns: ["region", "revenue"],
      rows: [
        ["AMER", 61000],
        ["EMEA", 45200],
        ["APAC", 24000],
        ["LATAM", 12800],
      ],
      row_count: 4,
      truncated: false,
    },
  };
  return fixtureRun(DATA_ANSWER, "Show me revenue by region", { steps: [step] });
}

export const VIDEO_ANSWER = `Here are four videos, in the order to watch them:

1. **How Fast Charging Really Works** by VoltLab - 8:12 - 42,000 views
   https://www.youtube.com/watch?v=aB3dE5fG7hI
   Explains why a battery charges fast at first and slows down near full, with simple pictures.
2. **Charging Curves in Five Minutes** by Grid Notes - 5:03 - 120,500 views
   https://www.youtube.com/watch?v=jK1lM2nO3pQ
   A quick tour of the charging curve, good if you only have a few minutes.
3. **Inside a DC Fast Charger** by Power Hour - 21:40 - 8,300 views
   https://www.youtube.com/watch?v=rS4tU5vW6xY
   A deeper look at the hardware, best for people who like to see how it is built.
4. **Home Charging, Step by Step** by Plugged In - 12:30 - 56,000 views
   https://www.youtube.com/watch?v=zA7bC8dE9fG
   Shows what to check before installing a wall charger at home.
`;

export const FACT_ANSWER = `Verdict: Misleading

The Great Wall is very long, but it is narrow, and the claim is usually repeated without checking.

## What speaks for it
- **Very long:** it stretches for thousands of kilometres, so parts show up in some photos taken from orbit.
- Astronauts have photographed small sections with long lenses.

## What speaks against it
- **Too narrow:** it is only a few metres wide, like a road seen from a plane.
- Several astronauts have said they could not pick it out with the naked eye.
`;

export const REVIEW_ANSWER = `Here is what I found:

- [High] line 9: the user id goes straight into the SQL text, so someone can inject commands. Fix: pass it as a parameter, like db.execute("SELECT * FROM users WHERE id = %s", (user_id,)).
- [High] line 1: a list as default value is shared between all calls, so items pile up. Fix: use None and create the list inside the function.
- [Medium] line 6: this divides by zero when the list is empty. Fix: return 0 when there are no numbers.

The code is short, but two of these would hurt in production.`;

export const RESEARCH_ANSWER = `## Solid-state batteries

Makers say the first cars could arrive around 2028, though costs are still high. See https://example.org/battery-report for the timeline and https://news.example.net/solid-state-cars for the carmakers' plans.

The main hurdle is making thin, flawless layers at scale (https://labs.example.com/papers/layers).`;

export const RESEARCH_SOURCES = [
  { url: "https://example.org/battery-report", domain: "example.org", title: "Battery report 2026", snippet: "Pilot lines are running, and the first small series is planned for the end of the decade.", youtube: false },
  { url: "https://example.org/old-forecast", domain: "example.org", title: "Forecast from 2022", snippet: "Early forecasts were far more optimistic than what has happened since.", youtube: false },
  { url: "https://news.example.net/solid-state-cars", domain: "news.example.net", title: "Carmakers and solid-state plans", snippet: "Three makers have named dates between 2027 and 2030.", youtube: false },
  { url: "https://labs.example.com/papers/layers", domain: "labs.example.com", title: "Thin layers at scale", youtube: false },
  { url: "https://blog.example.com/hype", domain: "blog.example.com", title: "Is it all hype?", snippet: "A sceptical look at the promises.", youtube: false },
];

export const WRITER_ANSWER = `Subject: A quick idea to cut your paperwork

Hi Sam,

I noticed your clinic has grown a lot this year, and that usually means more forms to fill in and check.

I help small teams use an AI tool that reads incoming forms and fills in the routine parts, so staff can spend that time with patients. Would a short call next week be useful?

Kind regards,
Alex`;

export const NOTES_ANSWER = `## Decisions
- Launch discount is 10 percent for the first week.

## Action items
- [ ] Finish checkout testing (owner: Tom, due: Thursday)
- [ ] Write the launch email once testing is confirmed (owner: Priya)
- [ ] Ask Sam about the returns rules (owner: Priya, due: Monday)

## Open questions
- Does the cookie banner need an update before launch?`;

export const PLAN_ANSWER = `1. **Research the market** (agent: market-intelligence): find three similar shops, their prices and what customers praise.
2. **Choose the shop set-up** (agent: system-architect): pick a simple tool for the shop, payments and delivery.
3. **Write the product texts** (agent: creative-writer): turn the findings into warm descriptions for each candle.
4. **Check the claims** (agent: fact-checker): verify every claim about wax, burn time and safety.
5. **Plan the launch email** (agent: outreach): write the first email to friends and early customers.`;
