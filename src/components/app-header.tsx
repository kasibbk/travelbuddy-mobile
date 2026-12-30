import { createContext, PropsWithChildren, useCallback, useContext, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Bell, ChevronRight, MapPin, Settings } from "lucide-react-native";
import { haptic } from "../lib/haptics";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText as Text } from "./app-text";
import { Avatar } from "./avatar";
import { colors } from "./theme";
import { useAuth } from "./auth-provider";
import { getImagePublicUrl, loadProfile, ProfileData } from "../lib/app-data";
import { useAppRouter } from "../lib/navigation";
import { useStoreVersion } from "../lib/store-events";
import { loadNotifications, NotificationData } from "../lib/notifications";

type AppHeaderProps = {
  /** Kept for older call sites; the new large-title header doesn't show it. */
  eyebrow?: string;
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

// The old fixed brand bar is gone: like iOS, each tab now opens with a large title
// that shares its row with the notifications bell and your avatar (see AppHeader).
export function AppTopBar() {
  return null;
}

type AppHeaderFullProps = AppHeaderProps & { showLocation?: boolean };

export function AppHeader({ title, showLocation = false }: AppHeaderFullProps) {
  const router = useAppRouter();
  const { userEmail } = useAuth();
  const { profile, unreadCount } = useContext(AppHeaderContext);
  const initials = profile?.displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()
    || userEmail?.slice(0, 2).toUpperCase()
    || "R";
  return (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.title}>{title}</Text>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" accessibilityLabel={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"} hitSlop={6} onPress={() => { haptic.light(); router.push("/notifications"); }} style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
            <Bell color={colors.ink} size={21} />
            {unreadCount > 0 && <View style={styles.notificationBadge}><Text maxFontSizeMultiplier={1.2} style={styles.notificationBadgeText}>{unreadCount > 9 ? "9+" : unreadCount}</Text></View>}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Settings" hitSlop={6} onPress={() => { haptic.light(); router.push("/account/settings"); }} style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
            <Settings color={colors.ink} size={21} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Open profile" hitSlop={6} onPress={() => { haptic.light(); router.push("/profile"); }} style={({ pressed }) => pressed && styles.pressed}>
            <Avatar initials={initials} imageUrl={getImagePublicUrl("profile-images", profile?.avatarPath ?? null)} size={44} />
          </Pressable>
        </View>
      </View>
      {showLocation && <Pressable accessibilityRole="button" accessibilityLabel={profile?.homeCity ? `Location ${profile.homeCity}. Change` : "Set your location"} onPress={() => { haptic.light(); router.push("/profile"); }} style={styles.location}>
        <MapPin color={colors.info} size={18} />
        <Text style={styles.locationText}>{profile?.homeCity ?? "Set your location"}</Text>
        <ChevronRight color={colors.ink} size={16} />
      </Pressable>}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { flex: 1, color: colors.ink, fontSize: 34, fontWeight: "800", letterSpacing: -0.6 },
  actions: { flexDirection: "row", alignItems: "center", gap: 10 },
  iconButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.track },
  pressed: { opacity: 0.6 },
  notificationBadge: { position: "absolute", top: 4, right: 3, minWidth: 17, height: 17, paddingHorizontal: 4, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: colors.orange, borderWidth: 2, borderColor: colors.paper },
  notificationBadgeText: { color: colors.onBadge, fontSize: 7, fontWeight: "800" },
  location: { marginTop: 8, alignSelf: "flex-start", minHeight: 32, flexDirection: "row", alignItems: "center", gap: 6 },
  locationText: { color: colors.ink, fontSize: 10, fontWeight: "500" },
});
