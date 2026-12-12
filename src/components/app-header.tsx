import { createContext, PropsWithChildren, useCallback, useContext, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { Bike, Bell, MapPin } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText as Text } from "./app-text";
import { Avatar } from "./avatar";
import { colors } from "./theme";
import { useAuth } from "./auth-provider";
import { getImagePublicUrl, loadProfile, ProfileData } from "../lib/app-data";
import { useStoreVersion } from "../lib/store-events";
import { loadNotifications, NotificationData } from "../lib/notifications";

type AppHeaderProps = {
  eyebrow: string;
  title: string;
  subtitle?: string;
};

type AppHeaderData = {
  profile: ProfileData | null;
  unreadCount: number;
};

const AppHeaderContext = createContext<AppHeaderData>({ profile: null, unreadCount: 0 });

export function AppHeaderProvider({ children }: PropsWithChildren) {
  const { ready, userId } = useAuth();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const storeVersion = useStoreVersion();

  useFocusEffect(useCallback(() => {
    if (!ready || !userId) { setProfile(null); return; }
    let active = true;
    loadProfile(userId).then((row) => { if (active) setProfile(row); }).catch(() => { if (active) setProfile(null); });
    return () => { active = false; };
  }, [ready, userId, storeVersion]));

  useFocusEffect(useCallback(() => {
    if (!ready || !userId) { setUnreadCount(0); return; }
    let active = true;
    loadNotifications(userId)
      .then((rows) => { if (active) setUnreadCount(rows.filter((row: NotificationData) => !row.readAt).length); })
      .catch((error: unknown) => { if (active && __DEV__) console.warn("[notifications] Could not load unread count", error); });
    return () => { active = false; };
  }, [ready, userId, storeVersion]));

  return <AppHeaderContext.Provider value={{ profile, unreadCount }}>{children}</AppHeaderContext.Provider>;
}

export function AppTopBar() {
  const router = useRouter();
  const { userEmail } = useAuth();
  const { profile, unreadCount } = useContext(AppHeaderContext);
  const initials = profile?.displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()
    || userEmail?.slice(0, 2).toUpperCase()
    || "R";

  return <View style={styles.topBar}>
    <View style={styles.topRow}>
      <View style={styles.brand}>
        <View style={styles.brandMark}><Bike color={colors.lime} size={19} strokeWidth={2.4} /></View>
        <Text style={styles.brandName}>travelbuddy</Text>
      </View>
      <View style={styles.topActions}>
        <Pressable accessibilityRole="button" accessibilityLabel={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"} onPress={() => router.push("/notifications")} style={styles.iconButton}>
          <Bell color={colors.ink} size={18} />
          {unreadCount > 0 && <View style={styles.notificationBadge}><Text style={styles.notificationBadgeText}>{unreadCount > 9 ? "9+" : unreadCount}</Text></View>}
        </Pressable>
        <Pressable accessibilityLabel="Open profile" onPress={() => router.push("/profile")}><Avatar initials={initials} imageUrl={getImagePublicUrl("profile-images", profile?.avatarPath ?? null)} size={36} /></Pressable>
      </View>
    </View>
  </View>;
}

export function AppHeader({ eyebrow, title, subtitle }: AppHeaderProps) {
  const { profile } = useContext(AppHeaderContext);
  return (
    <View style={styles.titleBlock}>
        <View style={styles.eyebrowRow}><Text style={styles.eyebrow}>{eyebrow}</Text><View style={styles.location}><MapPin color={colors.accentDeep} size={12} /><Text style={styles.locationText}>{profile?.homeCity?.toUpperCase() ?? "LOCATION NOT SET"}</Text></View></View>
        <Text style={styles.title}>{title}</Text>
        {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 8, backgroundColor: colors.paper },
  topRow: { minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { flexDirection: "row", alignItems: "center", gap: 9 },
  brandMark: { width: 31, height: 31, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.forest },
  brandName: { color: colors.ink, fontSize: 15, fontWeight: "800" },
  topActions: { flexDirection: "row", alignItems: "center", gap: 11 },
  iconButton: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", position: "relative" },
  notificationBadge: { position: "absolute", top: 0, right: -3, minWidth: 15, height: 15, paddingHorizontal: 3, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: colors.orange, borderWidth: 1, borderColor: colors.paper },
  notificationBadgeText: { color: colors.onBadge, fontSize: 8, fontWeight: "800" },
  titleBlock: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 18 },
  eyebrowRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  eyebrow: { color: colors.muted, fontSize: 9, fontWeight: "800", letterSpacing: 1.1 },
  location: { flexDirection: "row", alignItems: "center", gap: 4 },
  locationText: { color: colors.muted, fontSize: 8, fontWeight: "700", letterSpacing: 0.7 },
  title: { marginTop: 7, color: colors.ink, fontFamily: "Georgia", fontSize: 30, fontWeight: "500", letterSpacing: 0 },
  subtitle: { marginTop: 5, color: colors.muted, fontSize: 11, lineHeight: 16 },
});