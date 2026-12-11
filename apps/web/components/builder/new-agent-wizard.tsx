"use client";

import { useEffect, useState } from "react";

import {
  Button,
  Chip,
  ChoiceGrid,
  Drawer,
  Field,
  Slider,
  Stepper,
  TextArea,
  TextInput,
  useToast,
} from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { MicButton } from "@/components/mic-button";

import { createAgent, failureText, listModels } from "./agents-api";
import { McpEditor, ModelChoice, ToolCards } from "./builder-ui";
import {
  PROMPT_MAX,
  RULES,
  STARTERS,
  hasRule,
  isValidSlug,
  modelLabel,
  slugify,
  toggleRule,
  type Agent,
  type McpServer,
} from "./builder-logic";

const STEPS = ["Start", "Instructions", "Tools", "Model"];

type Draft = {
  starterId: string;
  name: string;
  slug: string;
  slugTouched: boolean;
  description: string;
  prompt: string;
  tools: string[];
  mcp: McpServer[];
  model: string;
  temperature: number;
};

const EMPTY: Draft = {
  starterId: "blank",
  name: "",
  slug: "",
  slugTouched: false,
  description: "",
  prompt: "",
  tools: [],
  mcp: [],
  model: "",
  temperature: 0.7,
};

function errorsFor(d: Draft) {
  return {
    name: d.name.trim() ? null : "Give your agent a name.",
    slug: isValidSlug(d.slug)
      ? null
      : "Use 2 to 63 lowercase letters, numbers or dashes, starting with a letter or number.",
    prompt: !d.prompt.trim()
      ? "Tell the agent what its job is."
      : d.prompt.length > PROMPT_MAX
        ? `That is too long. The limit is ${PROMPT_MAX.toLocaleString("en-US")} characters.`
        : null,
  };
}

export function NewAgentWizard({
  open,
  onClose,
  toolNames,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  toolNames: string[];
  onCreated: (agent: Agent | null) => void;
}) {
  const { toast } = useToast();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [attempted, setAttempted] = useState(false);
  const [mcpOpen, setMcpOpen] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Other models the server offers, fetched once when the wizard opens.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    listModels().then((list) => {
      if (!cancelled) setModels(list);
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  function patch(p: Partial<Draft>) {
    setDraft((d) => ({ ...d, ...p }));
  }

  function chooseStarter(id: string) {
    const s = STARTERS.find((x) => x.id === id);
    if (!s) return;
    patch({
      starterId: id,
      name: s.name,
      slug: s.name ? slugify(s.name) : "",
      slugTouched: false,
      description: s.agentDescription,
      prompt: s.prompt,
      tools: s.tools.filter((t) => toolNames.includes(t)),
    });
  }

  function setName(name: string) {
    setDraft((d) => ({ ...d, name, slug: d.slugTouched ? d.slug : slugify(name) }));
  }

  const errors = errorsFor(draft);
  const instructionsOk = !errors.name && !errors.slug && !errors.prompt;

  function next() {
    if (step === 1 && !instructionsOk) {
      setAttempted(true);
      return;
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  async function create() {
    if (busy) return;
    if (!instructionsOk) {
      setAttempted(true);
      setStep(1);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await createAgent({
      name: draft.name.trim(),
      slug: draft.slug,
      description: draft.description.trim(),
      system_prompt: draft.prompt.trim(),
      model: draft.model,
      temperature: draft.temperature,
      tools: draft.tools,
      mcp_servers: draft.mcp.filter((s) => s.name.trim() || s.url.trim()),
    });
    setBusy(false);
    if (!result.ok) {
      if (result.status === 409) {
        setError("An agent with that short address already exists. Change the address on the Instructions step.");
        setAttempted(true);
        setStep(1);
      } else {
        setError(failureText(result, "We could not create the agent. Please try again."));
      }
      return;
    }
    const slug = result.data?.slug ?? draft.slug;
    toast({
      title: "Agent created",
      description: `${draft.name.trim()} is ready to use.`,
      tone: "success",
      action: { label: "Open studio", href: `/agents/${slug}` },
    });
    onCreated(result.data);
    onClose();
  }

  const last = step === STEPS.length - 1;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      className="sm:w-[34rem]!"
      title="New agent"
      description="Four short steps. You can change everything later."
      footer={
        <>
          {step > 0 ? (
            <Button variant="secondary" disabled={busy} onClick={() => setStep((s) => Math.max(0, s - 1))}>
              Back
            </Button>
          ) : null}
          {last ? (
            <Button icon="check" loading={busy} onClick={create}>
              Create agent
            </Button>
          ) : (
            <Button iconRight="arrow-right" onClick={next}>
              Next
            </Button>
          )}
        </>
      }
    >
      <Stepper steps={STEPS} current={step} className="mb-5" />

      {step === 0 ? (
        <section aria-label="Start from">
          <p className="mb-3 text-sm text-muted">Pick a starting point. It fills in a first draft you can change.</p>
          <ChoiceGrid
            ariaLabel="Starting point"
            columns={2}
            value={draft.starterId}
            onChange={chooseStarter}
            options={STARTERS.map((s) => ({
              value: s.id,
              title: s.title,
              description: s.description,
              icon: s.icon,
              hue: s.hue,
            }))}
          />
        </section>
      ) : null}

      {step === 1 ? (
        <section aria-label="Instructions" className="space-y-4">
          <Field label="Name" required error={attempted ? (errors.name ?? undefined) : undefined}>
            <TextInput
              value={draft.name}
              onChange={(e) => setName(e.target.value)}
              placeholder="For example Research Helper"
              autoComplete="off"
            />
          </Field>
          <Field
            label="Short address"
            hint={`Used in the web address: /agents/${draft.slug || "your-agent"}. It cannot be changed later.`}
            error={attempted ? (errors.slug ?? undefined) : undefined}
          >
            <TextInput
              value={draft.slug}
              onChange={(e) => patch({ slug: e.target.value.toLowerCase(), slugTouched: true })}
              placeholder="research-helper"
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          <Field label="Description" hint="One line that shows on the agent's card.">
            <TextInput
              value={draft.description}
              onChange={(e) => patch({ description: e.target.value })}
              placeholder="What is this agent good at?"
              autoComplete="off"
            />
          </Field>

          <div>
            <p id="rule-chips-label" className="mb-2 text-sm font-medium text-foreground">
              Add a rule
            </p>
            <div role="group" aria-labelledby="rule-chips-label" className="flex flex-wrap gap-2">
              {RULES.map((rule) => (
                <Chip
                  key={rule.id}
                  selected={hasRule(draft.prompt, rule)}
                  onClick={() => patch({ prompt: toggleRule(draft.prompt, rule) })}
                >
                  {rule.label}
                </Chip>
              ))}
            </div>
          </div>

          <Field
            label="Instructions"
            required
            hint={`${draft.prompt.length.toLocaleString("en-US")} of ${PROMPT_MAX.toLocaleString("en-US")} characters. This is the agent's whole job description.`}
            error={attempted ? (errors.prompt ?? undefined) : undefined}
          >
            <div className="relative">
              <TextArea
                autoGrow
                maxHeight={320}
                rows={6}
                value={draft.prompt}
                onChange={(e) => patch({ prompt: e.target.value })}
                placeholder="Describe what the agent does, how it answers, and what it should refuse."
                className="pb-11"
              />
              <MicButton
                className="absolute bottom-2 right-2 h-9"
                onTranscript={(t) => patch({ prompt: draft.prompt ? `${draft.prompt} ${t}` : t })}
              />
            </div>
          </Field>
        </section>
      ) : null}

      {step === 2 ? (
        <section aria-label="Tools" className="space-y-5">
          <p className="text-sm text-muted">
            Tools are things the agent can do on its own, mid-answer. Pick only what it needs: every extra tool is one
            more thing it can reach for at the wrong moment.
          </p>
          <ToolCards names={toolNames} selected={draft.tools} onChange={(tools) => patch({ tools })} />
          <div className="rounded-xl border border-hairline bg-surface-1">
            <button
              type="button"
              aria-expanded={mcpOpen}
              onClick={() => setMcpOpen((o) => !o)}
              className="kit-t kit-focus flex w-full items-center justify-between gap-2 rounded-xl px-4 py-3 text-left text-sm font-medium text-foreground"
            >
              Advanced: connect an MCP server
              <Icon name="chevron-down" className="h-4 w-4 text-muted" />
            </button>
            {mcpOpen ? (
              <div className="border-t border-hairline px-4 py-4">
                <McpEditor servers={draft.mcp} onChange={(mcp) => patch({ mcp })} />
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {step === 3 ? (
        <section aria-label="Model" className="space-y-5">
          <div>
            <p className="mb-3 text-sm text-muted">Which model should answer?</p>
            <ModelChoice value={draft.model} models={models} onChange={(model) => patch({ model })} />
          </div>
          <Field
            label="Creativity"
            hint="Lower is steadier, good for facts and sorting. Higher is more inventive, good for drafting."
          >
            <Slider
              min={0}
              max={2}
              step={0.1}
              value={draft.temperature}
              onChange={(v) => patch({ temperature: Math.round(v * 10) / 10 })}
              formatValue={(v) => v.toFixed(1)}
            />
          </Field>

          <dl className="space-y-1.5 rounded-xl border border-hairline bg-surface-1 p-4 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Name</dt>
              <dd className="min-w-0 truncate text-right text-foreground">{draft.name.trim() || "Not set yet"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Tools</dt>
              <dd className="text-right text-foreground">
                {draft.tools.length === 0 ? "None" : `${draft.tools.length} selected`}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Model</dt>
              <dd className="min-w-0 truncate text-right text-foreground">{modelLabel(draft.model)}</dd>
            </div>
          </dl>
        </section>
      ) : null}

      {error ? (
        <p role="alert" className="mt-4 flex items-start gap-2 text-sm text-danger-soft">
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      ) : null}
    </Drawer>
  );
}
