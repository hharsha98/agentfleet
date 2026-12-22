// Where to put the canvas camera. Pure, so the odd cases are tested.

export type Box = { x: number; y: number; width: number; height: number };
export type Viewport = { x: number; y: number; zoom: number };

/**
 * A camera that shows the whole workflow when it fits, but never zooms out
 * below `minZoom` to do it: text on the steps has to stay readable, so a long
 * workflow is shown from its start and you pan along it. When something fits
 * in a direction it is centred in that direction; when it does not, it starts
 * at the top or the left edge.
 */
export function fitViewport(
  bounds: Box,
  size: { width: number; height: number },
  opts: { minZoom?: number; maxZoom?: number; pad?: number } = {},
): Viewport {
  const { minZoom = 0.8, maxZoom = 1, pad = 32 } = opts;
  if (size.width <= 0 || size.height <= 0 || bounds.width <= 0 || bounds.height <= 0) {
    return { x: pad, y: pad, zoom: 1 };
  }
  const fit = Math.min((size.width - pad * 2) / bounds.width, (size.height - pad * 2) / bounds.height);
  const zoom = Math.min(maxZoom, Math.max(minZoom, fit));
  const w = bounds.width * zoom;
  const h = bounds.height * zoom;
  const x = w + pad * 2 <= size.width ? (size.width - w) / 2 - bounds.x * zoom : pad - bounds.x * zoom;
  const y = h + pad * 2 <= size.height ? (size.height - h) / 2 - bounds.y * zoom : pad - bounds.y * zoom;
  return { x, y, zoom };
}

/**
 * How far to slide the camera so a box is fully in view, with `margin` to
 * spare, and not hidden behind a panel that covers the right-hand `coverRight`
 * pixels. Zero in a direction when the box is already clear there. When the
 * box is wider than the free space its left edge wins (the start of a step is
 * what you read first).
 */
export function panToReveal(
  box: Box,
  view: Viewport,
  size: { width: number; height: number },
  coverRight = 0,
  margin = 24,
): { dx: number; dy: number } {
  const left = box.x * view.zoom + view.x;
  const right = (box.x + box.width) * view.zoom + view.x;
  const top = box.y * view.zoom + view.y;
  const bottom = (box.y + box.height) * view.zoom + view.y;
  const freeRight = size.width - coverRight - margin;
  const freeBottom = size.height - margin;

  let dx = 0;
  if (right > freeRight) dx = freeRight - right;
  if (left + dx < margin) dx = margin - left;
  let dy = 0;
  if (bottom > freeBottom) dy = freeBottom - bottom;
  if (top + dy < margin) dy = margin - top;
  return { dx, dy };
}
