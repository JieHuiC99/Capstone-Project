import * as DocumentPicker from "expo-document-picker";
import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { Platform, Share, StyleSheet, Text, View } from "react-native";

import { FadeUp } from "@/components/motion";
import { Body, Button, Card, Chip, EmptyState, ErrorMessage, Eyebrow, Field, PressCard, Screen } from "@/components/ui";
import { exportCsv, importDeck, listCards, type CardFilter, type CardPage } from "@/lib/anki";
import { errorMessage } from "@/lib/api";
import { describeNextDue } from "@/lib/reviews";
import { fonts, palette, type } from "@/theme";

const MISTAKE_TAG = "mistake";

const STATES: { value: NonNullable<CardFilter["state"]>; label: string }[] = [
  { value: "new", label: "New" },
  { value: "learning", label: "Learning" },
  { value: "review", label: "Review" },
  { value: "relearning", label: "Relearning" },
];

/** FR-FSRS-09/12: browse, search and filter every card; import an Anki deck or export CSV. */
export default function CardBrowser() {
  // `?tag=mistake` opens the learner's mistake cards (linked from the chat feedback, FR-FSRS-06).
  const params = useLocalSearchParams<{ tag?: string }>();
  const [filter, setFilter] = useState<CardFilter>({ page: 1, tag: params.tag || undefined });
  const [query, setQuery] = useState("");
  const [data, setData] = useState<CardPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback((next: CardFilter) => {
    setError(null);
    listCards(next)
      .then(setData)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  useFocusEffect(
    useCallback(() => {
      load(filter);
    }, [filter, load]),
  );

  const apply = (changes: Partial<CardFilter>) => setFilter((f) => ({ ...f, ...changes, page: changes.page ?? 1 }));

  async function pickAndImport() {
    setMessage(null);
    setError(null);
    const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
    if (picked.canceled || !picked.assets[0]) return;
    setBusy(true);
    try {
      const result = await importDeck(picked.assets[0]);
      setMessage(
        `${result.created} new note${result.created === 1 ? "" : "s"} imported` +
          (result.already_imported ? ` (${result.already_imported} were already here)` : "") +
          ". They join your reviews at your new-cards-per-day pace.",
      );
      load(filter);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function exportCards() {
    setError(null);
    try {
      const csv = await exportCsv();
      if (Platform.OS === "web") {
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = "lotl-cards.csv";
        a.click();
        URL.revokeObjectURL(url);
      } else {
        await Share.share({ title: "lotl-cards.csv", message: csv });
      }
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Screen>
      <FadeUp>
        <Eyebrow>Browse</Eyebrow>
        <Text style={type.h1}>Your cards</Text>
        <Body>Search, check how well you know a word, suspend or reset it.</Body>
      </FadeUp>

      <Field
        label="Search"
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={() => apply({ q: query.trim() || undefined })}
        returnKeyType="search"
        placeholder="Word, reading or meaning"
      />
      <View style={styles.chips}>
        <Chip label="All" selected={!filter.state && !filter.tag && !filter.suspended} onPress={() => setFilter({ page: 1, q: filter.q })} />
        {STATES.map((s) => (
          <Chip key={s.value} label={s.label} selected={filter.state === s.value} onPress={() => apply({ state: s.value, tag: undefined, suspended: false })} />
        ))}
        <Chip label="Suspended" selected={!!filter.suspended} onPress={() => apply({ suspended: true, state: undefined, tag: undefined })} />
        <Chip label="Leeches" tone="sun" selected={filter.tag === "leech"} onPress={() => apply({ tag: "leech", state: undefined, suspended: false })} />
        <Chip label="My mistakes" icon="construct-outline" tone="turquoise" selected={filter.tag === MISTAKE_TAG} onPress={() => apply({ tag: MISTAKE_TAG, state: undefined, suspended: false })} />
      </View>
      {filter.tag === MISTAKE_TAG ? (
        <Card>
          <Text style={type.bodyStrong}>Cards made from your own mistakes</Text>
          <Body>
            When the grammar rules spot an error in a chat or roleplay message, your sentence becomes a "Fix the
            sentence" card. FSRS schedules it like any other card, so the fix comes back just before you would forget it.
          </Body>
          {data?.count ? (
            <Button
              title="Practise these now"
              icon="play"
              onPress={() => router.push(`/review?custom=tag&tag=${MISTAKE_TAG}` as Href)}
            />
          ) : null}
        </Card>
      ) : null}
      {data?.tags.filter((t) => t !== "leech" && t !== MISTAKE_TAG).length ? (
        <View style={styles.chips}>
          {data.tags
            .filter((t) => t !== "leech" && t !== MISTAKE_TAG)
            .map((t) => (
              <Chip key={t} label={t.replace(/^import:/, "Deck: ")} selected={filter.tag === t} onPress={() => apply({ tag: t })} />
            ))}
        </View>
      ) : null}

      <ErrorMessage message={error} />
      {message ? <Text style={styles.message}>{message}</Text> : null}

      {data ? (
        <>
          <Text style={type.micro}>
            {data.count} card{data.count === 1 ? "" : "s"}
            {data.pages > 1 ? ` · page ${data.page} of ${data.pages}` : ""}
          </Text>
          {data.cards.length === 0 && filter.tag === MISTAKE_TAG ? (
            <EmptyState
              title="No mistake cards yet"
              body="Chat or role-play with Lotl: grammar errors the rules catch become cards here."
              emotion="happy"
            />
          ) : data.cards.length === 0 ? (
            <EmptyState title="No cards match" body="Try another filter, or import a deck below." emotion="confused" />
          ) : (
            data.cards.map((c) => (
              <PressCard key={c.id} onPress={() => router.push(`/card/${c.id}` as Href)} accessibilityLabel={`${c.expression}, ${c.meaning}`}>
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.word}>{c.expression}</Text>
                    <Text style={type.micro}>
                      {[c.reading, c.meaning].filter(Boolean).join(" · ")}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={styles.state}>
                      {c.suspended ? "Suspended" : c.last_review ? ["", "Learning", "Review", "Relearning"][c.state] : "New"}
                    </Text>
                    {!c.suspended && c.last_review ? <Text style={type.micro}>due {describeNextDue(c.due)}</Text> : null}
                  </View>
                </View>
              </PressCard>
            ))
          )}
          {data.pages > 1 ? (
            <View style={styles.chips}>
              <Chip label="Previous" onPress={() => data.page > 1 && apply({ page: data.page - 1 })} />
              <Chip label="Next" onPress={() => data.page < data.pages && apply({ page: data.page + 1 })} />
            </View>
          ) : null}
        </>
      ) : null}

      <Card style={{ gap: 10 }}>
        <Text style={styles.word}>Bring your own deck</Text>
        <Body>Import an Anki deck (.apkg) or a CSV/text file: first column the word, second the meaning, optional third the reading.</Body>
        <Button title="Import deck" icon="cloud-upload-outline" onPress={pickAndImport} loading={busy} />
        <Button title="Export my cards (CSV)" variant="secondary" icon="download-outline" onPress={exportCards} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  word: { fontFamily: fonts.bold, fontSize: 17, color: palette.ink },
  state: { fontFamily: fonts.semibold, fontSize: 13, color: palette.roseDeep },
  message: { fontFamily: fonts.semibold, color: palette.success },
});
