"use client";

import { useCallback, useEffect, useState } from "react";

import { Panel } from "@/components/dash/panel";
import { useNow } from "@/components/dash/use-now";
import { BUSY_TEXT, detailText, limitMessage } from "@/components/dash/format";
import { Icon } from "@/components/landing/icons";
import { Button, ChoiceGrid, Field, Segmented, TextArea, TextInput, useToast } from "@/components/kit";
import { MicButton } from "@/components/mic-button";
import { PageHeader } from "@/components/page-header";
import { CompareBars } from "@/components/playground/compare-bars";
import { cleanUsage, type Usage } from "@/components/playground/compare";
import { PRESETS } from "@/components/playground/presets";
import { EMPTY_RUN, ResultPanel, type VariantRun } from "@/components/playground/result-panel";
import { SavedExperiments, cleanExperiments, type ExperimentSummary } from "@/components/playground/saved-experiments";
import { VariantPicker, type AgentOption } from "@/components/playground/variant-picker";
import { apiFetch } from "@/lib/api";

type Side = "a" | "b";
type Config = { model: string; temperature: number };
type Pick = "" | "a" | "b" | "tie";

const OFFLINE_NOTE =
  "The service is not answering. On the hosted demo it may be waking up (10 to 20 seconds). Try again in a moment.";

function cleanAgents(data: unknown): AgentOption[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((a) => a && typeof a.id === "string" && typeof a.model === "string")
    .map((a) => ({
      id: a.id,
      slug: typeof a.slug === "string" ? a.slug : "",
      name: typeof a.name === "string" ? a.name : "Agent",
      model: a.model,
      system_prompt: typeof a.system_prompt === "string" ? a.system_prompt : "",
    }));
}

/** Plain words for a failed run call. */
function runErrorText(status: number, body: unknown, retryAfter?: string | null): string {
  const limit = limitMessage(status, (body as { detail?: unknown } | null)?.detail, retryAfter);
  if (limit) return limit;
  if (status === 429) return BUSY_TEXT;
  const detail = detailText((body as { detail?: unknown } | null)?.detail, "");
  if (status === 502) return `The model could not answer.${detail ? ` ${detail.slice(0, 240)}` : ""}`;
  return detail || `The request failed (error ${status}).`;
}

export default function PlaygroundPage() {
  const { toast } = useToast();
  const now = useNow(60_000);

  const [presetId, setPresetId] = useState<string | null>(null);
  const [systemPrompt, setSystemPrompt] = useState("");
  const [systemOpen, setSystemOpen] = useState(false);
  const [userMessage, setUserMessage] = useState("");
  const [cfgA, setCfgA] = useState<Config>({ model: "", temperature: 0.7 });
  const [cfgB, setCfgB] = useState<Config>({ model: "", temperature: 0.9 });
  const [runA, setRunA] = useState<VariantRun>(EMPTY_RUN);
  const [runB, setRunB] = useState<VariantRun>(EMPTY_RUN);
  // Local only: the experiments API has no field for a winner, so this is not saved.
  const [pick, setPick] = useState<Pick>("");
  const [saveTitle, setSaveTitle] = useState("");
  const [saving, setSaving] = useState(false);

  const [models, setModels] = useState<string[]>([]);
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [experiments, setExperiments] = useState<ExperimentSummary[] | null>(null);
  const [expError, setExpError] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const loadExperiments = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v1/playground/experiments");
      if (res.ok) {
        setExperiments(cleanExperiments(await res.json().catch(() => [])));
        setExpError(null);
      } else {
        setExpError(res.status === 429 ? BUSY_TEXT : OFFLINE_NOTE);
      }
    } catch {
      setExpError(OFFLINE_NOTE);
    }
  }, []);

  useEffect(() => {
    // Fetch-on-mount idiom: state is only set after the awaited requests resolve.
    async function loadLists() {
      try {
        const [modelsRes, agentsRes] = await Promise.all([
          apiFetch("/api/v1/playground/models"),
          apiFetch("/api/v1/agents"),
        ]);
        if (modelsRes.ok) {
          const body = await modelsRes.json().catch(() => null);
          const list: string[] = Array.isArray(body?.models)
            ? body.models.filter((m: unknown): m is string => typeof m === "string")
            : [];
          setModels(list);
          // Start with two real choices so Run both works straight away.
          setCfgA((c) => (c.model ? c : { ...c, model: list[0] ?? "" }));
          setCfgB((c) => (c.model ? c : { ...c, model: list[1] ?? list[0] ?? "" }));
        }
        if (agentsRes.ok) setAgents(cleanAgents(await agentsRes.json().catch(() => [])));
      } catch {
        /* the model boxes stay usable by typing; the experiments list shows its own error */
      }
    }
    void loadLists();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadExperiments();
  }, [loadExperiments]);

  const runVariant = useCallback(async (side: Side, cfg: Config, system: string, message: string) => {
    const set = side === "a" ? setRunA : setRunB;
    set({ output: "", usage: null, error: null, loading: true, startedAt: Date.now() });
    try {
      const res = await apiFetch("/api/v1/playground/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_prompt: system,
          user_message: message,
          model: cfg.model,
          temperature: cfg.temperature,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        set({ output: "", usage: null, error: runErrorText(res.status, body, res.headers.get("Retry-After")), loading: false, startedAt: null });
        return;
      }
      set({
        output: typeof body?.output === "string" ? body.output : "",
        usage: cleanUsage(body?.usage),
        error: null,
        loading: false,
        startedAt: null,
      });
    } catch {
      set({
        output: "",
        usage: null,
        error: "Could not reach the server. Check your connection and try again.",
        loading: false,
        startedAt: null,
      });
    }
  }, []);

  const busy = runA.loading || runB.loading;
  const canRun = userMessage.trim().length > 0 && cfgA.model.trim().length > 0 && cfgB.model.trim().length > 0;

  // Fired in parallel: each variant tracks its own loading and error, so one
  // failure never blocks or clears the other result.
  function runBoth() {
    if (!canRun || busy) return;
    setPick("");
    void runVariant("a", cfgA, systemPrompt, userMessage);
    void runVariant("b", cfgB, systemPrompt, userMessage);
  }

  function choosePreset(id: string) {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    setPresetId(id);
    setSystemPrompt(p.system);
    setUserMessage(p.message);
  }

  function loadFromAgent(side: Side, agentId: string) {
    const agent = agents.find((a) => a.id === agentId);
    if (!agent) return;
    setSystemPrompt(agent.system_prompt);
    setPresetId(null);
    (side === "a" ? setCfgA : setCfgB)((c) => ({ ...c, model: agent.model }));
  }

  function swapSides() {
    setCfgA(cfgB);
    setCfgB(cfgA);
    setRunA(runB);
    setRunB(runA);
    setPick((p) => (p === "a" ? "b" : p === "b" ? "a" : p));
  }

  const bothDone = !!runA.output && !!runA.usage && !runA.error && !!runB.output && !!runB.usage && !runB.error;
  const defaultTitle = userMessage.trim().slice(0, 60) || "Untitled experiment";

  async function saveExperiment() {
    if (!bothDone || !runA.usage || !runB.usage || saving) return;
    setSaving(true);
    try {
      const res = await apiFetch("/api/v1/playground/experiments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: saveTitle.trim() || defaultTitle,
          system_prompt: systemPrompt,
          user_message: userMessage,
          variant_a: { model: cfgA.model, temperature: cfgA.temperature, output: runA.output, usage: runA.usage },
          variant_b: { model: cfgB.model, temperature: cfgB.temperature, output: runB.output, usage: runB.usage },
        }),
      });
      if (res.ok) {
        setSaveTitle("");
        toast({ title: "Experiment saved", description: "Find it under Saved experiments.", tone: "success" });
        void loadExperiments();
      } else {
        const body = await res.json().catch(() => null);
        toast({
          title: "Could not save",
          description: res.status === 429 ? BUSY_TEXT : detailText(body?.detail, `Error ${res.status}`),
          tone: "error",
        });
      }
    } catch {
      toast({ title: "Could not save", description: "Could not reach the server.", tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  async function openExperiment(id: string) {
    if (openingId) return;
    setOpeningId(id);
    try {
      const res = await apiFetch(`/api/v1/playground/experiments/${encodeURIComponent(id)}`);
      if (!res.ok) {
        toast({
          title: "Could not open it",
          description: res.status === 429 ? BUSY_TEXT : "The experiment could not be loaded.",
          tone: "error",
        });
        return;
      }
      const body = await res.json();
      const fill = (v: { model?: unknown; temperature?: unknown; output?: unknown; usage?: unknown } | undefined) => ({
        cfg: {
          model: typeof v?.model === "string" ? v.model : "",
          temperature: typeof v?.temperature === "number" ? v.temperature : 0.7,
        } as Config,
        run: {
          output: typeof v?.output === "string" ? v.output : "",
          usage: cleanUsage(v?.usage) as Usage | null,
          error: null,
          loading: false,
          startedAt: null,
        } as VariantRun,
      });
      const a = fill(body?.variant_a);
      const b = fill(body?.variant_b);
      setSystemPrompt(typeof body?.system_prompt === "string" ? body.system_prompt : "");
      setUserMessage(typeof body?.user_message === "string" ? body.user_message : "");
      setPresetId(null);
      setCfgA(a.cfg);
      setCfgB(b.cfg);
      setRunA(a.run);
      setRunB(b.run);
      setPick("");
      toast({ title: "Experiment reopened", description: typeof body?.title === "string" ? body.title : undefined, tone: "info" });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      toast({ title: "Could not open it", description: "Could not reach the server.", tone: "error" });
    } finally {
      setOpeningId(null);
    }
  }

  const reason = !userMessage.trim()
    ? "Pick a task or write a message."
    : !cfgA.model.trim() || !cfgB.model.trim()
      ? "Pick a model for both A and B."
      : "";

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        icon={<Icon name="git-branch" />}
        hue="cyan"
        title="Prompt Playground"
        description="Give two models the same task and see which answers better, faster and cheaper."
      />

      <datalist id="playground-models">
        {models.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>

      <Panel
        title="1. Pick a task"
        description="Start from an example, or write your own below."
        className="mt-6"
        delay={40}
        hue="cyan"
      >
        <ChoiceGrid
          ariaLabel="Example tasks"
          columns={3}
          value={presetId}
          onChange={choosePreset}
          options={PRESETS.map((p) => ({
            value: p.id,
            title: p.title,
            description: p.description,
            icon: p.icon,
            hue: p.hue,
          }))}
        />

        <div className="mt-5 space-y-4">
          <Field label="Your message" hint="Both models get exactly this text.">
            <div className="relative">
              <TextArea
                autoGrow
                maxHeight={260}
                value={userMessage}
                onChange={(e) => {
                  setUserMessage(e.target.value);
                  setPresetId(null);
                }}
                placeholder="What should both variants respond to?"
                maxLength={8000}
                className="pb-10"
              />
              <MicButton
                className="absolute bottom-2 right-2 py-1"
                onTranscript={(t) => setUserMessage((v) => (v ? `${v} ${t}` : t))}
              />
            </div>
          </Field>

          <details
            open={systemOpen}
            onToggle={(e) => setSystemOpen((e.currentTarget as HTMLDetailsElement).open)}
            className="group rounded-xl border border-hairline bg-surface-0/40"
          >
            <summary className="kit-focus flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-3.5 text-sm font-medium">
              <Icon name="chevron-right" className="h-4 w-4 text-muted group-open:rotate-90" />
              System prompt (optional)
              {systemPrompt.trim() ? (
                <span className="rounded-full border border-hairline px-2 py-0.5 text-[11px] font-normal text-muted">set</span>
              ) : null}
            </summary>
            <div className="px-3.5 pb-3.5">
              <Field label="Instructions for both models" hint="Sets the role or the rules, for example: Reply in two sentences.">
                <div className="relative">
                  <TextArea
                    autoGrow
                    maxHeight={220}
                    value={systemPrompt}
                    onChange={(e) => setSystemPrompt(e.target.value)}
                    placeholder="Optional. Shared by both models."
                    maxLength={8000}
                    className="pb-10"
                  />
                  <MicButton
                    className="absolute bottom-2 right-2 py-1"
                    onTranscript={(t) => setSystemPrompt((v) => (v ? `${v} ${t}` : t))}
                  />
                </div>
              </Field>
            </div>
          </details>
        </div>
      </Panel>

      <Panel
        title="2. Pick two models"
        description="Each side can use a different model and creativity level."
        className="mt-4"
        delay={80}
        hue="cyan"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <VariantPicker
            label="A"
            model={cfgA.model}
            temperature={cfgA.temperature}
            models={models}
            agents={agents}
            onModel={(model) => setCfgA((c) => ({ ...c, model }))}
            onTemperature={(temperature) => setCfgA((c) => ({ ...c, temperature }))}
            onLoadAgent={(id) => loadFromAgent("a", id)}
          />
          <VariantPicker
            label="B"
            model={cfgB.model}
            temperature={cfgB.temperature}
            models={models}
            agents={agents}
            onModel={(model) => setCfgB((c) => ({ ...c, model }))}
            onTemperature={(temperature) => setCfgB((c) => ({ ...c, temperature }))}
            onLoadAgent={(id) => loadFromAgent("b", id)}
          />
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button size="lg" icon="play" loading={busy} disabled={!canRun && !busy} onClick={runBoth}>
            Run both
          </Button>
          <p className="text-[13px] text-muted" aria-live="polite">
            {reason || "Both calls start at the same time."}
          </p>
        </div>
      </Panel>

      <Panel title="3. Results" description="Real answers from the two models." className="mt-4" delay={120} hue="cyan">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <ResultPanel
            label="A"
            model={cfgA.model}
            run={runA}
            picked={pick === "a"}
            onRetry={() => void runVariant("a", cfgA, systemPrompt, userMessage)}
          />
          <ResultPanel
            label="B"
            model={cfgB.model}
            run={runB}
            picked={pick === "b"}
            onRetry={() => void runVariant("b", cfgB, systemPrompt, userMessage)}
          />
        </div>

        {bothDone && runA.usage && runB.usage ? (
          <div className="mt-4 space-y-4">
            <CompareBars a={{ usage: runA.usage, output: runA.output }} b={{ usage: runB.usage, output: runB.output }} />

            <div className="rounded-xl border border-hairline bg-surface-1 p-4 sm:p-5">
              <h3 className="text-base font-semibold tracking-tight">Which answer is better?</h3>
              <div className="mt-3 max-w-sm">
                <Segmented
                  ariaLabel="Your pick"
                  value={pick}
                  onChange={(v) => setPick(v as Pick)}
                  options={[
                    { value: "a", label: "A" },
                    { value: "b", label: "B" },
                    { value: "tie", label: "Tie" },
                  ]}
                />
              </div>
              <p className="mt-2 text-xs text-muted">Your pick stays on this page. Saved experiments do not keep it yet.</p>

              <div className="mt-4 flex flex-wrap items-end gap-3">
                <div className="min-w-0 flex-1 sm:max-w-sm">
                  <Field label="Name this experiment">
                    <TextInput
                      value={saveTitle}
                      onChange={(e) => setSaveTitle(e.target.value)}
                      placeholder={defaultTitle}
                      maxLength={200}
                    />
                  </Field>
                </div>
                <Button variant="secondary" icon="bookmark" loading={saving} onClick={() => void saveExperiment()}>
                  Save experiment
                </Button>
              </div>

              <div className="mt-5 border-t border-hairline pt-4">
                <p className="text-sm font-medium">Try next</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" icon="refresh" onClick={runBoth}>
                    Run again
                  </Button>
                  <Button size="sm" variant="secondary" icon="git-branch" onClick={swapSides}>
                    Swap A and B
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="sliders"
                    onClick={() => {
                      setCfgB((c) => ({ ...c, temperature: 1.4 }));
                      toast({ title: "B is now more creative", description: "Temperature 1.4. Press Run both to compare.", tone: "info" });
                    }}
                  >
                    Make B more creative
                  </Button>
                </div>
              </div>
            </div>
          </div>
        ) : (runA.output || runB.output) && !busy ? (
          <p className="mt-4 text-[13px] text-muted">The comparison appears when both models have answered.</p>
        ) : null}
      </Panel>

      <Panel
        title="Saved experiments"
        description="Reopen one to see both prompts, answers and costs again."
        className="mt-4"
        delay={160}
        hue="cyan"
      >
        <SavedExperiments
          experiments={experiments}
          error={expError}
          openingId={openingId}
          now={now}
          onOpen={(id) => void openExperiment(id)}
          onRetry={() => {
            setExpError(null);
            void loadExperiments();
          }}
        />
      </Panel>
    </main>
  );
}
