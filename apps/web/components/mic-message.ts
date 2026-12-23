// Plain words for why dictation stopped. `code` is SpeechRecognitionErrorEvent.error.
export function micMessage(code: string): string | null {
  if (code === "aborted") return null; // we stopped it ourselves
  if (code === "not-allowed" || code === "service-not-allowed") {
    return "Your browser blocked the microphone. Allow it in the address bar, then try again.";
  }
  if (code === "no-speech") return "We did not hear anything. Try again.";
  return "Dictation did not work. You can type instead.";
}
