import { useCallback, useEffect, useMemo, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { BookOpen, MapPin, Navigation, Search, Users } from "lucide-react-native";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { AppText as Text, AppTextInput as TextInput } from "../../components/app-text";
import { AppHeader } from "../../components/app-header";
import { Avatar } from "../../components/avatar";
import { EmptyState } from "../../components/empty-state";
import { PageShell } from "../../components/page-shell";
import { RideCard } from "../../components/ride-card";
import { BlogPostCard } from "../../components/blog-post-card";
import { FilterChips, SearchField } from "../../components/ui";
import { colors } from "../../components/theme";
import { useAuth } from "../../components/auth-provider";
import { useStoreVersion } from "../../lib/store-events";
import { BlogPostData, cancelRideRequest, getImagePublicUrl, loadBlogPosts, loadNearbyRiders, loadOpenRides, loadUserRideRequests, NearbyRiderData, requestRide, RideCardData, RideRequestData } from "../../lib/app-data";

type WhenFilter = "all" | "today" | "week" | "weekend" | "month";
const WHEN_FILTERS: { key: WhenFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "today", label: "Today" },
  { key: "week", label: "This week" },
  { key: "weekend", label: "Weekend" },
  { key: "month", label: "This month" },
];

// Cars / Bikes filters from the mockup need a vehicle field on rides first (not in the database yet).
function matchesWhen(startsAt: string, when: WhenFilter) {
  if (when === "all") return true;
  const start = new Date(startsAt);
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = (start.getTime() - dayStart.getTime()) / 86_400_000;
  if (when === "today") return days >= 0 && days < 1;
  if (when === "week") return days >= 0 && days < 7;
  if (when === "weekend") return days >= 0 && days < 9 && (start.getDay() === 0 || start.getDay() === 6);
  return start.getMonth() === now.getMonth() && start.getFullYear() === now.getFullYear();
}

type WhenFilter = "all" | "today" | "week" | "weekend" | "month";
const WHEN_FILTERS: { key: WhenFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "today", label: "Today" },
  { key: "week", label: "This week" },
  { key: "weekend", label: "Weekend" },
  { key: "month", label: "This month" },
];

// Cars / Bikes filters from the mockup need a vehicle field on rides first (not in the database yet).
function matchesWhen(startsAt: string, when: WhenFilter) {
  if (when === "all") return true;
  const start = new Date(startsAt);
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = (start.getTime() - dayStart.getTime()) / 86_400_000;
  if (when === "today") return days >= 0 && days < 1;
  if (when === "week") return days >= 0 && days < 7;
  if (when === "weekend") return days >= 0 && days < 9 && (start.getDay() === 0 || start.getDay() === 6);
  return start.getMonth() === now.getMonth() && start.getFullYear() === now.getFullYear();
}

export default function DiscoverScreen() {
  const router = useRouter();
  const { ready, userId } = useAuth();
  const [search, setSearch] = useState("");
  const [rides, setRides] = useState<RideCardData[]>([]);
  const [requestsByRide, setRequestsByRide] = useState<Record<string, RideRequestData>>({});
  const [busyRideIds, setBusyRideIds] = useState<Record<string, boolean>>({});
  const [requestErrors, setRequestErrors] = useState<Record<string, string>>({});
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [requestLoadError, setRequestLoadError] = useState("");
  const [nearbyRiders, setNearbyRiders] = useState<NearbyRiderData[]>([]);
  const [blogPosts, setBlogPosts] = useState<BlogPostData[]>([]);
  const [blogLoading, setBlogLoading] = useState(true);
  const [blogError, setBlogError] = useState("");
  const [ridesLoading, setRidesLoading] = useState(true);
  const [nearbyLoading, setNearbyLoading] = useState(true);
  const [ridesError, setRidesError] = useState("");
  const [nearbyError, setNearbyError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const storeVersion = useStoreVersion();

  useEffect(() => {
    if (!ready || !userId) return;
    let active = true;
    setRidesError("");
    loadOpenRides(userId).then((rows) => { if (active) setRides(rows); })
      .catch((cause: unknown) => { if (active) setRidesError(cause instanceof Error ? cause.message : "Could not load rides."); })
      .finally(() => { if (active) setRidesLoading(false); });
    return () => { active = false; };
  }, [ready, userId, storeVersion]);

  useFocusEffect(useCallback(() => {
    if (!ready || !userId) return;
    let active = true;
    setNearbyError("");
    loadNearbyRiders(userId)
      .then((rows) => { if (active) setNearbyRiders(rows); })
      .catch((cause: unknown) => { if (active) setNearbyError(cause instanceof Error ? cause.message : "Could not load nearby riders."); })
      .finally(() => { if (active) setNearbyLoading(false); });
    return () => { active = false; };
  }, [ready, userId, storeVersion]));

  useFocusEffect(useCallback(() => {
    if (!ready || !userId) return;
    let active = true;
    setBlogError("");
    loadBlogPosts(3)
      .then((posts) => { if (active) setBlogPosts(posts); })
      .catch((cause: unknown) => { if (active) setBlogError(cause instanceof Error ? cause.message : "Could not load blog posts."); })
      .finally(() => { if (active) setBlogLoading(false); });
    return () => { active = false; };
  }, [ready, userId]));

  useFocusEffect(useCallback(() => {
    if (!ready) return;
    if (!userId) {
      setRequestsByRide({});
      setRequestsLoading(false);
      setRequestLoadError("");
      return;
    }
    let active = true;
    setRequestLoadError("");
    loadUserRideRequests(userId)
      .then((requests) => {
        if (!active) return;
        const latestByRide: Record<string, RideRequestData> = {};
        for (const request of requests) if (!latestByRide[request.rideId]) latestByRide[request.rideId] = request;
        setRequestsByRide(latestByRide);
      })
      .catch((cause: unknown) => { if (active) setRequestLoadError(cause instanceof Error ? cause.message : "Could not load your ride request status."); })
      .finally(() => { if (active) setRequestsLoading(false); });
    return () => { active = false; };
  }, [ready, userId, storeVersion]));

  async function handleRideRequest(ride: RideCardData) {
    if (!userId || busyRideIds[ride.id]) return;
    setBusyRideIds((current) => ({ ...current, [ride.id]: true }));
    setRequestErrors((current) => ({ ...current, [ride.id]: "" }));
    try {
      const currentRequest = requestsByRide[ride.id];
      if (currentRequest?.status === "pending") {
        await cancelRideRequest(currentRequest.id, userId);
        setRequestsByRide((current) => ({ ...current, [ride.id]: { ...current[ride.id], status: "cancelled" } }));
      } else {
        const createdRequest = await requestRide(ride.id, userId);
        setRequestsByRide((current) => ({ ...current, [ride.id]: createdRequest }));
      }
    } catch (cause) {
      setRequestErrors((current) => ({ ...current, [ride.id]: cause instanceof Error ? cause.message : "Could not update your ride request." }));
    } finally {
      setBusyRideIds((current) => ({ ...current, [ride.id]: false }));
    }
  }

  async function refreshData() {
    if (refreshing) return;
    setRefreshing(true);
    setRidesError("");
    setNearbyError("");
    setRequestLoadError("");
    setBlogError("");
    setRequestsLoading(true);
    const [rideResult, nearbyResult, requestResult, blogResult] = await Promise.allSettled([
      userId ? loadOpenRides(userId, true) : Promise.resolve([] as RideCardData[]),
      userId ? loadNearbyRiders(userId, true) : Promise.resolve([] as NearbyRiderData[]),
      userId ? loadUserRideRequests(userId, true) : Promise.resolve([] as RideRequestData[]),
      userId ? loadBlogPosts(3) : Promise.resolve([] as BlogPostData[]),
    ]);
    if (rideResult.status === "fulfilled") setRides(rideResult.value);
    else setRidesError(rideResult.reason instanceof Error ? rideResult.reason.message : "Could not refresh rides.");
    if (nearbyResult.status === "fulfilled") setNearbyRiders(nearbyResult.value);
    else setNearbyError(nearbyResult.reason instanceof Error ? nearbyResult.reason.message : "Could not refresh nearby riders.");
    if (requestResult.status === "fulfilled") {
      const latestByRide: Record<string, RideRequestData> = {};
      for (const request of requestResult.value) if (!latestByRide[request.rideId]) latestByRide[request.rideId] = request;
      setRequestsByRide(latestByRide);
    } else setRequestLoadError(requestResult.reason instanceof Error ? requestResult.reason.message : "Could not refresh your request status.");
    if (blogResult.status === "fulfilled") setBlogPosts(blogResult.value);
    else setBlogError(blogResult.reason instanceof Error ? blogResult.reason.message : "Could not refresh blog posts.");
    setBlogLoading(false);
    setRequestsLoading(false);
    setRefreshing(false);
  }

  const [when, setWhen] = useState<WhenFilter>("all");
  const visibleRides = useMemo(() => rides.filter((ride) => `${ride.title} ${ride.route} ${ride.host}`.toLowerCase().includes(search.toLowerCase()) && matchesWhen(ride.startsAt, when)), [rides, search, when]);

  return <PageShell refreshing={refreshing} onRefresh={refreshData} showFloatingActions showAppTopBar onRideCreated={(ride) => setRides((current) => [ride, ...current.filter((item) => item.id !== ride.id)].sort((left, right) => left.startsAt.localeCompare(right.startsAt)))}>
    <AppHeader title="Rides" showLocation />
    <SearchField value={search} onChangeText={setSearch} placeholder="Search rides or routes" style={styles.searchField} />
    <FilterChips value={when} onChange={setWhen} options={WHEN_FILTERS} />
    {ridesLoading ? <ActivityIndicator color={colors.leaf} style={styles.loader} /> : ridesError ? <EmptyState icon={MapPin} title="Rides couldn’t load" description={ridesError} /> : visibleRides.length ? <View style={styles.rideList}>{visibleRides.map((ride) => <RideCard key={ride.id} ride={ride} viewerIsOwner={ride.creatorId === userId} requestState={requestsByRide[ride.id]} actionPending={Boolean(busyRideIds[ride.id])} actionDisabled={requestsLoading || !!requestLoadError} actionError={requestErrors[ride.id] || requestLoadError} onViewDetails={() => router.push({ pathname: "/rides/[id]", params: { id: ride.id } })} onViewMap={() => router.push({ pathname: "/rides/[id]/map", params: { id: ride.id } })} onRequestSpot={() => handleRideRequest(ride)} onCancelRequest={() => handleRideRequest(ride)} />)}</View> : <EmptyState icon={MapPin} title={search ? "No matching rides" : "No open rides yet"} description={search ? "Try another route or clear your search." : "When riders publish open trips, they’ll appear here."} />}
    <View style={styles.blogSection}>
      <View style={styles.sectionHeading}>
        <View><Text style={styles.eyebrow}>RECENT STORIES</Text><Text style={styles.sectionTitle}>Community blog</Text></View>
        <Pressable accessibilityRole="button" onPress={() => router.push("/blog")}><Text style={styles.seeAllText}>See all</Text></Pressable>
      </View>
      {blogLoading ? <ActivityIndicator color={colors.leaf} style={styles.loader} />
        : blogError ? <EmptyState icon={BookOpen} title="Blog posts couldn’t load" description={blogError} />
          : blogPosts.length ? <View style={styles.blogList}>{blogPosts.map((post) => <BlogPostCard
            key={post.id}
            post={post}
            onPress={() => router.push({ pathname: "/blog/[id]", params: { id: post.id } })}
          />)}</View>
            : <EmptyState icon={BookOpen} title="No stories yet" description="Share a riding story or travel tip with the community." />}
    </View>
    <View style={styles.nearbySection}><View style={styles.sectionHeading}><View><Text style={styles.eyebrow}>LOCATION-BASED SUGGESTIONS</Text><Text style={styles.sectionTitle}>Riders nearby</Text></View><Navigation color={colors.leaf} size={18} /></View>
      {nearbyLoading ? <ActivityIndicator color={colors.leaf} style={styles.loader} /> : nearbyError ? <EmptyState icon={Users} title="Nearby riders couldn’t load" description={nearbyError} /> : nearbyRiders.length ? <View style={styles.peopleList}>{nearbyRiders.map((person) => <Pressable accessibilityRole="button" accessibilityLabel={`View ${person.name}'s public profile`} onPress={() => router.push({ pathname: "/users/[id]", params: { id: person.id } })} style={styles.personRow} key={person.id}><Avatar initials={person.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()} imageUrl={getImagePublicUrl("profile-images", person.avatarPath)} size={37} /><View style={styles.personInfo}><Text style={styles.personName}>{person.name}</Text><Text style={styles.personNote}>{person.city ?? "Nearby rider"} · {person.distanceKm.toFixed(1)} km</Text></View></Pressable>)}</View> : <EmptyState icon={Users} title="No nearby riders to show" description="Suggestions appear when you share an approximate location and opted-in riders are in range." />}
    </View>
  </PageShell>;
}

const styles = StyleSheet.create({
  feature: { marginHorizontal: 16, padding: 17, borderRadius: 16, backgroundColor: colors.forest },
  featureTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  liveLabel: { flexDirection: "row", alignItems: "center", gap: 6 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.lime },
  featureEyebrow: { color: colors.paleGreen, fontSize: 8, fontWeight: "800", letterSpacing: 1 },
  featureIndex: { color: colors.line, fontSize: 8, fontWeight: "700" },
  featureTitle: { marginBottom: 7, color: colors.paper, fontFamily: "Georgia", fontSize: 35, fontWeight: "500", lineHeight: 36 },
  featureDescription: { maxWidth: 245, marginBottom: 14, color: colors.paleGreen, fontSize: 10, lineHeight: 15 },
  featureMeta: { gap: 8, marginTop: 13 },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 7 },
  metaText: { color: colors.paleGreen, fontSize: 8, fontWeight: "700", letterSpacing: 0.35 },
  featureButton: { minHeight: 39, marginTop: 14, paddingHorizontal: 12, borderRadius: 14, backgroundColor: colors.paleGreen, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  featureButtonText: { color: colors.ink, fontSize: 10, fontWeight: "800" },
  distanceNote: { marginTop: 10, color: colors.line, fontSize: 7, fontWeight: "700", letterSpacing: 0.8, textAlign: "center" },
  searchField: { marginBottom: 14 },
  rideListSpacer: {},
  search: { height: 39, marginHorizontal: 16, marginBottom: 18, paddingHorizontal: 11, borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.surface, flexDirection: "row", alignItems: "center", gap: 8 },
  searchInput: { flex: 1, color: colors.ink, fontSize: 10 },
  loader: { marginVertical: 22 },
  peopleList: { marginHorizontal: 16, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 18, backgroundColor: colors.surface },
  sectionHeading: { marginTop: 25, marginBottom: 11, paddingHorizontal: 20, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  eyebrow: { color: colors.muted, fontSize: 8, fontWeight: "800", letterSpacing: 1 },
  sectionTitle: { marginTop: 5, color: colors.ink, fontFamily: "Georgia", fontSize: 22, fontWeight: "500" },
  count: { color: colors.subtle, fontFamily: "System", fontSize: 9 },
  seeAllText: { color: colors.leaf, fontSize: 8, fontWeight: "700" },
  filterRow: { gap: 7, paddingHorizontal: 20, paddingBottom: 13 },
  activeFilter: { borderColor: colors.forest, backgroundColor: colors.forest },
  activeFilterText: { color: colors.surface },
  filter: { paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: colors.line, borderRadius: 18, backgroundColor: colors.surface },
  filterText: { color: colors.muted, fontSize: 9, fontWeight: "600" },
  rideList: { gap: 18, paddingHorizontal: 16, paddingTop: 18 },
  blogSection: { marginTop: 19, paddingBottom: 8 },
  blogList: { gap: 12 },
  nearbySection: { marginTop: 26, paddingTop: 2, paddingBottom: 10 },
  nearbyDescription: { marginHorizontal: 20, marginBottom: 5, color: colors.muted, fontSize: 9 },
  personRow: { minHeight: 61, marginHorizontal: 20, borderBottomWidth: 1, borderBottomColor: colors.line, flexDirection: "row", alignItems: "center", gap: 10 },
  personInfo: { flex: 1, gap: 3 },
  personName: { color: colors.ink, fontSize: 10, fontWeight: "700" },
  personNote: { color: colors.muted, fontSize: 8 },
  addButton: { width: 29, height: 29, borderWidth: 1, borderColor: colors.paleGreen, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: colors.paleGreen },
  addedButton: { borderColor: colors.leaf, backgroundColor: colors.leaf },
  addButtonText: { color: colors.forest, fontSize: 17, lineHeight: 20 },
  mutualNote: { marginHorizontal: 20, marginTop: 12, padding: 11, borderRadius: 16, backgroundColor: colors.paleGreen, flexDirection: "row", alignItems: "center", gap: 8 },
  mutualText: { flex: 1, color: colors.muted, fontSize: 8, lineHeight: 13 },
});