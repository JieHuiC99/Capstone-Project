import { useCallback, useMemo, useRef, useState } from "react";

import { ApiError, errorMessage } from "@/lib/api";
import type { Profile, ProfileChanges } from "@/lib/profile";

export type SaveState = { state: "idle" | "saving" | "saved" | "error"; message?: string };

/** The message to show under a setting when the server refuses it (field errors first). */
export function saveErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const first = Object.values(error.fieldErrors)[0]?.[0];
    return first ?? error.message;
  }
  return errorMessage(error);
}

/**
 * Profile settings that save themselves (Phase 6): each change goes to the server at once, the
 * screen shows the new value straight away (`view`) and each group of settings has its own inline
 * "Saving… / Saved / Couldn't save" state. If the server refuses a change the old value comes back.
 */
export function useProfileSave(
  profile: Profile | null,
  update: (changes: ProfileChanges) => Promise<Profile>,
) {
  const [pending, setPending] = useState<ProfileChanges>({});
  const [status, setStatus] = useState<Record<string, SaveState>>({});
  const latest = useRef<ProfileChanges>({});

  const save = useCallback(
    async (group: string, changes: ProfileChanges): Promise<boolean> => {
      latest.current = { ...latest.current, ...changes };
      setPending((p) => ({ ...p, ...changes }));
      setStatus((s) => ({ ...s, [group]: { state: "saving" } }));
      try {
        await update(changes);
        setStatus((s) => ({ ...s, [group]: { state: "saved" } }));
        return true;
      } catch (e) {
        setStatus((s) => ({ ...s, [group]: { state: "error", message: saveErrorMessage(e) } }));
        return false;
      } finally {
        // The saved profile now holds the value; on failure the old one returns. Keep a newer
        // change to the same setting that was made while this one was in flight.
        setPending((p) => {
          const next = { ...p } as Record<string, unknown>;
          for (const key of Object.keys(changes)) {
            if (JSON.stringify(latest.current[key as keyof ProfileChanges]) === JSON.stringify(changes[key as keyof ProfileChanges])) {
              delete next[key];
              delete latest.current[key as keyof ProfileChanges];
            }
          }
          return next as ProfileChanges;
        });
      }
    },
    [update],
  );

  const view = useMemo(() => (profile ? ({ ...profile, ...pending } as Profile) : null), [profile, pending]);
  return { view, save, status };
}
