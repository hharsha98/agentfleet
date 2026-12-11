KIT READY

# Agent Fleet component kit

Import everything from `@/components/kit`. The live reference (every component, every state) is the page at `/kit` (`app/(app)/kit/page.tsx`, not linked from the nav). Icons come from `@/components/landing/icons` (`IconName`).

## Design rules (every page built on the kit follows these)

- One accent (`--accent`) for primary actions, selection and focus. `--hue-*` only for small icon tiles and agent identity. No gradient text, no neon or outer glows, no glass as decoration, no emoji as icons, no coloured border-left wider than 1px.
- One corner-radius scale: cards and panels `rounded-xl`, controls `rounded-lg`, inner pieces `rounded-md`. Pills (`rounded-full`) only for chips and status.
- Motion: `transform` and `opacity` only (plus `clip-path` for wipes; colour fades on controls are fine). Never `transition: all`. UI transitions 120 to 200 ms with `--ease-out`. Never ease-in. Never scale from 0 (enter from `scale(.95)` plus opacity 0). Hover motion only under `(hover: hover) and (pointer: fine)`. Reduced motion: fewer and gentler, never content stuck invisible. Use the `kit-t`, `kit-press`, `kit-lift`, `kit-pop-in` classes from `globals.css` instead of writing your own.
- Every interactive element has hover, `:focus-visible`, active and disabled states and works by keyboard (real `<button>`s, Enter and Space, arrows inside radiogroups).
- Text contrast at least 4.5:1 for body text, 3:1 for large text and controls. Secondary text is `text-muted` / zinc-400, never flat grey.
- Copy is plain, friendly English. No em dashes in visible text (use a period, comma, colon or parentheses). No invented numbers: a number on screen comes from real data or is labelled as a sample.
- Phones: works at 375 px wide with no sideways scrolling. Touch targets at least 40 px.
- Tabular numerals (`tabular-nums`) for anything that counts.
- Never wrap page content in a new ancestor `<div>` in `app/(app)/layout.tsx` (the e2e card locators depend on it). `ToastProvider` renders no wrapper for that reason.

## Tokens (appended to `app/globals.css`)

`--ease-out`, `--dur-fast` (120ms), `--dur-base` (180ms), `--dur-slow` (280ms), `--e1` `--e2` `--e3` (elevation shadows), `--focus-ring`, `--accent-soft` (accent lightened for text on dark).

## Components

Buttons: variants `primary | secondary | ghost | danger`, sizes `sm | md | lg`.

```tsx
<Button icon="play" onClick={run}>Run mission</Button>
<Button variant="secondary" loading={busy}>Saving</Button>   {/* same width, aria-busy */}
<IconButton icon="copy" aria-label="Copy" />                  {/* aria-label required */}
<LinkButton href="/missions" iconRight="arrow-right">Open</LinkButton>
```

ChoiceGrid (single select cards, radiogroup, arrows + Home/End):

```tsx
<ChoiceGrid ariaLabel="Goal" columns={3} value={v} onChange={setV}
  options={[{ value: "a", title: "Research", description: "...", icon: "search", hue: "blue", meta: "Few minutes" }]} />
```

Segmented (2 to 5 options, sliding marker):

```tsx
<Segmented ariaLabel="Range" value={r} onChange={setR} options={[{ value: "day", label: "Day" }, { value: "week", label: "Week" }]} />
```

Chip, ChipGroup (toggle buttons with `aria-pressed`; `allowCustom` adds an Enter-to-add input):

```tsx
<ChipGroup ariaLabel="Teams" multi allowCustom maxCustom={3} value={v} onChange={setV} options={["Sales", "Legal"]} />
```

Field, TextInput, TextArea, Select, Slider, Toggle (Field wires the label, hint, error and `aria-describedby` to the control inside it):

```tsx
<Field label="Name" hint="Shown on the card" required error={err}>
  <TextInput value={name} onChange={(e) => setName(e.target.value)} />
</Field>
<TextArea autoGrow maxHeight={200} />
<Slider min={1} max={6} value={n} onChange={setN} formatValue={(v) => `${v} agents`} />
<Toggle checked={on} onChange={setOn} label="Email me" />
```

Stepper (under 640 px it reads "Step 2 of 4 · Customize"; `current` counts from 0):

```tsx
<Stepper steps={["Pick", "Customize", "Run", "Review"]} current={1} />
```

Toasts (`ToastProvider` is already in the app layout):

```tsx
const { toast } = useToast();
toast({ title: "Saved", tone: "success", action: { label: "Open", href: "/missions" } });
```

Drawer (modal side sheet, bottom sheet on phones; focus trap, Escape, focus returns to the opener, body scroll locked):

```tsx
<Drawer open={open} onClose={() => setOpen(false)} title="Details" footer={<Button>Apply</Button>}>...</Drawer>
```

StatusPill (`idle | queued | running | done | failed | not-run | sample | recorded`; only `running` pulses) and ElapsedTime (real time, ticks once a second only while running):

```tsx
<StatusPill status="not-run" />
<ElapsedTime startedAt={run.startedAt} endedAt={run.endedAt} />
```

CopyButton and DownloadButton:

```tsx
<CopyButton text={report} />
<DownloadButton text={json} filename="report.json" mime="application/json" />
```

Skeleton, SkeletonText (only while a real request is pending; put `aria-busy` on the region):

```tsx
<div aria-busy={loading}>{loading ? <SkeletonText lines={3} /> : content}</div>
```

Kbd: `<Kbd>Enter</Kbd>`.

## Tests

Pure logic (time formatting, chip rules, arrow-key movement, step summary, focus-trap wrap) lives in `kit-logic.ts`. Run: `npx tsx --test components/kit/kit-logic.test.ts`.
