"use client";

// The task: six ready tasks or your own words. The settings (careful to
// creative, answer length, how to behave) wait in one fold.

import { Field, Segmented, Select, Slider, TextArea } from "@/components/kit";
import { HUE_CLASSES, Icon } from "@/components/landing/icons";
import { MicButton } from "@/components/mic-button";
import { LitButton, RoomPanel } from "@/components/room";

import { creativityWord, LENGTHS, type LengthChoice } from "./duel-logic";
import { TASKS } from "./presets";

export type AgentChoice = { id: string; name: string; system_prompt: string };

export function TaskPanel({
  task,
  taskId,
  onTask,
  onPickTask,
  system,
  onSystem,
  temperature,
  onTemperature,
  length,
  onLength,
  agents,
  disabled,
}: {
  task: string;
  taskId: string | null;
  onTask: (text: string) => void;
  onPickTask: (id: string) => void;
  system: string;
  onSystem: (text: string) => void;
  temperature: number;
  onTemperature: (v: number) => void;
  length: LengthChoice;
  onLength: (v: LengthChoice) => void;
  agents: AgentChoice[];
  disabled: boolean;
}) {
  return (
    <RoomPanel title="The task" hint="Both models get exactly the same words. Pick one, or write your own.">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {TASKS.map((t) => {
          const c = HUE_CLASSES[t.hue];
          return (
            <li key={t.id}>
              <LitButton
                selected={taskId === t.id}
                disabled={disabled}
                onClick={() => onPickTask(t.id)}
                className="flex h-full min-h-[92px] w-full flex-col items-start gap-2 rounded-xl p-3"
              >
                <span className={`flex h-8 w-8 items-center justify-center rounded-lg border ${c.tile}`}>
                  <Icon name={t.icon} className={`h-[17px] w-[17px] ${c.icon}`} />
                </span>
                <span>
                  <span className="block text-sm font-medium leading-tight text-foreground">{t.title}</span>
                  <span className="mt-0.5 block text-xs leading-snug text-muted">{t.blurb}</span>
                </span>
              </LitButton>
            </li>
          );
        })}
      </ul>

      <div className="mt-5">
        <Field label="Or write your own" hint="Ask anything you would ask a chatbot.">
          <div className="relative">
            <TextArea
              autoGrow
              maxHeight={240}
              rows={2}
              maxLength={8000}
              value={task}
              disabled={disabled}
              placeholder="For example: Give me three names for a small bakery."
              onFocus={(e) => {
                // A ready task is only a suggestion: typing replaces it.
                if (taskId) e.currentTarget.select();
              }}
              onChange={(e) => onTask(e.target.value)}
              className="pb-11"
            />
            <MicButton
              className="absolute bottom-1 right-1 min-h-10 min-w-10 justify-center"
              onTranscript={(t) => onTask(task && !taskId ? `${task} ${t}` : t)}
            />
          </div>
        </Field>
      </div>

      <details className="mt-5 border-t border-hairline pt-3 text-sm">
        <summary className="kit-focus -mx-1 cursor-pointer rounded px-1 py-2 font-medium text-foreground">
          Fine-tune <span className="font-normal text-muted">({[creativityWord(temperature), LENGTHS.find((l) => l.value === length)?.label ?? "", system.trim() ? "with instructions" : ""].filter(Boolean).join(", ").toLowerCase()})</span>
        </summary>
        <div className="mt-3 grid gap-6 md:grid-cols-2">
          <Field label="Careful to creative" hint="Careful sticks to the facts. Creative takes more risks.">
            <Slider
              value={temperature}
              min={0}
              max={1.5}
              step={0.1}
              disabled={disabled}
              onChange={onTemperature}
              formatValue={creativityWord}
              aria-label="Careful to creative"
            />
          </Field>
          <div>
            <p id="duel-length" className="text-sm font-medium text-foreground">
              Answer length
            </p>
            <Segmented
              className="mt-1.5"
              labelledBy="duel-length"
              value={length}
              onChange={(v) => onLength(v as LengthChoice)}
              options={LENGTHS.map((l) => ({ value: l.value, label: l.label, disabled }))}
              wrap
            />
          </div>
        </div>
        <div className="mt-6 space-y-4">
          <Field label="Instructions for both models" hint="For example: Answer in two sentences, in a friendly tone.">
            <TextArea
              autoGrow
              maxHeight={200}
              rows={2}
              maxLength={8000}
              value={system}
              disabled={disabled}
              placeholder="Optional. Leave empty to give no extra rules."
              onChange={(e) => onSystem(e.target.value)}
            />
          </Field>
          {agents.length > 0 ? (
            <Field label="Or copy the instructions of an agent">
              <Select
                value=""
                disabled={disabled}
                onChange={(e) => {
                  const a = agents.find((x) => x.id === e.target.value);
                  if (a) onSystem(a.system_prompt);
                }}
              >
                <option value="">Choose an agent</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name.replace(/\s*\u2192\s*/g, " to ")}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
        </div>
      </details>
    </RoomPanel>
  );
}
