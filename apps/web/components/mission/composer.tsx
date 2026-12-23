"use client";

import { useRef, useState, type KeyboardEvent } from "react";

import { Button, TextArea } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { LitButton } from "@/components/room";

import { GOAL_MAX } from "./launcher-logic";
import { RECIPES, blankValue, templatePieces, type Blank, type Recipe, type RecipeValues } from "./recipes";

export type ComposerState = { recipeId: string | null; text: string; values: RecipeValues };

/** One blank in the sentence: an underlined field that grows with what is typed. */
function BlankField({
  blank,
  value,
  active,
  onFocus,
  onChange,
  onEnter,
}: {
  blank: Blank;
  value: string;
  active: boolean;
  onFocus: () => void;
  onChange: (v: string) => void;
  onEnter: () => void;
}) {
  const chars = Math.max(blank.label.length, value.length, blank.fallback?.length ?? 0, 6);
  return (
    <input
      id={`blank-${blank.id}`}
      value={value}
      placeholder={blank.fallback ?? blank.label}
      aria-label={blank.label}
      onFocus={onFocus}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onEnter();
        }
      }}
      size={Math.min(chars, 34)}
      maxLength={200}
      className={`kit-t mx-1 max-w-full rounded-md border-0 border-b-2 bg-[var(--room)]/10 px-2 py-0.5 text-foreground outline-none placeholder:text-muted/70 focus-visible:bg-[var(--room)]/20 ${
        active ? "border-[var(--room)]" : "border-white/25"
      }`}
    />
  );
}

export function Composer({
  state,
  onChange,
  goal,
  busy,
  error,
  onLaunch,
  onDismissError,
}: {
  state: ComposerState;
  onChange: (next: ComposerState) => void;
  /** The finished goal text, or "" while something is missing. */
  goal: string;
  busy: boolean;
  error: string | null;
  onLaunch: () => void;
  onDismissError: () => void;
}) {
  const recipe: Recipe | null = RECIPES.find((r) => r.id === state.recipeId) ?? null;
  const [activeBlank, setActiveBlank] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const active = recipe?.blanks.find((b) => b.id === activeBlank) ?? recipe?.blanks[0] ?? null;

  function setValue(id: string, v: string) {
    onChange({ ...state, values: { ...state.values, [id]: v } });
  }
  function nextBlankAfter(id: string) {
    if (!recipe) return;
    const i = recipe.blanks.findIndex((b) => b.id === id);
    const next = recipe.blanks.slice(i + 1).find((b) => !(state.values[b.id] ?? "").trim());
    if (next) {
      setActiveBlank(next.id);
      document.getElementById(`blank-${next.id}`)?.focus();
    } else if (goal) onLaunch();
  }
  function pickRecipe(r: Recipe) {
    setActiveBlank(r.blanks[0].id);
    onChange({ ...state, recipeId: r.id });
    requestAnimationFrame(() => document.getElementById(`blank-${r.blanks[0].id}`)?.focus());
  }
  function writeFreely() {
    if (!recipe) return;
    const text = templatePieces(recipe)
      .map((p) => ("text" in p ? p.text : blankValue(p.blank, state.values) || `[${p.blank.label}]`))
      .join("");
    onChange({ ...state, recipeId: null, text });
    requestAnimationFrame(() => document.getElementById("mission-goal")?.focus());
  }

  return (
    <div ref={boxRef} data-tour="composer" className="room-panel p-5 sm:p-7">
      <h2 id="composer-title" className="font-display text-[30px] font-normal leading-tight text-foreground sm:text-[34px]">
        What do you want done?
      </h2>

      <div className="mt-5">
        {recipe ? (
          <div
            role="group"
            aria-labelledby="composer-title"
            className="rounded-xl border border-white/12 bg-black/25 px-4 py-4 text-[18px] leading-[2.6rem] text-foreground/90 sm:px-5 sm:text-[19px]"
          >
            {templatePieces(recipe).map((p, i) =>
              "text" in p ? (
                <span key={i}>{p.text}</span>
              ) : (
                <BlankField
                  key={p.blank.id}
                  blank={p.blank}
                  value={state.values[p.blank.id] ?? ""}
                  active={active?.id === p.blank.id}
                  onFocus={() => setActiveBlank(p.blank.id)}
                  onChange={(v) => setValue(p.blank.id, v)}
                  onEnter={() => nextBlankAfter(p.blank.id)}
                />
              ),
            )}
          </div>
        ) : (
          <TextArea
            id="mission-goal"
            autoGrow
            rows={2}
            maxHeight={150}
            maxLength={GOAL_MAX}
            value={state.text}
            placeholder="For example: compare two note-taking apps for a small team"
            aria-labelledby="composer-title"
            onChange={(e) => onChange({ ...state, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && goal) onLaunch();
            }}
            className="!min-h-[4.5rem] !rounded-xl !bg-black/25 !text-[17px] sm:!text-lg"
          />
        )}
      </div>

      {recipe && active ? (
        <div className="mt-3 flex flex-wrap items-center gap-2" aria-label={`Ideas for ${active.label}`} role="group">
          <span className="text-[13px] text-muted">Ideas for {active.label}:</span>
          {active.suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setValue(active.id, s);
                nextBlankAfter(active.id);
              }}
              className="kit-t kit-focus kit-press min-h-10 cursor-pointer rounded-full border border-white/15 bg-white/[0.04] px-3.5 text-[13px] text-foreground/90 hover:border-[var(--room)]/60 hover:bg-[var(--room)]/12 sm:min-h-8"
            >
              {s}
            </button>
          ))}
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-hue-red/35 bg-hue-red/[0.06] px-4 py-3 text-sm text-foreground/90">
          <span className="min-w-0 flex-1 basis-56">{error}</span>
          <Button size="sm" variant="secondary" icon="refresh" loading={busy} onClick={onLaunch}>
            Try again
          </Button>
          <Button size="sm" variant="ghost" onClick={onDismissError}>
            Dismiss
          </Button>
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Button size="lg" icon="rocket" disabled={!goal} loading={busy} onClick={onLaunch}>
          Launch the mission
        </Button>
        <p className="text-[13px] leading-snug text-muted">
          Usually 1 to 3 minutes. Free models.
          {!recipe ? " Press Ctrl or Cmd and Enter to launch." : ""}
        </p>
      </div>

      <div data-tour="recipes" className="mt-7 border-t border-hairline pt-6">
        <p className="mb-2.5 text-[13px] text-muted">{recipe ? "Or start from another recipe" : "Not sure how to start? Pick a recipe."}</p>
        <div role="group" aria-label="Recipes" className="flex flex-wrap gap-2">
          {RECIPES.map((r) => (
            <LitButton
              key={r.id}
              selected={state.recipeId === r.id}
              onClick={() => pickRecipe(r)}
              className="inline-flex min-h-10 items-center gap-2 !rounded-lg px-3.5 text-sm text-foreground"
            >
              <Icon name={r.icon} className="h-4 w-4 room-ink" />
              {r.label}
            </LitButton>
          ))}
          {recipe ? (
            <button
              type="button"
              onClick={writeFreely}
              className="kit-t kit-focus kit-press inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm text-muted underline-offset-4 hover:text-foreground hover:underline"
            >
              <Icon name="wand" className="h-4 w-4" />
              Write it freely
            </button>
          ) : null}
        </div>
      </div>

    </div>
  );
}
