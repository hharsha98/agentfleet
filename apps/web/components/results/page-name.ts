// A readable name for a page whose title is not known, read from its own
// address: ".../wiki/Eiffel_Tower" is "Eiffel Tower". Nothing is looked up.

const LINK_WORDS =
  /^(?:(?:click|watch|open|view|play|read|see|visit)?\s*(?:here|it|this|now|more|link|url|source|video|article|page|website|site|paper|study|full text|reference)?(?:\s+(?:on|at)\s+youtube)?|youtube|\W*\d*\W*)$/i;

/** "Link", "Watch", "read more", "[1]" or an address name the link, not the page behind it. */
export function namesNothing(text: string): boolean {
  return LINK_WORDS.test(text.trim()) || /^(?:https?:\/\/|www\.)\S+$/i.test(text.trim());
}

const EMPTY_WORDS = /^(index|home|blogs?|news|articles?|posts?|docs?|wiki|pages?|en|de|fr|es|en-us|default|main)$/i;

function decoded(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

export function pageName(url: string): string {
  let parts: URL;
  try {
    parts = new URL(url);
  } catch {
    return url;
  }
  for (const segment of parts.pathname.split("/").filter(Boolean).reverse()) {
    const words = decoded(segment)
      ?.replace(/\.(html?|php|aspx?|pdf|md)$/i, "")
      .replace(/[-_+]+/g, " ")
      .trim();
    // An id or a word that every website has says nothing.
    if (!words || (words.match(/\p{L}/gu)?.length ?? 0) < 4 || EMPTY_WORDS.test(words)) continue;
    return words[0].toUpperCase() + words.slice(1);
  }
  return parts.hostname.replace(/^www\./, "");
}
