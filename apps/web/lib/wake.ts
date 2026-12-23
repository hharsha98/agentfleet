// A free server can be asleep: the first request then fails to connect, or
// answers "not ready yet" for a few seconds. fetchWithWake() waits a little
// longer each time and tries again. It never repeats a request that the server
// may already have accepted, and it stops at once when the caller gives up.

export const WAKE_BACKOFF_MS: readonly number[] = [0, 2000, 4000, 8000, 16000, 32000];

const NOT_READY = new Set([502, 503, 504]);

/** Only reading twice is harmless. A POST that got any answer is never sent again. */
function isGetLike(init: RequestInit): boolean {
  const method = (init.method || "GET").toUpperCase();
  return method === "GET" || method === "HEAD";
}

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException("The request was stopped.", "AbortError");
}

/** Waits `ms`, or fails right away when the caller gives up. */
function pause(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortReason(signal));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortReason(signal!));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

type Options = {
  fetcher?: (url: string, init: RequestInit) => Promise<Response>;
  backoff?: readonly number[];
};

export async function fetchWithWake(
  url: string,
  init: RequestInit,
  { fetcher = (u, i) => fetch(u, i), backoff = WAKE_BACKOFF_MS }: Options = {},
): Promise<Response> {
  let lastError: unknown;
  for (let i = 0; i < backoff.length; i++) {
    if (backoff[i] > 0) await pause(backoff[i], init.signal);
    const isLast = i === backoff.length - 1;
    try {
      const res = await fetcher(url, init);
      const tryAgain = isGetLike(init) && NOT_READY.has(res.status);
      if (!tryAgain || isLast) return res;
    } catch (error) {
      // Stopped on purpose (the Stop button, or the page is gone): nothing to wake up.
      if (isLast || init.signal?.aborted) throw error;
      lastError = error;
    }
  }
  throw lastError;
}
