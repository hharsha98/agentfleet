# Rooms: the shared parts of every page

Import from `@/components/room`. The design rules are in the design notes; the live reference (every part, every state, a colour switcher) is `/kit`.

A page ("room") has four layers: **header**, **stage**, **work area** (tabs), **details** (a fold, a drawer or a three-dots menu). Colours and titles come from `lib/rooms.ts`.

```tsx
export default function AgentsPage() {
  const [tab, setTab] = useRoomTab(["team", "build"], "team");
  return (
    <Room id="agents">
      <RoomHeader
        lead="Every agent is a specialist. Pick one and give it a job."
        actions={<Button icon="plus">New agent</Button>}
        tour={{ id: "agents", steps: [{ target: "stage", title: "Your team", body: "..." }] }}
      >
        <div data-tour="stage">
          <Stage nodes={nodes} links={links} rings={2} ariaLabel="The agents" caption="Point at an agent." />
        </div>
      </RoomHeader>
      <RoomTabs ariaLabel="Agents" tabs={[{ id: "team", label: "Team" }, { id: "build", label: "Build" }]} value={tab} onChange={setTab} />
      <RoomTabPanel id="team" active={tab === "team"}>...</RoomTabPanel>
    </Room>
  );
}
```

## Frame

| Part | Props | Notes |
|---|---|---|
| `Room` | `id: RoomId`, `hue?` (another colour than the room's own), `className?` | Renders `<main>` (`max-w-[1240px]`) with the room's hue class. Sets `<html data-room>` so the light behind the page takes the room's colour, and installs one pointer listener for every `LitCard`. Use it instead of your own `<main>`. |
| `RoomHeader` | `title?`, `soft?`, `lead`, `actions?`, `tour?: {id, steps}`, `children?` | Title and second line default to the room's own. `children` is the stage: right side from `lg` up, below on phones. Without a stage, lead and buttons sit beside the title from `lg` up, so the work starts higher. One main button first, at most one quiet one. |
| `RoomPanel` | `title?`, `hint?`, `action?`, `className?`, `as?` | The one solid box. Inside it use space and hairlines, not more boxes. |
| `RoomSection` | `title`, `hint?`, `action?`, `className?` | A heading and content on the page itself, no box. |
| `RoomTabs` / `RoomTabPanel` / `useRoomTab(ids, fallback, param = "tab")` | `tabs: {id,label,icon?,count?}[]`, `value`, `onChange`, `ariaLabel` | The active tab lives in the query string (`replaceState`, no extra history entries; back and forward work). Panels that are not active are not rendered unless `keepMounted`. Element ids are `room-tab-<id>` / `room-panel-<id>`, so use one `RoomTabs` per page. |
| `useRoom()` | | The `RoomInfo` of the current page, or `null`. |

## Stage

```ts
<Stage nodes links? ariaLabel caption height? rings? tilt? selectedId? onSelect? entrance? hideLabels? className? footer? children? />
```

- `x`, `y` are the tile centre in percent of the picture area (the stage minus its caption bar). Use `orbit()`, `row()`, `column()` and `waves()` from `stage-layout.ts` instead of typing numbers.
- `size`: `sm` 40, `md` 54, `lg` 78 px. Tiles are one size smaller on a narrow stage and one bigger on a very wide one.
- `glyph` draws a number or a very short text in the tile instead of an icon; `quiet` leaves the label under one tile out.
- `agentSlug` takes icon and hue from the agent's identity; `icon` + `hue` otherwise.
- `state`: `idle`, `active` (brighter, one ring every 1.8 s), `done` (check), `failed` (x), `waiting` (pause), `dim`. Only mark `active` what is really working. The same goes for links: only an `active` link carries a travelling light.
- A tile is a real button (or a link with `href`). With `onSelect` it is a toggle (`aria-pressed`); without it, a click pins that tile's caption.
- `caption` on a node is one plain sentence shown in the caption bar while the pointer or focus is on it. The stage's own `caption` shows otherwise.
- Phones: three or more tiles in one wave need `height` of about 400px so the two-line labels do not touch.
- Put `data-tour="name"` on the stage's wrapper to point a tour at it.

## Living things

- `Story`: `items: {id, text, agentSlug?, icon?, tone?, at?, detail?}[]`, `ariaLabel`, `max = 6`. `tone: "live"` is the only one that shimmers, and only on the newest line. Times (`at`) are strings you format yourself.
- `Ring`: `value: 0..100 | null` (null shows "Not run" on a dashed ring), `label`, `sublabel?`, `size?`, `hue?`, `suffix?`, `bare?` (only the ring, no words), `center?` (your own words inside it).
- `Meter`: `value`, `max`, `label`, `format?`, `hue?`. It is a `role="meter"`.
- `RecordedTag`: `capturedAt?` (ISO string), `durationMs?`, `kind?: "recorded" | "sample"`. Use it on anything that is not live.
- `EmptyRoom`: `picture?: RoomId` or `icon?`, `title`, `body`, `action?`. One action only.
- `RoomPreview`: `room`, `className?`. A 160 x 96 picture that rests still and plays while its closest `.lit` parent is hovered or focused (or inside any element with `data-play`).

## Cards and menus

- `LitCard`, `LitLink`, `LitButton`: `hue?`, `selected?`, plus native props. Pointer light, focus ring, press feedback. `LitButton` with `selected` sets `aria-pressed`.
- `OverflowMenu`: `label`, `items: {label, icon?, onSelect?, href?, tone?: "danger", hint?}[]`. For rare actions.
- `TourButton`: `{ id, steps: {target, title, body}[] }`. Targets are `data-tour` attributes; missing targets are skipped. A pulsing dot shows until the visitor has opened it once (`localStorage` key `af-tour-<id>`).
- `ExploreMenu`, `PhoneMenu`: used by `components/app-nav.tsx` only.

## CSS (app/globals.css, "Rooms" block)

`room-hue-<hue>` sets `--room`; `room-ink` is text in the room's colour (4.5:1 on the dark ground); `room-panel`, `room-stage`, `stage-tile` and `lit` are the surfaces. The accent (`--accent`) is only for the one main button and focus rings. Motion is `transform` and `opacity` (plus `stroke-dashoffset` inside stages), and every animation stops under `prefers-reduced-motion`.

## Tests

`npx tsx --test components/room/*.test.ts lib/rooms.test.ts` covers the layout maths, the tour logic and the room list.
