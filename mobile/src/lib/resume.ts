import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";

type Saved = { index: number; done: number[] };

/** Pure helper (tested): a saved place, kept inside the current list. */
export function restore(raw: string | null, total: number): Saved {
  try {
    const data = JSON.parse(raw ?? "") as Partial<Saved>;
    const index = Number.isInteger(data.index) && total > 0 ? (data.index as number) % total : 0;
    const done = Array.isArray(data.done) ? data.done.filter((id) => Number.isInteger(id)) : [];
    return { index, done };
  } catch {
    return { index: 0, done: [] };
  }
}

/**
 * 13 Dec: Shadowing and Listening start where the learner left off, and count the sentences
 * finished, on this device and per course (`key` includes the course language). Nothing is
 * sent anywhere.
 */
export function useResume(key: string, total: number) {
  const [state, setState] = useState<Saved | null>(null);

  useEffect(() => {
    if (!total) return;
    let active = true;
    AsyncStorage.getItem(key)
      .catch(() => null)
      .then((raw) => active && setState(restore(raw, total)));
    return () => {
      active = false;
    };
  }, [key, total]);

  const save = useCallback(
    (next: Saved) => {
      setState(next);
      void AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => undefined);
    },
    [key],
  );

  const index = state?.index ?? 0;
  const done = state?.done ?? [];
  return {
    ready: state !== null || !total,
    index,
    doneCount: done.length,
    move: (step: number) => save({ index: (index + step + total) % total, done }),
    markDone: (id: number) => !done.includes(id) && save({ index, done: [...done, id] }),
  };
}
