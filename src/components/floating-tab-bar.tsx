import type { ComponentProps } from "react";
import { Tabs } from "expo-router";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import type { LucideIcon } from "lucide-react-native";
import { AppText as Text } from "./app-text";
import { colors } from "./theme";
import { haptic } from "../lib/haptics";
import { SIDE_GAP, TAB_BAR_HEIGHT, useTabBarMetrics } from "./tab-bar-metrics";

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];
export type TabMeta = Record<string, { label: string; Icon: LucideIcon; count?: number }>;

// Floating rounded tab bar (matches the mockups). The active tab gets a pale-green pill,
// a darker colour and a heavier icon stroke; inactive tabs are lighter and thinner.
export function FloatingTabBar({ state, emitter, navigateToTab, tabs }: TabBarProps & { tabs: TabMeta }) {
  const { bottom, barRight } = useTabBarMetrics();
  return <View pointerEvents="box-none" style={[styles.wrap, { bottom, right: barRight }]}>
    <View accessibilityRole="tablist" style={styles.bar}>
      {state.routes.map((route, index) => {
        // Folder tabs are named like "rides/index", so match on the first segment.
        const meta = tabs[route.name] ?? tabs[route.name.split("/")[0]];
        if (!meta) return null;
        const focused = state.index === index;
        const { Icon, label, count = 0 } = meta;
        const onPress = () => {
          const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) {
            haptic.selection();
            navigateToTab(route.key);
          }
        };
        return <Pressable
          key={route.key}
          accessibilityRole="tab"
          accessibilityState={{ selected: focused }}
          accessibilityLabel={count > 0 ? `${label}, ${count} new` : label}
          onPress={onPress}
          onLongPress={() => emitter.emit({ type: "tabLongPress", target: route.key })}
          android_ripple={{ color: colors.paleGreen, borderless: true }}
          style={[styles.item, focused && styles.itemActive]}
        >
          <View>
            <Icon color={focused ? colors.forest : colors.subtle} size={23} strokeWidth={focused ? 2.4 : 1.8} />
            {count > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{count > 9 ? "9+" : count}</Text></View>}
          </View>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[styles.label, focused && styles.labelActive]}>{label}</Text>
        </Pressable>;
      })}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: SIDE_GAP },
  bar: {
    height: TAB_BAR_HEIGHT, paddingHorizontal: 6, flexDirection: "row", alignItems: "center",
    borderRadius: TAB_BAR_HEIGHT / 2, backgroundColor: colors.surface,
    ...Platform.select({
      ios: { shadowColor: "#14302A", shadowOpacity: 0.1, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
      default: { elevation: 8 },
    }),
  },
  item: { flex: 1, height: TAB_BAR_HEIGHT - 12, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: (TAB_BAR_HEIGHT - 12) / 2 },
  itemActive: { backgroundColor: colors.paleGreen },
  label: { color: colors.subtle, fontSize: 7, fontWeight: "600" },
  labelActive: { color: colors.forest, fontWeight: "700" },
  badge: { position: "absolute", top: -4, right: -9, minWidth: 17, height: 17, paddingHorizontal: 4, borderRadius: 9, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.surface, backgroundColor: colors.orange },
  badgeText: { color: colors.onBadge, fontSize: 7, fontWeight: "800" },
});
