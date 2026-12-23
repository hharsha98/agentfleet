"use client";

// The message box: auto-growing text area, the agent pill (phones), dictation,
// and Send / Stop. Enter sends, Shift+Enter makes a new line. When Send is off
// it says why in plain words.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Button, Kbd, TextArea } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { MicButton } from "@/components/mic-button";

import { composerState, shouldSubmitOnEnter, textLink } from "./logic";
import type { AgentInfo } from "./types";

export const COMPOSER_ID = "chat-composer";

export function Composer({
  agent,
  value,
  onChange,
  onSubmit,
  onStop,
  streaming,
  onExample,
}: {
  agent: AgentInfo | null;
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  streaming: boolean;
  /** "Start from an example": back to the starter cards. */
  onExample: () => void;
}) {
  const state = composerState({ hasAgent: !!agent, streaming, text: value });
  const text = value.trim();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (state.canSend) onSubmit();
      }}
      className="shrink-0 border-t border-white/[0.06] bg-gradient-to-t from-[#0b0c12]/75 to-[#0b0c12]/20 px-4 pb-3 pt-3 backdrop-blur-md"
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
          <PlusMenu
            docsHref={text ? textLink("/documents", "ask", text, 2000) : "/documents"}
            missionHref={text ? textLink("/missions", "goal", text, 2000) : "/missions"}
            onExample={onExample}
            disabled={streaming}
          />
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

// The "+" next to the message box: three ways to start differently. Escape or a
// click outside closes it, and focus goes back to the button.
function PlusMenu({
  docsHref,
  missionHref,
  onExample,
  disabled,
}: {
  docsHref: string;
  missionHref: string;
  onExample: () => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);
  const item =
    "kit-focus flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-sm text-foreground hover:bg-white/[0.07]";
  return (
    <div ref={wrap} className="relative">
      <button
        ref={button}
        type="button"
        disabled={disabled}
        aria-label="More ways to start"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="kit-t kit-focus kit-press inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-hairline bg-surface-1 text-foreground hover:border-white/20 disabled:cursor-not-allowed disabled:opacity-45"
      >
        <Icon name="plus" className="h-[18px] w-[18px]" />
      </button>
      {open ? (
        <div role="menu" className="room-panel absolute bottom-[calc(100%+8px)] left-0 z-30 w-64 p-1.5 shadow-[0_24px_60px_-20px_rgb(0_0_0/0.8)]">
          <Link role="menuitem" href={docsHref} className={item}>
            <Icon name="file-text" className="h-4 w-4 text-muted" />
            Use my documents
          </Link>
          <Link role="menuitem" href={missionHref} className={item}>
            <Icon name="rocket" className="h-4 w-4 text-muted" />
            Make it a mission
          </Link>
          <button
            type="button"
            role="menuitem"
            className={item}
            onClick={() => {
              setOpen(false);
              onExample();
            }}
          >
            <Icon name="sparkle" className="h-4 w-4 text-muted" />
            Start from an example
          </button>
        </div>
      ) : null}
    </div>
  );
}
