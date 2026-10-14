import type { PropsWithChildren } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";

export const colors = {
  background: "#F7F8FA",
  surface: "#FFFFFF",
  text: "#1B1F24",
  muted: "#5B6470",
  border: "#D0D5DD",
  primary: "#1F6FEB",
  primaryText: "#FFFFFF",
  danger: "#B42318",
  selected: "#E8F0FE",
};

export function Screen({ children }: PropsWithChildren) {
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.screenContent}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

export function Title({ children }: PropsWithChildren) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Body({ children }: PropsWithChildren) {
  return <Text style={styles.body}>{children}</Text>;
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
  variant?: "primary" | "secondary";
};

export function Button({ title, onPress, loading, disabled, variant = "primary" }: ButtonProps) {
  const isDisabled = disabled || loading;
  const primary = variant === "primary";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.buttonPrimary : styles.buttonSecondary,
        (pressed || isDisabled) && styles.buttonDimmed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={primary ? colors.primaryText : colors.primary} />
      ) : (
        <Text style={primary ? styles.buttonPrimaryText : styles.buttonSecondaryText}>{title}</Text>
      )}
    </Pressable>
  );
}

export function LinkText({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={styles.link}>
      <Text style={styles.linkText}>{title}</Text>
    </Pressable>
  );
}

export function ErrorMessage({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <Text accessibilityRole="alert" style={styles.errorMessage}>
      {message}
    </Text>
  );
}

type Option<T extends string | number> = { value: T; label: string; description?: string };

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
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={String(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[styles.choice, selected && styles.choiceSelected]}
          >
            <Text style={styles.choiceLabel}>{option.label}</Text>
            {option.description ? (
              <Text style={styles.choiceDescription}>{option.description}</Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function CenteredLoading() {
  return (
    <View style={styles.centered}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  screenContent: { padding: 20, gap: 16 },
  title: { fontSize: 24, fontWeight: "700", color: colors.text },
  body: { fontSize: 15, lineHeight: 22, color: colors.muted },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: "600", color: colors.text },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text,
  },
  inputError: { borderColor: colors.danger },
  fieldError: { fontSize: 13, color: colors.danger },
  button: { borderRadius: 10, paddingVertical: 14, alignItems: "center" },
  buttonPrimary: { backgroundColor: colors.primary },
  buttonSecondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  buttonDimmed: { opacity: 0.6 },
  buttonPrimaryText: { color: colors.primaryText, fontSize: 16, fontWeight: "600" },
  buttonSecondaryText: { color: colors.text, fontSize: 16, fontWeight: "600" },
  link: { paddingVertical: 6, alignSelf: "center" },
  linkText: { color: colors.primary, fontSize: 15, fontWeight: "600" },
  errorMessage: { color: colors.danger, fontSize: 14 },
  choices: { gap: 10 },
  choice: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 14,
    gap: 4,
  },
  choiceSelected: { borderColor: colors.primary, backgroundColor: colors.selected },
  choiceLabel: { fontSize: 16, fontWeight: "600", color: colors.text },
  choiceDescription: { fontSize: 14, color: colors.muted },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 20 },
});
