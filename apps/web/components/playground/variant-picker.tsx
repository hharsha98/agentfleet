"use client";

import { ChoiceGrid, Field, Select, Slider, TextInput } from "@/components/kit";

import { isFreeModel, modelLabel, modelProvider } from "./compare";

export type AgentOption = {
  id: string;
  slug: string;
  name: string;
  model: string;
  system_prompt: string;
};

const MAX_CARDS = 8;

export function VariantPicker({
  label,
  model,
  temperature,
  models,
  agents,
  onModel,
  onTemperature,
  onLoadAgent,
}: {
  label: "A" | "B";
  model: string;
  temperature: number;
  models: string[];
  agents: AgentOption[];
  onModel: (model: string) => void;
  onTemperature: (value: number) => void;
  onLoadAgent: (agentId: string) => void;
}) {
  const shown = models.slice(0, MAX_CARDS);
  // A model typed by hand, or loaded from an agent, may not be among the cards: still show it as a card.
  const withCurrent = model && !shown.includes(model) ? [model, ...shown] : shown;
  const options = withCurrent.map((id) => ({
    value: id,
    title: modelLabel(id),
    description: modelProvider(id) || undefined,
    meta: isFreeModel(id) ? "Free" : undefined,
  }));
  const headingId = `variant-${label}-heading`;

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-hairline bg-surface-1 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} className="text-base font-semibold tracking-tight">
          Model {label}
        </h3>
        {agents.length > 0 ? (
          <div className="w-full sm:w-56">
            <Select
              aria-label={`Copy the model from an agent into ${label}`}
              value=""
              onChange={(e) => {
                if (e.target.value) onLoadAgent(e.target.value);
              }}
            >
              <option value="">Copy from an agent</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </div>
        ) : null}
      </div>

      {options.length > 0 ? (
        <ChoiceGrid labelledBy={headingId} columns={2} value={model || null} onChange={onModel} options={options} />
      ) : (
        <p className="rounded-lg border border-dashed border-white/15 px-3 py-3 text-[13px] text-muted">
          The model list did not load. Type a model id below.
        </p>
      )}

      <Field label="Or type a model id">
        <TextInput
          value={model}
          onChange={(e) => onModel(e.target.value)}
          list="playground-models"
          placeholder="model"
          autoComplete="off"
          spellCheck={false}
        />
      </Field>

      <Field label="Creativity (temperature)" hint="Low is steady and repeatable. High is more varied.">
        <Slider min={0} max={2} step={0.1} value={temperature} onChange={onTemperature} formatValue={(v) => v.toFixed(1)} />
      </Field>
    </div>
  );
}
