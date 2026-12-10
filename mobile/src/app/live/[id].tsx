import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams, useNavigation, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Lotl } from "@/components/lotl";
import { PressableScale, TypingDots } from "@/components/motion";
import { QrCode } from "@/components/qr-code";
import { RecordButton } from "@/components/record-button";
import { Backdrop, Body, Button, Card, CenteredLoading, Chip, ErrorMessage, Eyebrow } from "@/components/ui";
import { useVoiceRecorder } from "@/hooks/use-voice-recorder";
import { errorMessage } from "@/lib/api";
import { addWord } from "@/lib/chat";
import { useFeatures } from "@/lib/features";
import {
  consent,
  endRoom,
  getHint,
  getRoom,
  liveApi,
  postLatency,
  recogniseVoice,
  sendVoiceTurn,
  tutorPanel,
  type Hint,
  type LiveMessage,
  type RoomState,
} from "@/lib/live";
import {
  emptyLog,
  fail,
  hintDue,
  newClientId,
  queue,
  receive,
  RETRYABLE,
  retry,
  toResend,
  type Outgoing,
  type RoomLog,
} from "@/lib/live-room";
import {
  echoText,
  INTERVAL_MS,
  MEASURED,
  parseEcho,
  parsePing,
  pingText,
  SETTLE_MS,
  summarize,
  WARM_UP,
} from "@/lib/live-measure";
import { supabaseTransport } from "@/lib/live-realtime";
import { LiveChannel } from "@/lib/live-socket";
import { deviceInfo, reportTiming } from "@/lib/voice";
import { readTokens, type ReadToken } from "@/lib/reading";
import { LOCALES, speakIn } from "@/lib/speech";
import { fonts, gradients, palette, type } from "@/theme";

const TYPING_SHOW_MS = 3000;
const TYPING_SEND_MS = 2000;

/** FR-LIVE-01..04: waiting room, consent, then the live conversation. */
export default function LiveRoomScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    () =>
      getRoom(id)
        .then(setRoom)
        .catch((e) => setError(errorMessage(e))),
    [id],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // While waiting (partner joining, both consenting), check the room every 2 s.
  useEffect(() => {
    if (room?.status !== "waiting") return;
    const timer = setInterval(() => void refresh(), 2000);
    return () => clearInterval(timer);
  }, [room?.status, refresh]);

  useEffect(() => {
    if (room?.status === "ended") router.replace(`/live/summary/${id}` as Href);
  }, [room?.status, id]);

  if (!room) {
    return error ? (
      <Backdrop>
        <View style={{ padding: 20 }}>
          <ErrorMessage message={error} />
        </View>
      </Backdrop>
    ) : (
      <CenteredLoading label="Opening the room…" />
    );
  }
  if (room.status === "waiting") return <Waiting room={room} onChange={setRoom} />;
  if (room.status === "ended") return <CenteredLoading label="Opening your summary…" />;
  return <Conversation room={room} onEnded={() => router.replace(`/live/summary/${id}` as Href)} />;
}

function Waiting({ room, onChange }: { room: RoomState; onChange: (r: RoomState) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const me = room.members.find((m) => m.you);
  const partner = room.members.find((m) => !m.you);
  const agree = async () => {
    setBusy(true);
    try {
      onChange(await consent(room.id));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Backdrop>
      <ScrollView contentContainerStyle={styles.page}>
        <Eyebrow>Live room</Eyebrow>
        <Text style={type.h1}>{partner ? `With ${partner.name}` : "Waiting for your partner"}</Text>
        <TopicCard room={room} />
        {!partner && room.code ? (
          <Card style={styles.codeCard}>
            <Body>Your partner scans this QR code with their phone camera, or opens Learn → Talk live and types the code:</Body>
            <QrCode value={joinLink(room.code) ?? room.qr_text ?? room.code} size={200} />
            <Text style={styles.code} accessibilityLabel={`Room code ${room.code.split("").join(" ")}`}>
              {room.code}
            </Text>
            <Text style={type.micro}>The code works for 15 minutes.</Text>
          </Card>
        ) : null}
        {partner ? (
          <Card style={{ gap: 10 }}>
            <Text style={type.h2}>Before you start</Text>
            <Body>
              You and {partner.name} will both see everything written or said in this room. Spoken turns are turned into
              text; the recordings are not kept. The conversation stays for 30 days so you can see your summary, then it is
              deleted. You can remove your spoken turns any time (Profile → Delete voice data).
            </Body>
            <View style={styles.memberRow}>
              {room.members.map((m) => (
                <Chip
                  key={m.role}
                  icon={m.consented ? "checkmark-circle" : "time-outline"}
                  tone={m.consented ? "turquoise" : "rose"}
                  label={`${m.you ? "You" : m.name}: ${m.consented ? "agreed" : "not yet"}`}
                />
              ))}
            </View>
            <ErrorMessage message={error} />
            {me?.consented ? (
              <Body>Waiting for {partner.name} to agree…</Body>
            ) : (
              <Button title="I agree, start talking" onPress={() => void agree()} loading={busy} />
            )}
          </Card>
        ) : null}
      </ScrollView>
    </Backdrop>
  );
}

function TopicCard({ room, onLongPress }: { room: RoomState; onLongPress?: () => void }) {
  const t = room.topic;
  return (
    <Pressable onLongPress={onLongPress} delayLongPress={800} disabled={!onLongPress}>
    <Card tint={palette.turquoiseSoft} style={{ gap: 4 }}>
      <Text style={styles.topicKind}>{t.kind === "roleplay" ? "Roleplay" : "Topic"} · {room.level}</Text>
      <Text style={type.h2}>
        {t.title}
        {t.title_en && t.title_en !== t.title ? <Text style={type.body}>  {t.title_en}</Text> : null}
      </Text>
      {t.opener ? <Text style={styles.opener}>{t.opener}</Text> : null}
      {t.opener_en ? <Text style={type.micro}>{t.opener_en}</Text> : null}
    </Card>
    </Pressable>
  );
}

function Conversation({ room, onEnded }: { room: RoomState; onEnded: () => void }) {
  const features = useFeatures();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const locale = LOCALES[room.language] ?? "en-US";
  const [log, setLog] = useState<RoomLog>(emptyLog());
  const logRef = useRef(log);
  const [connection, setConnection] = useState<string>("connecting");
  const [draft, setDraft] = useState("");
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [hint, setHint] = useState<Hint | null>(null);
  const [panel, setPanel] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [heard, setHeard] = useState<{ attemptId: number; text: string } | null>(null);
  const socket = useRef<LiveChannel | null>(null);
  const lastActivity = useRef(Date.now());
  const lastHintAt = useRef(-1);
  const hintIndex = useRef(0);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSent = useRef(0);
  const list = useRef<FlatList<LiveMessage | Outgoing>>(null);
  const partner = room.members.find((m) => !m.you);
  // Measure mode (NFR-PERF-05): ?measure=1, or a long press on the topic card.
  const [measure, setMeasure] = useState(useLocalSearchParams<{ measure?: string }>().measure === "1");
  const measureRef = useRef(measure);
  const [measuring, setMeasuring] = useState<string | null>(null);
  const run = useRef<{ id: string; sentAt: Map<number, number>; echoAt: Map<number, number> } | null>(null);
  const echoed = useRef(new Set<number>());

  useEffect(() => {
    measureRef.current = measure;
  }, [measure]);

  const update = useCallback((next: (l: RoomLog) => RoomLog) => {
    logRef.current = next(logRef.current);
    setLog(logRef.current);
  }, []);

  const flushOutbox = useCallback(() => {
    for (const o of toResend(logRef.current)) {
      if (!socket.current?.send(o.text, o.clientMsgId)) return;
    }
  }, []);

  // "End" sits in the header, so the message bar keeps its room for typing on a small phone.
  const endRef = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    navigation.setOptions({
      title: partner ? `Live with ${partner.name}` : "Live room",
      headerRight: () => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="End the room"
          onPress={() => void endRef.current()}
          hitSlop={8}
          style={styles.endButton}
        >
          <Ionicons name="stop-circle-outline" size={18} color={palette.danger} />
          <Text style={styles.endText}>End</Text>
        </Pressable>
      ),
    });
    return () => navigation.setOptions({ headerRight: undefined });
  }, [navigation, partner]);

  useEffect(() => {
    const s = new LiveChannel({
      room: room.id,
      api: liveApi,
      transport: supabaseTransport(),
      // The whole transcript on the first join (at most 200 messages), the gap after that.
      getLastSeq: () => logRef.current.lastSeq,
      onEvent: (e) => {
        switch (e.type) {
          case "status":
            setConnection(e.connection);
            return;
          case "joined":
            update((l) => receive(l, e.messages));
            flushOutbox();
            if (e.status === "ended") onEnded();
            return;
          case "message": {
            const arrived = Date.now();
            update((l) => receive(l, [e.message]));
            lastActivity.current = arrived;
            if (e.message.author !== "partner") return;
            setPartnerTyping(false);
            if (!measureRef.current) return;
            // Only live messages: pings in a replayed history are never answered.
            const echo = parseEcho(e.message.text);
            if (echo && run.current?.id === echo.run && !run.current.echoAt.has(echo.n)) {
              run.current.echoAt.set(echo.n, arrived);
              return;
            }
            const ping = parsePing(e.message.text);
            if (ping && !echoed.current.has(e.message.seq)) {
              echoed.current.add(e.message.seq);
              const clientMsgId = newClientId();
              const text = echoText(ping.n, ping.run);
              update((l) => queue(l, text, clientMsgId));
              socket.current?.send(text, clientMsgId);
            }
            return;
          }
          case "typing":
            setPartnerTyping(true);
            if (typingTimer.current) clearTimeout(typingTimer.current);
            typingTimer.current = setTimeout(() => setPartnerTyping(false), TYPING_SHOW_MS);
            return;
          case "room_status":
            if (e.status === "ended") onEnded();
            return;
          case "error":
            if (e.client_msg_id) {
              update((l) => fail(l, e.client_msg_id as string, RETRYABLE.has(e.code) ? "send_failed" : e.code));
            } else if (e.code === "not_member") {
              setError("You are not a member of this room.");
            } else if (e.code === "auth_failed") {
              setError("Your sign-in expired. Please sign in again.");
            }
            return;
          case "ack":
            return; // the message itself arrives as a "message" event
        }
      },
    });
    socket.current = s;
    s.start();
    return () => {
      s.stop();
      socket.current = null;
      if (typingTimer.current) clearTimeout(typingTimer.current);
    };
  }, [room.id, update, flushOutbox, onEnded]);

  // Lotl's hint after a silence (FR-LIVE-03): private, never part of the transcript.
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      if (!hintDue(lastActivity.current, lastHintAt.current, now, room.hint_after_seconds)) return;
      lastHintAt.current = now;
      getHint(room.id, hintIndex.current++)
        .then(setHint)
        .catch(() => undefined);
    }, 1000);
    return () => clearInterval(timer);
  }, [room.id, room.hint_after_seconds]);

  useEffect(() => {
    if (!room.tutor_panel) return;
    tutorPanel(room.id)
      .then(setPanel)
      .catch(() => setPanel(null));
  }, [room.id, room.tutor_panel]);

  function sendText() {
    const text = draft.trim();
    if (!text) return;
    const clientMsgId = newClientId();
    update((l) => queue(l, text, clientMsgId));
    setDraft("");
    setHint(null);
    lastActivity.current = Date.now();
    socket.current?.send(text, clientMsgId); // if offline, it stays in the outbox
  }

  function onDraft(text: string) {
    setDraft(text);
    lastActivity.current = Date.now();
    const now = Date.now();
    if (text && now - lastTypingSent.current > TYPING_SEND_MS) {
      lastTypingSent.current = now;
      socket.current?.typing();
    }
  }

  const recorder = useVoiceRecorder(async (take) => {
    setVoiceBusy(true);
    setError(null);
    setHint(null);
    lastActivity.current = Date.now();
    try {
      // Step 1: what did the recogniser hear? The speaker checks before anything is sent.
      const result = await recogniseVoice(room.id, take.uri);
      setHeard({ attemptId: result.attempt.id, text: result.transcript });
      // NFR-PERF-05: end of recording -> recognised text back on this device.
      void reportTiming(result.attempt.id, Date.now() - take.stoppedAt).catch(() => undefined);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setVoiceBusy(false);
    }
  });

  /** Step 2: send exactly what was heard; the channel tells the partner to fetch it. */
  async function sendHeard() {
    if (!heard) return;
    setVoiceBusy(true);
    try {
      const message = await sendVoiceTurn(room.id, heard.attemptId, newClientId());
      update((l) => receive(l, [message]));
      socket.current?.nudge();
      setHeard(null);
      lastActivity.current = Date.now();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setVoiceBusy(false);
    }
  }

  /** Send 5 warm-up + 50 pings, time the partner's automatic echoes, store the run. */
  async function measureDelay() {
    const current = { id: newClientId().slice(0, 8), sentAt: new Map<number, number>(), echoAt: new Map<number, number>() };
    run.current = current;
    const total = WARM_UP + MEASURED;
    for (let n = 0; n < total; n++) {
      setMeasuring(`Sending ${n + 1} of ${total}…`);
      const clientMsgId = newClientId();
      const text = pingText(n, current.id);
      update((l) => queue(l, text, clientMsgId));
      current.sentAt.set(n, Date.now());
      socket.current?.send(text, clientMsgId);
      await new Promise((r) => setTimeout(r, INTERVAL_MS));
    }
    setMeasuring("Waiting for the last answers…");
    await new Promise((r) => setTimeout(r, SETTLE_MS));
    const s = summarize(current.sentAt, current.echoAt);
    const path = `${Platform.OS === "web" ? "laptop web" : `${Platform.OS} app`} <-> partner`;
    try {
      if (s.samples.length) {
        await postLatency(room.id, { samples_ms: s.samples, sent: s.sent, lost: s.lost, path, device: deviceInfo() });
      }
      setMeasuring(
        `Round trip p50 ${s.p50 ?? "–"} ms, p90 ${s.p90 ?? "–"} ms (one-way about half) · ${s.samples.length}/${s.sent} answered, ${s.lost} lost · saved`,
      );
    } catch (e) {
      setMeasuring(`Measured, but not saved: ${errorMessage(e)}`);
    }
  }

  async function end() {
    try {
      await endRoom(room.id);
      socket.current?.nudge(); // the partner sees the room end straight away
      onEnded();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  endRef.current = end;
  const items: (LiveMessage | Outgoing)[] = [...log.messages, ...log.outbox];

  return (
    <Backdrop>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <FlatList
          ref={list}
          style={styles.flex}
          contentContainerStyle={styles.list}
          data={items}
          keyExtractor={(item) => ("seq" in item ? `s${item.seq}` : `o${item.clientMsgId}`)}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
          ListHeaderComponent={
            <View style={{ gap: 10 }}>
              <TopicCard room={room} onLongPress={() => setMeasure((m) => !m)} />
              {measure ? (
                <Card style={{ gap: 8 }}>
                  <Text style={type.h3}>Measure mode (delay study)</Text>
                  <Text style={type.micro}>
                    This device answers the partner's test pings automatically. One side taps Measure; keep both screens open
                    for about 1.5 minutes.
                  </Text>
                  {measuring ? <Text style={type.bodyStrong}>{measuring}</Text> : null}
                  <Button
                    title="Measure delay (55 pings)"
                    variant="secondary"
                    icon="speedometer-outline"
                    disabled={connection !== "open" || (measuring !== null && !measuring.includes("saved") && !measuring.includes("not saved"))}
                    onPress={() => void measureDelay()}
                  />
                </Card>
              ) : null}
              {panel ? <TutorPanel panel={panel} /> : null}
            </View>
          }
          renderItem={({ item }) =>
            "seq" in item ? (
              <Bubble message={item} locale={locale} />
            ) : (
              <PendingBubble
                item={item}
                onRetry={() => {
                  update((l) => retry(l, item.clientMsgId));
                  socket.current?.send(item.text, item.clientMsgId);
                }}
              />
            )
          }
          ListFooterComponent={
            partnerTyping ? (
              <View style={[styles.bubble, styles.partner, styles.typing]} accessibilityLabel={`${partner?.name ?? "Partner"} is typing`}>
                <TypingDots />
              </View>
            ) : undefined
          }
        />
        <View style={[styles.bottom, { paddingBottom: 12 + insets.bottom }]}>
          {connection !== "open" ? (
            <Text style={styles.notice}>{connection === "stopped" ? "Disconnected." : "Connecting…"}</Text>
          ) : null}
          {hint ? (
            <Pressable onPress={() => setHint(null)} style={styles.hint} accessibilityLabel="Lotl's hint, tap to close">
              <Lotl emotion="happy" size="sm" decorative />
              <View style={{ flex: 1 }}>
                {hint.text ? <Text style={styles.hintText}>{hint.text}</Text> : null}
                <Text style={type.micro}>{hint.en} (only you see this)</Text>
              </View>
            </Pressable>
          ) : null}
          <ErrorMessage message={error ?? recorder.error} />
          {heard ? (
            <View style={styles.heard} accessibilityLiveRegion="polite">
              <Text style={type.micro}>Lotl heard (only you see this until you send):</Text>
              <Text style={styles.heardText}>{heard.text}</Text>
              <Text style={type.micro}>Not what you said? Try again: clearer speech is recognised better.</Text>
              <View style={styles.heardRow}>
                <Button title="Send" icon="send-outline" onPress={() => void sendHeard()} loading={voiceBusy} />
                <Button
                  title="Try again"
                  variant="secondary"
                  icon="refresh-outline"
                  onPress={() => {
                    setHeard(null);
                    void recorder.toggle();
                  }}
                />
              </View>
            </View>
          ) : null}
          <View style={styles.inputRow}>
            {features.speech_input && room.voice_available && !heard ? (
              <RecordButton
                compact
                recording={recorder.isRecording}
                busy={recorder.isBusy || voiceBusy}
                seconds={recorder.seconds}
                level={recorder.level}
                onPress={() => void recorder.toggle()}
              />
            ) : null}
            <TextInput
              style={styles.input}
              value={draft}
              onChangeText={onDraft}
              placeholder="Write a message"
              placeholderTextColor={palette.muted}
              accessibilityLabel="Message"
              maxLength={500}
              multiline
              onSubmitEditing={sendText}
            />
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Send"
              onPress={sendText}
              disabled={!draft.trim()}
              style={[styles.sendShell, !draft.trim() && styles.dimmed]}
            >
              <LinearGradient colors={gradients.primary} style={styles.send}>
                <Ionicons name="arrow-up" size={22} color="#FFFFFF" />
              </LinearGradient>
            </PressableScale>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Backdrop>
  );
}

function Bubble({ message, locale }: { message: LiveMessage; locale: string }) {
  const mine = message.author === "me";
  const [words, setWords] = useState<ReadToken[] | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  if (message.deleted) {
    return <Text style={[styles.deleted, mine ? styles.right : null]}>Spoken turn deleted</Text>;
  }
  const showWords = async () => {
    if (words) return setWords(null);
    try {
      const r = await readTokens(message.text);
      setWords(r.lines.flat().filter((t) => t.addable));
    } catch {
      setWords([]);
    }
  };
  return (
    <View style={[styles.group, mine ? styles.right : null]}>
      <Pressable
        onPress={() => void showWords()}
        accessibilityHint="Shows the words, so you can add one to your cards"
        style={[styles.bubble, mine ? styles.mine : styles.partner]}
      >
        <Text style={[styles.text, mine ? styles.mineText : null]}>{message.text}</Text>
      </Pressable>
      <View style={[styles.meta, mine ? styles.right : null]}>
        {message.via === "voice" ? <Ionicons name="mic-outline" size={14} color={palette.muted} /> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Read aloud"
          hitSlop={8}
          onPress={() => void speakIn(locale, message.text)}
        >
          <Ionicons name="volume-medium-outline" size={18} color={palette.turquoiseDeep} />
        </Pressable>
      </View>
      {mine && message.feedback.length ? (
        <View style={styles.feedback} accessibilityLabel="Grammar tips, only you see these">
          {message.feedback.map((f, i) => (
            <Text key={i} style={styles.feedbackText}>
              {f.span} → {f.fix}: {f.explain}
            </Text>
          ))}
          <Text style={type.micro}>Only you see these tips.</Text>
        </View>
      ) : null}
      {words ? (
        <View style={styles.words}>
          {words.length === 0 ? <Text style={type.micro}>No words to add here.</Text> : null}
          {words.map((w, i) => (
            <Chip
              key={`${w.base}-${i}`}
              label={w.base === added ? `${w.base} ✓` : w.base}
              tone={w.known ? "turquoise" : "rose"}
              onPress={() =>
                void addWord(w.base, w.reading)
                  .then(() => setAdded(w.base))
                  .catch(() => undefined)
              }
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function PendingBubble({ item, onRetry }: { item: Outgoing; onRetry: () => void }) {
  return (
    <View style={[styles.group, styles.right]}>
      <View style={[styles.bubble, styles.mine, styles.pending]}>
        <Text style={[styles.text, styles.mineText]}>{item.text}</Text>
      </View>
      {item.status === "failed" ? (
        <Pressable onPress={onRetry} accessibilityRole="button">
          <Text style={styles.failed}>Not sent ({item.error}). Tap to try again.</Text>
        </Pressable>
      ) : (
        <Text style={type.micro}>Sending…</Text>
      )}
    </View>
  );
}

/** FR-LIVE-04: only the scopes the learner shares (the server leaves the others out). */
function TutorPanel({ panel }: { panel: Record<string, unknown> }) {
  const progress = panel.progress as { streak?: number; retention?: number | null; cards?: Record<string, number> } | undefined;
  return (
    <Card style={{ gap: 4 }}>
      <Text style={type.h3}>What your learner shares</Text>
      {progress ? (
        <Text style={type.body}>
          Streak {progress.streak ?? 0} days
          {progress.retention != null ? ` · retention ${Math.round(progress.retention * 100)}%` : ""}
        </Text>
      ) : null}
      {panel.weak_points ? <Text style={type.body}>Weak points shared</Text> : null}
      {panel.exam_results ? <Text style={type.body}>Exam results shared</Text> : null}
      {!progress && !panel.weak_points && !panel.exam_results ? (
        <Text style={type.body}>Nothing is shared right now.</Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { padding: 20, gap: 14, maxWidth: 640, width: "100%", alignSelf: "center" },
  list: { padding: 16, gap: 10, maxWidth: 720, width: "100%", alignSelf: "center" },
  codeCard: { alignItems: "center", gap: 10 },
  code: { fontFamily: fonts.black, fontSize: 34, letterSpacing: 6, color: palette.ink },
  memberRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  topicKind: { fontFamily: fonts.black, fontSize: 11, letterSpacing: 1, textTransform: "uppercase", color: palette.turquoiseDeep },
  opener: { fontFamily: fonts.semibold, fontSize: 17, color: palette.ink },
  group: { gap: 4, alignItems: "flex-start" },
  right: { alignItems: "flex-end", alignSelf: "flex-end" },
  bubble: { maxWidth: "85%", borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  mine: { backgroundColor: palette.rose },
  partner: { backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line },
  pending: { opacity: 0.6 },
  typing: { alignSelf: "flex-start", marginTop: 6 },
  text: { fontFamily: fonts.medium, fontSize: 17, lineHeight: 24, color: palette.ink },
  mineText: { color: "#FFFFFF" },
  meta: { flexDirection: "row", gap: 10, alignItems: "center", paddingHorizontal: 4 },
  deleted: { ...type.micro, fontStyle: "italic" },
  feedback: { maxWidth: "85%", backgroundColor: palette.sunSoft, borderRadius: 12, padding: 10, gap: 4 },
  feedbackText: { fontFamily: fonts.medium, fontSize: 13, color: palette.ink },
  words: { flexDirection: "row", flexWrap: "wrap", gap: 6, maxWidth: "90%" },
  failed: { fontFamily: fonts.semibold, fontSize: 12, color: palette.danger },
  bottom: { padding: 12, gap: 8, borderTopWidth: 1, borderColor: palette.line, backgroundColor: palette.paper },
  endButton: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, minHeight: 40 },
  endText: { fontFamily: fonts.bold, fontSize: 14, color: palette.danger },
  notice: { ...type.micro, textAlign: "center" },
  hint: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    backgroundColor: palette.turquoiseSoft,
    borderRadius: 14,
    padding: 10,
  },
  hintText: { fontFamily: fonts.semibold, fontSize: 16, color: palette.ink },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  heard: { gap: 6, backgroundColor: palette.turquoiseSoft, borderRadius: 14, padding: 12 },
  heardText: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 25, color: palette.ink },
  heardRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: palette.line,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: palette.ink,
    backgroundColor: palette.wash,
  },
  sendShell: { borderRadius: 22, overflow: "hidden" },
  send: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dimmed: { opacity: 0.5 },
});

/** On the web the QR code is a join link, so any phone camera opens the app and joins. */
function joinLink(code: string): string | null {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  return `${window.location.origin}/live?code=${code}`;
}
