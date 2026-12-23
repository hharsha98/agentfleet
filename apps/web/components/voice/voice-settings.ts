// Pure helpers for the voice settings: which languages to offer and which
// voices belong to one. No React and no browser APIs (unit-tested).

export type LangOption = { code: string; label: string };
export type VoiceLike = { lang: string; name: string; voiceURI: string };

const NAMES: Record<string, string> = {
  en: "English",
  de: "German",
  fr: "French",
  es: "Spanish",
  it: "Italian",
  pt: "Portuguese",
  nl: "Dutch",
  pl: "Polish",
  tr: "Turkish",
  ja: "Japanese",
  zh: "Chinese",
  hi: "Hindi",
};

const baseOf = (code: string) => code.toLowerCase().split(/[-_]/)[0];

/** English and German first, then every other language the browser's voices offer. */
export function languageOptions(voiceLangs: string[]): LangOption[] {
  const out: LangOption[] = [
    { code: "en-US", label: "English (US)" },
    { code: "de-DE", label: "German" },
  ];
  const seenBase = new Set(["en", "de"]);
  for (const raw of [...voiceLangs].sort()) {
    const base = baseOf(raw);
    if (!base || seenBase.has(base)) continue;
    seenBase.add(base);
    out.push({ code: raw.replace("_", "-"), label: NAMES[base] ?? raw });
  }
  return out;
}

/** Voices that speak the chosen language, by name. */
export function voicesForLang<T extends VoiceLike>(voices: T[], lang: string): T[] {
  const base = baseOf(lang);
  return voices.filter((v) => baseOf(v.lang) === base).sort((a, b) => a.name.localeCompare(b.name));
}

/** The voice to speak with: the chosen one if it fits the language, else the first that does, else none. */
export function pickVoiceURI<T extends VoiceLike>(voices: T[], lang: string, chosen: string): string {
  const fit = voicesForLang(voices, lang);
  if (chosen && fit.some((v) => v.voiceURI === chosen)) return chosen;
  return fit[0]?.voiceURI ?? "";
}

/** The first sentences to try, in the chosen language. */
export function suggestedSentences(lang: string): string[] {
  if (baseOf(lang) === "de") {
    return ["Was kannst du für mich tun?", "Erkläre mir einfach, wie KI-Agenten arbeiten.", "Gib mir drei Ideen für ein Wochenendprojekt."];
  }
  return ["What can you help me with?", "Explain how AI agents work in simple words.", "Give me three ideas for a weekend project."];
}
