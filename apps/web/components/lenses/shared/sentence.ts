// When a bold lead is split off a sentence ("Very long: it stretches..."), the
// rest starts with a small letter. This gives it a capital again, but never
// touches code, links, file names or names like "iPhone".

export function capitalFirst(text: string): string {
  const t = text.replace(/^\s+/, "");
  const word = /^[^\s]+/.exec(t)?.[0] ?? "";
  if (!word || !/^[a-z]/.test(word)) return text;
  // Code, links, paths, snake_case, words with digits, "eBay" or "iPhone" style names.
  if (/[`_/\\@#.()[\]{}<>=:0-9]/.test(word.replace(/[.,;:!?]+$/, ""))) return text;
  if (/^[a-z]+[A-Z]/.test(word)) return text;
  if (/^(https?|www)/i.test(word)) return text;
  return text.slice(0, text.length - t.length) + t[0].toUpperCase() + t.slice(1);
}
