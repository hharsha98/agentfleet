"use client";

// The Voice room: one big orb. Tap it and speak; an agent answers out loud.
// Everything that listens or speaks (microphone, speech recognition, speech
// synthesis, the request and the animation) is started only by a tap and is
// stopped when the visitor leaves the page or the tab is hidden.

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";

import { AGENT_VISUALS, AgentGlyph, hueForSlug } from "@/components/agent-visual";
import { Button, Chip, CopyButton, Drawer, Field, Segmented, Select, Skeleton, Slider, TextInput, Toggle } from "@/components/kit";
import { Icon, type Hue } from "@/components/landing/icons";
import { EmptyRoom, LitButton, Room, RoomHeader, RoomSection, type TourStep } from "@/components/room";
import { apiFetch } from "@/lib/api";

import { parseAgents, pickSuggested, type VoiceAgent } from "./agent-list";
import {
  createRecognizer,
  errorKindOf,
  getServerVoices,
  getVoicesSnapshot,
  isIosLike,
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
import {
  INITIAL_VOICE_STATE,
  VOICE_ERROR_TEXT,
  limitForSpeech,
  splitSentences,
  stripForSpeech,
  toolStepText,
  voiceReducer,
  type VoiceErrorKind,
  type VoiceEvent,
  type VoiceState,
} from "./speech-logic";
import { languageOptions, pickVoiceURI, suggestedSentences, voicesForLang } from "./voice-settings";
import { VapiPanel } from "./vapi-panel";
import { VoiceChatError, askAgent } from "./voice-chat";
import { VoiceOrb, type OrbHandle } from "./voice-orb";

// Speak at most about this many characters of one answer. The whole answer
// is always in the captions.
const SPEAK_MAX_CHARS = 1200;

type Entry = { id: number; role: "you" | "agent"; text: string; agentName: string; steps: string[]; model: string | null };
type Step = { name: string; label: string; done: boolean };
type Draft = { text: string; steps: Step[]; notices: string[] };
type Spoken = { sentences: string[]; index: number; cut: boolean };

const noopSubscribe = () => () => {};

const STATE_WORD = {
  ready: "Tap and speak",
  listening: "Listening ...",
  thinking: "Thinking ...",
  speaking: "Speaking, tap to interrupt",
} as const;

const TOUR: TourStep[] = [
  { target: "orb", title: "The orb", body: "Tap it and speak. It moves with your voice while you talk, turns while the agent thinks and moves again while it answers." },
  { target: "agents", title: "Who answers", body: "Pick an agent. The orb takes on its colour." },
  { target: "captions", title: "What was said", body: "Every answer appears here as large text. You can hear it again, copy it or continue in Chat." },
];

function hueOf(agent: VoiceAgent | null): Hue {
  if (!agent) return "green";
  return AGENT_VISUALS[agent.slug]?.hue ?? hueForSlug(agent.slug);
}

export function VoiceRoom() {
  const micOk = useSyncExternalStore(noopSubscribe, recognitionSupported, () => true);
  const speechOk = useSyncExternalStore(noopSubscribe, synthesisSupported, () => true);
  const voices = useSyncExternalStore(subscribeVoices, getVoicesSnapshot, getServerVoices);

  const [agents, setAgents] = useState<VoiceAgent[] | null>(null);
  const [agentsFailed, setAgentsFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [pickedId, setPickedId] = useState<string | null>(null);

  const [lang, setLang] = useState("en-US");
  const [voiceChoice, setVoiceChoice] = useState("");
  const [rate, setRate] = useState(1);
  const [keepListening, setKeepListening] = useState(false);
  const [hosted, setHosted] = useState<"browser" | "vapi">("browser");
  const [drawer, setDrawer] = useState(false);
  const [typed, setTyped] = useState("");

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
  const voiceURI = pickVoiceURI(voices, lang, voiceChoice);

  const stateRef = useRef<VoiceState>(INITIAL_VOICE_STATE);
  const settingsRef = useRef({ lang, voiceURI, rate, agent, speechOk, micOk, keepListening });
  const turnRef = useRef(0);
  const convRef = useRef<string | null>(null);
  const recRef = useRef<Recognizer | null>(null);
  const meterRef = useRef<MicMeter | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const speakRef = useRef<SpeakHandle | null>(null);
  const loopRef = useRef(false);
  const idRef = useRef(0);
  const orbRef = useRef<OrbHandle>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    settingsRef.current = { lang, voiceURI, rate, agent, speechOk, micOk, keepListening };
  });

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

  function addEntry(entry: Omit<Entry, "id">) {
    idRef.current += 1;
    const id = idRef.current;
    setLog((all) => [{ ...entry, id }, ...all]);
  }

  /** Stop everything that is running and go back to the start. */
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
    if (synthesisSupported()) window.speechSynthesis.cancel();
    setDraft(null);
    setSpoken(null);
    dispatch({ type: "cancel" });
  }

  function afterTurn() {
    if (loopRef.current && settingsRef.current.keepListening && settingsRef.current.micOk) startListening();
  }

  function startListening() {
    if (stateRef.current.phase !== "ready") return;
    if (!settingsRef.current.micOk) return;
    const turn = ++turnRef.current;
    setRetryText(null);
    setErrorDetail(null);
    const rec = createRecognizer({
      continuous: false,
      lang: settingsRef.current.lang,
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

    // The real microphone level for the orb. Not on iPhone or iPad: a second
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

  function speak(text: string, turn: number) {
    const all = splitSentences(text);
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
      lang: settingsRef.current.lang,
      rate: settingsRef.current.rate,
      onSentence: (index) => {
        if (turn === turnRef.current) setSpoken((s) => (s ? { ...s, index } : s));
      },
      onDone: () => {
        if (turn !== turnRef.current) return;
        speakRef.current = null;
        setSpoken(null);
        dispatch({ type: "spoken" });
        afterTurn();
      },
    });
  }

  async function submit(text: string, source: "voice" | "typed", isRetry = false) {
    const current = settingsRef.current.agent;
    if (!current) return;
    setRetryText(null);
    setErrorDetail(null);
    dispatch(source === "typed" ? { type: "typed", text } : { type: "heard", text });
    if (stateRef.current.phase !== "thinking") return;

    const turn = ++turnRef.current;
    if (!isRetry) addEntry({ role: "you", text, agentName: current.name, steps: [], model: null });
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
      addEntry({ role: "agent", text: plain, agentName: current.name, steps: stepLabels, model: result.modelLabel });
      setDraft(null);
      speak(plain, turn);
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

  /** Hear an earlier answer again. */
  function sayAgain(text: string) {
    if (stateRef.current.phase !== "ready" || !settingsRef.current.speechOk) return;
    primeSpeech();
    const turn = ++turnRef.current;
    dispatch({ type: "typed", text });
    speak(text, turn);
  }

  function onOrbPress() {
    const phase = stateRef.current.phase;
    if (phase === "thinking" || phase === "speaking") {
      cancelAll();
      return;
    }
    if (phase === "listening") {
      loopRef.current = false;
      recRef.current?.stop();
      return;
    }
    if (!settingsRef.current.micOk) {
      formRef.current?.querySelector("input")?.focus();
      return;
    }
    if (!settingsRef.current.agent) return;
    primeSpeech();
    loopRef.current = settingsRef.current.keepListening;
    startListening();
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
      if (!e.repeat) onOrbPress();
    }
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  });

  // Leaving the page, or hiding the tab: stop the microphone, the request, the voice and the animation.
  useEffect(() => {
    function onHide() {
      if (document.hidden) cancelAll();
    }
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      turnRef.current += 1;
      recRef.current?.abort();
      meterRef.current?.stop();
      abortRef.current?.abort();
      speakRef.current?.cancel();
      if (synthesisSupported()) window.speechSynthesis.cancel();
    };
    // cancelAll reads only refs and stable setters, so it is safe to bind once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function selectAgent(id: string) {
    if (id === agent?.id) return;
    cancelAll();
    convRef.current = null;
    setPickedId(id);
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

  const phase = vs.phase;
  const errorText = vs.error ? VOICE_ERROR_TEXT[vs.error] : null;
  const busyTurn = phase !== "ready";
  const hue = hueOf(agent);
  const langs = languageOptions(voices.map((v) => v.lang));
  const voiceList = voicesForLang(voices, lang);
  const suggested = agents ? pickSuggested(agents) : [];
  const more = agents ? agents.filter((a) => !suggested.includes(a)) : [];
  const lastQuestion = log.find((e) => e.role === "you");

  return (
    <Room id="voice">
      <RoomHeader
        lead="Press the orb, say what you need, and an agent answers out loud. No typing, no setup, no key."
        actions={
          <Button variant="secondary" icon="sliders" onClick={() => setDrawer(true)}>
            Settings
          </Button>
        }
        tour={{ id: "voice", steps: TOUR }}
      />

      <section aria-label="Talk" className="mx-auto mt-12 flex max-w-[720px] flex-col items-center text-center sm:mt-16" data-tour="orb">
        <VoiceOrb
          ref={orbRef}
          phase={phase}
          hue={hue}
          unavailable={!micOk}
          disabled={!agent}
          onPress={onOrbPress}
        />
        <p
          role="status"
          aria-live="polite"
          className="mt-6 font-display text-[34px] leading-tight text-foreground sm:text-[40px]"
          data-testid="voice-state"
        >
          {micOk || phase !== "ready" ? STATE_WORD[phase] : "Type below to talk"}
        </p>

        <div className="mt-3 min-h-[5.5rem] w-full max-w-[60ch]" aria-busy={phase === "thinking"}>
          {phase === "ready" && errorText ? (
            <div role="alert" className="rounded-2xl border border-hue-red/35 bg-hue-red/10 p-4 text-left">
              <p className="flex items-start gap-2 text-sm font-medium text-danger-soft">
                <Icon name="alert-triangle" className="mt-px h-4 w-4 shrink-0" />
                {errorText.title}
              </p>
              <p className="mt-1 text-[13px] leading-snug text-muted">
                {vs.error === "failed" || vs.error === "busy" ? (errorDetail ?? errorText.help) : errorText.help}
              </p>
              {retryText ? (
                <Button className="mt-3" size="sm" variant="secondary" icon="refresh" onClick={() => void submit(retryText, "typed", true)}>
                  Try again
                </Button>
              ) : null}
            </div>
          ) : null}
          {phase === "ready" && !errorText && !micOk ? (
            <p className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-left text-sm leading-snug text-muted">
              This browser cannot listen. Firefox, for example, has no speech recognition. Try Chrome, Edge or Safari to talk.
              You can still type below, and the answer is read out loud.
            </p>
          ) : null}
          {phase === "ready" && !errorText && micOk ? (
            <p className="text-sm text-muted">The first time, your browser asks to use the microphone. Nothing listens before you tap.</p>
          ) : null}
          {phase === "listening" ? (
            <div>
              <p aria-live="polite" className={`text-xl leading-snug ${vs.interim ? "text-foreground" : "text-muted"}`}>
                {vs.interim || "Say something ..."}
              </p>
              <p className="mt-2 text-xs text-muted">
                {meterOn ? "The orb follows your real voice." : meterMissing ? "This device does not share the microphone level, so the orb stays calm." : ""}
              </p>
            </div>
          ) : null}
          {phase === "thinking" ? (
            <div>
              <p className="text-sm text-muted">
                You said: <span className="text-foreground">{vs.interim}</span>
              </p>
              {draft && draft.steps.length > 0 ? (
                <ul className="mt-2 space-y-1" aria-label="What the agent is doing">
                  {draft.steps.map((s, i) => (
                    <li key={i} className="flex items-center justify-center gap-2 text-sm text-foreground">
                      {s.done ? <Icon name="check" className="h-4 w-4 shrink-0 text-hue-green" /> : <span aria-hidden className="kit-spin block h-3 w-3 rounded-full border-2 border-white/25 border-t-white/80" />}
                      {s.label}
                    </li>
                  ))}
                </ul>
              ) : null}
              {draft?.notices.map((n, i) => (
                <p key={i} className="mt-2 text-[13px] text-muted">
                  {n}
                </p>
              ))}
              {draft && draft.text ? <p className="mt-2 line-clamp-2 text-sm text-muted">{stripForSpeech(draft.text)}</p> : null}
            </div>
          ) : null}
          {phase === "speaking" && spoken ? (
            <div>
              <p className="text-lg leading-relaxed" aria-label="Reply being spoken">
                {spoken.sentences.map((s, i) => (
                  <span key={i} aria-current={i === spoken.index ? "true" : undefined} className={`kit-t rounded px-0.5 ${i === spoken.index ? "bg-[color-mix(in_oklab,var(--room)_28%,transparent)] text-foreground" : i < spoken.index ? "text-muted" : "text-foreground/80"}`}>
                    {s}{" "}
                  </span>
                ))}
              </p>
              {spoken.cut ? <p className="mt-2 text-xs text-muted">That was the start. The whole answer is in the captions below.</p> : null}
            </div>
          ) : null}
        </div>

        <form ref={formRef} onSubmit={onTypedSubmit} className="mt-4 flex w-full max-w-[520px] items-end gap-2">
          <div className="min-w-0 flex-1 text-left">
            <Field label={micOk ? "Or type your question" : "Type your question"}>
              <TextInput
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={agent ? `Ask ${agent.name} anything` : "Pick an agent first"}
                disabled={!agent || busyTurn}
                autoComplete="off"
              />
            </Field>
          </div>
          <Button type="submit" icon="send" disabled={!agent || busyTurn || !typed.trim()}>
            Send
          </Button>
        </form>

        <div className="mt-5 flex flex-wrap justify-center gap-2" aria-label="Sentences to try">
          {suggestedSentences(lang).map((q) => (
            <Chip key={q} disabled={!agent || busyTurn} onClick={() => askTyped(q)}>
              {q}
            </Chip>
          ))}
        </div>
      </section>

      <RoomSection title="Who do you want to talk to?" hint="The orb takes on the colour of the agent you pick.">
        <div data-tour="agents">
          {agents === null && !agentsFailed ? (
            <div aria-busy="true" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} height={72} className="rounded-xl" />
              ))}
            </div>
          ) : agentsFailed ? (
            <EmptyRoom
              icon="alert-triangle"
              title="The agents could not be loaded"
              body="The server may be waking up, which takes 10 to 20 seconds on the hosted demo."
              action={
                <Button variant="secondary" icon="refresh" onClick={reloadAgents}>
                  Try again
                </Button>
              }
            />
          ) : agents && agents.length === 0 ? (
            <EmptyRoom icon="bot" title="No agents yet" body="Add an agent from Templates, then come back and talk to it." action={<Link href="/templates" className="kit-focus text-sm room-ink underline underline-offset-4">Open Templates</Link>} />
          ) : (
            <>
              <div role="group" aria-label="Agent to talk to" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {(agent && !suggested.includes(agent) ? [...suggested, agent] : suggested).map((a) => (
                  <LitButton
                    key={a.id}
                    selected={a.id === agent?.id}
                    hue={hueOf(a)}
                    onClick={() => selectAgent(a.id)}
                    className="flex min-h-[4.5rem] items-center gap-3 rounded-xl p-3"
                  >
                    <AgentGlyph slug={a.slug} name={a.name} size="md" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium leading-snug text-foreground">{a.name}</span>
                    </span>
                  </LitButton>
                ))}
              </div>
              {more.length > 0 ? (
                <details className="mt-4 max-w-sm">
                  <summary className="kit-focus inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg text-sm text-muted hover:text-foreground">
                    <Icon name="chevron-down" className="h-4 w-4" />
                    More agents
                  </summary>
                  <div className="mt-2">
                    <Field label="Choose another agent">
                      <Select value="" onChange={(e) => e.target.value && selectAgent(e.target.value)}>
                        <option value="">Choose another agent</option>
                        {more.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                </details>
              ) : null}
            </>
          )}
        </div>
      </RoomSection>

      <RoomSection
        title="What was said"
        hint="The newest line is on top."
        action={
          lastQuestion && agent ? (
            <Link
              href={`/chat?agent=${encodeURIComponent(agent.slug)}&prompt=${encodeURIComponent(lastQuestion.text)}`}
              className="kit-t kit-focus inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm text-muted hover:text-foreground"
            >
              Open this in Chat
              <Icon name="arrow-right" className="h-4 w-4" />
            </Link>
          ) : undefined
        }
      >
        <div data-tour="captions">
          {log.length === 0 ? (
            <EmptyRoom icon="mic" title="Nothing said yet" body="Tap the orb, or tap one of the sentences above, and the conversation shows up here as large captions." />
          ) : (
            <ol aria-label="Conversation" className="flex flex-col gap-6">
              {log.map((e) => (
                <li key={e.id} className="room-panel p-5 sm:p-6">
                  <p className="text-xs text-muted">{e.role === "you" ? "You" : e.agentName}</p>
                  <p className={`mt-2 whitespace-pre-wrap leading-snug ${e.role === "you" ? "font-display text-[26px] text-foreground sm:text-[30px]" : "text-lg text-foreground/90"}`}>
                    {e.text}
                  </p>
                  {e.steps.length > 0 ? <p className="mt-2 text-[13px] text-muted">Steps: {e.steps.join(", ")}</p> : null}
                  {e.role === "agent" ? (
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="secondary" icon="volume" disabled={!speechOk || busyTurn} onClick={() => sayAgain(e.text)}>
                        Say it again
                      </Button>
                      <CopyButton text={e.text} label="Copy" />
                      {e.model ? <span className="text-xs text-muted">Answered by {e.model}</span> : null}
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </div>
      </RoomSection>

      <p className="mt-12 max-w-[70ch] text-[13px] leading-relaxed text-muted">
        Privacy: your browser turns your speech into text with its own speech service, and your browser may send the audio to its
        maker (Chrome uses Google). Only the words go to the agent. Replies are spoken by your browser.
      </p>

      <Drawer open={drawer} onClose={() => setDrawer(false)} title="Voice settings" description="These apply to the next thing you say or hear.">
        <div className="space-y-6">
          <Field label="Language you speak and hear">
            <Select value={lang} onChange={(e) => setLang(e.target.value)}>
              {langs.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Voice" hint={speechOk ? (voiceList.length === 0 ? "Your browser has no voice for this language, so it picks its default." : undefined) : "This browser cannot speak. Answers show as text only."}>
            <Select value={voiceURI} onChange={(e) => setVoiceChoice(e.target.value)} disabled={!speechOk}>
              <option value="">Browser default</option>
              {voiceList.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Speaking speed">
            <Slider min={0.7} max={1.5} step={0.1} value={rate} onChange={(v) => setRate(Math.round(v * 10) / 10)} formatValue={(v) => `${v.toFixed(1)}x`} disabled={!speechOk} />
          </Field>
          <div>
            <Toggle checked={keepListening} onChange={setKeepListening} label="Keep listening after each answer" disabled={!micOk} />
            <p className="mt-1 text-[13px] text-muted">The orb listens again by itself until you tap it.</p>
          </div>
          <div className="border-t border-white/[0.07] pt-6">
            <p id="voice-engine-label" className="mb-2 text-sm font-medium text-foreground">
              Which voice engine
            </p>
            <Segmented
              labelledBy="voice-engine-label"
              value={hosted}
              onChange={(v) => setHosted(v === "vapi" ? "vapi" : "browser")}
              options={[
                { value: "browser", label: "Your browser" },
                { value: "vapi", label: "Hosted voice (Vapi)" },
              ]}
            />
            {hosted === "vapi" ? <VapiPanel /> : <p className="mt-2 text-[13px] text-muted">Free and works right now. Your browser listens and speaks.</p>}
          </div>
        </div>
      </Drawer>
    </Room>
  );
}
