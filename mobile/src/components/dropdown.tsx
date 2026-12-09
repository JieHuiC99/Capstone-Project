import Ionicons from "@expo/vector-icons/Ionicons";
import { useRef, useState, type ComponentRef } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";

import { fonts, palette, radius, shadows } from "@/theme";

export type DropdownOption<T extends string> = {
  value: T;
  label: string;
  /** A second, quieter line (e.g. the language's English name). */
  detail?: string;
  /** Shown but not selectable; `reason` explains why when it is tapped. */
  locked?: boolean;
  reason?: string;
};

type Props<T extends string> = {
  value: T;
  options: DropdownOption<T>[];
  onSelect: (value: T) => void;
  /** What the control chooses, for screen readers, e.g. "Language". */
  accessibilityLabel: string;
  /** The text on the closed control; defaults to the selected option's label. */
  label?: string;
  /** "bar" sits on the magenta top bar (white text); "light" on a light page. */
  tone?: "bar" | "light";
  busy?: boolean;
  /** An optional line at the end of the menu, e.g. "Add a language". */
  footer?: { label: string; icon?: keyof typeof Ionicons.glyphMap; onPress: () => void };
  testID?: string;
};

type Anchor = { x: number; y: number; width: number; height: number };

const MENU_WIDTH = 250;

/** Web: the page's CSS zoom (the laptop layout is at 90 %, see app/+html.tsx). */
function pageZoom(): number {
  if (Platform.OS !== "web" || typeof document === "undefined") return 1;
  const zoom = parseFloat(getComputedStyle(document.documentElement).zoom || "1");
  return Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
}

/**
 * A compact dropdown: a pill that opens a menu just below it (FR-LANG-05 language switcher, and
 * the level picker). The menu is a transparent Modal, so it floats above every screen and a tap
 * outside closes it, on the phone and the web alike. Locked options stay visible with a lock and
 * explain themselves instead of being selectable.
 */
export function Dropdown<T extends string>({
  value,
  options,
  onSelect,
  accessibilityLabel,
  label,
  tone = "light",
  busy,
  footer,
  testID,
}: Props<T>) {
  const anchorRef = useRef<ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [why, setWhy] = useState<T | null>(null);
  const window = useWindowDimensions();
  const selected = options.find((o) => o.value === value);
  const onBar = tone === "bar";

  function open() {
    setWhy(null);
    const node = anchorRef.current;
    if (!node) return;
    node.measureInWindow((x, y, width, height) => {
      // measureInWindow reports zoomed pixels on the web; the menu is laid out in CSS pixels.
      const z = pageZoom();
      setAnchor({ x: x / z, y: y / z, width: width / z, height: height / z });
    });
  }
  const close = () => setAnchor(null);

  const viewW = window.width / pageZoom();
  const left = anchor ? Math.max(8, Math.min(anchor.x + anchor.width - MENU_WIDTH, viewW - MENU_WIDTH - 8)) : 0;
  const top = anchor ? anchor.y + anchor.height + 6 : 0;

  return (
    <>
      <Pressable
        ref={anchorRef}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${accessibilityLabel}: ${selected?.label ?? label ?? ""}`}
        accessibilityHint="Opens a list to choose from"
        accessibilityState={{ expanded: anchor !== null, busy: Boolean(busy) }}
        onPress={open}
        disabled={busy}
        style={(state) => [
          styles.pill,
          onBar ? styles.pillBar : styles.pillLight,
          (state as { hovered?: boolean }).hovered && (onBar ? styles.pillBarHover : styles.pillLightHover),
        ]}
      >
        <Text style={[styles.pillText, onBar && styles.pillTextBar]} numberOfLines={1}>
          {label ?? selected?.label ?? ""}
        </Text>
        <Ionicons name="chevron-down" size={14} color={onBar ? "#FFFFFF" : palette.ink} />
      </Pressable>

      <Modal transparent visible={anchor !== null} animationType="none" onRequestClose={close}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close the list" />
        {anchor ? (
          <View style={[styles.menu, shadows.lift, { left, top, maxHeight: window.height / pageZoom() - top - 16 }]} accessibilityViewIsModal>
            <ScrollView bounces={false} contentContainerStyle={{ paddingVertical: 6 }}>
              {options.map((o) => {
                const active = o.value === value;
                return (
                  <View key={o.value}>
                    <Pressable
                      accessibilityRole="menuitem"
                      accessibilityLabel={`${o.label}${o.detail ? `, ${o.detail}` : ""}${o.locked ? ", locked" : ""}`}
                      accessibilityState={{ selected: active, disabled: o.locked }}
                      onPress={() => {
                        if (o.locked) {
                          setWhy(why === o.value ? null : o.value);
                          return;
                        }
                        close();
                        if (!active) onSelect(o.value);
                      }}
                      style={(state) => [
                        styles.item,
                        active && styles.itemActive,
                        (state as { hovered?: boolean }).hovered && !active && styles.itemHover,
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.itemText, o.locked && styles.itemLocked]}>{o.label}</Text>
                        {o.detail ? <Text style={styles.itemDetail}>{o.detail}</Text> : null}
                      </View>
                      {o.locked ? (
                        <Ionicons name="lock-closed" size={15} color={palette.muted} />
                      ) : active ? (
                        <Ionicons name="checkmark" size={18} color={palette.rose} />
                      ) : null}
                    </Pressable>
                    {why === o.value && o.reason ? (
                      <Text style={styles.reason} accessibilityLiveRegion="polite">
                        {o.reason}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
              {footer ? (
                <Pressable
                  accessibilityRole="menuitem"
                  accessibilityLabel={footer.label}
                  onPress={() => {
                    close();
                    footer.onPress();
                  }}
                  style={(state) => [styles.item, styles.footer, (state as { hovered?: boolean }).hovered && styles.itemHover]}
                >
                  {footer.icon ? <Ionicons name={footer.icon} size={16} color={palette.turquoiseDeep} /> : null}
                  <Text style={[styles.itemText, { color: palette.turquoiseDeep }]}>{footer.label}</Text>
                </Pressable>
              ) : null}
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: 200,
    cursor: "pointer",
  },
  pillLight: { backgroundColor: palette.paper, borderColor: palette.line },
  pillLightHover: { backgroundColor: palette.roseSoft },
  pillBar: { borderColor: "rgba(255,255,255,0.55)" },
  pillBarHover: { backgroundColor: "rgba(255,255,255,0.14)" },
  pillText: { fontFamily: fonts.bold, fontSize: 13, color: palette.ink, flexShrink: 1 },
  pillTextBar: { color: "#FFFFFF" },
  menu: {
    position: "absolute",
    width: MENU_WIDTH,
    backgroundColor: palette.paper,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    overflow: "hidden",
  },
  item: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10, cursor: "pointer" },
  itemActive: { backgroundColor: palette.roseSoft },
  itemHover: { backgroundColor: "#FAF3F6" },
  itemText: { fontFamily: fonts.semibold, fontSize: 15, color: palette.ink },
  itemLocked: { color: palette.muted },
  itemDetail: { fontFamily: fonts.medium, fontSize: 12, color: palette.muted },
  reason: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: palette.roseDeep,
    paddingHorizontal: 14,
    paddingBottom: 10,
  },
  footer: { borderTopWidth: 1, borderTopColor: palette.line, marginTop: 4 },
});
