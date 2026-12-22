/** Text without markdown marks (headings, bold, italics, code ticks), for cards and short answers. */
export function plainText(text: string): string {
  return text
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/(\*\*|__|`)/g, "")
    .replace(/(^|[^\w*])\*(?!\s)([^*\n]+?)\*(?=[^\w*]|$)/gm, "$1$2")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
