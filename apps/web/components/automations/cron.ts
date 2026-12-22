// Friendly schedule choices <-> cron text. Pure logic, no React.
// Every time is UTC: the server evaluates cron in UTC.

/** A short schedule name taken from the goal, used when the visitor leaves the name empty. */
export function deriveName(goal: string): string {
  const text = goal.replace(/\s+/g, " ").trim();
  if (!text) return "Automation";
  if (text.length <= 48) return text;
  const cut = text.slice(0, 48);
  const space = cut.lastIndexOf(" ");
  return `${(space > 24 ? cut.slice(0, space) : cut).trim()}...`;
}
