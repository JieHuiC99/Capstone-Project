import { CameraView, useCameraPermissions } from "expo-camera";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";

import { FadeUp } from "@/components/motion";
import { Body, Button, Card, Chip, ErrorMessage, Eyebrow, Field, Screen } from "@/components/ui";
import { ApiError, errorMessage } from "@/lib/api";
import { createRoom, joinRoom, listTopics, type TopicsResponse } from "@/lib/live";
import { parseRoomCode } from "@/lib/live-room";
import { fonts, palette, type } from "@/theme";

type Choice = { kind: "topic" | "roleplay"; slug: string };

/** FR-LIVE-01: open a room (topic or roleplay card) or join one by code or QR. */
export default function LiveStartScreen() {
  const params = useLocalSearchParams<{ tutor_link?: string; learner?: string; code?: string }>();
  const tutorLink = params.tutor_link ? Number(params.tutor_link) : undefined;
  const [topics, setTopics] = useState<TopicsResponse | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [retry, setRetry] = useState(0); // "Try again" when the topics did not load

  useEffect(() => {
    listTopics()
      .then((t) => {
        setTopics(t);
        const first = t.topics[0];
        if (first) setChoice({ kind: "topic", slug: first.slug });
      })
      .catch((e) => setError(errorMessage(e)));
  }, [retry]);

  // Opened from a room's QR code (a join link): join straight away, once.
  const linked = useRef(false);
  useEffect(() => {
    if (params.code && !linked.current) {
      linked.current = true;
      setCode(params.code);
      void join(params.code);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.code]);

  async function open() {
    setBusy(true);
    setError(null);
    try {
      const room = await createRoom({
        ...(choice?.kind === "roleplay" ? { scenario: choice.slug } : { topic: choice?.slug ?? "" }),
        ...(tutorLink ? { mode: "tutor" as const, tutor_link: tutorLink } : {}),
      });
      router.replace(`/live/${room.id}` as Href);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function join(input: string) {
    const parsed = parseRoomCode(input);
    if (!parsed) {
      setError("That is not a room code. It has 6 letters and digits, for example AB2CD3.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const room = await joinRoom(parsed);
      router.replace(`/live/${room.id}` as Href);
    } catch (e) {
      // Only a 404 means a wrong or expired code; otherwise show the real reason.
      const status = e instanceof ApiError ? e.status : 0;
      setError(
        status === 404
          ? "No open room has that code. Check the code, or ask for a new one (codes last 15 minutes)."
          : errorMessage(e),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <FadeUp>
        <Eyebrow>Live</Eyebrow>
        <Text style={type.h1}>{tutorLink ? `Live session${params.learner ? ` with ${params.learner}` : ""}` : "Talk live with a partner"}</Text>
        <Body>
          Two people talk in the language they are learning, by text or by voice. Lotl gives the topic, a hint when you
          go quiet, and private tips; it never joins the conversation.
        </Body>
      </FadeUp>
      <ErrorMessage
        message={error}
        onRetry={topics ? undefined : () => { setError(null); setRetry((n) => n + 1); }}
      />

      <Card style={{ gap: 10 }}>
        <Text style={type.h2}>Start a room</Text>
        {topics ? (
          <>
            <Text style={styles.label}>Topic ({topics.level})</Text>
            <View style={styles.chips}>
              {topics.topics.map((t) => (
                <Chip
                  key={t.slug}
                  label={t.title_en && t.title !== t.title_en ? `${t.title} · ${t.title_en}` : t.title}
                  selected={choice?.kind === "topic" && choice.slug === t.slug}
                  onPress={() => setChoice({ kind: "topic", slug: t.slug })}
                />
              ))}
            </View>
            {topics.roleplays.length ? (
              <>
                <Text style={styles.label}>Or a roleplay</Text>
                <View style={styles.chips}>
                  {topics.roleplays.map((r) => (
                    <Chip
                      key={r.slug}
                      tone="turquoise"
                      label={r.title}
                      selected={choice?.kind === "roleplay" && choice.slug === r.slug}
                      onPress={() => setChoice({ kind: "roleplay", slug: r.slug })}
                    />
                  ))}
                </View>
              </>
            ) : null}
          </>
        ) : (
          <Body>{error ? "The topics did not load." : "Loading topics…"}</Body>
        )}
        <Button title="Open a room" icon="radio-outline" onPress={() => void open()} loading={busy} disabled={!topics} />
      </Card>

      {tutorLink ? null : (
        <Card style={{ gap: 10 }}>
          <Text style={type.h2}>Join a room</Text>
          <Field
            label="Room code"
            value={code}
            onChangeText={setCode}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={12}
            placeholder="AB2CD3"
          />
          <Button title="Join" variant="secondary" onPress={() => void join(code)} disabled={!code.trim() || busy} />
          {Platform.OS !== "web" ? (
            scanning ? (
              <Scanner onCode={(text) => { setScanning(false); void join(text); }} onCancel={() => setScanning(false)} />
            ) : (
              <Button title="Scan the QR code" variant="secondary" icon="qr-code-outline" onPress={() => setScanning(true)} />
            )
          ) : null}
        </Card>
      )}
    </Screen>
  );
}

function Scanner({ onCode, onCancel }: { onCode: (text: string) => void; onCancel: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const done = useRef(false);
  if (!permission) return null;
  if (!permission.granted) {
    return (
      <View style={{ gap: 8 }}>
        <Body>Lotl needs the camera to read the room's QR code. Nothing is recorded or stored.</Body>
        <Button title="Allow the camera" onPress={() => void requestPermission()} />
        <Button title="Cancel" variant="secondary" onPress={onCancel} />
      </View>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <CameraView
        style={styles.camera}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={({ data }) => {
          if (done.current || !parseRoomCode(data)) return;
          done.current = true;
          onCode(data);
        }}
      />
      <Button title="Cancel" variant="secondary" onPress={onCancel} />
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: fonts.bold, fontSize: 13, color: palette.muted },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  camera: { width: "100%", aspectRatio: 1, borderRadius: 16, overflow: "hidden" },
});
