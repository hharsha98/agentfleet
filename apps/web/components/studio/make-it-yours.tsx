"use client";

// "Make it yours": a tiny form for the flagship agents. It composes a full,
// editable prompt from a few friendly choices, so nobody has to write a
// prompt from scratch. Nothing is sent until the person presses Start.

import { useState } from "react";

import {
  MARKET_FOCUS,
  MARKET_REGIONS,
  RESEARCH_DEPTHS,
  YOUTUBE_LEVELS,
  composeMarketPrompt,
  composeResearchPrompt,
  composeYoutubePrompt,
  type FormKind,
  type MarketFocus,
  type MarketRegion,
  type ResearchDepth,
  type YoutubeLevel,
} from "@/lib/studio-presets";

const inputClass =
  "w-full min-h-10 rounded-md border border-hairline bg-transparent px-3 py-2 text-sm outline-none transition-colors duration-200 placeholder:text-muted focus:border-accent focus-visible:ring-2 focus-visible:ring-accent/30";

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-10 cursor-pointer rounded-full border px-3.5 text-sm transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
        active
          ? "border-accent bg-accent/15 text-foreground"
          : "border-hairline text-muted hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="mb-1.5 text-xs font-medium text-muted">{children}</p>;
}

export function MakeItYours({
  kind,
  disabled,
  onStart,
}: {
  kind: FormKind;
  disabled: boolean;
  onStart: (prompt: string) => void;
}) {
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState<YoutubeLevel>("Beginner");
  const [count, setCount] = useState<3 | 5>(3);
  const [region, setRegion] = useState<MarketRegion>("Germany");
  const [focus, setFocus] = useState<MarketFocus[]>(["Players"]);
  const [depth, setDepth] = useState<ResearchDepth>("Balanced");
  const [edited, setEdited] = useState<string | null>(null);

  const subjectPlaceholder =
    kind === "youtube"
      ? "e.g. LangGraph, fast EV charging, RAG"
      : kind === "market"
        ? "e.g. EV charging, AI coding assistants"
        : "e.g. How do AI agents decide which tool to use?";
  const subjectLabel =
    kind === "youtube" ? "Topic" : kind === "market" ? "Company or market" : "Your question";

  const composed =
    kind === "youtube"
      ? composeYoutubePrompt(topic, level, count)
      : kind === "market"
        ? composeMarketPrompt(topic, region, focus)
        : composeResearchPrompt(topic, depth);
  const value = edited ?? composed;

  // Any choice change re-composes the prompt (and drops manual edits).
  function change<T>(setter: (v: T) => void) {
    return (v: T) => {
      setter(v);
      setEdited(null);
    };
  }
  const setTopicC = change(setTopic);
  const setLevelC = change(setLevel);
  const setCountC = change(setCount);
  const setRegionC = change(setRegion);
  const setFocusC = change(setFocus);
  const setDepthC = change(setDepth);

  return (
    <div className="space-y-4">
      <div>
        <Label>{subjectLabel}</Label>
        <input
          value={topic}
          onChange={(e) => setTopicC(e.target.value)}
          placeholder={subjectPlaceholder}
          maxLength={200}
          className={inputClass}
          aria-label={subjectLabel}
        />
      </div>

      {kind === "youtube" && (
        <>
          <div>
            <Label>Your level</Label>
            <div className="flex flex-wrap gap-2">
              {YOUTUBE_LEVELS.map((l) => (
                <Chip key={l} active={level === l} onClick={() => setLevelC(l)}>
                  {l}
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <Label>How many videos</Label>
            <div className="flex gap-2">
              {([3, 5] as const).map((n) => (
                <Chip key={n} active={count === n} onClick={() => setCountC(n)}>
                  {n} videos
                </Chip>
              ))}
            </div>
          </div>
        </>
      )}

      {kind === "market" && (
        <>
          <div>
            <Label>Region</Label>
            <div className="flex flex-wrap gap-2">
              {MARKET_REGIONS.map((r) => (
                <Chip key={r} active={region === r} onClick={() => setRegionC(r)}>
                  {r}
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <Label>What to look at (pick any)</Label>
            <div className="flex flex-wrap gap-2">
              {MARKET_FOCUS.map((f) => (
                <Chip
                  key={f}
                  active={focus.includes(f)}
                  onClick={() =>
                    setFocusC(focus.includes(f) ? focus.filter((x) => x !== f) : [...focus, f])
                  }
                >
                  {f}
                </Chip>
              ))}
            </div>
          </div>
        </>
      )}

      {kind === "research" && (
        <div>
          <Label>How deep</Label>
          <div className="flex flex-wrap gap-2">
            {RESEARCH_DEPTHS.map((d) => (
              <Chip key={d} active={depth === d} onClick={() => setDepthC(d)}>
                {d}
              </Chip>
            ))}
          </div>
        </div>
      )}

      <div>
        <Label>Your prompt (you can edit it)</Label>
        <textarea
          value={value}
          onChange={(e) => setEdited(e.target.value)}
          rows={4}
          className={`${inputClass} resize-y leading-relaxed`}
          aria-label="Prompt that will be sent"
        />
      </div>

      <button
        type="button"
        disabled={disabled || !value.trim()}
        onClick={() => onStart(value)}
        className="min-h-11 w-full cursor-pointer rounded-md bg-accent px-4 text-sm font-medium text-white transition-opacity duration-200 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
      >
        Start this run
      </button>
    </div>
  );
}
