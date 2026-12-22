import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { Lotl } from "@/components/lotl";
import { FadeUp } from "@/components/motion";
import { Body, Button, Card, ChoiceGroup, ErrorMessage, Eyebrow, Field, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { onboardingLanguage } from "@/lib/journey";
import { ALPHABET, getLanguages, NATIVE_NAME, SCRIPT_GUIDE, type LanguageInfo } from "@/lib/languages";
import { LEVELS_BY_LANGUAGE, type LanguageCode, type Level } from "@/lib/profile";
import { LANGUAGE_NAMES } from "@/lib/speech";
import { useProfile } from "@/providers/profile-provider";
import { type } from "@/theme";

const LEVEL_ICON = ["leaf-outline", "flower-outline"] as const; // first and second level

/** Japanese keeps its own wording; Korean and Mandarin ask about Hangul and pinyin. */
function alphabetOptions(language: LanguageCode) {
  const { title, name, glyph } = ALPHABET[language];
  return [
    {
      value: "yes" as const,
      label: language === "ja" ? "Yes, I can read hiragana" : `Yes, I can read ${title}`,
      description: "Start with words straight away.",
      icon: "checkmark-circle-outline" as const,
    },
    {
      value: "no" as const,
      label: language === "ja" ? "Not yet: teach me hiragana & katakana first" : `Not yet: teach me ${name} first`,
      description:
        (language === "ja" ? "Learn hiragana and katakana first, then words." : `Learn the ${name} first, then words.`) +
        " Lotl will also show romanised reading (English letters) everywhere until you are ready.",
      glyph,
    },
  ];
}

/** FR-AUTH-03: first-run onboarding asks for the level (and, for beginners, the alphabet first). */
export default function OnboardingScreen() {
  const { profile, update } = useProfile();
  const [level, setLevel] = useState<Level | undefined>(undefined);
  // A new learner picks the language first; nothing is assumed (14 Dec feedback).
  const [chosen, setChosen] = useState<LanguageCode | undefined>(() => onboardingLanguage(profile));
  const [offered, setOffered] = useState<LanguageInfo[] | null>(null);
  useEffect(() => {
    getLanguages()
      .then(setOffered)
      .catch(() => setOffered(null));
  }, []);
  const languageChoices = (offered?.filter((l) => l.available) ?? [{ code: "ja", name: "Japanese" }]).map((l) => ({
    value: l.code as LanguageCode,
    label: NATIVE_NAME[l.code as LanguageCode] ?? l.name,
    description: SCRIPT_GUIDE[l.code as LanguageCode]
      ? `${l.name}: ${SCRIPT_GUIDE[l.code as LanguageCode]!.alphabet}`
      : l.name,
  }));
  const language: LanguageCode = chosen ?? "ja";
  const levels = LEVELS_BY_LANGUAGE[language];
  const asksAlphabet = language !== "en"; // English has no alphabet lessons
  const [readsKana, setReadsKana] = useState<"yes" | "no" | undefined>(undefined);
  const [name, setName] = useState(profile?.display_name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setError(null);
    if (!chosen) return setError("Choose the language you want to learn.");
    if (!level) return setError("Choose your level to continue.");
    if (asksAlphabet && !readsKana) {
      return setError(`Tell us whether you can read ${language === "ja" ? "hiragana" : ALPHABET[language].title} yet.`);
    }
    setBusy(true);
    try {
      // Once the profile has a level, the navigator moves on to the walkthrough.
      // A beginner who cannot read the writing yet gets the reading aid (romaji, romanization or
      // pinyin) switched on everywhere; they can turn it off in the profile or on any screen.
      const beginner = readsKana === "no";
      await update({
        target_language: chosen,
        level,
        display_name: name.trim(),
        study_kana: beginner,
        ...(beginner && chosen !== "en"
          ? { romanization: { ...(profile?.romanization ?? {}), [chosen]: true }, ...(chosen === "ja" || chosen === "zh" ? { show_furigana: true } : {}) }
          : {}),
      });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <FadeUp style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Eyebrow>Step 1 of 2</Eyebrow>
          <Text style={type.h1}>Let&apos;s set your goal</Text>
        </View>
        <Lotl emotion="happy" size="md" decorative />
      </FadeUp>
      <Text style={type.h2}>Which language do you want to learn?</Text>
      <ChoiceGroup
        options={languageChoices}
        value={chosen}
        onChange={(code) => {
          setChosen(code);
          setLevel(undefined);
          setReadsKana(undefined);
        }}
      />
      {chosen ? (
        <Body>
          Choose the level you are working towards. Your practice and flashcards will match it. You can
          change this later in your profile.
        </Body>
      ) : null}
      {chosen ? (
      <ChoiceGroup
        options={levels.map((l, i) => ({ ...l, icon: LEVEL_ICON[i] ?? LEVEL_ICON[1] }))}
        value={level}
        onChange={setLevel}
      />
      ) : null}
      {chosen && asksAlphabet ? (
        <>
          {SCRIPT_GUIDE[chosen] ? (
            <Card>
              <Text style={type.h3}>New to {LANGUAGE_NAMES[chosen]}? Here is what these words mean</Text>
              <Body>{SCRIPT_GUIDE[chosen]!.writing}</Body>
              <Body>{SCRIPT_GUIDE[chosen]!.reading}</Body>
            </Card>
          ) : null}
          <FadeUp index={3}>
            <Text style={type.h2}>Can you read {language === "ja" ? "hiragana" : ALPHABET[language].title} yet?</Text>
          </FadeUp>
          <ChoiceGroup options={alphabetOptions(language)} value={readsKana} onChange={setReadsKana} />
        </>
      ) : null}
      <FadeUp index={5}>
        <Card>
          <Field
            label="What should we call you? (optional)"
            value={name}
            onChangeText={setName}
            maxLength={50}
            autoComplete="name"
          />
        </Card>
      </FadeUp>
      <ErrorMessage message={error} />
      <Button title="Start learning" onPress={save} loading={busy} />
    </Screen>
  );
}
