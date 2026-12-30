import { useCallback, useEffect, useMemo, useState } from "react";
import { useFocusEffect } from "expo-router";
import { CalendarDays, Check, ShieldCheck, UserPlus, X } from "lucide-react-native";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { AppText as Text } from "../../../components/app-text";
import { AppHeader } from "../../../components/app-header";
import { SegmentedControl } from "../../../components/segmented-control";
import type { ChipTone } from "../../../components/ui";

import { Avatar } from "../../../components/avatar";
import { AssignRideAdminModal } from "../../../components/assign-ride-admin-modal";
import { EmptyState } from "../../../components/empty-state";
import { PageShell } from "../../../components/page-shell";
import { RideCard } from "../../../components/ride-card";
import { colors } from "../../../components/theme";
import { useAuth } from "../../../components/auth-provider";
import { useAppRouter } from "../../../lib/navigation";
import { useStoreVersion } from "../../../lib/store-events";
import {
  AdminRequestData,
  FriendData,
  getImagePublicUrl,
  loadFriendRequests,
  loadPendingAdminRequests,
  loadRideAdmins,
  loadUserAdminRideIds,
  loadUserRideRequests,
  loadUserRides,
  reviewRideRequest,
  RideAdminData,
  RideCardData,
  RideRequestData,
} from "../../../lib/app-data";

export default function MyRidesScreen() {
  const router = useAppRouter();
  const [tab, setTab] = useState("Active");
  const { ready, userId } = useAuth();
  const [rides, setRides] = useState<RideCardData[]>([]);
  const [adminRideIds, setAdminRideIds] = useState<string[]>([]);
  const [userRideRequests, setUserRideRequests] = useState<RideRequestData[]>([]);
  const [requests, setRequests] = useState<AdminRequestData[]>([]);
  const [friends, setFriends] = useState<FriendData[]>([]);
  const [rideAdmins, setRideAdmins] = useState<Record<string, RideAdminData[]>>({});
  const [adminRideId, setAdminRideId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [reviewing, setReviewing] = useState<{ requestId: string; decision: "approved" | "declined" } | null>(null);
  const [reviewErrors, setReviewErrors] = useState<Record<string, string>>({});
  const [now, setNow] = useState(() => Date.now());
  const storeVersion = useStoreVersion();

  useEffect(() => {
    const interval = setInterval(() => {
      const currentTime = Date.now();
      setNow(currentTime);
      setRides((current) => current.map((ride) => ride.status === "open"
        && new Date(ride.startsAt).getTime() + 24 * 60 * 60 * 1000 <= currentTime
        ? { ...ride, status: "expired" }
        : ride));
    }, 30_000);
    return () => clearInterval(interval);
  }, []);

  useFocusEffect(useCallback(() => {
    if (!ready) return;
    if (!userId) {
      setRides([]);
      setAdminRideIds([]);
      setUserRideRequests([]);
      setRequests([]);
      setFriends([]);
      setRideAdmins({});
      setLoading(false);
      return;
    }
    let active = true;
    setError("");
    Promise.all([loadUserRides(userId), loadUserRideRequests(userId), loadUserAdminRideIds(userId), loadPendingAdminRequests(userId), loadFriendRequests(userId)])
      .then(async ([userRides, ownRequests, adminIds, pendingRequests, friendRows]) => {
        const ownedRideIds = userRides.filter((ride) => ride.creatorId === userId).map((ride) => ride.id);
        const adminsByRide = await loadRideAdmins(ownedRideIds, userId);
        if (!active) return;
        setRides(userRides);
        setAdminRideIds(adminIds);
        setUserRideRequests(ownRequests);
        setRequests(pendingRequests);
        setFriends(friendRows);
        setRideAdmins(adminsByRide);
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load your rides."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Re-read cached rides after realtime sync writes.
  }, [ready, userId, storeVersion]));

  const activeRides = useMemo(() => rides.filter((ride) => ride.status === "started"
    || (ride.status === "open" && new Date(ride.startsAt).getTime() + 24 * 60 * 60 * 1000 > now)), [rides, now]);
  const past = useMemo(() => rides.filter((ride) => ride.status !== "started"
    && (ride.status !== "open" || new Date(ride.startsAt).getTime() + 24 * 60 * 60 * 1000 <= now))
    .sort((left, right) => right.startsAt.localeCompare(left.startsAt)), [rides, now]);
  const visibleRides = tab === "Past" ? past : activeRides;
  const ownedUpcomingRides = activeRides.filter((ride) => ride.creatorId === userId && ride.status === "open" && new Date(ride.startsAt).getTime() >= now);
  const selectedAdminRide = rides.find((ride) => ride.id === adminRideId) ?? null;

  function addAssignedFriend(rideId: string, friend: FriendData) {
    setRideAdmins((current) => {
      const admins = current[rideId] ?? [];
      if (admins.some((admin) => admin.userId === friend.otherUserId)) return current;
      return { ...current, [rideId]: [...admins, { rideId, userId: friend.otherUserId, name: friend.name, role: "admin" }] };
    });
  }

  async function reviewRequest(request: AdminRequestData, decision: "approved" | "declined") {
    if (reviewing) return;
    setReviewing({ requestId: request.id, decision });
    setReviewErrors((current) => ({ ...current, [request.id]: "" }));
    try {
      await reviewRideRequest(request.id, decision, userId ?? "");
      setRequests((current) => current.filter((item) => item.id !== request.id));
    } catch (cause) {
      setReviewErrors((current) => ({ ...current, [request.id]: cause instanceof Error ? cause.message : "Could not review this request." }));
    } finally {
      setReviewing(null);
    }
  }

  async function refreshData() {
    if (!userId || refreshing) return;
    setRefreshing(true);
    setError("");
    try {
      const [userRides, ownRequests, adminIds, pendingRequests, friendRows] = await Promise.all([loadUserRides(userId, true), loadUserRideRequests(userId, true), loadUserAdminRideIds(userId, true), loadPendingAdminRequests(userId, true), loadFriendRequests(userId, true)]);
      const ownedRideIds = userRides.filter((ride) => ride.creatorId === userId).map((ride) => ride.id);
      const adminsByRide = await loadRideAdmins(ownedRideIds, userId, true);
      setRides(userRides);
      setAdminRideIds(adminIds);
      setUserRideRequests(ownRequests);
      setRequests(pendingRequests);
      setFriends(friendRows);
      setRideAdmins(adminsByRide);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not refresh your rides.");
    } finally {
      setRefreshing(false);
    }
  }

  return <PageShell refreshing={refreshing} onRefresh={refreshData} showFloatingActions showAppTopBar onRideCreated={(ride) => setRides((current) => [ride, ...current.filter((item) => item.id !== ride.id)].sort((left, right) => left.startsAt.localeCompare(right.startsAt)))}>
    <AppHeader title="My rides" />
    <View style={styles.stats}>
      <Stat value={String(activeRides.length)} label="Active" onPress={() => setTab("Active")} />
      <Stat value={String(requests.length)} label="To review" onPress={() => setTab("Requests")} />
      <Stat value={String(past.length)} label="Past" onPress={() => setTab("Past")} />
    </View>
    <SegmentedControl style={styles.segments} value={tab} onChange={setTab} options={[
      { key: "Active", label: "Active" },
      { key: "Requests", label: "Requests", count: requests.length },
      { key: "Past", label: "Past" },
      { key: "Admins", label: "Admin" },
    ]} />

    {loading ? <ActivityIndicator color={colors.leaf} style={styles.loader} /> : error ? <EmptyState icon={ShieldCheck} title="Your rides couldn’t load" description={error} /> : tab === "Requests" ? requests.length ? <View style={styles.requestPanel}>
      <View style={styles.requestHeader}><View><Text style={styles.eyebrow}>YOU’RE THE RIDE ADMIN</Text><Text style={styles.panelTitle}>Join requests</Text></View><ShieldCheck color={colors.leaf} size={21} /></View>
      <Text style={styles.helper}>Pending requests for rides you administer.</Text>
      {requests.map((request) => {
        const isReviewing = reviewing?.requestId === request.id;
        return <View style={styles.requestRow} key={request.id}>
          <Pressable accessibilityRole="button" accessibilityLabel={`View ${request.riderName}'s profile`} disabled={request.userId === userId} onPress={() => router.push({ pathname: "/users/[id]", params: { id: request.userId } })} style={styles.requestProfileLink}>
            <Avatar initials={request.riderName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()} imageUrl={getImagePublicUrl("profile-images", request.avatarPath)} size={36} />
            <View style={styles.requestInfo}>
              <Text style={[styles.requestName, request.userId !== userId && styles.personLinkText]}>{request.riderName}</Text>
              <Text style={styles.requestMessage}>{request.message || "Requested to join"} · {request.rideTitle}</Text>
              {!!reviewErrors[request.id] && <Text accessibilityRole="alert" style={styles.requestError}>{reviewErrors[request.id]}</Text>}
            </View>
          </Pressable>
          <Pressable accessibilityLabel={`Approve ${request.riderName}`} disabled={!!reviewing} onPress={() => reviewRequest(request, "approved")} style={[styles.decisionButton, styles.approveButton, !!reviewing && styles.decisionDisabled]}>
            {isReviewing && reviewing.decision === "approved" ? <ActivityIndicator size="small" color={colors.forest} /> : <Check color={colors.forest} size={17} />}
          </Pressable>
          <Pressable accessibilityLabel={`Decline ${request.riderName}`} disabled={!!reviewing} onPress={() => reviewRequest(request, "declined")} style={[styles.decisionButton, styles.declineButton, !!reviewing && styles.decisionDisabled]}>
            {isReviewing && reviewing.decision === "declined" ? <ActivityIndicator size="small" color={colors.danger} /> : <X color={colors.danger} size={16} />}
          </Pressable>
        </View>;
      })}
    </View> : <EmptyState icon={ShieldCheck} title="No requests to review" description="Join requests for rides you administer will appear here." /> : tab === "Admins" ? ownedUpcomingRides.length ? <View style={styles.adminList}>
      {ownedUpcomingRides.map((ride) => {
        const admins = rideAdmins[ride.id] ?? [];
        return <View key={ride.id} style={styles.adminRide}>
          <View style={styles.adminRideHeader}><View style={styles.adminRideCopy}><Text numberOfLines={1} style={styles.adminRideTitle}>{ride.title}</Text><Text numberOfLines={1} style={styles.adminRideRoute}>{ride.route}</Text></View><ShieldCheck color={colors.leaf} size={18} /></View>
          <Text style={styles.adminRideMetrics}>{ride.distance} · {ride.duration}</Text>
          {admins.length > 0 ? <View style={styles.adminNamesRow}>{admins.map((admin, index) => {
            const label = admin.role === "owner" ? `${admin.name} · owner` : admin.name;
            const suffix = index < admins.length - 1 ? ", " : "";
            return admin.userId === userId
              ? <Text key={admin.userId} style={styles.adminNames}>{label}{suffix}</Text>
              : <Pressable key={admin.userId} accessibilityRole="button" accessibilityLabel={`View ${admin.name}'s profile`} onPress={() => router.push({ pathname: "/users/[id]", params: { id: admin.userId } })}><Text style={[styles.adminNames, styles.personLinkText]}>{label}<Text style={styles.adminNames}>{suffix}</Text></Text></Pressable>;
          })}</View> : <Text style={styles.adminNames}>You are the ride owner.</Text>}
          <Pressable accessibilityRole="button" accessibilityLabel={`Assign a co-admin for ${ride.title}`} onPress={() => setAdminRideId(ride.id)} style={styles.assignButton}><UserPlus color={colors.surface} size={14} /><Text style={styles.assignButtonText}>Assign co-admin</Text></Pressable>
        </View>;
      })}
    </View> : <EmptyState icon={ShieldCheck} title="No rides to manage" description="Upcoming rides you created will appear here for co-admin assignment." /> : visibleRides.length ? <View style={styles.rideList}>
      {visibleRides.map((ride) => {
        const requestStatus = userRideRequests.find((request) => request.rideId === ride.id)?.status;
        const isAdmin = adminRideIds.includes(ride.id);
        return <RideCard key={ride.id} variant="compact" chips={rideChips(ride, userId, requestStatus, isAdmin)} ride={ride} onViewDetails={() => router.push({ pathname: "/rides/[id]", params: { id: ride.id } })} onViewMap={() => router.push({ pathname: "/rides/[id]/map", params: { id: ride.id } })} />;
      })}
    </View> : <EmptyState icon={CalendarDays} title={tab === "Past" ? "No past rides yet" : "No active rides yet"} description="Rides you create, administer, or are approved to join will appear here." />}

    <AssignRideAdminModal visible={!!selectedAdminRide} ride={selectedAdminRide} friends={friends} admins={selectedAdminRide ? rideAdmins[selectedAdminRide.id] ?? [] : []} assignedBy={userId ?? ""} onClose={() => setAdminRideId("")} onAssigned={(friend) => selectedAdminRide && addAssignedFriend(selectedAdminRide.id, friend)} />
  </PageShell>;
}

function rideChips(ride: RideCardData, userId: string | null | undefined, requestStatus?: RideRequestData["status"], isAdmin = false): { label: string; tone: ChipTone }[] {
  const chips: { label: string; tone: ChipTone }[] = [];
  if (ride.status === "started") chips.push({ label: "Live", tone: "live" });
  else if (ride.status === "cancelled") chips.push({ label: "Cancelled", tone: "red" });
  else if (ride.status === "completed") chips.push({ label: "Ended", tone: "grey" });
  else if (ride.status === "expired") chips.push({ label: "Expired", tone: "grey" });
  else if (ride.creatorId !== userId && !isAdmin && requestStatus === "on_hold") chips.push({ label: "On hold", tone: "amber" });
  else if (ride.creatorId !== userId) chips.push({ label: "Confirmed", tone: "green" });
  if (ride.creatorId === userId) chips.push({ label: "Host", tone: "gold" });
  return chips;
}

function Stat({ value, label, onPress }: { value: string; label: string; onPress?: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${value} ${label}`} onPress={onPress} style={({ pressed }) => [styles.stat, pressed && { opacity: 0.7 }]}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  stats: { marginHorizontal: 16, marginBottom: 16, flexDirection: "row", gap: 10 },
  stat: { flex: 1, minHeight: 92, paddingVertical: 14, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: 18, backgroundColor: colors.track }, statValue: { color: colors.ink, fontSize: 30, fontWeight: "800", fontVariant: ["tabular-nums"] }, statLabel: { color: colors.muted, fontSize: 10, fontWeight: "500" },
  segments: { marginBottom: 16 },
  tabs: { marginHorizontal: 20, marginBottom: 14, padding: 3, borderRadius: 16, backgroundColor: colors.track, flexDirection: "row" },
  tab: { flex: 1, minHeight: 34, borderRadius: 14, alignItems: "center", justifyContent: "center" }, activeTab: { backgroundColor: colors.surface }, tabText: { color: colors.muted, fontSize: 8, fontWeight: "600" }, activeTabText: { color: colors.forest, fontWeight: "800" },
  rideList: { gap: 18, paddingHorizontal: 16 },
  requestPanel: { marginHorizontal: 16, padding: 15, borderWidth: 1, borderColor: colors.line, borderRadius: 20, backgroundColor: colors.surface },
  requestHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, eyebrow: { color: colors.muted, fontSize: 8, fontWeight: "800", letterSpacing: 0.8 }, panelTitle: { marginTop: 4, color: colors.ink, fontFamily: "Georgia", fontSize: 21 }, helper: { marginTop: 8, marginBottom: 11, color: colors.muted, fontSize: 9, lineHeight: 14 },
  requestRow: { minHeight: 57, borderTopWidth: 1, borderTopColor: colors.line, flexDirection: "row", alignItems: "center", gap: 8 }, requestProfileLink: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }, requestInfo: { flex: 1, gap: 3 }, requestName: { color: colors.ink, fontSize: 10, fontWeight: "700" }, personLinkText: { color: colors.forest }, requestMessage: { color: colors.muted, fontSize: 7 }, requestError: { color: colors.danger, fontSize: 7 },
  decisionButton: { width: 32, height: 32, borderRadius: 14, alignItems: "center", justifyContent: "center" }, approveButton: { backgroundColor: colors.paleGreen }, declineButton: { backgroundColor: "#FBF1EB" }, decisionDisabled: { opacity: 0.55 },
  adminList: { gap: 10, paddingHorizontal: 16 }, adminRide: { padding: 13, borderWidth: 1, borderColor: colors.line, borderRadius: 18, backgroundColor: colors.surface }, adminRideHeader: { flexDirection: "row", alignItems: "center", gap: 8 }, adminRideCopy: { flex: 1, gap: 4 }, adminRideTitle: { color: colors.ink, fontSize: 11, fontWeight: "700" }, adminRideRoute: { color: colors.muted, fontSize: 8 }, adminRideMetrics: { marginTop: 8, color: colors.forest, fontSize: 8, fontWeight: "700" }, adminNamesRow: { marginTop: 10, flexDirection: "row", flexWrap: "wrap", alignItems: "center" }, adminNames: { color: colors.muted, fontSize: 8, lineHeight: 13 }, assignButton: { minHeight: 35, marginTop: 10, borderRadius: 14, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6, backgroundColor: colors.forest }, assignButtonText: { color: colors.surface, fontSize: 9, fontWeight: "700" },
  loader: { marginVertical: 26 },
});