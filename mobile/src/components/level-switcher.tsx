import { useState } from "react";

import { Dropdown } from "@/components/dropdown";
import { levelOptions, SHORT_LEVEL, type Level } from "@/lib/profile";
import { useProfile } from "@/providers/profile-provider";

/**
 * FR-LANG-06: the learner's level as a dropdown next to the language (laptop top bar and phone
 * Home header). The course's two levels can be chosen; the exam's higher levels are listed
 * locked, with what to finish first.
 */
export function LevelSwitcher({ tone = "light" }: { tone?: "bar" | "light" }) {
  const { profile, update } = useProfile();
  const [busy, setBusy] = useState(false);
  if (!profile?.level) return null;
  const current = profile.level;

  async function choose(value: string) {
    if (value === current || busy) return;
    setBusy(true);
    try {
      await update({ level: value as Level });
    } catch {
      // The profile keeps its level; the dropdown still shows it.
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dropdown
      testID="level-switcher"
      accessibilityLabel="Your level"
      value={current as string}
      label={SHORT_LEVEL[current] ?? current}
      options={levelOptions(profile.target_language)}
      onSelect={(v) => void choose(v)}
      tone={tone}
      busy={busy}
    />
  );
}
