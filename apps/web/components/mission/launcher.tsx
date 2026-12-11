"use client";

import { useEffect, useId, useRef, useState } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import {
  Button,
  ChipGroup,
  ChoiceGrid,
  Field,
  Segmented,
  Stepper,
  TextArea,
  TextInput,
} from "@/components/kit";
import { HUE_CLASSES } from "@/components/landing/icons";
import { MicButton } from "@/components/mic-button";
import { agentDisplayName } from "@/components/workflow/format";

import {
  GOAL_MAX,
  MISSION_KINDS,
  composeGoal,
  defaultAnswers,
  findKind,
  launcherStep,
  type LauncherAnswers,
  type MissionKind,
} from "./launcher-logic";
import { agentHue } from "./live-parts";

const STEPS = ["Choose", "Customize", "Launch"];

/** "A, B and C": a plain sentence instead of a dotted list. */
function joinNames(names: string[]): string {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * The guided mission builder: Choose a type, Customize a few answers and read
 * the goal they compose (editable), then Launch. It only ever sends the final
 * goal text (POST /api/v1/runs takes just `{goal}`).
 */
export function MissionLauncher({
  busy,
  onLaunch,
}: {
  busy: boolean;
  onLaunch: (goal: string) => void;
}) {
  const [kindId, setKindId] = useState<string | null>(null);
  // One set of answers per type, so flipping between types does not lose work.
  const [answersByKind, setAnswersByKind] = useState<Record<string, LauncherAnswers>>({});
  // The visitor's own edit of the composed goal. While set, it wins over the
  // composed text (their words are never overwritten behind their back).
  const [override, setOverride] = useState<string | null>(null);

  const kind = findKind(kindId);
  const answers = kind ? (answersByKind[kind.id] ?? defaultAnswers(kind)) : null;
  const composed = kind && answers ? composeGoal(kind, answers) : "";
  const goal = override ?? composed;
  const step = launcherStep(kind, goal);

  const customizeRef = useRef<HTMLElement>(null);
  const labelId = useId();
  const audienceId = useId();
  const countId = useId();
  const lengthId = useId();

  // Bring the Customize section into view the first time a type is picked, so
  // on a phone the next step is not hidden below the cards. Never moves focus:
  // arrow keys in the card grid keep working.
  const hadKind = useRef(false);
  useEffect(() => {
    if (kindId && !hadKind.current) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      customizeRef.current?.scrollIntoView({
        block: "nearest",
        behavior: reduce ? "auto" : "smooth",
      });
    }
    hadKind.current = !!kindId;
  }, [kindId]);

  function update(patch: Partial<LauncherAnswers>) {
    if (!kind || !answers) return;
    setAnswersByKind((prev) => ({ ...prev, [kind.id]: { ...answers, ...patch } }));
  }

  function launch() {
    const text = goal.trim();
    if (!text || busy) return;
    onLaunch(text);
  }

  return (
    <section
      aria-label="Start a mission"
      className="mt-6 rounded-xl border border-hairline bg-surface-1 p-4 shadow-[var(--e1)] sm:p-6"
    >
      <h2 className="text-base font-semibold tracking-tight">Start a mission</h2>
      <Stepper steps={STEPS} current={step} className="mt-4" />

      <p id={labelId} className="mt-5 text-sm font-medium">
        What kind of mission?
      </p>
      <ChoiceGrid
        className="mt-2"
        columns={3}
        labelledBy={labelId}
        value={kindId}
        onChange={(v) => {
          setKindId(v);
          setOverride(null);
        }}
        options={MISSION_KINDS.map((k) => ({
          value: k.id,
          title: k.title,
          description: k.blurb,
          icon: k.icon,
          hue: k.hue,
          meta: `Team: ${joinNames(k.agents.map(agentDisplayName))}`,
        }))}
      />

      {kind && answers ? (
        <section
          ref={customizeRef}
          aria-label={`Customize: ${kind.title}`}
          className="mt-6 border-t border-hairline pt-5"
        >
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="md:col-span-2">
              <Field label={kind.topic.label} required>
                <TextInput
                  value={answers.topic}
                  maxLength={300}
                  placeholder={kind.topic.placeholder}
                  onChange={(e) => update({ topic: e.target.value })}
                />
              </Field>
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-xs text-muted">Try:</span>
                <ChipGroup
                  ariaLabel="Topic ideas"
                  options={kind.topic.suggestions}
                  value={kind.topic.suggestions.includes(answers.topic) ? [answers.topic] : []}
                  onChange={(v) => update({ topic: v[0] ?? "" })}
                />
              </div>
            </div>

            <div>
              <p id={audienceId} className="mb-1.5 text-sm font-medium">
                {kind.audience.label}
                <span className="ml-1.5 text-xs font-normal text-muted">
                  {kind.audience.multi ? "(pick any)" : "(optional)"}
                </span>
              </p>
              <ChipGroup
                labelledBy={audienceId}
                multi={!!kind.audience.multi}
                options={kind.audience.options}
                value={answers.audience}
                onChange={(v) => update({ audience: v })}
              />
            </div>

            <div className="flex flex-col gap-5">
              {kind.count ? (
                <div>
                  <p id={countId} className="mb-1.5 text-sm font-medium">
                    {kind.count.label}
                  </p>
                  <Segmented
                    labelledBy={countId}
                    value={String(answers.count)}
                    onChange={(v) => update({ count: Number(v) })}
                    options={kind.count.options.map((n) => ({ value: String(n), label: String(n) }))}
                  />
                </div>
              ) : null}
              <div>
                <p id={lengthId} className="mb-1.5 text-sm font-medium">
                  {kind.length.label}
                </p>
                <Segmented
                  labelledBy={lengthId}
                  value={answers.length}
                  onChange={(v) => update({ length: v })}
                  options={kind.length.options}
                />
              </div>
            </div>
          </div>

          <div className="mt-5">
            <Field
              label="Your goal"
              hint={
                override !== null
                  ? "You edited this text, so the choices above no longer change it."
                  : "Built from your choices. You can edit it before launching."
              }
            >
              <TextArea
                autoGrow
                maxHeight={220}
                rows={2}
                maxLength={GOAL_MAX}
                value={goal}
                placeholder="Add a topic above and your goal appears here."
                onChange={(e) => setOverride(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    launch();
                  }
                }}
              />
            </Field>
            {override !== null ? (
              <Button
                variant="ghost"
                size="sm"
                icon="refresh"
                className="mt-2"
                onClick={() => setOverride(null)}
              >
                Use the suggested wording again
              </Button>
            ) : null}
          </div>

          <LaunchBar kind={kind} ready={goal.trim().length > 0} busy={busy} onLaunch={launch} />
        </section>
      ) : (
        <p className="mt-5 text-sm text-muted">
          Pick a type to continue. You will answer two or three quick questions, then launch.
        </p>
      )}
    </section>
  );
}

function LaunchBar({
  kind,
  ready,
  busy,
  onLaunch,
}: {
  kind: MissionKind;
  ready: boolean;
  busy: boolean;
  onLaunch: () => void;
}) {
  return (
    <div className="mt-5 flex flex-col gap-4 rounded-xl border border-hairline bg-surface-0 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted">Likely team</p>
        <ul
          className="mt-2 flex flex-wrap gap-2"
          aria-label="Agents the orchestrator will likely use"
        >
          {kind.agents.map((slug) => {
            const hue = agentHue(slug);
            return (
              <li
                key={slug}
                className={`inline-flex items-center gap-1.5 rounded-full border py-1 pl-1.5 pr-2.5 text-xs ${HUE_CLASSES[hue].tile}`}
              >
                <AgentGlyph slug={slug} name={agentDisplayName(slug)} size="sm" />
                <span className="text-foreground">{agentDisplayName(slug)}</span>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-xs text-muted">
          A guess from the type you chose. The orchestrator picks the final team. {kind.eta}.
        </p>
      </div>
      <Button
        size="lg"
        icon="rocket"
        loading={busy}
        disabled={!ready || busy}
        onClick={onLaunch}
        className="w-full shrink-0 sm:w-auto"
      >
        Launch mission
      </Button>
    </div>
  );
}

/**
 * Free text, always available but secondary. The placeholder is what the
 * smoke test looks for (getByPlaceholder(/Give the fleet a goal/)), so it
 * stays word for word.
 */
export function WriteYourOwn({
  busy,
  onLaunch,
}: {
  busy: boolean;
  onLaunch: (goal: string) => void;
}) {
  const [text, setText] = useState("");
  function submit() {
    const t = text.trim();
    if (!t || busy) return;
    onLaunch(t);
    setText("");
  }
  return (
    <section aria-label="Write your own goal" className="mt-6">
      <h2 className="text-sm font-medium">Or write your own goal</h2>
      <p className="mt-0.5 text-xs text-muted">Plain words work best. Press Enter to launch.</p>
      <div className="mt-2 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <TextArea
            aria-label="Your own goal"
            autoGrow
            maxHeight={160}
            rows={1}
            maxLength={GOAL_MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder="Give the fleet a goal. The Orchestrator plans it, agents execute it…"
            className="!min-h-10 py-2"
          />
        </div>
        <MicButton onTranscript={(t) => setText((v) => (v ? v + " " + t : t))} />
        <Button
          variant="secondary"
          loading={busy}
          disabled={!text.trim() || busy}
          onClick={submit}
          iconRight="arrow-right"
        >
          Launch
        </Button>
      </div>
    </section>
  );
}
