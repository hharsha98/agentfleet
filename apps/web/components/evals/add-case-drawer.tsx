"use client";

import { useState } from "react";

import { Button, ChipGroup, Drawer, Field, TextArea } from "@/components/kit";
import { MicButton } from "@/components/mic-button";
import { Term } from "@/components/term";

import type { NewCase } from "./api";

type AddCaseDrawerProps = {
  open: boolean;
  onClose: () => void;
  /** Returns an error message, or null when the case was saved. */
  onSubmit: (payload: NewCase) => Promise<string | null>;
};

export function AddCaseDrawer({ open, onClose, onSubmit }: AddCaseDrawerProps) {
  const [input, setInput] = useState("");
  const [include, setInclude] = useState<string[]>([]);
  const [exclude, setExclude] = useState<string[]>([]);
  const [rubric, setRubric] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | undefined>();

  function reset() {
    setInput("");
    setInclude([]);
    setExclude([]);
    setRubric("");
    setError(null);
    setInputError(undefined);
  }

  function close() {
    if (busy) return;
    reset();
    onClose();
  }

  async function save() {
    if (busy) return;
    if (!input.trim()) {
      setInputError("Write what the user asks this agent.");
      return;
    }
    setInputError(undefined);
    setBusy(true);
    setError(null);
    const message = await onSubmit({
      input,
      expected_contains: include,
      forbidden_contains: exclude,
      judge_rubric: rubric.trim(),
    });
    setBusy(false);
    if (message) {
      setError(message);
      return;
    }
    reset();
    onClose();
  }

  return (
    <Drawer
      open={open}
      onClose={close}
      title="Add a test case"
      description="One question plus what a good answer looks like."
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button icon="plus" loading={busy} onClick={save}>
            Add case
          </Button>
        </>
      }
    >
      <p className="mb-4 text-[13px] leading-relaxed text-muted">
        A <Term k="golden_case">golden case</Term>{" "}
        is one input plus the answer you already know is good. Say what the reply must contain, what it must
        never contain, or let a second model judge it.
      </p>
      <div className="space-y-5">
        <Field label="What the user asks" required error={inputError}>
          <div className="relative">
            <TextArea
              autoGrow
              maxHeight={220}
              rows={4}
              maxLength={8000}
              value={input}
              placeholder="For example: How long do refunds take?"
              onChange={(e) => setInput(e.target.value)}
              className="pb-11"
            />
            <MicButton
              className="absolute bottom-2 right-2 py-1"
              onTranscript={(t) => setInput((v) => (v ? v + " " + t : t))}
            />
          </div>
        </Field>

        <div>
          <p id="case-include-label" className="text-sm font-medium">
            Must include
          </p>
          <p className="mt-1 text-[13px] leading-snug text-muted">
            Words or phrases the reply has to contain. Type one and press Enter.
          </p>
          <ChipGroup
            className="mt-2"
            labelledBy="case-include-label"
            options={[]}
            multi
            allowCustom
            maxCustom={20}
            customPlaceholder="For example: 5 business days"
            value={include}
            onChange={setInclude}
          />
        </div>

        <div>
          <p id="case-exclude-label" className="text-sm font-medium">
            Must not include
          </p>
          <p className="mt-1 text-[13px] leading-snug text-muted">
            Words or phrases that must never show up. Type one and press Enter.
          </p>
          <ChipGroup
            className="mt-2"
            labelledBy="case-exclude-label"
            options={[]}
            multi
            allowCustom
            maxCustom={20}
            customPlaceholder="For example: guarantee"
            value={exclude}
            onChange={setExclude}
          />
        </div>

        <Field
          label="Judge rubric (optional)"
          hint="Plain instructions for a second model to grade the answer. Leave blank to use the two lists only."
        >
          <TextArea
            autoGrow
            maxHeight={160}
            rows={2}
            value={rubric}
            placeholder="For example: Gives the 5 business day window and stays friendly."
            onChange={(e) => setRubric(e.target.value)}
          />
        </Field>

        {error && (
          <p role="alert" className="rounded-lg border border-hue-red/30 bg-hue-red/10 p-3 text-[13px] text-danger-soft">
            {error}
          </p>
        )}
      </div>
    </Drawer>
  );
}
