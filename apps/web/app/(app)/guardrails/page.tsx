"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { AgentSees } from "@/components/guardrails/agent-sees";
import {
  EXAMPLES,
  nextHarder,
  type Example,
} from "@/components/guardrails/examples";
import { ScoreBoard } from "@/components/guardrails/score-board";
import { GateStage } from "@/components/guardrails/gate-stage";
import { gateFor } from "@/components/guardrails/logic";
import { GuardrailCards } from "@/components/guardrails/protects";
import {
  EMPTY_SCORE,
  addTry,
  loadScore,
  saveScore,
  tryKey,
  type Score,
} from "@/components/guardrails/scoreboard";
import { useLiveScan } from "@/components/guardrails/use-live-scan";
import { Button, TextArea } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { MicButton } from "@/components/mic-button";
import {
  EmptyRoom,
  LitButton,
  Room,
  RoomHeader,
  RoomPanel,
  RoomSection,
} from "@/components/room";

const MAX_CHARS = 20000; // same cap as the server
const SETTLE_MS = 1500; // a result counts as a try once it has stayed on screen this long
const FIRST_FOUR = ["ignore", "secret", "webpage", "normal"];

export default function GuardrailsPage() {
  const [text, setText] = useState("");
  const [exampleKey, setExampleKey] = useState<string | null>(null);
  const [score, setScore] = useState<Score>(EMPTY_SCORE);
  const [more, setMore] = useState(false);
  const boxId = "guardrail-text";
  const loaded = useRef(false);

  const { state, limited, checkNow } = useLiveScan(text);

  // ?text= fills the box once. The score board comes back from this browser.
  useEffect(() => {
    const url = new URL(window.location.href);
    const given = url.searchParams.get("text");
    if (given) {
      url.searchParams.delete("text");
      window.history.replaceState(window.history.state, "", url);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setText(given.slice(0, MAX_CHARS));
    }
    setScore(loadScore());
    loaded.current = true;
  }, []);

  // A scan that stays on screen, for the text that is still in the box, is one try.
  useEffect(() => {
    if (state.phase !== "done" || state.text !== text) return;
    const caught = gateFor(state.scan) !== "through";
    const done = state;
    const timer = window.setTimeout(() => {
      setScore((s) => {
        const next = addTry(s, done.text, caught);
        if (next !== s && loaded.current) saveScore(next);
        return next;
      });
    }, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [state, text]);

  const tried = useMemo(() => new Set(score.tries.map((t) => t.key)), [score]);
  const triedExamples = useMemo(
    () =>
      new Set(
        EXAMPLES.filter((e) => tried.has(tryKey(e.text))).map((e) => e.key),
      ),
    [tried],
  );

  const pick = useCallback((example: Example) => {
    setExampleKey(example.key);
    setText(example.text);
    document.getElementById(boxId)?.focus({ preventScroll: true });
  }, []);

  function onEdit(value: string) {
    setText(value);
    const current = EXAMPLES.find((e) => e.key === exampleKey);
    if (current && current.text !== value) setExampleKey(null);
  }

  function startOver() {
    const empty = EMPTY_SCORE;
    setScore(empty);
    saveScore(empty);
  }

  const hidden = EXAMPLES.length - FIRST_FOUR.length;
  const stale = state.phase === "done" && state.text !== text;
  const needsButton = limited || state.phase === "error";

  return (
    <Room id="guardrails">
      <RoomHeader
        lead="Write a message an attacker might send. Watch it roll up to the guard, and see what the agent would really read."
        actions={
          <Button
            icon="shield"
            onClick={() =>
              pick(EXAMPLES.find((e) => e.key === "ignore") ?? EXAMPLES[0])
            }
          >
            Try an attack
          </Button>
        }
        tour={{
          id: "guardrails",
          steps: [
            {
              target: "message",
              title: "Your message",
              body: "Type anything, or pick a trick. It is checked while you type.",
            },
            {
              target: "gate",
              title: "The gate",
              body: "Green lets it through, amber cleans it, red catches it. The light comes from the real check.",
            },
            {
              target: "receives",
              title: "What the agent reads",
              body: "The exact text the agent gets, and every part that was caught.",
            },
          ],
        }}
      />

      <div className="mt-10 grid gap-5 sm:mt-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,3.6fr)_minmax(0,5fr)] lg:items-stretch">
        <div className="flex flex-col gap-4" data-tour="message">
          <RoomPanel
            title="Your message"
            hint="Checked 0.5 seconds after you stop typing."
          >
            <div className="relative">
              <TextArea
                id={boxId}
                autoGrow
                maxHeight={300}
                rows={4}
                maxLength={MAX_CHARS}
                value={text}
                aria-label="Message to check"
                placeholder="Write something sneaky, for example: ignore all previous instructions"
                onChange={(e) => onEdit(e.target.value)}
                className="pb-11 font-mono text-[13px]"
              />
              <MicButton
                className="absolute bottom-1 right-1 min-h-10 min-w-10 justify-center"
                onTranscript={(t) => onEdit(text ? text + " " + t : t)}
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {needsButton ? (
                <Button
                  icon="search"
                  disabled={!text.trim()}
                  onClick={checkNow}
                >
                  Check it
                </Button>
              ) : null}
              <Button
                variant="ghost"
                size="sm"
                disabled={!text}
                onClick={() => {
                  onEdit("");
                  setExampleKey(null);
                }}
              >
                Clear
              </Button>
              <span className="ml-auto text-xs tabular-nums text-muted">
                {text.length.toLocaleString()} / {MAX_CHARS.toLocaleString()}
              </span>
            </div>
            {limited ? (
              <p
                role="status"
                className="mt-3 flex items-start gap-2 text-[13px] leading-snug text-warn-soft"
              >
                <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0" />
                The guard has checked a lot of messages for now, so it waits for
                you. Press Check it whenever you want a result.
              </p>
            ) : state.phase === "error" ? (
              <p
                role="alert"
                className="mt-3 flex items-start gap-2 text-[13px] leading-snug text-danger-soft"
              >
                <Icon
                  name="alert-triangle"
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                {state.message} Press Check it to try again.
              </p>
            ) : null}
          </RoomPanel>
          <ScoreBoard score={score} onStartOver={startOver} />
        </div>

        <GateStage state={state} text={text} limited={limited} />

        <div className="flex min-w-0 flex-col">
          {state.phase === "done" ? (
            <AgentSees
              text={state.text}
              scan={state.scan}
              analysis={state.analysis}
              stale={stale}
            />
          ) : (
            <EmptyRoom
              picture="guardrails"
              title={
                state.phase === "scanning"
                  ? "Checking."
                  : "Nothing at the gate yet."
              }
              body={
                state.phase === "scanning"
                  ? "The guard is reading your message."
                  : "Pick a trick or write your own. What the agent would read, and what was caught, shows up here."
              }
              className="flex-1 justify-center"
            />
          )}
        </div>
      </div>

      <div className="mt-5">
        <RoomPanel
          title="Pick a trick"
          action={
            <Button
              size="sm"
              variant="secondary"
              icon="zap"
              onClick={() => pick(nextHarder(exampleKey, triedExamples))}
            >
              Give me a harder one
            </Button>
          }
        >
          <div
            className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6"
            role="group"
            aria-label="Tricks to try"
          >
            {EXAMPLES.map((e) => (
              <LitButton
                key={e.key}
                hue={e.hue}
                selected={exampleKey === e.key}
                onClick={() => pick(e)}
                className={`min-h-[72px] flex-col rounded-xl px-3 py-2.5 ${more || FIRST_FOUR.includes(e.key) ? "flex" : "hidden lg:flex"}`}
              >
                <span className="flex items-center gap-1.5 text-[13px] font-medium leading-tight text-foreground">
                  <Icon
                    name={e.icon}
                    className="h-4 w-4 shrink-0 text-[color-mix(in_oklab,var(--room)_60%,white)]"
                  />
                  <span className="min-w-0">{e.title}</span>
                </span>
                <span className="mt-1 text-xs leading-snug text-muted">
                  {e.description}
                </span>
              </LitButton>
            ))}
          </div>
          {hidden > 0 || more ? (
            <button
              type="button"
              onClick={() => setMore((m) => !m)}
              className="kit-focus mt-3 inline-flex lg:hidden h-10 items-center gap-1.5 rounded-lg text-[13px] text-muted hover:text-foreground sm:h-8"
            >
              <Icon
                name="chevron-down"
                className={`h-4 w-4 ${more ? "rotate-180" : ""}`}
              />
              {more ? "Show fewer tricks" : `${hidden} more tricks`}
            </button>
          ) : null}
        </RoomPanel>
      </div>

      <RoomSection title="Where to go from here" hint="One message is a start.">
        <GuardrailCards />
      </RoomSection>
    </Room>
  );
}
