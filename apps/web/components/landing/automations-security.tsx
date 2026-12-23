import { LitLink } from "@/components/room/lit";

import { Icon, IconTile } from "./icons";
import { Reveal } from "./reveal";

// Facts behind this section's words (nothing here is invented):
// - "Checks for due jobs every minute": the worker's cron job polls schedules
//   at second 0 of every minute (apps/api/app/worker.py, services/scheduler.py).
// - "Every Monday at 9, or whenever another app sends a message": schedules
//   (routes/schedules.py) and webhooks (routes/webhooks.py, routes/hooks.py).
// - Sign-in: Google (Auth.js) and the shared demo login, see app/signin/page.tsx.
// - "Per-visitor limits": slowapi per user, else per IP (apps/api/app/ratelimit.py),
//   plus daily budgets (routes/budgets.py).
// - "Everybody sees only their own work": every request is scoped to its own user.

function CronVignette() {
  return (
    <div className="flex items-center gap-3 border-t border-hairline pt-4 text-xs text-muted">
      <span className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-hue-amber/30">
        <span className="animate-pulse-node absolute inset-0 rounded-full bg-hue-amber/15" />
        <span className="relative h-2 w-[1.5px] -translate-y-1 bg-hue-amber" />
      </span>
      <span>Checks for due jobs every minute</span>
    </div>
  );
}

function DoorVignette() {
  return (
    <div className="flex items-start gap-2 border-t border-hairline pt-4 text-xs text-muted">
      <Icon name="check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-hue-green" />
      <span>Google sign-in, per-visitor limits, private data stays with its owner</span>
    </div>
  );
}

export function AutomationsSecurity() {
  return (
    <section className="mx-auto max-w-6xl px-6 py-24">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Reveal className="h-full">
          <LitLink
            href="/automations"
            hue="amber"
            aria-label="Open Automations"
            className="flex h-full cursor-pointer flex-col gap-4 p-6"
          >
            <div className="flex items-center gap-3">
              <IconTile icon="clock" hue="amber" />
              <span className="text-[13px] font-medium text-hue-amber">Automations</span>
            </div>
            <h3 className="text-lg font-medium tracking-tight text-foreground">
              Works while you sleep
            </h3>
            <p className="text-sm text-muted">
              Every Monday at 9, or whenever another app sends a message. The
              result waits for you in the morning.
            </p>
            <div className="mt-auto">
              <CronVignette />
            </div>
          </LitLink>
        </Reveal>

        <Reveal delay={40} className="h-full">
          <LitLink
            href="/signin"
            hue="green"
            aria-label="See the sign-in page"
            className="flex h-full cursor-pointer flex-col gap-4 p-6"
          >
            <div className="flex items-center gap-3">
              <IconTile icon="shield" hue="green" />
              <span className="text-[13px] font-medium text-hue-green">Security</span>
            </div>
            <h3 className="text-lg font-medium tracking-tight text-foreground">
              One door, and it is locked
            </h3>
            <p className="text-sm text-muted">
              Sign in with Google or try the shared demo. Everybody sees only
              their own work, and nobody can use it all up.
            </p>
            <div className="mt-auto">
              <DoorVignette />
            </div>
          </LitLink>
        </Reveal>
      </div>
    </section>
  );
}
