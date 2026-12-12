import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { AppText as Text } from "./app-text";
import { colors } from "./theme";
import { haptic } from "../lib/haptics";

type Option<T extends string> = { key: T; label: string; count?: number };

// iOS-style pill segmented control used on My rides, Friends and Messages.
export function SegmentedControl<T extends string>({ options, value, onChange, style }: { options: Option<T>[]; value: T; onChange: (next: T) => void; style?: StyleProp<ViewStyle> }) {
  return <View accessibilityRole="tablist" style={[styles.track, style]}>
    {options.map((option) => {
      const selected = option.key === value;
      return <Pressable
        key={option.key}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        accessibilityLabel={option.count ? `${option.label}, ${option.count}` : option.label}
        onPress={() => { if (!selected) { haptic.selection(); onChange(option.key); } }}
        style={[styles.segment, selected && styles.segmentActive]}
      >
        <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.label, selected && styles.labelActive]}>{option.label}</Text>
        {!!option.count && <View style={styles.count}><Text maxFontSizeMultiplier={1.2} style={styles.countText}>{option.count > 9 ? "9+" : option.count}</Text></View>}
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  track: { marginHorizontal: 16, padding: 4, flexDirection: "row", gap: 2, borderRadius: 16, backgroundColor: colors.track },
  segment: { flex: 1, minHeight: 40, paddingHorizontal: 6, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 12 },
  segmentActive: { backgroundColor: colors.surface, shadowColor: "#14302A", shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  label: { color: colors.muted, fontSize: 10, fontWeight: "600" },
  labelActive: { color: colors.forest, fontWeight: "700" },
  count: { minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.orange },
  countText: { color: colors.onBadge, fontSize: 7, fontWeight: "800" },
});
