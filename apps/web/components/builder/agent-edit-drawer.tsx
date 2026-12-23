"use client";

import { useEffect, useState } from "react";

import { Button, Drawer, Field, Slider, TextArea, TextInput, useToast } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { MicButton } from "@/components/mic-button";

import { failureText, listModels, updateAgent } from "./agents-api";
import { DrawerIntro, McpEditor, ModelChoice, ToolCards } from "./builder-ui";
import { PROMPT_MAX, type Agent, type McpServer } from "./builder-logic";

// Edit a custom agent, or look at a built-in one (read-only). Built-in roster
// agents answer 403 on every change, so they never get a Save button.
export function AgentEditDrawer({
  agent,
  sandbox,
  toolNames,
  onClose,
  onSaved,
  onCopy,
}: {
  agent: Agent;
  sandbox: Agent | undefined;
  toolNames: string[];
  onClose: () => void;
  onSaved: () => void;
  /** Open the workshop with this agent as the starting point. */
  onCopy?: () => void;
}) {
  const { toast } = useToast();
  const readOnly = agent.is_builtin;
  const [name, setName] = useState(agent.name);
  const [description, setDescription] = useState(agent.description);
  const [prompt, setPrompt] = useState(agent.system_prompt);
  const [model, setModel] = useState(agent.model);
  const [temperature, setTemperature] = useState(agent.temperature);
  const [tools, setTools] = useState<string[]>(agent.tools);
  const [mcp, setMcp] = useState<McpServer[]>(agent.mcp_servers);
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listModels().then((list) => {
      if (!cancelled) setModels(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function save() {
    if (busy || readOnly) return;
    if (!name.trim() || !prompt.trim()) {
      setError("An agent needs a name and instructions.");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await updateAgent(agent.id, {
      name: name.trim(),
      description,
      system_prompt: prompt,
      model,
      temperature,
      tools,
      mcp_servers: mcp.filter((s) => s.name.trim() || s.url.trim()),
    });
    setBusy(false);
    if (!result.ok) {
      if (result.status === 403) {
        setError(
          sandbox
            ? `Built-in roster agents cannot be edited. Open ${sandbox.name} or click New agent.`
            : "Built-in roster agents cannot be edited. Click New agent to publish.",
        );
      } else {
        setError(failureText(result, `Update failed${result.status ? ` (${result.status})` : ""}`));
      }
      return;
    }
    toast({ title: "Changes saved", description: `${name.trim()} is up to date.`, tone: "success" });
    onSaved();
    onClose();
  }

  return (
    <Drawer
      open
      onClose={onClose}
      className="room-hue-amber sm:w-[34rem]!"
      title={readOnly ? "Built-in agent (read-only)" : "Edit agent"}
      description={readOnly ? agent.name : `Short address: /agents/${agent.slug}`}
      footer={
        readOnly ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
            {onCopy ? (
              <Button icon="layers" onClick={onCopy}>
                Make a copy to change
              </Button>
            ) : null}
          </>
        ) : (
          <>
            <Button variant="secondary" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button icon="check" loading={busy} onClick={save}>
              Save changes
            </Button>
          </>
        )
      }
    >
      <DrawerIntro icon={readOnly ? "eye" : "sliders"}>
        {readOnly
          ? `This is how ${agent.name} is set up. Built-in agents cannot be changed, but a copy can.${sandbox ? ` You can also try changes on ${sandbox.name}.` : ""}`
          : `Change how ${agent.name} works, then save. Saved changes count for its next answer.`}
      </DrawerIntro>
      <fieldset disabled={readOnly} className="min-w-0 space-y-5 border-0 p-0">
        <Field label="Name" required>
          <TextInput value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        </Field>
        <Field label="Description">
          <TextInput value={description} onChange={(e) => setDescription(e.target.value)} autoComplete="off" />
        </Field>
        <Field
          label="Instructions"
          required
          hint={`${prompt.length.toLocaleString("en-US")} of ${PROMPT_MAX.toLocaleString("en-US")} characters.`}
        >
          <div className="relative">
            <TextArea
              autoGrow
              maxHeight={320}
              rows={6}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className={readOnly ? undefined : "pb-11"}
            />
            {readOnly ? null : (
              <MicButton
                className="absolute bottom-2 right-2 h-9"
                onTranscript={(t) => setPrompt((p) => (p ? `${p} ${t}` : t))}
              />
            )}
          </div>
        </Field>

        <div>
          <p className="mb-2 text-sm font-medium text-foreground">Tools</p>
          <ToolCards names={toolNames} selected={tools} onChange={setTools} disabled={readOnly} />
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-foreground">Model</p>
          <ModelChoice value={model} models={models} onChange={setModel} disabled={readOnly} />
        </div>

        <Field
          label="Careful to creative"
          hint="Careful is steadier, good for facts and sorting. Creative is more inventive, good for drafting."
        >
          <Slider
            min={0}
            max={2}
            step={0.1}
            value={temperature}
            onChange={(v) => setTemperature(Math.round(v * 10) / 10)}
            formatValue={(v) => v.toFixed(1)}
            disabled={readOnly}
          />
        </Field>
      </fieldset>

      {/* Outside the fieldset, which would also switch off the explanation behind the words "MCP server". */}
      <div className="mt-5">
        <p className="mb-2 text-sm font-medium text-foreground">MCP servers</p>
        <McpEditor servers={mcp} onChange={setMcp} disabled={readOnly} />
      </div>

      {error ? (
        <p role="alert" className="mt-4 flex items-start gap-2 text-sm text-danger-soft">
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      ) : null}
    </Drawer>
  );
}
