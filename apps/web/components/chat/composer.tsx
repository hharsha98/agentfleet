"use client";

// The message box: auto-growing text area, the agent pill (phones), dictation,
// and Send / Stop. Enter sends, Shift+Enter makes a new line. When Send is off
// it says why in plain words.

import { AgentGlyph } from "@/components/agent-visual";
import { Button, Kbd, TextArea } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { MicButton } from "@/components/mic-button";

import { composerState, shouldSubmitOnEnter } from "./logic";
import type { AgentInfo } from "./types";

export const COMPOSER_ID = "chat-composer";

export function Composer({
  agent,
  value,
  onChange,
  onSubmit,
  onStop,
  streaming,
  onOpenAgents,
}: {
  agent: AgentInfo | null;
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  streaming: boolean;
  /** Opens the agent sheet (phones). */
  onOpenAgents: () => void;
}) {
  const state = composerState({ hasAgent: !!agent, streaming, text: value });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (state.canSend) onSubmit();
      }}
      className="shrink-0 border-t border-hairline bg-background px-4 pb-3 pt-3"
    >
      <div className="mx-auto w-full max-w-3xl space-y-2">
        <TextArea
          id={COMPOSER_ID}
          autoGrow
          rows={1}
          maxHeight={180}
          maxLength={4000}
          value={value}
          disabled={!agent}
          aria-label={agent ? `Message ${agent.name}` : "Message"}
          aria-describedby="composer-hint"
          placeholder={agent ? `Message ${agent.name}…` : "Pick an agent first"}
          className="!min-h-12"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (shouldSubmitOnEnter({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing })) {
              e.preventDefault();
              if (state.canSend) onSubmit();
            }
          }}
        />
        <div className="flex items-center gap-2">
          {agent ? (
            <button
              type="button"
              onClick={onOpenAgents}
              aria-label={`Change agent. Now talking to ${agent.name}`}
              className="kit-t kit-focus kit-press inline-flex h-10 min-w-0 max-w-[58%] items-center gap-2 rounded-full border border-hairline bg-surface-1 pl-2 pr-3 text-sm text-foreground hover:border-white/20 lg:hidden"
            >
              <AgentGlyph slug={agent.slug} name={agent.name} size="sm" />
              <span className="min-w-0 truncate">{agent.name}</span>
              <Icon name="chevron-down" className="h-4 w-4 shrink-0 text-muted" />
            </button>
          ) : null}
          {/* On phones the row is too narrow for the hint (it was cut to
              "Typ…"), so it is read to screen readers only there; the empty
              paragraph still pushes the mic and Send to the right. */}
          <p id="composer-hint" className="min-w-0 flex-1 truncate text-xs text-muted">
            <span className="max-sm:sr-only">
              {state.canSend ? (
                <>
                  <Kbd>Enter</Kbd> to send, <Kbd>Shift</Kbd> + <Kbd>Enter</Kbd> for a new line
                </>
              ) : (
                state.reason
              )}
            </span>
          </p>
          <MicButton onTranscript={(t) => onChange(value ? `${value} ${t}` : t)} />
          {streaming ? (
            <Button type="button" variant="secondary" icon="square" onClick={onStop}>
              Stop
            </Button>
          ) : (
            <Button type="submit" icon="send" disabled={!state.canSend} aria-describedby="composer-hint">
              Send
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
