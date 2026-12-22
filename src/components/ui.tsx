import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Search, X } from "lucide-react-native";
import { AppText as Text, AppTextInput as TextInput } from "./app-text";
import { colors } from "./theme";
import { haptic } from "../lib/haptics";

// Shared rounded building blocks from the mockups. Buttons are fully rounded (pill) shapes,
// at least 44pt tall for large ones (Apple's minimum touch target).

type Tone = "primary" | "tint" | "ghost" | "danger";

export function PillButton({ label, onPress, tone = "primary", size = "medium", loading = false, disabled = false, icon, style, accessibilityLabel }: {
  label: string; onPress?: () => void; tone?: Tone; size?: "small" | "medium" | "large";
  loading?: boolean; disabled?: boolean; icon?: ReactNode; style?: StyleProp<ViewStyle>; accessibilityLabel?: string;
}) {
  const inactive = disabled || loading;
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel ?? label}
    accessibilityState={{ disabled: inactive, busy: loading }}
    disabled={inactive}
    hitSlop={size === "small" ? 6 : 0}
    onPress={() => { haptic.light(); onPress?.(); }}
    style={({ pressed }) => [styles.pill, styles[size], toneStyles[tone].box, inactive && styles.inactive, pressed && styles.pressed, style]}
  >
    {loading ? <ActivityIndicator size="small" color={spinnerFor[tone]} /> : <>
      {icon}
      <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.pillText, size === "large" && styles.pillTextLarge, toneStyles[tone].text]}>{label}</Text>
    </>}
  </Pressable>;
}

export type ChipTone = "green" | "amber" | "gold" | "grey" | "red" | "live" | "info";
export function StatusChip({ label, tone = "grey" }: { label: string; tone?: ChipTone }) {
  return <View style={[styles.chip, chipTones[tone].box]}>
    {tone === "live" && <View style={styles.liveDot} />}
    <Text maxFontSizeMultiplier={1.3} style={[styles.chipText, chipTones[tone].text]}>{label}</Text>
  </View>;
}

export function SearchField({ value, onChangeText, placeholder, style }: { value: string; onChangeText: (next: string) => void; placeholder: string; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.search, style]}>
    <Search color={colors.muted} size={19} />
    <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.subtle} returnKeyType="search" clearButtonMode="never" style={styles.searchInput} />
    {!!value && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10} onPress={() => onChangeText("")}><X color={colors.muted} size={18} /></Pressable>}
  </View>;
}

export function FilterChips<T extends string>({ options, value, onChange }: { options: { key: T; label: string }[]; value: T; onChange: (next: T) => void }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
    {options.map((option) => {
      const selected = option.key === value;
      return <Pressable key={option.key} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => { if (!selected) { haptic.selection(); onChange(option.key); } }} style={[styles.filter, selected && styles.filterActive]}>
        <Text maxFontSizeMultiplier={1.3} style={[styles.filterText, selected && styles.filterTextActive]}>{option.label}</Text>
      </Pressable>;
    })}
  </ScrollView>;
}

// White rounded card that groups list rows, with hairline separators between them.
export function ListGroup({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.group, style]}>{children}</View>;
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <Text accessibilityRole="header" style={styles.sectionLabel}>{children}</Text>;
}

const styles = StyleSheet.create({
  pill: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 999 },
  small: { minHeight: 36, paddingHorizontal: 18 },
  medium: { minHeight: 44, paddingHorizontal: 22 },
  large: { minHeight: 54, paddingHorizontal: 26, alignSelf: "stretch" },
  pillText: { fontSize: 11, fontWeight: "700" },
  pillTextLarge: { fontSize: 13 },
  inactive: { opacity: 0.5 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.98 }] },
  chip: { alignSelf: "flex-start", minHeight: 30, paddingHorizontal: 13, flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999 },
  chipText: { fontSize: 9, fontWeight: "700" },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
  search: { minHeight: 48, marginHorizontal: 16, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 16, backgroundColor: colors.track },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 10, color: colors.ink, fontSize: 12 },
  filters: { gap: 8, paddingHorizontal: 16 },
  filter: { minHeight: 40, paddingHorizontal: 18, alignItems: "center", justifyContent: "center", borderRadius: 999, backgroundColor: colors.track },
  filterActive: { backgroundColor: colors.forest },
  filterText: { color: colors.ink, fontSize: 10, fontWeight: "600" },
  filterTextActive: { color: colors.surface, fontWeight: "700" },
  group: { marginHorizontal: 16, paddingHorizontal: 16, borderRadius: 24, backgroundColor: colors.surface },
  sectionLabel: { marginHorizontal: 20, marginBottom: 10, color: colors.muted, fontSize: 10, fontWeight: "600" },
});

const toneStyles = {
  primary: StyleSheet.create({ box: { backgroundColor: colors.forest }, text: { color: colors.surface } }),
  tint: StyleSheet.create({ box: { backgroundColor: colors.paleGreen }, text: { color: colors.forest } }),
  ghost: StyleSheet.create({ box: { backgroundColor: "transparent", borderWidth: 1.5, borderColor: colors.line }, text: { color: colors.forest } }),
  danger: StyleSheet.create({ box: { backgroundColor: "#FBEDE8" }, text: { color: colors.danger } }),
} as const;
const spinnerFor: Record<Tone, string> = { primary: colors.surface, tint: colors.forest, ghost: colors.forest, danger: colors.danger };

const chipTones = {
  green: StyleSheet.create({ box: { backgroundColor: colors.successTint }, text: { color: colors.onSuccessTint } }),
  amber: StyleSheet.create({ box: { backgroundColor: colors.attentionTint }, text: { color: colors.onAttentionTint } }),
  gold: StyleSheet.create({ box: { backgroundColor: colors.goldTint }, text: { color: colors.onGoldTint } }),
  grey: StyleSheet.create({ box: { backgroundColor: colors.track }, text: { color: colors.muted } }),
  red: StyleSheet.create({ box: { backgroundColor: "#FBEDE8" }, text: { color: colors.danger } }),
  live: StyleSheet.create({ box: { backgroundColor: colors.successTint }, text: { color: colors.onSuccessTint } }),
  info: StyleSheet.create({ box: { backgroundColor: colors.infoTint }, text: { color: colors.onInfoTint } }),
} as const;
