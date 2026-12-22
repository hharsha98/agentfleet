// Cutting text a person typed. A plain slice can split an emoji in two, and
// encodeURIComponent throws on such a half, which would crash the whole page.

/** The first `max` characters, never half an emoji. */
export function cutText(text: string, max: number): string {
  if (text.length <= max) return text;
  const last = text.charCodeAt(max - 1);
  const splitsPair = last >= 0xd800 && last <= 0xdbff;
  return text.slice(0, splitsPair ? max - 1 : max);
}

/** Text for an address: cut to `max` characters, with stray half characters left out. */
export function encodeText(text: string, max = 2000): string {
  // With the u flag this matches only halves that have lost their partner.
  return encodeURIComponent(cutText(text, max).replace(/\p{Surrogate}/gu, ""));
}
