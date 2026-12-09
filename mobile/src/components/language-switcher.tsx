import { useEffect, useState } from "react";

import { Dropdown, type DropdownOption } from "@/components/dropdown";
import { getLanguages, NATIVE_NAME, type LanguageInfo } from "@/lib/languages";
import type { LanguageCode } from "@/lib/profile";
import { useProfile } from "@/providers/profile-provider";

/** Pure helper (tested): the languages to list, the ones already studied first. */
export function languageOptions(
  offered: LanguageInfo[] | null,
  studied: LanguageCode[],
  current: LanguageCode,
): DropdownOption<LanguageCode>[] {
  // Without the server's list, offer what the learner already studies.
  const codes = offered
    ? offered.filter((l) => l.available || l.code === current).map((l) => l.code)
    : studied.includes(current)
      ? studied
      : [...studied, current];
  const ordered = [...codes].sort((a, b) => Number(!studied.includes(a)) - Number(!studied.includes(b)));
  return ordered.map((code) => {
    const info = offered?.find((l) => l.code === code);
    const name = info?.name ?? code;
    return {
      value: code,
      label: NATIVE_NAME[code] ?? name,
      detail: studied.includes(code) ? `${name} · your progress is kept` : `${name} · new: choose a level`,
    };
  });
}

/**
 * FR-LANG-05: the language being learnt, as a dropdown in the laptop top bar and the phone Home
 * header (GET /api/languages/). Choosing one switches everything (cards, chat, stats) to it.
 * Progress is stored per language on the server and each language's level is remembered, so
 * switching back never resets anything; a language never studied asks for its level first.
 */
export function LanguageSwitcher({ tone = "light" }: { tone?: "bar" | "light" }) {
  const { profile, update } = useProfile();
  const [busy, setBusy] = useState(false);
  const [offered, setOffered] = useState<LanguageInfo[] | null>(null);
  useEffect(() => {
    getLanguages()
      .then(setOffered)
      .catch(() => setOffered(null));
  }, []);
  if (!profile) return null;
  const studied = profile.studied_languages?.length ? profile.studied_languages : [profile.target_language];
  const options = languageOptions(offered, studied, profile.target_language);
  if (options.length < 2) return null; // one course and nothing else to choose

  async function choose(code: LanguageCode) {
    if (code === profile?.target_language || busy) return;
    setBusy(true);
    try {
      await update({ target_language: code });
    } catch {
      // The profile stays on the current language; the dropdown still shows it.
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dropdown
      testID="language-switcher"
      accessibilityLabel="Language you are learning"
      value={profile.target_language}
      options={options}
      onSelect={(code) => void choose(code)}
      tone={tone}
      busy={busy}
    />
  );
}
