import { roomByHref } from "@/lib/rooms";

/** True for a path into the app ("/missions?demo=1"); false for public pages and other sites. */
export function isInsidePath(path: string): boolean {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\") || path.includes("://")) return false;
  const room = roomByHref(path);
  return room !== undefined && room.id !== "changelog";
}

/**
 * Where to go after signing in. Auth.js hands over an ABSOLUTE address of this
 * same host, a link on our own pages a plain path. Anything else becomes the
 * home page, so this can never send a visitor to another site.
 */
export function insidePath(raw: unknown, host: string | null = null): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string" || !value) return "/home";
  if (isInsidePath(value)) return value;
  try {
    const url = new URL(value);
    const path = `${url.pathname}${url.search}${url.hash}`;
    const web = url.protocol === "https:" || url.protocol === "http:";
    if (web && host !== null && url.host === host && isInsidePath(path)) return path;
  } catch {
    // not an address at all
  }
  return "/home";
}
