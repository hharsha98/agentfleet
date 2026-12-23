// Thin wrappers around the browser's own speech features. Nothing here calls
// our server: SpeechRecognition (speech to text), speechSynthesis (text to
// speech) and getUserMedia + AnalyserNode (the real microphone level).
import {
  levelFromRms,
  mapMicError,
  mapRecognitionError,
  rmsFromBytes,
  smoothLevel,
  type VoiceErrorKind,
} from "./speech-logic";

/** Clock for press timing (kept here so event handlers stay free of Date.now). */
export function nowMs(): number {
  return Date.now();
}

// ------------------------------------------------------------ feature checks

export function recognitionSupported(): boolean {
  return typeof window !== "undefined" && !!(window.SpeechRecognition ?? window.webkitSpeechRecognition);
}

export function synthesisSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
}

/** iPhone and iPad Safari stop speech recognition when a second mic stream opens. */
export function isIosLike(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

// ----------------------------------------------------------- speech to text

export type Recognizer = {
  start: () => void;
  /** Ask for the final words, then onEnd fires. */
  stop: () => void;
  /** Drop everything, no callbacks. */
  abort: () => void;
};

export type RecognizerOptions = {
  /** true: keep listening until stop() (hold to talk). false: stop after a pause. */
  continuous: boolean;
  lang?: string;
  onInterim: (text: string) => void;
  /** Always fires once at the end, with everything heard (may be empty). */
  onEnd: (text: string, error: VoiceErrorKind | null) => void;
};

// A fresh instance for every turn: Safari misbehaves if a stopped recognizer
// is restarted.
export function createRecognizer(opts: RecognizerOptions): Recognizer | null {
  const Ctor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.continuous = opts.continuous;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  rec.lang = opts.lang ?? "en-US";

  let heard = "";
  let failure: VoiceErrorKind | null = null;
  let finished = false;
  let silenced = false;

  rec.onresult = (e) => {
    let text = "";
    for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
    heard = text.trim();
    if (!silenced) opts.onInterim(heard);
  };
  rec.onerror = (e) => {
    const kind = mapRecognitionError(e.error);
    if (kind) failure = kind;
  };
  rec.onend = () => {
    if (finished) return;
    finished = true;
    if (!silenced) opts.onEnd(heard, failure);
  };

  return {
    start: () => {
      try {
        rec.start();
      } catch {
        // already started: harmless
      }
    },
    stop: () => {
      try {
        rec.stop();
      } catch {
        // not running
      }
    },
    abort: () => {
      silenced = true;
      try {
        rec.abort();
      } catch {
        // not running
      }
    },
  };
}

// ----------------------------------------------------------- microphone level

export type MicMeter = {
  stop: () => void;
};

type WebkitWindow = Window & { webkitAudioContext?: typeof AudioContext };

/**
 * Open the microphone and report its real level (0..1, smoothed) on every
 * animation frame. stop() ends the loop, stops every track and closes the
 * AudioContext, so the browser's "recording" indicator goes away.
 * Rejects with an Error carrying `kind` (denied, no-mic, failed).
 */
export async function startMicMeter(onLevel: (level: number) => void): Promise<MicMeter> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw Object.assign(new Error("no getUserMedia"), { kind: "failed" as VoiceErrorKind });
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    throw Object.assign(new Error(name || "mic error"), { kind: mapMicError(name) });
  }

  const Ctx = window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;
  if (!Ctx) {
    stream.getTracks().forEach((t) => t.stop());
    throw Object.assign(new Error("no AudioContext"), { kind: "failed" as VoiceErrorKind });
  }
  const ctx = new Ctx();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0;
  source.connect(analyser);
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});

  const samples = new Uint8Array(analyser.fftSize);
  let level = 0;
  let raf = 0;
  let stopped = false;

  function frame() {
    if (stopped) return;
    analyser.getByteTimeDomainData(samples);
    level = smoothLevel(level, levelFromRms(rmsFromBytes(samples)));
    onLevel(level);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(raf);
      try {
        source.disconnect();
      } catch {
        // already disconnected
      }
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => {});
      onLevel(0);
    },
  };
}

export function errorKindOf(err: unknown): VoiceErrorKind {
  const kind = (err as { kind?: VoiceErrorKind } | null)?.kind;
  return kind ?? "failed";
}

// ----------------------------------------------------------- text to speech

/** Voices load asynchronously in Chrome: call this, then listen for changes. */
export function readVoices(): SpeechSynthesisVoice[] {
  if (!synthesisSupported()) return [];
  return window.speechSynthesis.getVoices();
}

const NO_VOICES: SpeechSynthesisVoice[] = [];
let voiceCache: SpeechSynthesisVoice[] = NO_VOICES;

/** Stable snapshot for useSyncExternalStore: same array until the list really changes. */
export function getVoicesSnapshot(): SpeechSynthesisVoice[] {
  const now = readVoices();
  const same =
    now.length === voiceCache.length && now.every((v, i) => v.voiceURI === voiceCache[i]?.voiceURI);
  if (!same) voiceCache = now.length === 0 ? NO_VOICES : now;
  return voiceCache;
}

export function getServerVoices(): SpeechSynthesisVoice[] {
  return NO_VOICES;
}

export function subscribeVoices(onChange: () => void): () => void {
  if (!synthesisSupported()) return () => {};
  const synth = window.speechSynthesis;
  synth.addEventListener("voiceschanged", onChange);
  return () => synth.removeEventListener("voiceschanged", onChange);
}

let primed = false;

/**
 * Call from a tap or key press. Safari (and iOS especially) only lets a page
 * speak after a gesture, and our answer arrives later, so a silent utterance
 * on the gesture unlocks speech for the rest of the visit.
 */
export function primeSpeech(): void {
  if (primed || !synthesisSupported()) return;
  primed = true;
  try {
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    window.speechSynthesis.speak(u);
  } catch {
    // speech is optional
  }
}

export type SpeakHandle = { cancel: () => void };

/**
 * Speak sentences one after another. onSentence(i) fires as each one starts
 * (so the page can highlight it), onDone fires once after the last one, or
 * after cancel(). One utterance per sentence also avoids Chrome's habit of
 * going silent on long utterances.
 */
export function speakSentences(
  sentences: string[],
  opts: {
    voiceURI: string | null;
    /** Used when no voice is chosen, so the browser picks a fitting one. */
    lang?: string;
    rate: number;
    onSentence: (index: number) => void;
    onDone: () => void;
  },
): SpeakHandle {
  const synth = window.speechSynthesis;
  let cancelled = false;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    opts.onDone();
  };

  const voice = opts.voiceURI ? (synth.getVoices().find((v) => v.voiceURI === opts.voiceURI) ?? null) : null;

  // clear anything left over from a previous turn
  synth.cancel();

  sentences.forEach((text, index) => {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = opts.rate;
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    } else if (opts.lang) {
      u.lang = opts.lang;
    }
    u.onstart = () => {
      if (!cancelled) opts.onSentence(index);
    };
    if (index === sentences.length - 1) {
      u.onend = () => {
        if (!cancelled) finish();
      };
    }
    u.onerror = () => {
      // "canceled" and "interrupted" arrive after cancel(); a real failure
      // should not leave the page stuck in "speaking".
      if (!cancelled) {
        cancelled = true;
        synth.cancel();
        finish();
      }
    };
    synth.speak(u);
  });

  if (sentences.length === 0) finish();

  return {
    cancel: () => {
      if (cancelled) return;
      cancelled = true;
      synth.cancel();
      finish();
    },
  };
}
