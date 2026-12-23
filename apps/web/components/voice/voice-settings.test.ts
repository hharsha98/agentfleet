// Run: npx tsx --test components/voice/voice-settings.test.ts
import assert from "node:assert/strict";
import test from "node:test";

import { languageOptions, pickVoiceURI, suggestedSentences, voicesForLang } from "./voice-settings";

const v = (name: string, lang: string) => ({ name, lang, voiceURI: `u-${name}` });

test("languageOptions puts English and German first and adds what the browser offers once", () => {
  const opts = languageOptions(["fr-FR", "fr-CA", "en-GB", "de-AT", "ja-JP", "xx-YY"]);
  assert.deepEqual(
    opts.map((o) => o.code),
    ["en-US", "de-DE", "fr-CA", "ja-JP", "xx-YY"],
  );
  assert.equal(opts[2].label, "French");
  assert.equal(opts[4].label, "xx-YY");
});

test("voicesForLang matches the base language and sorts by name", () => {
  const all = [v("Zed", "en-GB"), v("Anna", "de-DE"), v("Amy", "en-US")];
  assert.deepEqual(voicesForLang(all, "en-US").map((x) => x.name), ["Amy", "Zed"]);
  assert.deepEqual(voicesForLang(all, "de-DE").map((x) => x.name), ["Anna"]);
  assert.deepEqual(voicesForLang(all, "fr-FR"), []);
});

test("pickVoiceURI keeps a fitting choice and falls back sensibly", () => {
  const all = [v("Anna", "de-DE"), v("Amy", "en-US")];
  assert.equal(pickVoiceURI(all, "en-US", "u-Amy"), "u-Amy");
  assert.equal(pickVoiceURI(all, "de-DE", "u-Amy"), "u-Anna");
  assert.equal(pickVoiceURI(all, "fr-FR", ""), "");
});

test("suggestedSentences follow the language", () => {
  assert.match(suggestedSentences("de-DE")[0], /Was kannst du/);
  assert.match(suggestedSentences("en-US")[0], /What can you help/);
});
