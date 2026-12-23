"use client";

// The original phone-quality voice flow (Vapi). Moved here unchanged in
// behaviour: GET /api/v1/voice/config, then the @vapi-ai/web SDK is loaded on
// demand and started with the assistant the server sends.
import { useEffect, useRef, useState } from "react";

import { StatCard } from "@/components/dash/stat-card";
import { EmptyState } from "@/components/empty-state";
import { Button, Skeleton } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";
import { apiFetch } from "@/lib/api";

type VoiceConfig =
  | { enabled: false }
  | { enabled: true; public_key: string; assistant: Record<string, unknown> };

type CallState = "idle" | "connecting" | "in-call" | "ended";

// Shared by the stat row and the call panel's status line so the two never
// drift out of sync: same human labels, one source.
const STATUS_LABEL: Record<CallState, string> = {
  idle: "Ready",
  connecting: "Connecting...",
  "in-call": "In call",
  ended: "Call ended",
};

// Minimal shape of the @vapi-ai/web SDK instance we rely on. The package ships
// its own types, but the import is dynamic (see startCall) so there is no
// static type at module scope to reuse here.
type VapiInstance = {
  start: (assistant: Record<string, unknown>) => void;
  stop: () => void;
  on: (event: string, handler: (...args: unknown[]) => void) => void;
  off: (event: string, handler: (...args: unknown[]) => void) => void;
};

const OFFLINE_NOTE =
  "The server is not answering. It may be waking up from sleep (about 10 to 20 seconds on the hosted demo). Try again in a moment.";

function parseConfig(body: unknown): VoiceConfig {
  const b = (body ?? {}) as Record<string, unknown>;
  if (b.enabled === true && typeof b.public_key === "string" && b.assistant && typeof b.assistant === "object") {
    return { enabled: true, public_key: b.public_key, assistant: b.assistant as Record<string, unknown> };
  }
  return { enabled: false };
}

export function VapiPanel() {
  const [config, setConfig] = useState<VoiceConfig | null>(null);
  const [offline, setOffline] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [callState, setCallState] = useState<CallState>("idle");
  const [error, setError] = useState<string | null>(null);
  const vapiRef = useRef<VapiInstance | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    let cancelled = false;
    apiFetch("/api/v1/voice/config")
      .then((res) => res.json())
      .then((body) => {
        if (!cancelled) setConfig(parseConfig(body));
      })
      .catch(() => {
        if (!cancelled) setOffline(true);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  // Tear down any live call and SDK listeners on unmount, so leaving the page
  // (or switching to Browser voice) mid-call does not leave a dangling mic
  // stream or stale event handlers.
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      vapiRef.current?.stop();
    };
  }, []);

  function retry() {
    setOffline(false);
    setConfig(null);
    setReloadKey((k) => k + 1);
  }

  async function startCall() {
    if (!config?.enabled) return;
    setError(null);
    setCallState("connecting");
    try {
      const { default: Vapi } = await import("@vapi-ai/web");
      if (!aliveRef.current) return; // the visitor left while the call was being set up
      const vapi = new Vapi(config.public_key) as unknown as VapiInstance;
      vapiRef.current = vapi;

      vapi.on("call-start", () => setCallState("in-call"));
      vapi.on("call-end", () => {
        setCallState("ended");
        vapiRef.current = null;
      });
      vapi.on("error", (e: unknown) => {
        const message = e instanceof Error ? e.message : String(e);
        setError(message);
        setCallState("idle");
        vapiRef.current = null;
      });

      vapi.start(config.assistant);
    } catch (err) {
      setError(String(err));
      setCallState("idle");
    }
  }

  function endCall() {
    vapiRef.current?.stop();
  }

  return (
    <div className="mt-6">
      {/* Both values come straight from state this panel already holds (config
          from GET /voice/config, callState from the Vapi SDK events). */}
      <div className="grid grid-cols-2 gap-3">
        <StatCard
          label="Voice provider"
          value={config?.enabled ? "Configured" : "Not configured"}
          sub={config?.enabled ? "Vapi" : "Add VAPI_PUBLIC_KEY to enable"}
          icon={<Icon name="plug" />}
          hue={config?.enabled ? "green" : "amber"}
          pulse={!!config?.enabled}
        />
        <StatCard
          label="Call status"
          value={STATUS_LABEL[callState]}
          icon={<Icon name="activity" />}
          hue={callState === "in-call" ? "green" : "blue"}
          delay={40}
        />
      </div>

      {offline ? (
        <div role="alert" className="mt-6 rounded-xl border border-hairline bg-surface-1 p-4 text-sm">
          <p className="font-medium text-foreground">We could not check the voice setup</p>
          <p className="mt-1 text-muted">{OFFLINE_NOTE}</p>
          <Button className="mt-3" size="sm" variant="secondary" icon="refresh" onClick={retry}>
            Retry
          </Button>
        </div>
      ) : null}

      {config === null && !offline ? (
        <div aria-busy="true" className="mt-6 space-y-3">
          <Skeleton height={20} width="40%" />
          <Skeleton height={120} />
        </div>
      ) : null}

      {config && !config.enabled ? (
        <div className="mt-6">
          <EmptyState
            glyph={<Icon name="mic-off" className="h-7 w-7" />}
            title="Voice is not configured"
            description="Vapi needs a key. Add VAPI_PUBLIC_KEY to .env and restart the API to enable a live voice call. Browser voice works without any key."
          />
        </div>
      ) : null}

      {config && config.enabled ? (
        <CallPanel callState={callState} error={error} onStart={startCall} onEnd={endCall} />
      ) : null}
    </div>
  );
}

function CallPanel({
  callState,
  error,
  onStart,
  onEnd,
}: {
  callState: CallState;
  error: string | null;
  onStart: () => void;
  onEnd: () => void;
}) {
  const calling = callState === "connecting" || callState === "in-call";
  return (
    <div className="mt-10 flex flex-col items-center gap-6">
      <div className="flex flex-col items-center gap-2">
        <span
          aria-hidden
          className={cx(
            "h-2 w-2 rounded-full",
            callState === "in-call" ? "bg-accent" : callState === "connecting" ? "bg-accent/60" : "bg-hairline",
          )}
        />
        <p role="status" aria-live="polite" className="text-sm text-muted">
          {STATUS_LABEL[callState]}
        </p>
      </div>

      <button
        type="button"
        onClick={calling ? onEnd : onStart}
        disabled={callState === "connecting"}
        aria-label={calling ? "End call" : "Start call"}
        className={cx(
          "kit-t kit-focus kit-press flex h-32 w-32 items-center justify-center rounded-full border disabled:cursor-not-allowed disabled:opacity-50",
          calling
            ? "border-hairline bg-surface-3 text-foreground hover:border-white/25"
            : "border-transparent bg-accent text-white shadow-[var(--e2)] hover:bg-[color-mix(in_srgb,var(--accent)_86%,white)]",
        )}
      >
        <Icon name={calling ? "square" : "mic"} className="h-10 w-10" />
      </button>

      <p className="text-center text-sm text-muted">
        {callState === "idle" && "Tap to start a call with the AgentFleet assistant."}
        {callState === "connecting" && "Asking for the microphone and connecting..."}
        {callState === "in-call" && "Speak naturally. Tap the button to hang up."}
        {callState === "ended" && "Call ended. Tap to start a new one."}
      </p>

      {error ? (
        <p role="alert" className="flex max-w-xs items-start gap-2 text-center text-sm text-danger-soft">
          <Icon name="alert-triangle" className="mt-px h-4 w-4 shrink-0" />
          {error}
        </p>
      ) : null}
    </div>
  );
}
