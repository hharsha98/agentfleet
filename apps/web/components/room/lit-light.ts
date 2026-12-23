// Writes the pointer position onto the closest .lit card (CSS paints the light
// from --mx and --my). Shared by <Room> and by the menus in the header, which
// sit outside any <Room>.
export function paintLit(target: EventTarget | null, clientX: number, clientY: number): void {
  if (!(target instanceof Element)) return;
  const lit = target.closest<HTMLElement>(".lit");
  if (!lit) return;
  const r = lit.getBoundingClientRect();
  lit.style.setProperty("--mx", `${clientX - r.left}px`);
  lit.style.setProperty("--my", `${clientY - r.top}px`);
}
