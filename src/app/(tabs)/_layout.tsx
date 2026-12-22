import { useEffect, useState } from "react";
import { Tabs, useRouter } from "expo-router";
import { BookOpen, ChevronRight, Compass, MessageCircle, Route, Users } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { FloatingTabBar, type TabMeta } from "../../components/floating-tab-bar";
import { FAB_SIZE, SIDE_GAP, TAB_BAR_HEIGHT, useTabBarMetrics } from "../../components/tab-bar-metrics";
import { haptic } from "../../lib/haptics";
import { AppText as Text } from "../../components/app-text";
import { useAuth } from "../../components/auth-provider";
import { colors } from "../../components/theme";
import { loadConversations, loadUserRides, type RideCardData } from "../../lib/app-data";
import { loadUnreadNotificationCounts } from "../../lib/notifications";
import { useStoreVersion } from "../../lib/store-events";

export default function TabLayout() {
  const router = useRouter();
  const { ready, userId } = useAuth();
  const storeVersion = useStoreVersion();
  const [activity, setActivity] = useState({ userId: "", rides: 0, friends: 0, messages: 0 });
  const [activeRide, setActiveRide] = useState<{ userId: string; ride: RideCardData | null } | null>(null);

  useEffect(() => {
    if (!ready || !userId) return;
    let active = true;
    void Promise.all([loadUnreadNotificationCounts(), loadConversations(userId)])
      .then(([notificationCounts, conversations]) => {
        if (!active) return;
        const rideTypes = ["ride_request", "ride_request_update", "ride_request_cancelled", "ride_update", "ride_admin"];
        const friendTypes = ["friend_request", "friend_accepted", "friend_declined"];
        setActivity({
          userId,
          rides: rideTypes.reduce((total, type) => total + (notificationCounts[type] ?? 0), 0),
          friends: friendTypes.reduce((total, type) => total + (notificationCounts[type] ?? 0), 0),
          messages: conversations.reduce((total, conversation) => total + conversation.unreadCount, 0),
        });
      })
      .catch((error: unknown) => {
        if (active) console.warn("[navigation] Could not load unread activity counts", error);
      });
    void loadUserRides(userId)
      .then((rides) => {
        if (!active) return;
        const currentRide = rides
          .filter((ride) => ride.status === "started")
          .sort((left, right) => right.startsAt.localeCompare(left.startsAt))[0] ?? null;
        setActiveRide({ userId, ride: currentRide });
      })
      .catch((error: unknown) => {
        if (active) console.warn("[navigation] Could not load active ride", error);
      });
    return () => { active = false; };
  }, [ready, userId, storeVersion]);
  const unreadByTab = activity.userId === userId ? activity : { rides: 0, friends: 0, messages: 0 };
  const activeRideForUser = userId && activeRide?.userId === userId ? activeRide.ride : null;

  const { bottom } = useTabBarMetrics();
  const tabs: TabMeta = {
    discover: { label: "Discover", Icon: Compass },
    rides: { label: "My rides", Icon: Route, count: unreadByTab.rides },
    friends: { label: "Friends", Icon: Users, count: unreadByTab.friends },
    messages: { label: "Messages", Icon: MessageCircle, count: unreadByTab.messages },
    blog: { label: "Blog", Icon: BookOpen },
  };

  return (
    <Tabs
      tabBar={(props) => (
        <>
          {activeRideForUser && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open live map for ${activeRideForUser.title}`}
              onPress={() => { haptic.light(); router.push({ pathname: "/rides/[id]/map", params: { id: activeRideForUser.id, source: "active-ride-banner" } }); }}
              style={[styles.activeRideBanner, { bottom: bottom + TAB_BAR_HEIGHT + 12, right: SIDE_GAP + FAB_SIZE + 10, minHeight: FAB_SIZE }]}
            >
              <View style={styles.activeRideIcon}><Route color={colors.forest} size={19} /></View>
              <View style={styles.activeRideCopy}>
                <View style={styles.activeRideEyebrow}>
                  <View style={styles.liveDot} />
                  <Text style={styles.activeRideLabel}>LIVE RIDE</Text>
                </View>
                <Text numberOfLines={1} style={styles.activeRideTitle}>{activeRideForUser.title}</Text>
                <Text numberOfLines={1} style={styles.activeRideRoute}>{activeRideForUser.route}</Text>
              </View>
              <ChevronRight color="#FFFFFF" size={20} />
            </Pressable>
          )}
          <FloatingTabBar {...props} tabs={tabs} />
        </>
      )}
      screenOptions={{ headerShown: false }}
    >
      <Tabs.Screen name="discover" options={{ title: "Discover" }} />
      <Tabs.Screen name="rides/index" options={{ title: "My rides" }} />
      <Tabs.Screen name="friends/index" options={{ title: "Friends" }} />
      <Tabs.Screen name="messages/index" options={{ title: "Messages" }} />
      <Tabs.Screen name="blog/index" options={{ title: "Blog" }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  activeRideBanner: { position: "absolute", left: 16, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.forest },
  activeRideIcon: { width: 36, height: 36, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: colors.paleGreen },
  activeRideCopy: { flex: 1, minWidth: 0, gap: 1 },
  activeRideEyebrow: { flexDirection: "row", alignItems: "center", gap: 5 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
  activeRideLabel: { color: colors.success, fontSize: 8, fontWeight: "800", letterSpacing: 0.6 },
  activeRideTitle: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  activeRideRoute: { color: "#DCE7DE", fontSize: 9, fontWeight: "500" },
});
