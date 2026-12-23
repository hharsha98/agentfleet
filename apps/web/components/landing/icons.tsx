// Shared hue-tinted icon infrastructure for the landing page, so ops-layer, deep-dives, how-it-works, and
// automations-security can all reuse the same Icon switch + IconTile without
// duplicating the hue class map in five places. No icon package dependency —
// every glyph below is a hand-inlined, Lucide-style 24x24 stroke path.

// components/ui/glow.ts imports `Hue` back from this file, but only with
// `import type` — erased at compile time — so this is a type-level cycle,
// not a runtime one, and no module-init ordering problem exists.
import { GLOW_HOVER, HUE_TONE } from "@/components/ui/glow";

export type Hue = "blue" | "violet" | "cyan" | "amber" | "green" | "red";

export const HUE_CLASSES: Record<
  Hue,
  { tile: string; icon: string; glow: string }
> = {
  blue: {
    tile: "bg-hue-blue/10 border-hue-blue/25",
    icon: "text-hue-blue",
    glow: "bg-hue-blue/20",
  },
  violet: {
    tile: "bg-hue-violet/10 border-hue-violet/25",
    icon: "text-hue-violet",
    glow: "bg-hue-violet/20",
  },
  cyan: {
    tile: "bg-hue-cyan/10 border-hue-cyan/25",
    icon: "text-hue-cyan",
    glow: "bg-hue-cyan/20",
  },
  amber: {
    tile: "bg-hue-amber/10 border-hue-amber/25",
    icon: "text-hue-amber",
    glow: "bg-hue-amber/20",
  },
  green: {
    tile: "bg-hue-green/10 border-hue-green/25",
    icon: "text-hue-green",
    glow: "bg-hue-green/20",
  },
  red: {
    tile: "bg-hue-red/10 border-hue-red/25",
    icon: "text-hue-red",
    glow: "bg-hue-red/20",
  },
};

export type IconName =
  | "chat"
  | "workflow"
  | "database"
  | "blocks"
  | "rocket"
  | "activity"
  // UI-3 additions
  | "list-checks"
  | "shield"
  | "clock"
  | "key"
  | "git-branch"
  | "gauge"
  | "search"
  | "file-text"
  | "plug"
  | "sparkle"
  // Chunk D3 additions — per-agent glyphs (see components/agent-visual.tsx)
  | "network"
  | "palette"
  | "server"
  | "radar"
  | "clipboard-list"
  | "mail"
  | "chart-column"
  | "trending-up"
  | "scroll-text"
  | "code"
  | "briefcase"
  | "play"
  | "stethoscope"
  | "globe"
  // Component kit additions (components/kit)
  | "mic"
  | "mic-off"
  | "upload"
  | "check"
  | "x"
  | "alert-triangle"
  | "info"
  | "copy"
  | "download"
  | "chevron-down"
  | "chevron-right"
  | "arrow-right"
  | "refresh"
  | "calendar"
  | "timer"
  | "flask"
  | "eye"
  | "lock"
  | "wand"
  | "link"
  | "external-link"
  | "filter"
  | "square"
  | "volume"
  | "video"
  | "bookmark"
  | "trash"
  | "plus"
  | "minus"
  | "send"
  | "sliders"
  | "star"
  | "thumbs-up"
  | "thumbs-down"
  | "history"
  | "user"
  | "bot"
  | "file-up"
  | "scale"
  | "webhook"
  | "zap"
  | "layers"
  | "target"
  // Rooms additions (components/room)
  | "home"
  | "compass"
  | "pause"
  // Lenses additions (components/lenses)
  | "smartphone"
  | "credit-card"
  | "bell"
  | "folder"
  | "inbox"
  | "gauge-dial"
  | "pencil"
  | "maximize"
  | "minimize"
  | "fleet"
  | "undo"
  | "redo";

export function Icon({
  name,
  className,
}: {
  name: IconName;
  className?: string;
}) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": true,
  };

  switch (name) {
    case "chat":
      return (
        <svg {...common}>
          <path d="M4 5.5h16a1 1 0 0 1 1 1V16a1 1 0 0 1-1 1H9l-4.5 4V17H4a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1Z" />
          <path d="M7.5 9.5h9M7.5 12.5h5.5" />
        </svg>
      );
    case "workflow":
      return (
        <svg {...common}>
          <circle cx="5.5" cy="6" r="2.25" />
          <circle cx="5.5" cy="18" r="2.25" />
          <circle cx="18.5" cy="12" r="2.25" />
          <path d="M7.6 6.9 16.5 11M7.6 17.1 16.5 13" />
        </svg>
      );
    case "database":
      return (
        <svg {...common}>
          <ellipse cx="12" cy="6" rx="7" ry="2.75" />
          <path d="M5 6v6c0 1.52 3.13 2.75 7 2.75s7-1.23 7-2.75V6" />
          <path d="M5 12v6c0 1.52 3.13 2.75 7 2.75s7-1.23 7-2.75v-6" />
        </svg>
      );
    case "blocks":
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="7" height="7" rx="1.25" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1.25" />
          <rect x="8.5" y="13.5" width="7" height="7" rx="1.25" />
        </svg>
      );
    case "rocket":
      return (
        <svg {...common}>
          <path d="M12 3c2.8 1.6 4.5 4.6 4.5 8.5 0 2-1 4-2.3 5.3L12 19l-2.2-2.2C8.5 15.5 7.5 13.5 7.5 11.5 7.5 7.6 9.2 4.6 12 3Z" />
          <circle cx="12" cy="10.5" r="1.6" />
          <path d="M9.3 16.5 7 19M14.7 16.5 17 19" />
        </svg>
      );
    case "activity":
      return (
        <svg {...common}>
          <path d="M3 12h4l2-6 4 12 2-8 2 2h4" />
        </svg>
      );
    case "list-checks":
      return (
        <svg {...common}>
          <path d="M3.5 6.5 5 8l3.5-3.5" />
          <path d="M11 6.5h9.5" />
          <path d="M3.5 12.5 5 14l3.5-3.5" />
          <path d="M11 12.5h9.5" />
          <path d="M3.5 18.5 5 20l3.5-3.5" />
          <path d="M11 18.5h9.5" />
        </svg>
      );
    case "shield":
      return (
        <svg {...common}>
          <path d="M12 3.5 19 6.5v5.2c0 4.6-3 7.9-7 8.8-4-0.9-7-4.2-7-8.8V6.5l7-3Z" />
          <path d="M9 12l2 2 4-4.2" />
        </svg>
      );
    case "clock":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.25" />
          <path d="M12 7.5V12l3.2 2" />
        </svg>
      );
    case "key":
      return (
        <svg {...common}>
          <circle cx="7.5" cy="16.5" r="3.25" />
          <path d="M9.8 14.2 17 7" />
          <path d="M14.5 9.5l2 2" />
          <path d="M17.5 6l1.8 1.8" />
        </svg>
      );
    case "git-branch":
      return (
        <svg {...common}>
          <circle cx="6" cy="6" r="2" />
          <circle cx="6" cy="18" r="2" />
          <circle cx="18" cy="6" r="2" />
          <path d="M6 8v8" />
          <path d="M18 8a6 6 0 0 1-6 6H9" />
        </svg>
      );
    case "gauge":
      return (
        <svg {...common}>
          <path d="M4 15.5a8 8 0 1 1 16 0" />
          <path d="M12 15.5 16 10" />
          <circle cx="12" cy="15.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case "search":
      return (
        <svg {...common}>
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="M15.3 15.3 20 20" />
        </svg>
      );
    case "file-text":
      return (
        <svg {...common}>
          <path d="M7 3.5h7l4 4V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z" />
          <path d="M14 3.5V8h4" />
          <path d="M8.5 12.5h7M8.5 16h5" />
        </svg>
      );
    case "plug":
      return (
        <svg {...common}>
          <path d="M9 3v4M15 3v4" />
          <path d="M6.5 7h11v3.5a5.5 5.5 0 0 1-11 0V7Z" />
          <path d="M12 16v5" />
        </svg>
      );
    case "sparkle":
      return (
        <svg {...common}>
          <path d="M12 3.5c.5 3 2 4.5 5 5-3 .5-4.5 2-5 5-.5-3-2-4.5-5-5 3-.5 4.5-2 5-5Z" />
          <path d="M19 15c.25 1.4.9 2.1 2.3 2.4-1.4.25-2.05.9-2.3 2.3-.25-1.4-.9-2.05-2.3-2.3 1.4-.3 2.05-1 2.3-2.4Z" />
        </svg>
      );
    // Chunk D3 additions — one glyph per builtin agent (agent-visual.tsx).
    case "network":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="2.25" />
          <circle cx="5" cy="5.5" r="1.75" />
          <circle cx="19" cy="5.5" r="1.75" />
          <circle cx="12" cy="19.5" r="1.75" />
          <path d="M10.5 10.3 6.3 6.8M13.5 10.3 17.7 6.8M12 14.25V17.5" />
        </svg>
      );
    case "palette":
      return (
        <svg {...common}>
          <path d="M12 3.5c-4.7 0-8.5 3.6-8.5 8 0 3 2.1 4.3 4 4.3.9 0 1.3-.5 1.3-1.1 0-.5-.3-.8-.3-1.6 0-1.1 1-2 2.3-2H15c2.9 0 5.5-1.9 5.5-5.1 0-4.3-3.8-6.5-8.5-6.5Z" />
          <circle cx="7.5" cy="10.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="10.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="14.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="17" cy="10.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case "server":
      return (
        <svg {...common}>
          <rect x="3.5" y="4" width="17" height="6.5" rx="1.5" />
          <rect x="3.5" y="13.5" width="17" height="6.5" rx="1.5" />
          <circle cx="7" cy="7.25" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="7" cy="16.75" r="0.9" fill="currentColor" stroke="none" />
          <path d="M11 7.25h6M11 16.75h6" />
        </svg>
      );
    case "radar":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.25" />
          <circle cx="12" cy="12" r="5" />
          <circle cx="12" cy="12" r="1.75" />
          <path d="M12 12 17.5 6.5" />
          <circle cx="16" cy="8" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case "clipboard-list":
      return (
        <svg {...common}>
          <rect x="5.5" y="5" width="13" height="16" rx="1.5" />
          <path d="M9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1" />
          <path d="M8.3 10.5 9.2 11.4 10.6 9.8" />
          <path d="M12.5 10.5h5" />
          <path d="M8.3 14.5 9.2 15.4 10.6 13.8" />
          <path d="M12.5 14.5h5" />
          <path d="M8.3 18 9.2 18.9 10.6 17.3" />
          <path d="M12.5 18h3.5" />
        </svg>
      );
    case "mail":
      return (
        <svg {...common}>
          <rect x="3.5" y="5.5" width="17" height="13" rx="1.75" />
          <path d="M4.5 7 12 13 19.5 7" />
        </svg>
      );
    case "chart-column":
      return (
        <svg {...common}>
          <rect x="5" y="12" width="3" height="8" rx="1" />
          <rect x="10.5" y="7" width="3" height="13" rx="1" />
          <rect x="16" y="10" width="3" height="10" rx="1" />
        </svg>
      );
    case "trending-up":
      return (
        <svg {...common}>
          <path d="M3.5 16.5 9.5 10.5 13.5 14.5 20.5 6.5" />
          <path d="M15 6.5h5.5V12" />
        </svg>
      );
    case "scroll-text":
      return (
        <svg {...common}>
          <path d="M7 3.5h7l4 4V15" />
          <path d="M14 3.5V8h4" />
          <path d="M8.5 12h6M8.5 15.5h3.5" />
          <circle cx="16.5" cy="17.5" r="3" />
          <path d="M15.3 17.5 16.2 18.4 17.7 16.5" />
        </svg>
      );
    case "code":
      return (
        <svg {...common}>
          <path d="M9 8 4.5 12 9 16" />
          <path d="M15 8 19.5 12 15 16" />
        </svg>
      );
    case "briefcase":
      return (
        <svg {...common}>
          <rect x="3.5" y="8" width="17" height="11" rx="1.75" />
          <path d="M8.5 8V6a1.5 1.5 0 0 1 1.5-1.5h4A1.5 1.5 0 0 1 15.5 6v2" />
          <path d="M3.5 13h17" />
          <rect x="10.5" y="12" width="3" height="2.5" rx="0.5" fill="currentColor" stroke="none" />
        </svg>
      );
    case "play":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.25" />
          <path d="M10 8.5 16 12 10 15.5Z" fill="currentColor" stroke="none" />
        </svg>
      );
    case "stethoscope":
      return (
        <svg {...common}>
          <path d="M6.5 3.5v4a2.5 2.5 0 0 0 5 0v-4" />
          <path d="M9 9.5v2.5a4.5 4.5 0 0 0 4.5 4.5h.5" />
          <circle cx="17.5" cy="16.5" r="2.25" />
          <circle cx="17.5" cy="16.5" r="0.4" fill="currentColor" stroke="none" />
        </svg>
      );
    case "globe":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.25" />
          <path d="M3.75 12h16.5" />
          <path d="M12 3.75c2.5 2.3 3.9 5.2 3.9 8.25s-1.4 5.95-3.9 8.25c-2.5-2.3-3.9-5.2-3.9-8.25S9.5 6.05 12 3.75Z" />
        </svg>
      );
    case "mic":
      return (
        <svg {...common}>
          <rect x="9" y="3.5" width="6" height="11" rx="3" />
          <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.75M8.75 20.75h6.5" />
        </svg>
      );
    case "mic-off":
      return (
        <svg {...common}>
          <path d="M9 9.5V6.5a3 3 0 0 1 5.6-1.5M15 10v1.5a3 3 0 0 1-4.6 2.5" />
          <path d="M5.5 11.5a6.5 6.5 0 0 0 10.2 5.3M18.5 11.5c0 .9-.2 1.7-.5 2.4M12 18v2.75M8.75 20.75h6.5M4 4l16 16" />
        </svg>
      );
    case "upload":
      return (
        <svg {...common}>
          <path d="M12 15.5V4M7.5 8.5 12 4l4.5 4.5" />
          <path d="M4 15.5v3a1.5 1.5 0 0 0 1.5 1.5h13a1.5 1.5 0 0 0 1.5-1.5v-3" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <path d="m5 12.75 4.5 4.5L19 7" />
        </svg>
      );
    case "x":
      return (
        <svg {...common}>
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      );
    case "alert-triangle":
      return (
        <svg {...common}>
          <path d="M10.3 4.2 2.9 17.5a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" />
          <path d="M12 9.5v4" />
          <circle cx="12" cy="16.75" r="0.4" fill="currentColor" stroke="none" />
        </svg>
      );
    case "info":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.25" />
          <path d="M12 11v5" />
          <circle cx="12" cy="8" r="0.4" fill="currentColor" stroke="none" />
        </svg>
      );
    case "copy":
      return (
        <svg {...common}>
          <rect x="8.5" y="8.5" width="11" height="11" rx="1.75" />
          <path d="M15.5 8.5v-2a1.75 1.75 0 0 0-1.75-1.75h-7A1.75 1.75 0 0 0 5 6.5v7.25a1.75 1.75 0 0 0 1.75 1.75h1.75" />
        </svg>
      );
    case "download":
      return (
        <svg {...common}>
          <path d="M12 4v11.5M7.5 11 12 15.5l4.5-4.5" />
          <path d="M4 15.5v3a1.5 1.5 0 0 0 1.5 1.5h13a1.5 1.5 0 0 0 1.5-1.5v-3" />
        </svg>
      );
    case "chevron-down":
      return (
        <svg {...common}>
          <path d="m6 9.5 6 6 6-6" />
        </svg>
      );
    case "chevron-right":
      return (
        <svg {...common}>
          <path d="m9.5 6 6 6-6 6" />
        </svg>
      );
    case "arrow-right":
      return (
        <svg {...common}>
          <path d="M4.5 12h15M13.5 6l6 6-6 6" />
        </svg>
      );
    case "refresh":
      return (
        <svg {...common}>
          <path d="M19.5 12a7.5 7.5 0 0 1-13 5.1M4.5 12a7.5 7.5 0 0 1 13-5.1" />
          <path d="M17.5 3.5v3.75H13.75M6.5 20.5v-3.75h3.75" />
        </svg>
      );
    case "calendar":
      return (
        <svg {...common}>
          <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
          <path d="M3.5 10h17M8 3v4M16 3v4" />
        </svg>
      );
    case "timer":
      return (
        <svg {...common}>
          <circle cx="12" cy="13.5" r="7" />
          <path d="M12 9.75v3.75l2.5 1.5M9.5 3h5" />
        </svg>
      );
    case "flask":
      return (
        <svg {...common}>
          <path d="M9.5 3.5h5M10.25 3.5v6L4.8 18.6a1.75 1.75 0 0 0 1.5 2.65h11.4a1.75 1.75 0 0 0 1.5-2.65L13.75 9.5v-6" />
          <path d="M7.5 14.5h9" />
        </svg>
      );
    case "eye":
      return (
        <svg {...common}>
          <path d="M2.75 12S6 5.75 12 5.75 21.25 12 21.25 12 18 18.25 12 18.25 2.75 12 2.75 12Z" />
          <circle cx="12" cy="12" r="2.75" />
        </svg>
      );
    case "lock":
      return (
        <svg {...common}>
          <rect x="4.5" y="10.5" width="15" height="10" rx="2" />
          <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
        </svg>
      );
    case "wand":
      return (
        <svg {...common}>
          <path d="m4 20 10.5-10.5" />
          <path d="m13 5.5 3-3 3 3-3 3ZM19 13v3M17.5 14.5h3M6 4v3M4.5 5.5h3" />
        </svg>
      );
    case "link":
      return (
        <svg {...common}>
          <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1" />
          <path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" />
        </svg>
      );
    case "external-link":
      return (
        <svg {...common}>
          <path d="M13.5 4h6.5v6.5M20 4l-9 9" />
          <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
        </svg>
      );
    case "filter":
      return (
        <svg {...common}>
          <path d="M3.5 5h17l-6.5 7.75V19l-4 1.75v-8Z" />
        </svg>
      );
    case "square":
      return (
        <svg {...common}>
          <rect x="6" y="6" width="12" height="12" rx="2" />
        </svg>
      );
    case "volume":
      return (
        <svg {...common}>
          <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" />
          <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
        </svg>
      );
    case "video":
      return (
        <svg {...common}>
          <rect x="3" y="6" width="12.5" height="12" rx="2" />
          <path d="m15.5 10.5 5.5-3v9l-5.5-3Z" />
        </svg>
      );
    case "bookmark":
      return (
        <svg {...common}>
          <path d="M6.5 4h11a1 1 0 0 1 1 1v15l-6.5-4.25L5.5 20V5a1 1 0 0 1 1-1Z" />
        </svg>
      );
    case "trash":
      return (
        <svg {...common}>
          <path d="M4 6.5h16M9.5 6.5V4h5v2.5M6.5 6.5l.9 12.6a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4l.9-12.6" />
          <path d="M10 10.5v6M14 10.5v6" />
        </svg>
      );
    case "plus":
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case "minus":
      return (
        <svg {...common}>
          <path d="M5 12h14" />
        </svg>
      );
    case "send":
      return (
        <svg {...common}>
          <path d="M20.5 3.5 10.5 13.5" />
          <path d="m20.5 3.5-6.5 17-3.5-7-7-3.5Z" />
        </svg>
      );
    case "sliders":
      return (
        <svg {...common}>
          <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
          <circle cx="15" cy="7" r="2" />
          <circle cx="9" cy="17" r="2" />
        </svg>
      );
    case "star":
      return (
        <svg {...common}>
          <path d="m12 3.75 2.6 5.4 5.9.8-4.3 4.1 1.05 5.9L12 17.1l-5.25 2.85 1.05-5.9-4.3-4.1 5.9-.8Z" />
        </svg>
      );
    case "thumbs-up":
      return (
        <svg {...common}>
          <path d="M8 10.5v9.5H4.5a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1Z" />
          <path d="m8 10.5 3.25-6.25a1.9 1.9 0 0 1 3.5 1.25V9h4.2a1.75 1.75 0 0 1 1.7 2.15l-1.5 6.5A2.5 2.5 0 0 1 16.7 19.5H8" />
        </svg>
      );
    case "thumbs-down":
      return (
        <svg {...common}>
          <path d="M8 13.5V4H4.5a1 1 0 0 0-1 1v7.5a1 1 0 0 0 1 1Z" />
          <path d="m8 13.5 3.25 6.25a1.9 1.9 0 0 0 3.5-1.25V15h4.2a1.75 1.75 0 0 0 1.7-2.15l-1.5-6.5A2.5 2.5 0 0 0 16.7 4.5H8" />
        </svg>
      );
    case "history":
      return (
        <svg {...common}>
          <path d="M3.75 12a8.25 8.25 0 1 0 2.6-6" />
          <path d="M3.5 4.5V8.5H7.5M12 7.5V12l3 1.75" />
        </svg>
      );
    case "user":
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="3.75" />
          <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
        </svg>
      );
    case "bot":
      return (
        <svg {...common}>
          <rect x="4.5" y="8" width="15" height="11.5" rx="2.5" />
          <path d="M12 8V4.5M9.25 13v1.5M14.75 13v1.5M2.5 12.5v3M21.5 12.5v3" />
          <circle cx="12" cy="3.75" r="0.4" fill="currentColor" stroke="none" />
        </svg>
      );
    case "file-up":
      return (
        <svg {...common}>
          <path d="M13.5 3.5H7a1.5 1.5 0 0 0-1.5 1.5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8.5Z" />
          <path d="M13.5 3.5v5h5M12 17v-5.5M9.75 13.5 12 11.25l2.25 2.25" />
        </svg>
      );
    case "scale":
      return (
        <svg {...common}>
          <path d="M12 4v16M7.5 20h9M5 7h14" />
          <path d="m5 7-2.5 6a2.75 2.75 0 0 0 5 0ZM19 7l-2.5 6a2.75 2.75 0 0 0 5 0Z" />
        </svg>
      );
    case "webhook":
      return (
        <svg {...common}>
          <circle cx="6.5" cy="17" r="2.5" />
          <circle cx="17.5" cy="17" r="2.5" />
          <circle cx="12" cy="6.5" r="2.5" />
          <path d="M12 9v2.5L7.5 14.75M9 17h6M13.2 8.4l4.3 6.1" />
        </svg>
      );
    case "zap":
      return (
        <svg {...common}>
          <path d="M13.25 3 5 13.5h6l-.75 7.5L19 10.5h-6Z" />
        </svg>
      );
    case "layers":
      return (
        <svg {...common}>
          <path d="m12 3.75 8.75 4.5L12 12.75 3.25 8.25Z" />
          <path d="m3.25 12.25 8.75 4.5 8.75-4.5M3.25 16.25l8.75 4.5 8.75-4.5" />
        </svg>
      );
    case "target":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.25" />
          <circle cx="12" cy="12" r="4.5" />
          <circle cx="12" cy="12" r="0.6" fill="currentColor" stroke="none" />
        </svg>
      );
    case "home":
      return (
        <svg {...common}>
          <path d="M4 11.5 12 4l8 7.5" />
          <path d="M6 10v9.5a1 1 0 0 0 1 1h3.5v-6h3v6H17a1 1 0 0 0 1-1V10" />
        </svg>
      );
    case "compass":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.25" />
          <path d="m15.6 8.4-1.9 5.3-5.3 1.9 1.9-5.3 5.3-1.9Z" />
        </svg>
      );
    case "pause":
      return (
        <svg {...common}>
          <path d="M9 6.5v11M15 6.5v11" />
        </svg>
      );
    case "smartphone":
      return (
        <svg {...common}>
          <rect x="7" y="2.75" width="10" height="18.5" rx="2.25" />
          <path d="M10.5 18.25h3" />
        </svg>
      );
    case "credit-card":
      return (
        <svg {...common}>
          <rect x="3" y="5.5" width="18" height="13" rx="2.25" />
          <path d="M3 10h18M6.5 14.5h3.5" />
        </svg>
      );
    case "bell":
      return (
        <svg {...common}>
          <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15L6 16.5Z" />
          <path d="M10 20.25a2.2 2.2 0 0 0 4 0" />
        </svg>
      );
    case "folder":
      return (
        <svg {...common}>
          <path d="M3 7.25a1.75 1.75 0 0 1 1.75-1.75h4.1l2 2.25h8.4A1.75 1.75 0 0 1 21 9.5v8.25a1.75 1.75 0 0 1-1.75 1.75H4.75A1.75 1.75 0 0 1 3 17.75V7.25Z" />
        </svg>
      );
    case "inbox":
      return (
        <svg {...common}>
          <path d="M3.5 13.5 6 5.5h12l2.5 8" />
          <path d="M3.5 13.5V18a1 1 0 0 0 1 1h15a1 1 0 0 0 1-1v-4.5h-5.25a3.25 3.25 0 0 1-6.5 0H3.5Z" />
        </svg>
      );
    case "gauge-dial":
      return (
        <svg {...common}>
          <path d="M4.25 17.5a8.25 8.25 0 1 1 15.5 0" />
          <path d="m12 14 3.5-5" />
          <circle cx="12" cy="14.25" r="1.25" />
        </svg>
      );
    case "pencil":
      return (
        <svg {...common}>
          <path d="m4 20 1-4.25L16.25 4.5a1.9 1.9 0 0 1 2.7 0l.55.55a1.9 1.9 0 0 1 0 2.7L8.25 19 4 20Z" />
          <path d="m14.5 6.25 3.25 3.25" />
        </svg>
      );
    case "undo":
      return (
        <svg {...common}>
          <path d="M9 14 4 9l5-5" />
          <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
        </svg>
      );
    case "redo":
      return (
        <svg {...common}>
          <path d="m15 14 5-5-5-5" />
          <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
        </svg>
      );
    case "maximize":
      return (
        <svg {...common}>
          <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
        </svg>
      );
    case "minimize":
      return (
        <svg {...common}>
          <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
        </svg>
      );
    case "fleet":
      return (
        <svg {...common}>
          <circle cx="12" cy="4.75" r="2.25" fill="currentColor" stroke="none" />
          <circle cx="4.75" cy="18.5" r="2.25" />
          <circle cx="19.25" cy="18.5" r="2.25" />
          <path d="M10.74 7.14 6.01 16.11M13.26 7.14l4.73 8.97" />
        </svg>
      );
    default:
      return null;
  }
}

export function IconTile({
  icon,
  hue,
  className = "",
}: {
  icon: IconName;
  hue: Hue;
  className?: string;
}) {
  const c = HUE_CLASSES[hue];
  return (
    // HUE_TONE + GLOW_HOVER, not HUE_GLOW: the tile is an identity surface,
    // not a status readout, so it must not carry a resting halo — it lights
    // up from behind only while the pointer is on it, in its own hue. This
    // div is decorative and never focusable (callers put the tile inside the
    // focusable card/link), so the unlayered glow can't eat a focus ring.
    <div
      className={`relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border ${c.tile} ${HUE_TONE[hue]} ${GLOW_HOVER} ${className}`}
    >
      <div
        aria-hidden
        className={`pointer-events-none absolute -inset-2 rounded-full ${c.glow} blur-lg`}
      />
      <Icon name={icon} className={`relative h-5 w-5 ${c.icon}`} />
    </div>
  );
}
