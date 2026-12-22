import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { createContext, useContext, type ComponentProps, type ComponentRef, type PropsWithChildren, type ReactNode, type RefObject } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Wordmark } from "@/components/brand";
import { Lotl, type LotlEmotion } from "@/components/lotl";
import { WebFooter } from "@/components/web-footer";
import { FadeUp, PressableScale } from "@/components/motion";
import { tap } from "@/lib/haptics";
import { useLayout, WIDE_CONTENT_WIDTH } from "@/hooks/use-layout";
import {
  MAX_CONTENT_WIDTH,
  colors,
  fonts,
  gradients,
  palette,
  radius,
  shadows,
  type,
} from "@/theme";

// Existing screens import the colour names from here.
export { colors };

export type IconName = ComponentProps<typeof Ionicons>["name"];

/** The soft paper wash behind every screen (KenaScam's background, turquoise at the bottom). */
export function Backdrop({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  return (
    <LinearGradient colors={gradients.wash} style={[{ flex: 1 }, style]} start={{ x: 0, y: 0 }} end={{ x: 0.4, y: 1 }}>
      {children}
    </LinearGradient>
  );
}

/**
 * A scrolling page: gradient wash, centred column (max width on tablets and the web).
 * `wide` pages (Home, Learn, Progress) use the full laptop width for grids when there is room.
 */
/** True inside the tab screens: the tab bar already sits above the system navigation bar. */
export const InTabsContext = createContext(false);

export function Screen({
  children,
  wide,
  scrollRef,
  safeTop,
}: PropsWithChildren<{
  wide?: boolean;
  scrollRef?: RefObject<ComponentRef<typeof ScrollView> | null>;
  /** A tab screen state without a PageHeader (error, done): keep it below the status bar. */
  safeTop?: boolean;
}>) {
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const inTabs = useContext(InTabsContext);
  const roomy = wide && layout.wide;
  // Android draws edge to edge, so the last button must clear the gesture or 3-button bar.
  const edges = {
    paddingBottom: 40 + (inTabs ? 0 : insets.bottom),
    ...(safeTop && !layout.wide ? { paddingTop: 20 + insets.top } : null),
  };
  // Laptop tab pages (ADR-028, 7 Dec reference): a calm grey canvas under the top bar, white
  // cards, and the link footer at the end of the page.
  const laptopPage = inTabs && layout.wide;
  const Surface = laptopPage ? CanvasSurface : Backdrop;
  return (
    <Surface>
      {inTabs && !layout.wide ? (
        // Phone tab screens: a pink glow behind the header, fading into the wash (ADR-028).
        <LinearGradient pointerEvents="none" colors={gradients.top} style={styles.topGlow} />
      ) : null}
      <ScrollView
        ref={scrollRef}
        style={styles.screen}
        contentContainerStyle={[
          styles.screenContent,
          edges,
          (roomy || laptopPage) && styles.screenContentWide,
          laptopPage && styles.screenContentLaptop,
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.column, (roomy || laptopPage) && styles.columnWide, laptopPage && styles.columnLaptop]}>{children}</View>
        {laptopPage ? <WebFooter /> : null}
      </ScrollView>
    </Surface>
  );
}

function CanvasSurface({ children }: PropsWithChildren) {
  return <View style={{ flex: 1, backgroundColor: palette.canvas }}>{children}</View>;
}

/**
 * Phone page header (4 Dec, phone layout): the tabs hide the navigation bar, so each tab starts
 * with this slim brand row under the status bar, like the laptop sidebar's logo. Nothing on the
 * laptop layout, where the sidebar shows the brand.
 */
export function PageHeader({ title, right }: { title?: string; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  if (wide) return null;
  return (
    <View style={[styles.pageHeader, { marginTop: insets.top - 6 }]}>
      <Lotl emotion="happy" size="sm" decorative />
      {title ? (
        <Text style={styles.pageTitle} accessibilityRole="header">
          {title}
        </Text>
      ) : (
        <Wordmark size={26} />
      )}
      <View style={{ flex: 1 }} />
      {right}
    </View>
  );
}

/** A segmented control (Progress on phones): one chunk of content at a time. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.segmented} accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={o.label}
            onPress={() => {
              if (!active) tap("select");
              onChange(o.value);
            }}
            style={[styles.segment, active && styles.segmentActive]}
          >
            <Text style={[styles.segmentText, active && styles.segmentTextActive]} numberOfLines={2}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Wrapping grid of equal columns (one column on phones). Children are the cells. */
export function Grid({
  children,
  columns,
  gap = 16,
}: PropsWithChildren<{ columns: number; gap?: number }>) {
  const cells = (Array.isArray(children) ? children : [children]).filter(Boolean);
  if (columns <= 1) return <View style={{ gap }}>{cells}</View>;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -gap / 2, rowGap: gap }}>
      {cells.map((cell, i) => (
        <View key={i} style={{ width: `${100 / columns}%`, paddingHorizontal: gap / 2 }}>
          {cell}
        </View>
      ))}
    </View>
  );
}

export function Title({ children }: PropsWithChildren) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Body({ children }: PropsWithChildren) {
  return <Text style={styles.body}>{children}</Text>;
}

/** Small uppercase label above a heading (KenaScam "eyebrow"). */
export function Eyebrow({ children, color = palette.rose }: PropsWithChildren<{ color?: string }>) {
  return <Text style={[type.eyebrow, { color }]}>{children}</Text>;
}

/** A white rounded card; `stamp` gives the chunky offset shadow for highlights. */
export function Card({
  children,
  style,
  stamp,
  tint,
}: PropsWithChildren<{ style?: StyleProp<ViewStyle>; stamp?: boolean; tint?: string }>) {
  return (
    <View
      style={[
        styles.card,
        stamp ? [shadows.stamp, styles.cardStamp] : shadows.card,
        tint ? { backgroundColor: tint } : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** A tappable card that squishes when pressed. */
export function PressCard({
  children,
  onPress,
  style,
  accessibilityLabel,
  tint,
}: PropsWithChildren<{ onPress: () => void; style?: StyleProp<ViewStyle>; accessibilityLabel?: string; tint?: string }>) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={[styles.card, shadows.card, tint ? { backgroundColor: tint } : null, style]}
    >
      {children}
    </PressableScale>
  );
}

/** A pill chip with an optional line icon or a short glyph such as a kana (paygap-style pills). */
export function Chip({
  label,
  icon,
  glyph,
  onPress,
  selected,
  tone = "rose",
}: {
  label: string;
  icon?: IconName;
  glyph?: string;
  onPress?: () => void;
  selected?: boolean;
  tone?: "rose" | "turquoise" | "sun";
}) {
  const bg = selected
    ? palette.rose
    : tone === "turquoise"
      ? palette.turquoiseSoft
      : tone === "sun"
        ? palette.sunSoft
        : palette.roseSoft;
  const fg = selected ? "#FFFFFF" : palette.ink;
  const content = (
    <View style={[styles.chip, { backgroundColor: bg }]}>
      {icon ? <Ionicons name={icon} size={15} color={fg} /> : null}
      {glyph ? <Text style={[styles.chipGlyph, { color: fg }]}>{glyph}</Text> : null}
      <Text style={[styles.chipText, { color: fg }]}>{label}</Text>
    </View>
  );
  if (!onPress) return content;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected) }}
      accessibilityLabel={label}
      onPress={onPress}
    >
      {content}
    </PressableScale>
  );
}

/** A labelled number tile (Progress, Home). */
export function StatTile({ label, children, hint }: PropsWithChildren<{ label: string; hint?: string }>) {
  return (
    <Card style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      {children}
      {hint ? <Text style={styles.statHint}>{hint}</Text> : null}
    </Card>
  );
}

type FieldProps = TextInputProps & { label: string; error?: string };

export function Field({ label, error, style, ...inputProps }: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, error ? styles.inputError : null, style]}
        placeholderTextColor={colors.muted}
        accessibilityLabel={label}
        {...inputProps}
      />
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "accent";
  /** An Ionicons name (e.g. "play") or a ready-made icon element. */
  icon?: IconName | ReactNode;
};

/** Gradient rose pill (primary), white outline (secondary) or turquoise (accent). */
export function Button({ title, onPress, loading, disabled, variant = "primary", icon }: ButtonProps) {
  const isDisabled = disabled || loading;
  const filled = variant !== "secondary";
  const textColor = variant === "primary" ? colors.primaryText : palette.ink;
  const inner = loading ? (
    <ActivityIndicator color={textColor} />
  ) : (
    <View style={styles.buttonRow}>
      {/* A bare string inside a View crashes React Native, so names become Ionicons. */}
      {typeof icon === "string" ? <Ionicons name={icon as IconName} size={18} color={textColor} /> : icon}
      <Text style={[styles.buttonText, { color: textColor }]}>{title}</Text>
    </View>
  );
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPress={onPress}
      disabled={isDisabled}
      style={[styles.buttonShell, isDisabled && styles.buttonDimmed, filled ? shadows.card : null]}
    >
      {filled ? (
        <LinearGradient
          colors={variant === "accent" ? gradients.accent : gradients.primary}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.button}
        >
          {inner}
        </LinearGradient>
      ) : (
        <View style={[styles.button, styles.buttonSecondary]}>{inner}</View>
      )}
    </PressableScale>
  );
}

export function LinkText({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={styles.link} hitSlop={8}>
      <Text style={styles.linkText}>{title}</Text>
    </Pressable>
  );
}

/** An error line; with `onRetry`, a "Try again" button (e.g. after a cold-start timeout). */
export function ErrorMessage({ message, onRetry }: { message?: string | null; onRetry?: () => void }) {
  if (!message) return null;
  return (
    <FadeUp>
      <View style={[styles.errorBox, onRetry ? { gap: 10 } : null]}>
        <Text accessibilityRole="alert" style={styles.errorMessage}>
          {message}
        </Text>
        {onRetry ? <Button title="Try again" icon="refresh" variant="secondary" onPress={onRetry} /> : null}
      </View>
    </FadeUp>
  );
}

type Option<T extends string | number> = {
  value: T;
  label: string;
  description?: string;
  icon?: IconName;
  glyph?: string;
  /** Listed but not selectable (e.g. a higher exam level); the description says why. */
  locked?: boolean;
};

/** A vertical list of selectable cards (used for level and retention choices). */
export function ChoiceGroup<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: Option<T>[];
  value: T | undefined;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.choices}>
      {options.map((option, i) => {
        const selected = option.value === value;
        const locked = option.locked === true;
        return (
          <FadeUp key={String(option.value)} index={i}>
            <PressableScale
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled: locked }}
              accessibilityLabel={locked ? `${option.label}, locked. ${option.description ?? ""}` : option.label}
              onPress={() => (locked ? undefined : onChange(option.value))}
              disabled={locked}
              style={[styles.choice, selected ? styles.choiceSelected : shadows.card, locked && styles.choiceLocked]}
            >
              <View style={styles.choiceRow}>
                {option.icon ? (
                  <View style={styles.choiceIcon}>
                    <Ionicons name={option.icon} size={20} color={palette.roseDeep} />
                  </View>
                ) : option.glyph ? (
                  <View style={styles.choiceIcon}>
                    <Text style={styles.choiceGlyph}>{option.glyph}</Text>
                  </View>
                ) : null}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.choiceLabel}>{option.label}</Text>
                  {option.description ? (
                    <Text style={styles.choiceDescription}>{option.description}</Text>
                  ) : null}
                </View>
                {locked ? (
                  <Ionicons name="lock-closed" size={18} color={palette.muted} />
                ) : (
                  <View style={[styles.radio, selected && styles.radioOn]}>
                    {selected ? <View style={styles.radioDot} /> : null}
                  </View>
                )}
              </View>
            </PressableScale>
          </FadeUp>
        );
      })}
    </View>
  );
}

/** Full-screen loading: Lotl thinking. */
export function CenteredLoading({ label = "Loading…" }: { label?: string }) {
  return (
    <Backdrop>
      <View style={styles.centered} accessibilityLabel={label}>
        <Lotl emotion="thinking" size="md" decorative />
        <Text style={styles.body}>{label}</Text>
      </View>
    </Backdrop>
  );
}

/** Friendly empty state with Lotl (sleepy by default: nothing to do here). */
export function EmptyState({
  title,
  body,
  emotion = "sleepy",
  children,
}: PropsWithChildren<{ title: string; body?: string; emotion?: LotlEmotion }>) {
  return (
    <FadeUp style={styles.empty}>
      <Lotl emotion={emotion} size="md" decorative />
      <Text style={[type.h2, { textAlign: "center" }]}>{title}</Text>
      {body ? <Text style={[styles.body, { textAlign: "center" }]}>{body}</Text> : null}
      {children}
    </FadeUp>
  );
}

export type HeroAction = { title: string; onPress: () => void; icon?: IconName; disabled?: boolean };

/**
 * The shared top of a learning screen (Phase 6): a gradient band with a small eyebrow, the page
 * title, a one-line explanation, Lotl (or a picture in `art`) and one prominent primary action.
 * Home's hero, Read, Exam centre, Shadowing and the rest all use it, so the screens feel like one
 * app. `children` sit under the text, inside the band (a ring, a countdown, chips).
 */
export function HeroBand({
  eyebrow,
  title,
  body,
  emotion,
  art,
  action,
  children,
  testID,
}: PropsWithChildren<{
  eyebrow?: string;
  title: string;
  body?: string;
  /** Lotl's pose; leave out for none (or pass `art` for a picture instead). */
  emotion?: LotlEmotion;
  art?: ReactNode;
  action?: HeroAction;
  testID?: string;
}>) {
  return (
    <FadeUp>
      <LinearGradient
        colors={gradients.hero}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.heroBand}
        testID={testID}
      >
        <View style={styles.heroBandTop}>
          <View style={{ flex: 1, gap: 4 }}>
            {eyebrow ? <Eyebrow color={palette.roseDeep}>{eyebrow}</Eyebrow> : null}
            <Text style={type.h1} accessibilityRole="header">
              {title}
            </Text>
            {body ? <Text style={styles.heroBandBody}>{body}</Text> : null}
          </View>
          {art ?? (emotion ? <Lotl emotion={emotion} size="md" decorative /> : null)}
        </View>
        {children}
        {action ? (
          <PressCard
            onPress={action.onPress}
            accessibilityLabel={action.title}
            tint={palette.ink}
            style={[styles.heroBandAction, action.disabled && { opacity: 0.55 }]}
          >
            {action.icon ? <Ionicons name={action.icon} size={20} color="#FFFFFF" /> : null}
            <Text style={styles.heroBandActionText}>{action.title}</Text>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
          </PressCard>
        ) : null}
      </LinearGradient>
    </FadeUp>
  );
}

const styles = StyleSheet.create({
  heroBand: { borderRadius: radius.panel, padding: 18, gap: 16, overflow: "hidden", ...shadows.lift },
  heroBandTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  heroBandBody: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: palette.ink, opacity: 0.8 },
  heroBandAction: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 54, paddingVertical: 14, borderWidth: 0 },
  heroBandActionText: { flex: 1, fontFamily: fonts.bold, fontSize: 17, color: "#FFFFFF" },
  topGlow: { position: "absolute", top: 0, left: 0, right: 0, height: 300 },
  screen: { flex: 1 },
  pageHeader: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48 },
  pageTitle: { fontFamily: fonts.black, fontSize: 22, color: palette.ink },
  segmented: {
    flexDirection: "row",
    padding: 4,
    gap: 4,
    borderRadius: radius.pill,
    backgroundColor: palette.paper,
    borderWidth: 1,
    borderColor: palette.line,
  },
  segment: { flex: 1, minHeight: 40, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, paddingHorizontal: 8 },
  segmentActive: { backgroundColor: palette.rose },
  segmentText: { fontFamily: fonts.semibold, fontSize: 13, color: palette.muted, textAlign: "center" },
  segmentTextActive: { color: "#FFFFFF" },
  screenContent: { padding: 20, paddingBottom: 40, alignItems: "center" },
  column: { width: "100%", maxWidth: MAX_CONTENT_WIDTH, gap: 16 },
  screenContentWide: { paddingHorizontal: 36, paddingTop: 32 },
  // The footer runs edge to edge: no side or bottom padding around it.
  screenContentLaptop: { paddingHorizontal: 0, paddingBottom: 0 },
  columnWide: { maxWidth: WIDE_CONTENT_WIDTH, gap: 22 },
  // The side margin the page itself gives up for the footer (matters near 1024 px).
  columnLaptop: { maxWidth: WIDE_CONTENT_WIDTH + 48, paddingHorizontal: 24 },
  title: { ...type.h1 },
  body: { ...type.body },
  // A soft, slightly frosted surface (ADR-028): near-white over the pink wash, a hairline edge.
  card: {
    backgroundColor: "rgba(255,255,255,0.9)",
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: "rgba(242,220,227,0.8)",
    padding: 18,
    gap: 10,
    ...Platform.select({ web: { backdropFilter: "blur(14px)" } as object, default: {} }),
  },
  cardStamp: { borderWidth: 2, borderColor: palette.ink },
  chip: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
  chipGlyph: { fontSize: 14, fontWeight: "700" },
  chipText: { fontFamily: fonts.semibold, fontSize: 13, flexShrink: 1 },
  stat: { flex: 1, minWidth: 140, gap: 4 },
  statLabel: { ...type.micro, fontFamily: fonts.semibold },
  statHint: { ...type.micro },
  field: { gap: 6 },
  label: { fontFamily: fonts.semibold, fontSize: 14, color: palette.ink },
  input: {
    backgroundColor: palette.paper,
    borderWidth: 1.5,
    borderColor: palette.line,
    borderRadius: radius.field,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    fontFamily: fonts.regular,
    color: palette.ink,
  },
  inputError: { borderColor: palette.danger },
  fieldError: { fontFamily: fonts.medium, fontSize: 13, color: palette.danger },
  buttonShell: { borderRadius: radius.pill },
  button: { borderRadius: radius.pill, paddingVertical: 15, paddingHorizontal: 20, alignItems: "center" },
  buttonRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, maxWidth: "100%" },
  buttonSecondary: { backgroundColor: palette.paper, borderWidth: 1.5, borderColor: palette.line },
  buttonDimmed: { opacity: 0.55 },
  buttonText: { ...type.button, flexShrink: 1, textAlign: "center" },
  link: { paddingVertical: 6, alignSelf: "center" },
  linkText: { fontFamily: fonts.bold, color: palette.roseDeep, fontSize: 15 },
  errorBox: {
    backgroundColor: palette.dangerSoft,
    borderRadius: radius.field,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorMessage: { color: palette.danger, fontFamily: fonts.semibold, fontSize: 14 },
  choices: { gap: 10 },
  choice: {
    backgroundColor: palette.paper,
    borderWidth: 1.5,
    borderColor: palette.line,
    borderRadius: radius.card,
    padding: 14,
  },
  choiceSelected: { borderColor: palette.rose, backgroundColor: palette.roseSoft },
  choiceLocked: { opacity: 0.55 },
  choiceRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  choiceIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: palette.roseSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  choiceGlyph: { fontSize: 20, fontWeight: "700", color: palette.roseDeep },
  choiceLabel: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  choiceDescription: { ...type.body, fontSize: 14, lineHeight: 19 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: palette.line,
    alignItems: "center",
    justifyContent: "center",
  },
  radioOn: { borderColor: palette.rose },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: palette.rose },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 20 },
  empty: { alignItems: "center", gap: 10, paddingVertical: 24 },
});
