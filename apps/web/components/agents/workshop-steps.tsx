"use client";

// The four questions of the workshop, one body per step.

import { useState } from "react";

import { McpEditor, ModelChoice, ToolCards } from "@/components/builder/builder-ui";
import { PROMPT_MAX } from "@/components/builder/builder-logic";
import { Button, Chip, Field, Segmented, Slider, TextArea, TextInput } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { MessageMarkdown } from "@/components/message-markdown";
import { LitButton } from "@/components/room";

import { AgentOrb } from "./agent-orb";
import type { TestState } from "./use-test-chat";
import { toolWordsFor } from "./agent-copy";
import {
  IDEAS,
  LANGUAGES,
  LENGTHS,
  NEVER_CHOICES,
  TONES,
  UNKNOWNS,
  type Draft,
  type DraftErrors,
  type Idea,
  type Personality,
} from "./workshop-logic";

export type Patch = (change: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => void;

// ------------------------------------------------------------------- 1. Job

export function StepJob({
  draft,
  errors,
  showErrors,
  patch,
  onIdea,
  onAnotherName,
}: {
  draft: Draft;
  errors: DraftErrors;
  showErrors: boolean;
  patch: Patch;
  onIdea: (idea: Idea) => void;
  onAnotherName: () => void;
}) {
  return (
    <div className="space-y-7">
      <div>
        <p id="ideas-label" className="mb-3 text-sm font-medium text-foreground">
          Start from an idea
        </p>
        <div role="group" aria-labelledby="ideas-label" className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
          {IDEAS.map((idea) => (
            <LitButton
              key={idea.id}
              hue={idea.hue}
              selected={draft.ideaId === idea.id}
              onClick={() => onIdea(idea)}
              className="flex min-h-[7.25rem] flex-col items-start gap-2 p-3"
            >
              <span className="stage-tile flex h-9 w-9 items-center justify-center" style={{ borderRadius: 11 }}>
                <Icon name={idea.icon} className="h-[18px] w-[18px] text-[color-mix(in_oklab,var(--node)_55%,white)]" />
              </span>
              <span className="text-[13.5px] font-medium leading-tight text-foreground">{idea.title}</span>
              <span className="text-[12px] leading-snug text-muted">{idea.blurb}</span>
            </LitButton>
          ))}
        </div>
      </div>

      <Field
        label="In one sentence, what should it do?"
        hint="Write it like you would tell a new colleague."
        error={showErrors ? (errors.job ?? undefined) : undefined}
      >
        <TextArea
          rows={2}
          autoGrow
          maxHeight={160}
          value={draft.job}
          onChange={(e) => patch({ job: e.target.value })}
          placeholder="For example: Help me plan a weekend trip and keep to my budget."
        />
      </Field>

      <Field label="Name" error={showErrors ? (errors.name ?? undefined) : undefined}>
        <div className="flex gap-2">
          <TextInput
            value={draft.name}
            onChange={(e) => patch({ name: e.target.value })}
            placeholder="For example Trip Planner"
            autoComplete="off"
            className="min-w-0 flex-1"
          />
          <Button variant="secondary" icon="wand" onClick={onAnotherName}>
            Another name
          </Button>
        </div>
      </Field>
    </div>
  );
}

// ------------------------------------------------------------- 2. Personality

export function StepPersonality({
  draft,
  patch,
  setPersonality,
  onRewrite,
}: {
  draft: Draft;
  patch: Patch;
  setPersonality: (change: Partial<Personality>) => void;
  onRewrite: () => void;
}) {
  const [custom, setCustom] = useState("");
  const p = draft.personality;
  const chips = [...NEVER_CHOICES, ...p.never.filter((n) => !NEVER_CHOICES.includes(n))];

  function toggleNever(n: string) {
    setPersonality({ never: p.never.includes(n) ? p.never.filter((x) => x !== n) : [...p.never, n] });
  }
  function addCustom() {
    const t = custom.trim().slice(0, 80);
    if (!t) return;
    if (!p.never.includes(t)) setPersonality({ never: [...p.never, t] });
    setCustom("");
  }

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap gap-x-8 gap-y-6">
        <div>
          <p id="tone-l" className="mb-2 text-sm font-medium text-foreground">Tone</p>
          <Segmented
            wrap
            labelledBy="tone-l"
            value={p.tone}
            onChange={(v) => setPersonality({ tone: v as Personality["tone"] })}
            options={TONES.map((t) => ({ value: t.value, label: t.label }))}
          />
        </div>
        <div>
          <p id="len-l" className="mb-2 text-sm font-medium text-foreground">Length of answers</p>
          <Segmented
            wrap
            labelledBy="len-l"
            value={p.length}
            onChange={(v) => setPersonality({ length: v as Personality["length"] })}
            options={LENGTHS.map((t) => ({ value: t.value, label: t.label }))}
          />
        </div>
      </div>

      <div>
        <p id="lang-l" className="mb-2 text-sm font-medium text-foreground">Language</p>
        <Segmented
          wrap
          labelledBy="lang-l"
          value={p.language}
          onChange={(v) => setPersonality({ language: v as Personality["language"] })}
          options={LANGUAGES.map((t) => ({ value: t.value, label: t.label }))}
        />
      </div>

      <div>
        <p id="unk-l" className="mb-2 text-sm font-medium text-foreground">When it does not know something</p>
        <div role="radiogroup" aria-labelledby="unk-l" className="grid gap-2.5 sm:grid-cols-3">
          {UNKNOWNS.map((u) => (
            <LitButton
              key={u.value}
              role="radio"
              aria-checked={p.unknown === u.value}
              selected={p.unknown === u.value}
              onClick={() => setPersonality({ unknown: u.value })}
              className="p-3"
            >
              <span className="block text-sm font-medium text-foreground">{u.label}</span>
              <span className="mt-0.5 block text-[13px] leading-snug text-muted">{u.hint}</span>
            </LitButton>
          ))}
        </div>
      </div>

      <div>
        <p id="never-l" className="mb-2 text-sm font-medium text-foreground">It should never</p>
        <div role="group" aria-labelledby="never-l" className="flex flex-wrap gap-2">
          {chips.map((n) => (
            <Chip key={n} selected={p.never.includes(n)} onClick={() => toggleNever(n)}>
              {n}
            </Chip>
          ))}
        </div>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addCustom();
          }}
        >
          <TextInput
            aria-label="Add your own rule"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="Add your own, for example Talk about prices"
            autoComplete="off"
            className="min-w-0 flex-1"
          />
          <Button type="submit" variant="secondary" icon="plus" disabled={!custom.trim()}>
            Add
          </Button>
        </form>
      </div>

      <Field
        label="Its instructions"
        hint={`Written for you, change anything. ${draft.prompt.length.toLocaleString("en-US")} of ${PROMPT_MAX.toLocaleString("en-US")} characters.`}
      >
        <TextArea
          autoGrow
          maxHeight={300}
          rows={7}
          value={draft.prompt}
          onChange={(e) => patch({ prompt: e.target.value, promptEdited: true })}
        />
      </Field>
      {draft.promptEdited ? (
        <div className="-mt-3 flex flex-wrap items-center gap-3 text-[13px] text-muted">
          <span>You changed the words by hand, so the choices above no longer rewrite them.</span>
          <Button size="sm" variant="secondary" icon="refresh" onClick={onRewrite}>
            Write it again for me
          </Button>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- 3. Tools

export function StepTools({
  draft,
  toolNames,
  models,
  patch,
  onToolsChange,
}: {
  draft: Draft;
  toolNames: string[];
  models: string[];
  patch: Patch;
  onToolsChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-6">
      <p className="text-sm leading-relaxed text-muted">
        Tools are things it can do by itself while it answers. Switch on only what it needs. Each one you turn on flies to
        your agent in the picture.
      </p>
      <ToolCards names={toolNames} selected={draft.tools} onChange={onToolsChange} />

      <div className="border-t border-hairline pt-4">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="kit-t kit-focus flex min-h-10 w-full items-center justify-between gap-2 rounded-lg text-left text-sm font-medium text-foreground"
        >
          More options
          <Icon name="chevron-down" className={`kit-t h-4 w-4 text-muted ${open ? "rotate-180" : ""}`} />
        </button>
        {open ? (
          <div className="mt-4 space-y-6">
            <div>
              <p className="mb-2 text-sm font-medium text-foreground">Model</p>
              <ModelChoice value={draft.model} models={models} onChange={(model) => patch({ model })} />
            </div>
            <Field label="Careful to creative" hint="Careful is steadier, good for facts. Creative is more inventive, good for drafting.">
              <Slider
                min={0}
                max={2}
                step={0.1}
                value={draft.temperature}
                onChange={(v) => patch({ temperature: Math.round(v * 10) / 10 })}
                formatValue={(v) => v.toFixed(1)}
              />
            </Field>
            <div>
              <p className="mb-2 text-sm font-medium text-foreground">Connect another tool server</p>
              <McpEditor servers={draft.mcp} onChange={(mcp) => patch({ mcp })} />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

// ----------------------------------------------------------------- 4. Test

export function StepTest({
  draft,
  slug,
  saved,
  saving,
  saveError,
  state,
  question,
  setQuestion,
  onSave,
  onAsk,
  onTry,
  canTry,
  onStop,
  onChange,
  onTakeSuggestion,
  canSave,
  dirtySinceSave,
}: {
  draft: Draft;
  slug: string;
  saved: boolean;
  saving: boolean;
  saveError: { text: string; fix?: { label: string; run: () => void } } | null;
  state: TestState;
  question: string;
  setQuestion: (q: string) => void;
  onSave: () => void;
  onAsk: () => void;
  /** One quick answer from the draft, before anything is saved. */
  onTry: () => void;
  canTry: boolean;
  onStop: () => void;
  onChange: () => void;
  onTakeSuggestion: () => void;
  canSave: boolean;
  dirtySinceSave: boolean;
}) {
  const running = state.status === "running";
  const answered = state.status === "done";
  const asked = question.trim().length > 0;
  const toolCount = draft.tools.length;
  return (
    <div className="space-y-6">
      {!saved ? (
        <p className="text-sm leading-relaxed text-muted">
          Ask it something before you decide. {canTry ? "Nothing is saved until you say so." : "Saving adds it to your fleet. You can change or delete it later."}
        </p>
      ) : dirtySinceSave ? (
        <p className="text-sm leading-relaxed text-muted">
          You changed something since the last save. Save the changes, then ask again.
        </p>
      ) : null}

      <Field label="Your question" hint="Ask it the way you would every day.">
        <TextArea
          rows={2}
          autoGrow
          maxHeight={140}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Type a question for your agent"
        />
      </Field>

      {saveError ? (
        <div role="alert" className="rounded-xl border border-hue-red/35 bg-hue-red/10 p-3.5 text-sm">
          <p className="flex items-start gap-2 text-foreground">
            <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0 text-danger-soft" />
            {saveError.text}
          </p>
          <p className="mt-1.5 pl-6 text-[13px] text-muted">Everything you typed is still here.</p>
          {saveError.fix ? (
            <Button className="ml-6 mt-2.5" size="sm" variant="secondary" onClick={saveError.fix.run}>
              {saveError.fix.label}
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2.5">
        {running ? (
          <Button size="lg" variant="secondary" icon="square" onClick={onStop}>
            Stop
          </Button>
        ) : !saved ? (
          <>
            {canTry ? (
              <Button size="lg" variant={answered ? "secondary" : "primary"} icon="play" disabled={!asked || saving} onClick={onTry}>
                {answered ? "Try again" : "Try it now"}
              </Button>
            ) : null}
            <Button size="lg" variant={answered || !canTry ? "primary" : "secondary"} icon="check" loading={saving} disabled={!canSave} onClick={onSave}>
              Save and try it
            </Button>
          </>
        ) : dirtySinceSave ? (
          <Button size="lg" icon="play" loading={saving} disabled={!canSave} onClick={onSave}>
            Save changes and try it
          </Button>
        ) : (
          <Button size="lg" variant={state.status === "idle" ? "primary" : "secondary"} icon="send" onClick={onAsk} disabled={!asked}>
            {state.status === "idle" ? "Ask it" : "Ask again"}
          </Button>
        )}
        {!asked && !running ? (
          <Button variant="ghost" onClick={onTakeSuggestion}>
            Use a suggestion
          </Button>
        ) : null}
      </div>
      {!canSave && !saved ? (
        <p className="text-[13px] text-hue-amber">Add a name and a job in step 1 first.</p>
      ) : null}

      {state.status !== "idle" ? (
        <section aria-label="Its answer" className="lit p-4 sm:p-5" aria-live="polite" aria-busy={running}>
          <div className="flex items-center gap-3">
            <AgentOrb slug={slug} name={draft.name || "Agent"} size={36} />
            <p className="min-w-0 text-[13px] text-muted">
              You asked: <span className="text-foreground">{state.question}</span>
            </p>
          </div>
          {state.tools.length > 0 ? (
            <p className="mt-3 flex flex-wrap gap-1.5 text-[12px] text-muted">
              {state.tools.map((t, i) => (
                <span key={i} className="rounded-full border border-white/12 px-2 py-0.5">
                  Used: {toolWordsFor(t).label}
                </span>
              ))}
            </p>
          ) : null}
          {state.answer ? (
            <div className="mt-3 text-[15px] leading-relaxed text-foreground">
              <MessageMarkdown text={state.answer} idPrefix="ws-" />
            </div>
          ) : running ? (
            <p className="room-shimmer mt-3 text-sm text-muted">Thinking...</p>
          ) : null}
          {state.status === "failed" ? (
            <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-danger-soft">
              <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
              {state.error ?? "Something went wrong."} You can ask again.
            </p>
          ) : null}
          {state.status === "stopped" ? <p className="mt-3 text-sm text-muted">Stopped.</p> : null}
          {answered ? (
            <p className="mt-3 text-[13px] leading-snug text-muted">
              {state.quick
                ? `A quick try from its instructions only.${toolCount > 0 ? ` Its ${toolCount === 1 ? "tool starts" : `${toolCount} tools start`} working once you save it.` : ""}`
                : null}
              {state.model ? ` Answered by ${state.model}.` : null}
            </p>
          ) : null}
        </section>
      ) : null}

      {state.status !== "idle" && !running ? (
        <div className="flex flex-wrap items-center gap-2.5 border-t border-hairline pt-5">
          <Button variant="secondary" icon="pencil" onClick={onChange}>
            Change something
          </Button>
        </div>
      ) : null}
    </div>
  );
}
