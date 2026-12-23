"use client";

import { useEffect, useRef, useState } from "react";

import { getDocument, type Doc, type Passage } from "./api";

const WORKERS = 3;
const MAX_TRIES = 2;

/**
 * Fetches the passages of each document (a few at a time) so the map can show
 * the first words of a dot and the library can draw a preview. A document that
 * cannot be read is tried once more on a later refresh, then left without text.
 */
export function useDetails(docs: Doc[]): Record<string, Passage[] | undefined> {
  const [details, setDetails] = useState<Record<string, Passage[] | undefined>>({});
  const inFlight = useRef(new Set<string>());
  const loaded = useRef(new Set<string>());
  const tries = useRef(new Map<string, number>());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const todo = docs.filter(
      (d) => !loaded.current.has(d.id) && !inFlight.current.has(d.id) && (tries.current.get(d.id) ?? 0) < MAX_TRIES,
    );
    if (todo.length === 0) return;
    for (const d of todo) inFlight.current.add(d.id);
    let next = 0;
    async function worker() {
      while (next < todo.length) {
        const doc = todo[next++];
        const res = await getDocument(doc.id);
        inFlight.current.delete(doc.id);
        if (!mounted.current) return;
        if (res.ok) {
          loaded.current.add(doc.id);
          setDetails((prev) => ({ ...prev, [doc.id]: res.value.passages }));
        } else {
          tries.current.set(doc.id, (tries.current.get(doc.id) ?? 0) + 1);
        }
      }
    }
    for (let i = 0; i < Math.min(WORKERS, todo.length); i++) void worker();
  }, [docs]);

  return details;
}
