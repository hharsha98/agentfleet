// The ⌘K window can open on top of a drawer, a menu or the tour. While it is
// open it owns the keyboard: whatever is underneath leaves Escape and Tab alone.

export function paletteOpen(): boolean {
  return document.querySelector("[data-command-palette]") !== null;
}
