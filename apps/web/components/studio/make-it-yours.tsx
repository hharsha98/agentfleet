"use client";

// "Make it yours": a small guided form that writes the request for you. It
// renders any FormSpec from lib/studio-presets.ts, so every agent gets one.
// The composed prompt stays visible and editable. Nothing is sent until the
// person presses the run button.

import { useId, useState } from "react";

import { Button, Chip, ChipGroup, Field, Segmented, TextArea, TextInput } from "@/components/kit";
import {
  defaultFormValues,
  type FormField,
  type FormSpec,
  type FormValues,
} from "@/lib/studio-presets";

function asText(v: string | string[] | undefined): string {
  return typeof v === "string" ? v : Array.isArray(v) ? (v[0] ?? "") : "";
}

function asList(v: string | string[] | undefined): string[] {
  return Array.isArray(v) ? v : typeof v === "string" && v ? [v] : [];
}

/** Short option lists read well as a segmented control, long ones as chips. */
function prefersSegmented(f: Extract<FormField, { kind: "segmented" }>): boolean {
  return f.options.length <= 3 && f.options.every((o) => o.length <= 12);
}

function FieldView({
  field,
  values,
  onChange,
  baseId,
  disabled,
}: {
  field: FormField;
  values: FormValues;
  onChange: (id: string, v: string | string[]) => void;
  baseId: string;
  disabled: boolean;
}) {
  const labelId = `${baseId}-${field.id}-label`;

  if (field.kind === "text") {
    const value = asText(values[field.id]);
    return (
      <div>
        <Field label={field.label} hint={field.hint}>
          <TextInput
            value={value}
            maxLength={field.maxLength ?? 200}
            placeholder={field.placeholder}
            disabled={disabled}
            onChange={(e) => onChange(field.id, e.target.value)}
          />
        </Field>
        {field.suggestions && field.suggestions.length > 0 ? (
          <div role="group" aria-label={`Ideas for ${field.label}`} className="mt-2 flex flex-wrap gap-2">
            {field.suggestions.map((s) => (
              <Chip key={s} selected={value === s} disabled={disabled} onClick={() => onChange(field.id, value === s ? "" : s)}>
                {s}
              </Chip>
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  if (field.kind === "longtext") {
    return (
      <Field label={field.label} hint={field.hint}>
        <TextArea
          autoGrow
          rows={3}
          maxHeight={200}
          value={asText(values[field.id])}
          placeholder={field.placeholder}
          disabled={disabled}
          onChange={(e) => onChange(field.id, e.target.value)}
        />
      </Field>
    );
  }

  if (field.kind === "segmented") {
    const value = asText(values[field.id]) || field.default;
    return (
      <div>
        <p id={labelId} className="mb-1.5 text-sm font-medium text-foreground">
          {field.label}
        </p>
        {prefersSegmented(field) ? (
          <Segmented
            labelledBy={labelId}
            value={value}
            onChange={(v) => onChange(field.id, v)}
            options={field.options.map((o) => ({ value: o, label: o, disabled }))}
          />
        ) : (
          <ChipGroup
            labelledBy={labelId}
            options={field.options}
            value={[value]}
            onChange={(v) => onChange(field.id, v[0] ?? field.default)}
          />
        )}
      </div>
    );
  }

  return (
    <div>
      <p id={labelId} className="mb-1.5 text-sm font-medium text-foreground">
        {field.label}
      </p>
      <ChipGroup
        labelledBy={labelId}
        options={field.options}
        multi={field.multi}
        value={asList(values[field.id])}
        onChange={(v) => onChange(field.id, v)}
      />
    </div>
  );
}

export function MakeItYours({
  spec,
  disabled,
  onStart,
}: {
  spec: FormSpec;
  disabled: boolean;
  onStart: (prompt: string) => void;
}) {
  const baseId = useId();
  const [values, setValues] = useState<FormValues>(() => defaultFormValues(spec));
  const [edited, setEdited] = useState<string | null>(null);

  const composed = spec.compose(values);
  const value = edited ?? composed;

  // Any choice re-writes the prompt (and drops manual edits to it).
  function change(id: string, v: string | string[]) {
    setValues((prev) => ({ ...prev, [id]: v }));
    setEdited(null);
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled && value.trim()) onStart(value);
      }}
    >
      {spec.fields.map((f) => (
        <FieldView key={f.id} field={f} values={values} onChange={change} baseId={baseId} disabled={disabled} />
      ))}

      <Field label="Your request (you can edit it)">
        <TextArea
          autoGrow
          rows={3}
          maxHeight={220}
          value={value}
          disabled={disabled}
          onChange={(e) => setEdited(e.target.value)}
        />
      </Field>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" icon="play" disabled={disabled || !value.trim()} className="w-full sm:w-auto">
          {spec.submitLabel}
        </Button>
        {edited !== null ? (
          <button
            type="button"
            onClick={() => setEdited(null)}
            className="kit-t kit-focus min-h-10 rounded-lg px-2 text-sm text-muted hover:text-foreground"
          >
            Reset to the suggested request
          </button>
        ) : null}
      </div>
    </form>
  );
}
