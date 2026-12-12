/**
 * The visitor's address, passed on to the API for its per-visitor rate limits.
 *
 * Only a value written by the reverse proxy directly in front of this server
 * can be trusted. Everything else in a request comes from the visitor, who
 * could send a new made-up address on every call and so get a fresh
 * rate-limit bucket each time.
 *
 * - X-Forwarded-For: take only the LAST entry, the one that proxy wrote. Caddy
 *   (the live demo) replaces a visitor's own header with the address it saw;
 *   Cloudflare and most ingresses append that address at the end.
 * - cf-connecting-ip / true-client-ip: written by Cloudflare / Akamai, which
 *   overwrite any value the visitor sent. Read only when there is no
 *   X-Forwarded-For at all, so behind Caddy a forged one is never used.
 * - "web-proxy" when nothing is known: every visitor then shares one bucket,
 *   which is stricter, never looser.
 */
export function clientIpFrom(headers: Headers): string {
  const hops = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((hop) => hop.trim())
    .filter(Boolean);
  if (hops.length > 0) return hops[hops.length - 1];
  return (
    headers.get("cf-connecting-ip")?.trim() ||
    headers.get("true-client-ip")?.trim() ||
    "web-proxy"
  );
}
