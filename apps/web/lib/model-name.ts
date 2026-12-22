// One place that turns a model id into a name people can read:
// "cloudflare-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast" is "Llama 3.3 70B".

export const PICKED_FOR_YOU = "Free models, picked for you";

// Words that describe how a model is packed or served, not which one it is.
const PACKAGING = /^(instruct|it|chat|hf|gguf|awq|gptq|fast|turbo|latest|fp\d+|int\d+|q\d+|\d+e)$/i;

const SPELLING: Record<string, string> = { gpt: "GPT", oss: "OSS", glm: "GLM", qwq: "QwQ", ai: "AI", deepseek: "DeepSeek" };

function word(w: string): string {
  const known = SPELLING[w.toLowerCase()];
  if (known) return known;
  if (/^\d+(\.\d+)?[bm]$/i.test(w)) return w.toUpperCase();
  return w.charAt(0).toUpperCase() + w.slice(1);
}

export function modelName(id: string | null | undefined): string {
  const clean = (id ?? "").trim().replace(/\/+$/, "");
  if (!clean || clean.startsWith("auto/")) return PICKED_FOR_YOU;
  const last = (clean.split("/").pop() ?? clean).replace(/:[a-z]+$/i, "");
  const words = last.split(/[-_\s]+/).filter(Boolean);
  const kept = words.filter((w, i) => i === 0 || !PACKAGING.test(w));
  return kept.map(word).join(" ") || clean;
}

const HOMES: Record<string, string> = {
  "cloudflare-ai": "Cloudflare",
  openrouter: "OpenRouter",
  openai: "OpenAI",
  nvidia: "NVIDIA",
  huggingface: "Hugging Face",
  github: "GitHub",
  local: "this copy of the app",
};

/** Who runs the model, from the first part of its id. Empty when the id does not say. */
export function modelHome(id: string): string {
  const parts = id.split("/").filter(Boolean);
  if (parts.length < 2) return "";
  return HOMES[parts[0].toLowerCase()] ?? parts[0].split(/[-_]/).map(word).join(" ");
}
