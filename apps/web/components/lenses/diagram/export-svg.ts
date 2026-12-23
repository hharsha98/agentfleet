// A standalone picture of a laid-out diagram: SVG text built from the same
// positions the page uses, so no library and no screenshot are needed. PNG is
// made from that SVG in the browser (see downloadPng).

import { HUE_HEX, lookFor } from "./diagram-icons";
import { LANE_GAP, anchorPoint, curveBetween, shiftAlongSide } from "./edge-geometry";
import { edgeLabels } from "./label-place";
import type { Layout, LayoutNode } from "./layout-diagram";

const BG = "#0c0c12";

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function shapePath(n: LayoutNode): string {
  const { x, y, w, h } = n;
  if (n.shape === "diamond") {
    return `<polygon points="${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}"`;
  }
  if (n.shape === "circle") return `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}"`;
  const r = n.shape === "stadium" ? h / 2 : n.shape === "round" || n.shape === "cylinder" ? 18 : 12;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"`;
}

export function diagramToSvg(layout: Layout, title = "Diagram"): string {
  const { width, height } = layout;
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif">`,
    `<title>${esc(title)}</title>`,
    `<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#9a9aa6"/></marker></defs>`,
    `<rect width="100%" height="100%" fill="${BG}"/>`,
  );
  for (const g of layout.groups) {
    parts.push(
      `<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="18" fill="#ffffff" fill-opacity="0.035" stroke="#ffffff" stroke-opacity="0.18" stroke-dasharray="5 5"/>`,
      `<text x="${g.x + 16}" y="${g.y + 22}" fill="#c4c4cc" font-size="13" font-weight="600">${esc(g.label)}</text>`,
    );
  }
  const byId = new Map(layout.nodes.map((n) => [n.id, n]));
  const labels = edgeLabels(layout.edges, layout.nodes);
  for (const e of layout.edges) {
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (!a || !b) continue;
    const shift = e.lane * LANE_GAP;
    const c = curveBetween(
      shiftAlongSide(anchorPoint(a, e.sourceSide), e.sourceSide, shift),
      e.sourceSide,
      shiftAlongSide(anchorPoint(b, e.targetSide), e.targetSide, shift),
      e.targetSide,
    );
    const dash = e.style === "dotted" ? ' stroke-dasharray="6 5"' : "";
    const sw = e.style === "thick" ? 3 : 1.6;
    parts.push(
      `<path d="${c.d}" fill="none" stroke="#9a9aa6" stroke-width="${sw}"${dash}${e.arrow ? ' marker-end="url(#arrow)"' : ""}/>`,
    );
    const place = e.label ? labels.get(e.id) : undefined;
    if (e.label) {
      const at = place ?? { x: c.mid.x, y: c.mid.y, text: e.label };
      const tw = Math.max(24, at.text.length * 6.6 + 14);
      parts.push(
        `<rect x="${at.x - tw / 2}" y="${at.y - 11}" width="${tw}" height="22" rx="6" fill="${BG}" fill-opacity="0.92"/>`,
        `<text x="${at.x}" y="${at.y + 4}" fill="#d4d4d8" font-size="12" text-anchor="middle">${place?.cut ? `<title>${esc(place.full)}</title>` : ""}${esc(at.text)}</text>`,
      );
    }
  }
  for (const n of layout.nodes) {
    const hex = HUE_HEX[lookFor(n.label, n.shape).tone];
    parts.push(`${shapePath(n)} fill="${hex}" fill-opacity="0.16" stroke="${hex}" stroke-opacity="0.75" stroke-width="1.5"/>`);
    const lineH = 18;
    const top = n.y + n.h / 2 - ((n.lines.length - 1) * lineH) / 2 + 4.5;
    n.lines.forEach((line, i) => {
      parts.push(
        `<text x="${n.x + n.w / 2}" y="${top + i * lineH}" fill="#f4f4f5" font-size="14" text-anchor="middle">${esc(line)}</text>`,
      );
    });
  }
  parts.push("</svg>");
  return parts.join("");
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadSvg(layout: Layout, filename = "diagram.svg") {
  saveBlob(new Blob([diagramToSvg(layout)], { type: "image/svg+xml;charset=utf-8" }), filename);
}

/** Draws the SVG onto a canvas at twice the size. Resolves false if the browser refuses. */
export function downloadPng(layout: Layout, filename = "diagram.png"): Promise<boolean> {
  return new Promise((resolve) => {
    const svg = diagramToSvg(layout);
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = layout.width * scale;
      canvas.height = layout.height * scale;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(url);
        resolve(false);
        return;
      }
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, layout.width, layout.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => {
        if (!blob) {
          resolve(false);
          return;
        }
        saveBlob(blob, filename);
        resolve(true);
      }, "image/png");
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(false);
    };
    img.src = url;
  });
}
