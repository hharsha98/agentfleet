"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";

import { Panel } from "@/components/dash/panel";
import { Button, Chip, CopyButton, Field, Segmented, Select, Skeleton, Slider, TextInput } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";
import { apiFetch } from "@/lib/api";

import { VoiceAgentPicker, parseAgents, pickSuggested, type VoiceAgent } from "./agent-picker";
import {
  createRecognizer,
  errorKindOf,
  getServerVoices,
  getVoicesSnapshot,
  isIosLike,
  nowMs,
  primeSpeech,
  recognitionSupported,
  speakSentences,
  startMicMeter,
  subscribeVoices,
  synthesisSupported,
  type MicMeter,
  type Recognizer,
  type SpeakHandle,
} from "./browser-speech";
import { MicOrb, type OrbHandle } from "./mic-orb";
import {
  INITIAL_VOICE_STATE,
  VOICE_ERROR_TEXT,
  isTap,
  limitForSpeech,
  splitSentences,
  stripForSpeech,
  toolStepText,
  transcriptToText,
  voiceReducer,
  type TranscriptEntry,
  type VoiceErrorKind,
  type VoiceEvent,
  type VoiceState,
} from "./speech-logic";
import { VoiceChatError, askAgent } from "./voice-chat";

// Speak at most about this many characters of one answer. The whole answer
// is always in the conversation log.
const SPEAK_MAX_CHARS = 1200;

const SAMPLE_QUESTIONS = [
  "What can you help me with?",
  "Explain how AI agents work in simple words.",
  "Give me three ideas for a weekend project.",
];

type Entry = TranscriptEntry & { steps?: string[]; model?: string | null };
type Step = { name: string; label: string; done: boolean };
type Draft = { text: string; steps: Step[]; notices: string[] };
type Spoken = { sentences: string[]; index: number; cut: boolean };
type TalkMode = "hold" | "hands-free";

const STATUS_LABEL = {
  ready: "Ready",
  listening: "Listening",
  thinking: "Thinking",
  speaking: "Speaking",
} as const;

const STATUS_DOT = {
  ready: "bg-muted",
  listening: "bg-accent",
  thinking: "bg-hue-amber",
  speaking: "bg-hue-green",
} as const;

const noopSubscribe = () => () => {};

// Words for each state: one short line under the button.
function hintFor(phase: keyof typeof STATUS_LABEL, mode: TalkMode, micOk: boolean): string {
  if (!micOk) return "Type a question below. I will still read the answer out loud.";
  if (phase === "ready") {
    return mode === "hold"
      ? "Hold the button and talk, then let go. Or tap once to start and again to stop. You can hold Space too."
      : "Tap once. I will listen, answer out loud, then listen again until you tap Stop.";
  }
  if (phase === "listening") {
    return mode === "hold" ? "Let go when you are done." : "Pause when you are done and I will answer.";
  }
  if (phase === "thinking") return "The agent is working on your question.";
  return "Tap the button to stop me.";
}

export function BrowserVoice() {
  const micOk = useSyncExternalStore(noopSubscribe, recognitionSupported, () => true);
  const speechOk = useSyncExternalStore(noopSubscribe, synthesisSupported, () => true);
  const voices = useSyncExternalStore(subscribeVoices, getVoicesSnapshot, getServerVoices);

  // agents
  const [agents, setAgents] = useState<VoiceAgent[] | null>(null);
  const [agentsFailed, setAgentsFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [pickedId, setPickedId] = useState<string | null>(null);

  // settings
  const [mode, setMode] = useState<TalkMode>("hold");
  const [voiceURI, setVoiceURI] = useState("");
  const [rate, setRate] = useState(1);
  const [typed, setTyped] = useState("");

  // the turn
  const [vs, setVs] = useState<VoiceState>(INITIAL_VOICE_STATE);
  const [log, setLog] = useState<Entry[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [spoken, setSpoken] = useState<Spoken | null>(null);
  const [meterOn, setMeterOn] = useState(false);
  const [meterMissing, setMeterMissing] = useState(false);
  const [retryText, setRetryText] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);

  const agent: VoiceAgent | null =
    agents?.find((a) => a.id === pickedId) ?? (agents ? (pickSuggested(agents)[0] ?? null) : null);

  // Refs hold what async callbacks need to read at the moment they run.
  const stateRef = useRef<VoiceState>(INITIAL_VOICE_STATE);
  const settingsRef = useRef({ mode, voiceURI, rate, agent, speechOk, micOk });
  const turnRef = useRef(0);
  const convRef = useRef<string | null>(null);
  const recRef = useRef<Recognizer | null>(null);
  const meterRef = useRef<MicMeter | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const speakRef = useRef<SpeakHandle | null>(null);
  const loopRef = useRef(false);
  const pressedAtRef = useRef(0);
  const pressHeldRef = useRef(false);
  const ignoreReleaseRef = useRef(false);
  const idRef = useRef(0);
  const orbRef = useRef<OrbHandle>(null);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    settingsRef.current = { mode, voiceURI, rate, agent, speechOk, micOk };
  });

  // ---------------------------------------------------------------- agents

  useEffect(() => {
    let cancelled = false;
    apiFetch("/api/v1/agents")
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const list = parseAgents(await res.json());
        if (!cancelled) setAgents(list);
      })
      .catch(() => {
        if (!cancelled) setAgentsFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  function reloadAgents() {
    setAgentsFailed(false);
    setAgents(null);
    setReloadKey((k) => k + 1);
  }

  // Keep the newest line of the conversation in view.
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log.length]);

  // ---------------------------------------------------------------- the turn

  function dispatch(event: VoiceEvent) {
    const next = voiceReducer(stateRef.current, event);
    if (next === stateRef.current) return;
    stateRef.current = next;
    setVs(next);
  }

  function stopMeter() {
    meterRef.current?.stop();
    meterRef.current = null;
    setMeterOn(false);
  }

  function addEntry(role: "you" | "agent", text: string, extra?: Partial<Entry>) {
    idRef.current += 1;
    const entry: Entry = { id: idRef.current, role, text, ...extra };
    setLog((all) => [...all, entry]);
  }

  /** Stop everything that is running and go back to Ready. */
  function cancelAll() {
    turnRef.current += 1;
    loopRef.current = false;
    recRef.current?.abort();
    recRef.current = null;
    stopMeter();
    abortRef.current?.abort();
    abortRef.current = null;
    speakRef.current?.cancel();
    speakRef.current = null;
    setDraft(null);
    setSpoken(null);
    dispatch({ type: "cancel" });
  }

  function afterTurn() {
    if (loopRef.current && settingsRef.current.mode === "hands-free" && settingsRef.current.micOk) {
      startListening();
    }
  }

  function startListening() {
    if (stateRef.current.phase !== "ready") return;
    if (!settingsRef.current.micOk) return;
    const turn = ++turnRef.current;
    setRetryText(null);
    setErrorDetail(null);
    const rec = createRecognizer({
      continuous: settingsRef.current.mode === "hold",
      onInterim: (text) => {
        if (turn === turnRef.current) dispatch({ type: "interim", text });
      },
      onEnd: (text, error) => onRecognitionEnd(turn, text, error),
    });
    if (!rec) {
      dispatch({ type: "fail", error: "failed" });
      return;
    }
    recRef.current = rec;
    dispatch({ type: "listen" });
    rec.start();

    // The real microphone level, for the ring. Not on iPhone or iPad: a second
    // microphone stream stops Safari's speech recognition there.
    if (isIosLike()) {
      setMeterMissing(true);
      return;
    }
    setMeterMissing(false);
    startMicMeter((level) => orbRef.current?.setLevel(level))
      .then((meter) => {
        if (turn !== turnRef.current || stateRef.current.phase !== "listening") {
          meter.stop();
          return;
        }
        meterRef.current = meter;
        setMeterOn(true);
      })
      .catch((err) => {
        if (turn !== turnRef.current) return;
        const kind = errorKindOf(err);
        if (kind === "denied" || kind === "no-mic") {
          loopRef.current = false;
          recRef.current?.abort();
          recRef.current = null;
          dispatch({ type: "fail", error: kind });
        } else {
          setMeterMissing(true);
        }
      });
  }

  function stopListening() {
    recRef.current?.stop();
  }

  function onRecognitionEnd(turn: number, text: string, error: VoiceErrorKind | null) {
    if (turn !== turnRef.current) return;
    stopMeter();
    recRef.current = null;
    if (stateRef.current.phase !== "listening") return;
    const heard = text.trim();
    if (heard) {
      void submit(heard, "voice");
      return;
    }
    loopRef.current = false;
    if (error) dispatch({ type: "fail", error });
    else dispatch({ type: "heard-nothing" });
  }

  async function submit(text: string, source: "voice" | "typed", isRetry = false) {
    const current = settingsRef.current.agent;
    if (!current) return;
    setRetryText(null);
    setErrorDetail(null);
    dispatch(source === "typed" ? { type: "typed", text } : { type: "heard", text });
    if (stateRef.current.phase !== "thinking") return;

    const turn = ++turnRef.current;
    if (!isRetry) addEntry("you", text);
    setDraft({ text: "", steps: [], notices: [] });
    const controller = new AbortController();
    abortRef.current = controller;
    const stepLabels: string[] = [];
    const live = () => turn === turnRef.current;

    try {
      const result = await askAgent({
        agentId: current.id,
        conversationId: convRef.current,
        text,
        spoken: settingsRef.current.speechOk,
        signal: controller.signal,
        handlers: {
          onToken: (soFar) => {
            if (live()) setDraft((d) => (d ? { ...d, text: soFar } : d));
          },
          onToolStart: (name, args) => {
            if (!live()) return;
            const label = toolStepText(name, args);
            stepLabels.push(label);
            setDraft((d) => (d ? { ...d, steps: [...d.steps, { name, label, done: false }] } : d));
          },
          onToolDone: (name) => {
            if (!live()) return;
            setDraft((d) => {
              if (!d) return d;
              const steps = [...d.steps];
              const i = steps.findIndex((s) => s.name === name && !s.done);
              if (i >= 0) steps[i] = { ...steps[i], done: true };
              return { ...d, steps };
            });
          },
          onNotice: (message) => {
            if (live()) setDraft((d) => (d ? { ...d, notices: [...d.notices, message] } : d));
          },
        },
      });
      if (!live()) return;
      convRef.current = result.conversationId;

      const plain = stripForSpeech(result.reply) || result.reply.trim();
      addEntry("agent", plain, { steps: stepLabels, model: result.modelLabel });
      setDraft(null);

      const all = splitSentences(plain);
      const sentences = settingsRef.current.speechOk ? limitForSpeech(all, SPEAK_MAX_CHARS) : [];
      if (sentences.length === 0) {
        dispatch({ type: "reply", speak: false });
        afterTurn();
        return;
      }
      dispatch({ type: "reply", speak: true });
      setSpoken({ sentences, index: 0, cut: sentences.length < all.length });
      speakRef.current = speakSentences(sentences, {
        voiceURI: settingsRef.current.voiceURI || null,
        rate: settingsRef.current.rate,
        onSentence: (index) => {
          if (live()) setSpoken((s) => (s ? { ...s, index } : s));
        },
        onDone: () => {
          if (!live()) return;
          speakRef.current = null;
          setSpoken(null);
          dispatch({ type: "spoken" });
          afterTurn();
        },
      });
    } catch (err) {
      if (!live()) return;
      if (err instanceof DOMException && err.name === "AbortError") return;
      loopRef.current = false;
      setDraft(null);
      setRetryText(text);
      const kind: VoiceErrorKind = err instanceof VoiceChatError ? err.kind : "failed";
      setErrorDetail(err instanceof VoiceChatError ? err.message : null);
      dispatch({ type: "fail", error: kind });
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  // ---------------------------------------------------------------- pressing the button

  function onPressStart() {
    const phase = stateRef.current.phase;
    if (phase === "thinking" || phase === "speaking") {
      ignoreReleaseRef.current = true;
      cancelAll();
      return;
    }
    if (phase === "listening") {
      // a second press ends a turn that was started with a tap
      ignoreReleaseRef.current = true;
      loopRef.current = false;
      stopListening();
      return;
    }
    if (!settingsRef.current.micOk || !settingsRef.current.agent) return;
    primeSpeech();
    ignoreReleaseRef.current = false;
    pressHeldRef.current = true;
    pressedAtRef.current = nowMs();
    loopRef.current = settingsRef.current.mode === "hands-free";
    startListening();
  }

  function onPressEnd() {
    if (ignoreReleaseRef.current) {
      ignoreReleaseRef.current = false;
      return;
    }
    if (!pressHeldRef.current) return;
    pressHeldRef.current = false;
    // Hold to talk: letting go sends, unless it was only a tap (then it keeps
    // listening until the next press).
    if (
      settingsRef.current.mode === "hold" &&
      stateRef.current.phase === "listening" &&
      !isTap(pressedAtRef.current, nowMs())
    ) {
      stopListening();
    }
  }

  // Space works as the same button when nothing else has focus.
  useEffect(() => {
    function interactive(target: EventTarget | null): boolean {
      if (!(target instanceof HTMLElement)) return false;
      if (target.isContentEditable) return true;
      if (["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A", "SUMMARY"].includes(target.tagName)) return true;
      return !!target.closest("[role='dialog'], [role='radiogroup'], [role='switch']");
    }
    function down(e: KeyboardEvent) {
      if (e.code !== "Space" || interactive(e.target)) return;
      e.preventDefault();
      if (!e.repeat) onPressStart();
    }
    function up(e: KeyboardEvent) {
      if (e.code !== "Space" || interactive(e.target)) return;
      e.preventDefault();
      onPressEnd();
    }
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  });

  // Leaving the page: stop the microphone, the request and the voice.
  useEffect(() => {
    return () => {
      turnRef.current += 1;
      recRef.current?.abort();
      meterRef.current?.stop();
      abortRef.current?.abort();
      speakRef.current?.cancel();
      if (synthesisSupported()) window.speechSynthesis.cancel();
    };
  }, []);

  // ---------------------------------------------------------------- other actions

  function selectAgent(id: string) {
    if (id === agent?.id) return;
    cancelAll();
    convRef.current = null;
    setLog([]);
    setPickedId(id);
  }

  function newConversation() {
    cancelAll();
    convRef.current = null;
    setLog([]);
  }

  function askTyped(text: string) {
    const t = text.trim();
    if (!t || stateRef.current.phase !== "ready" || !agent) return;
    primeSpeech();
    loopRef.current = false;
    setTyped("");
    void submit(t, "typed");
  }

  function onTypedSubmit(e: FormEvent) {
    e.preventDefault();
    askTyped(typed);
  }

  function changeMode(next: string) {
    const value = next === "hands-free" ? "hands-free" : "hold";
    setMode(value);
    if (value === "hold") loopRef.current = false;
  }

  // ---------------------------------------------------------------- render

  const phase = vs.phase;
  const errorText = vs.error ? VOICE_ERROR_TEXT[vs.error] : null;
  const busyTurn = phase !== "ready";
  const sortedVoices = [...voices].sort((a, b) => {
    const ae = a.lang.toLowerCase().startsWith("en") ? 0 : 1;
    const be = b.lang.toLowerCase().startsWith("en") ? 0 : 1;
    return ae - be || a.name.localeCompare(b.name);
  });

  return (
    <div className="mt-6 space-y-6">
      <section aria-labelledby="voice-agent-heading">
        <h2 id="voice-agent-heading" className="mb-3 text-sm font-medium text-foreground">
          Who do you want to talk to?
        </h2>
        {agents === null && !agentsFailed ? (
          <div aria-busy="true" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} height={68} className="rounded-xl" />
            ))}
          </div>
        ) : agentsFailed ? (
          <div role="alert" className="rounded-xl border border-hairline bg-surface-1 p-4 text-sm">
            <p className="font-medium text-foreground">We could not load the agents</p>
            <p className="mt-1 text-muted">
              The server may be waking up (about 10 to 20 seconds on the hosted demo). Try again in a moment.
            </p>
            <Button className="mt-3" size="sm" variant="secondary" icon="refresh" onClick={reloadAgents}>
              Retry
            </Button>
          </div>
        ) : agents && agents.length === 0 ? (
          <p className="rounded-xl border border-hairline bg-surface-1 p-4 text-sm text-muted">
            No agents are available yet. Seed the agents and reload this page.
          </p>
        ) : agents ? (
          <VoiceAgentPicker agents={agents} selectedId={agent?.id ?? null} onSelect={selectAgent} />
        ) : null}
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Panel
          title={agent ? `Talk to ${agent.name}` : "Talk"}
          description="Your browser listens, the agent answers, your browser speaks."
          hue="green"
        >
          <div className="flex flex-col items-center text-center">
            <MicOrb
              ref={orbRef}
              phase={phase}
              meterOn={meterOn}
              unavailable={!micOk}
              disabled={!agent || !micOk}
              onPressStart={onPressStart}
              onPressEnd={onPressEnd}
            />
            <p
              role="status"
              aria-live="polite"
              className="flex items-center gap-2 text-base font-medium text-foreground"
            >
              <span aria-hidden className={cx("h-2 w-2 rounded-full", STATUS_DOT[phase])} />
              {STATUS_LABEL[phase]}
            </p>
            <p className="mt-1 max-w-sm text-sm leading-snug text-muted">{hintFor(phase, mode, micOk)}</p>
          </div>

          {!micOk ? (
            <p className="mt-4 flex gap-2 rounded-lg border border-hairline bg-surface-0 p-3 text-left text-[13px] leading-snug text-muted">
              <Icon name="info" className="mt-px h-4 w-4 shrink-0" />
              This browser cannot listen (Firefox does not support speech recognition). Try Chrome, Edge or
              Safari to talk. You can type here instead.
            </p>
          ) : null}

          {/* The live area: what is happening right now, driven by real events. */}
          <div className="mt-5 min-h-[9rem] text-left" aria-busy={phase === "thinking"}>
            {phase === "ready" && errorText ? (
              <div role="alert" className="rounded-lg border border-hue-red/35 bg-hue-red/10 p-3.5">
                <p className="flex items-start gap-2 text-sm font-medium text-danger-soft">
                  <Icon name="alert-triangle" className="mt-px h-4 w-4 shrink-0" />
                  {errorText.title}
                </p>
                <p className="mt-1 text-[13px] leading-snug text-muted">
                  {vs.error === "failed" || vs.error === "busy" ? (errorDetail ?? errorText.help) : errorText.help}
                </p>
                {retryText ? (
                  <Button
                    className="mt-3"
                    size="sm"
                    variant="secondary"
                    icon="refresh"
                    onClick={() => void submit(retryText, "typed", true)}
                  >
                    Retry
                  </Button>
                ) : null}
              </div>
            ) : null}

            {phase === "ready" && !errorText ? (
              <div>
                <p className="mb-2 text-[13px] text-muted">Or tap a question</p>
                <div className="flex flex-wrap gap-2">
                  {SAMPLE_QUESTIONS.map((q) => (
                    <Chip key={q} disabled={!agent} onClick={() => askTyped(q)}>
                      {q}
                    </Chip>
                  ))}
                </div>
              </div>
            ) : null}

            {phase === "listening" ? (
              <div>
                <p
                  aria-live="polite"
                  aria-atomic="false"
                  className={cx("text-lg leading-snug", vs.interim ? "text-foreground" : "text-muted")}
                >
                  {vs.interim || "Say something..."}
                </p>
                <p className="mt-2 text-xs text-muted">
                  {meterOn
                    ? "The ring follows your real voice."
                    : meterMissing
                      ? "This device does not share the mic level, so the ring stays still."
                      : ""}
                </p>
                <Button
                  className="mt-3"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    loopRef.current = false;
                    stopListening();
                  }}
                >
                  Done talking
                </Button>
              </div>
            ) : null}

            {phase === "thinking" ? (
              <div>
                <p className="text-sm text-muted">
                  You said: <span className="text-foreground">{vs.interim}</span>
                </p>
                {draft && draft.steps.length > 0 ? (
                  <ul className="mt-3 space-y-1.5" aria-label="What the agent is doing">
                    {draft.steps.map((s, i) => (
                      <li key={i} className="flex items-center gap-2 text-sm text-foreground">
                        {s.done ? (
                          <Icon name="check" className="h-4 w-4 shrink-0 text-hue-green" />
                        ) : (
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={2.25}
                            strokeLinecap="round"
                            className="kit-spin h-4 w-4 shrink-0 text-muted"
                            aria-hidden
                          >
                            <circle cx="12" cy="12" r="8.25" opacity="0.25" />
                            <path d="M12 3.75a8.25 8.25 0 0 1 8.25 8.25" />
                          </svg>
                        )}
                        {s.label}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {draft?.notices.map((n, i) => (
                  <p key={i} className="mt-2 flex gap-2 text-[13px] leading-snug text-muted">
                    <Icon name="info" className="mt-px h-4 w-4 shrink-0" />
                    {n}
                  </p>
                ))}
                {draft && draft.text ? (
                  <p className="mt-3 line-clamp-4 text-sm leading-relaxed text-muted">{stripForSpeech(draft.text)}</p>
                ) : null}
                <Button className="mt-3" size="sm" variant="secondary" onClick={cancelAll}>
                  Cancel
                </Button>
              </div>
            ) : null}

            {phase === "speaking" && spoken ? (
              <div>
                <p className="text-base leading-relaxed" aria-label="Reply being spoken">
                  {spoken.sentences.map((s, i) => (
                    <span
                      key={i}
                      aria-current={i === spoken.index ? "true" : undefined}
                      className={cx(
                        "kit-t rounded px-0.5",
                        i === spoken.index
                          ? "bg-accent/25 text-foreground"
                          : i < spoken.index
                            ? "text-muted"
                            : "text-foreground/80",
                      )}
                    >
                      {s}{" "}
                    </span>
                  ))}
                </p>
                {spoken.cut ? (
                  <p className="mt-2 text-xs text-muted">That was the start. The whole answer is in the conversation.</p>
                ) : null}
                <Button className="mt-3" size="sm" variant="secondary" icon="square" onClick={cancelAll}>
                  Stop
                </Button>
              </div>
            ) : null}
          </div>

          <form onSubmit={onTypedSubmit} className="mt-4 flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <Field label={micOk ? "Or type your question" : "Type your question"}>
                <TextInput
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder={agent ? `Ask ${agent.name}...` : "Pick an agent first"}
                  disabled={!agent || busyTurn}
                  autoComplete="off"
                />
              </Field>
            </div>
            <Button type="submit" icon="send" disabled={!agent || busyTurn || !typed.trim()}>
              Send
            </Button>
          </form>

          <p className="mt-4 text-xs leading-relaxed text-muted">
            Speech-to-text is done by your browser&apos;s speech service (in Chrome this uses Google&apos;s servers).
            Replies are spoken by your browser.
          </p>
        </Panel>

        <div className="space-y-6">
          <Panel title="Voice settings" description="Applies to the next thing the agent says." hue="green" delay={40}>
            <div className="space-y-4">
              <div>
                <p id="voice-mode-label" className="mb-1.5 text-sm font-medium text-foreground">
                  How you talk
                </p>
                <Segmented
                  labelledBy="voice-mode-label"
                  value={mode}
                  onChange={changeMode}
                  options={[
                    { value: "hold", label: "Hold to talk" },
                    { value: "hands-free", label: "Hands-free" },
                  ]}
                />
              </div>
              <Field label="Voice" hint={speechOk ? undefined : "This browser cannot speak. Answers will show as text only."}>
                <Select value={voiceURI} onChange={(e) => setVoiceURI(e.target.value)} disabled={!speechOk}>
                  <option value="">Browser default</option>
                  {sortedVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Speaking speed">
                <Slider
                  min={0.7}
                  max={1.5}
                  step={0.1}
                  value={rate}
                  onChange={(v) => setRate(Math.round(v * 10) / 10)}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  disabled={!speechOk}
                />
              </Field>
            </div>
          </Panel>

          <Panel
            title="Conversation"
            description="Everything said in this chat."
            hue="green"
            delay={80}
            action={
              log.length > 0 ? (
                <div className="flex gap-2">
                  <CopyButton text={transcriptToText(log, agent?.name ?? "Agent")} label="Copy" />
                  <Button size="sm" variant="ghost" onClick={newConversation}>
                    New chat
                  </Button>
                </div>
              ) : undefined
            }
          >
            {log.length === 0 ? (
              <p className="text-sm text-muted">Nothing yet. Press the mic or tap a question to start.</p>
            ) : (
              <div
                ref={logRef}
                role="log"
                aria-live="polite"
                aria-label="Conversation"
                className="max-h-[26rem] space-y-4 overflow-y-auto pr-1"
              >
                {log.map((e) => (
                  <div key={e.id}>
                    <p className="text-xs font-medium text-muted">
                      {e.role === "you" ? "You" : (agent?.name ?? "Agent")}
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap text-sm leading-relaxed text-foreground">{e.text}</p>
                    {e.steps && e.steps.length > 0 ? (
                      <p className="mt-1 text-xs text-muted">Steps: {e.steps.join(", ")}</p>
                    ) : null}
                    {e.model ? <p className="mt-1 text-xs text-muted">Answered by {e.model}</p> : null}
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
