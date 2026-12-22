import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, MapPin, MessageCircle, Search, UserPlus, Users, X } from "lucide-react-native";
import { ActivityIndicator, Pressable, StyleSheet, Switch, View } from "react-native";
import { AppText as Text, AppTextInput as TextInput } from "../../../components/app-text";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { AppHeader } from "../../../components/app-header";
import { SegmentedControl } from "../../../components/segmented-control";
import { SearchField } from "../../../components/ui";
import { haptic } from "../../../lib/haptics";

import { Avatar } from "../../../components/avatar";
import { EmptyState } from "../../../components/empty-state";
import { PageShell } from "../../../components/page-shell";
import { colors } from "../../../components/theme";
import { useAuth } from "../../../components/auth-provider";
import { useStoreVersion } from "../../../lib/store-events";
import { createDirectConversation, createFriendRequest, FriendData, getImagePublicUrl, loadFriendRequests, loadNearbyRiders, NearbyRiderData, PublicUserSearchData, respondToFriendRequest, searchPublicUsers } from "../../../lib/app-data";
import { disableLiveLocationSharing, enableLiveLocationSharing, getLiveLocationSharingEnabled } from "../../../services/location/live-tracking";

type FriendsTab = "Nearby" | "Search" | "Friends" | "Requests";

export default function FriendsScreen() {
  const router = useRouter();
  const { tab: requestedTab } = useLocalSearchParams<{ tab?: string }>();
  const { ready, userId } = useAuth();
  const [tab, setTab] = useState<FriendsTab>(requestedTab === "Friends" ? "Friends" : "Nearby");
  const [query, setQuery] = useState("");
  const [nearby, setNearby] = useState<NearbyRiderData[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendData[]>([]);
  const [searchResults, setSearchResults] = useState<PublicUserSearchData[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [liveSharingEnabled, setLiveSharingEnabled] = useState(false);
  const [liveSharingBusy, setLiveSharingBusy] = useState(false);
  const [liveSharingError, setLiveSharingError] = useState("");
  const liveSharingOperation = useRef(0);
  const liveSharingBusyRef = useRef(false);
  const storeVersion = useStoreVersion();

  useFocusEffect(useCallback(() => {
    if (requestedTab === "Friends") setTab("Friends");
  }, [requestedTab]));

  useFocusEffect(useCallback(() => {
    if (!ready) return;
    if (!userId) {
      setNearby([]);
      setFriendRequests([]);
      setLiveSharingEnabled(false);
      setLoading(false);
      return;
    }
    let active = true;
    setError("");
    Promise.all([loadNearbyRiders(userId), loadFriendRequests(userId)])
      .then(([nearbyRows, friendRows]) => {
        if (active) {
          setNearby(nearbyRows);
          setFriendRequests(friendRows);
        }
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load riders."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [ready, userId, storeVersion]));

  useFocusEffect(useCallback(() => {
    if (!ready || !userId) return;
    let active = true;
    const operation = liveSharingOperation.current;
    void getLiveLocationSharingEnabled(userId)
      .then((enabled) => {
        if (active && operation === liveSharingOperation.current) setLiveSharingEnabled(enabled);
      })
      .catch((cause: unknown) => {
        if (active && operation === liveSharingOperation.current) {
          setLiveSharingError(cause instanceof Error ? cause.message : "Could not load live-location sharing status.");
        }
      });
    return () => { active = false; };
  }, [ready, userId]));

  useEffect(() => {
    const normalizedQuery = query.trim();
    if (tab !== "Search" || normalizedQuery.length < 2 || !userId) {
      setSearchResults([]);
      setSearchLoading(false);
      setSearchError("");
      return;
    }

    let active = true;
    setSearchLoading(true);
    setSearchError("");
    const timer = setTimeout(() => {
      void searchPublicUsers(normalizedQuery)
        .then((results) => { if (active) setSearchResults(results); })
        .catch((cause: unknown) => {
          if (active) setSearchError(cause instanceof Error ? cause.message : "Could not search public profiles.");
        })
        .finally(() => { if (active) setSearchLoading(false); });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [tab, query, userId]);

  const visibleNearby = useMemo(() => nearby.filter((person) => person.name.toLowerCase().includes(query.toLowerCase())), [nearby, query]);
  const acceptedFriends = useMemo(() => friendRequests.filter((friend) => friend.status === "accepted" && friend.name.toLowerCase().includes(query.toLowerCase())), [friendRequests, query]);
  const pendingRequests = useMemo(() => friendRequests.filter((friend) => friend.status === "pending" && friend.name.toLowerCase().includes(query.toLowerCase())), [friendRequests, query]);
  const people = tab === "Nearby" ? visibleNearby : tab === "Friends" ? acceptedFriends : tab === "Requests" ? pendingRequests : [];

  async function sendRequest(person: { id: string }) {
    if (!userId || busyKey) return;
    setBusyKey(person.id);
    setActionErrors((current) => ({ ...current, [person.id]: "" }));
    try {
      await createFriendRequest(userId, person.id);
      setFriendRequests(await loadFriendRequests(userId, true));
    } catch (cause) {
      setActionErrors((current) => ({ ...current, [person.id]: cause instanceof Error ? cause.message : "Could not send the friend request." }));
    } finally {
      setBusyKey("");
    }
  }

  async function answerRequest(friend: FriendData, accept: boolean) {
    if (!userId || busyKey) return;
    setBusyKey(friend.id);
    setActionErrors((current) => ({ ...current, [friend.id]: "" }));
    try {
      await respondToFriendRequest(friend.id, accept, userId);
      setFriendRequests(await loadFriendRequests(userId, true));
    } catch (cause) {
      setActionErrors((current) => ({ ...current, [friend.id]: cause instanceof Error ? cause.message : "Could not respond to the friend request." }));
    } finally {
      setBusyKey("");
    }
  }

  async function openChat(friend: FriendData) {
    if (!userId || busyKey) return;
    setBusyKey(friend.id);
    setActionErrors((current) => ({ ...current, [friend.id]: "" }));
    try {
      const conversationId = await createDirectConversation(friend.otherUserId, userId);
      router.push({ pathname: "/chat/[id]", params: { id: conversationId, title: friend.name } });
    } catch (cause) {
      setActionErrors((current) => ({ ...current, [friend.id]: cause instanceof Error ? cause.message : "Could not open this conversation." }));
    } finally {
      setBusyKey("");
    }
  }

  async function changeLiveLocationSharing(enabled: boolean) {
    if (!userId || liveSharingBusyRef.current) return;
    liveSharingBusyRef.current = true;
    liveSharingOperation.current += 1;
    setLiveSharingBusy(true);
    setLiveSharingError("");
    try {
      if (enabled) await enableLiveLocationSharing(userId);
      else await disableLiveLocationSharing(userId);
      setLiveSharingEnabled(enabled);
    } catch (cause) {
      setLiveSharingError(cause instanceof Error ? cause.message : "Could not update live-location sharing.");
    } finally {
      liveSharingBusyRef.current = false;
      setLiveSharingBusy(false);
    }
  }

  async function refreshData() {
    if (!userId || refreshing) return;
    setRefreshing(true);
    setError("");
    const [nearbyResult, friendsResult, searchResult] = await Promise.allSettled([
      loadNearbyRiders(userId, true),
      loadFriendRequests(userId, true),
      tab === "Search" && query.trim().length >= 2 ? searchPublicUsers(query) : Promise.resolve(null),
    ]);
    if (nearbyResult.status === "fulfilled") setNearby(nearbyResult.value);
    else setError(nearbyResult.reason instanceof Error ? nearbyResult.reason.message : "Could not refresh nearby riders.");
    if (friendsResult.status === "fulfilled") setFriendRequests(friendsResult.value);
    else setError(friendsResult.reason instanceof Error ? friendsResult.reason.message : "Could not refresh friend requests.");
    if (searchResult.status === "fulfilled" && searchResult.value) setSearchResults(searchResult.value);
    else if (searchResult.status === "rejected") setSearchError(searchResult.reason instanceof Error ? searchResult.reason.message : "Could not refresh public profiles.");
    setRefreshing(false);
  }

  return <PageShell refreshing={refreshing} onRefresh={refreshData} showFloatingActions showAppTopBar><AppHeader title="Friends" />
    {tab === "Nearby" && <View style={styles.locationCard}><View style={styles.locationIcon}><MapPin color={colors.info} size={19} /></View><View style={styles.locationCopy}><Text style={styles.locationTitle}>Nearby riders</Text><Text style={styles.locationSubtitle}>Location-based results from riders who opted in.</Text></View></View>}
    {tab === "Friends" && <View style={[styles.locationCard, styles.liveLocationCard]}>
      <View style={styles.liveSharingRow}>
        <View style={styles.locationIcon}><MapPin color={colors.info} size={19} /></View>
        <View style={styles.locationCopy}>
          <Text style={styles.locationTitle}>Share live location</Text>
          <Text style={styles.locationSubtitle}>You and your accepted friends must turn this on to see each other on the map.</Text>
        </View>
        {liveSharingBusy ? <ActivityIndicator size="small" color={colors.leaf} /> : <Switch
            accessibilityLabel="Share live location with accepted friends"
            value={liveSharingEnabled}
            disabled={!userId}
            onValueChange={(enabled) => void changeLiveLocationSharing(enabled)}
            trackColor={{ false: colors.line, true: colors.success }}
            thumbColor={colors.surface}
          />}
      </View>
      {!!liveSharingError && <Text accessibilityRole="alert" style={styles.liveSharingError}>{liveSharingError}</Text>}
    </View>}
    <SearchField value={query} onChangeText={setQuery} placeholder={tab === "Search" ? "Search public profiles worldwide" : tab === "Nearby" ? "Filter nearby riders" : "Search friends"} style={styles.searchField} />
    <SegmentedControl style={styles.segments} value={tab} onChange={setTab} options={[
      { key: "Nearby", label: "Nearby" },
      { key: "Search", label: "Search" },
      { key: "Friends", label: "Friends" },
      { key: "Requests", label: "Requests", count: friendRequests.filter((friend) => friend.status === "pending").length },
    ]} />
    <View style={styles.listHeader}><Text style={styles.eyebrow}>{tab === "Nearby" ? "Riders near you" : tab === "Search" ? "Public profiles" : tab === "Friends" ? "Your friends" : "Friend requests"}</Text><Text style={styles.count}>{tab === "Search" ? searchLoading ? "…" : searchResults.length : loading ? "…" : people.length}</Text></View>
    {tab === "Search" ? query.trim().length < 2
      ? <EmptyState icon={Search} title="Search all public profiles" description="Enter at least 2 characters to search riders worldwide." />
      : searchLoading ? <ActivityIndicator color={colors.leaf} style={styles.loader} />
      : searchError ? <EmptyState icon={Users} title="Profiles couldn’t load" description={searchError} />
      : searchResults.length ? <View style={styles.peopleList}>{searchResults.map((person) => {
        const relationship = friendRequests.find((friend) => friend.otherUserId === person.id);
        const status = relationship?.status === "accepted"
          ? "Friend"
          : relationship?.status === "pending"
            ? relationship.direction === "outgoing" ? "Request sent" : "Respond in Requests"
            : null;
        return <View style={styles.personCard} key={person.id}>
          <Avatar initials={person.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()} imageUrl={getImagePublicUrl("profile-images", person.avatarPath)} size={52} />
          <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/users/[id]", params: { id: person.id } })} style={styles.personInfo}>
            <Text style={styles.personName}>{person.name}</Text><Text style={styles.personNote}>Public profile</Text>
            {!!actionErrors[person.id] && <Text accessibilityRole="alert" style={styles.actionError}>{actionErrors[person.id]}</Text>}
          </Pressable>
          {status ? <Text style={styles.statusText}>{status}</Text> : <Pressable accessibilityLabel={`Send friend request to ${person.name}`} disabled={!!busyKey} onPress={() => { haptic.light(); sendRequest(person); }} style={[styles.actionButton, styles.addButton, !!busyKey && styles.actionDisabled]}>{busyKey === person.id ? <ActivityIndicator size="small" color={colors.forest} /> : <Text style={styles.addText}>Add</Text>}</Pressable>}
        </View>;
      })}</View> : <EmptyState icon={Users} title="No matching profiles" description="Try a different name. Only riders with public discovery enabled appear in search." />
      : loading ? <ActivityIndicator color={colors.leaf} style={styles.loader} /> : error ? <EmptyState icon={Users} title="Riders couldn’t load" description={error} /> : people.length ? <View style={styles.peopleList}>{people.map((person) => {
      const isNearby = "distanceKm" in person;
      const relationship = isNearby ? friendRequests.find((friend) => friend.otherUserId === person.id) : person;
      const initials = person.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
      const detail = isNearby ? `${person.city ?? "Nearby"} · ${person.distanceKm.toFixed(1)} km away` : person.status === "accepted" ? "Friend" : person.direction === "incoming" ? "Incoming request" : "Request sent";
      const status = isNearby ? relationship?.status === "accepted" ? "Friend" : relationship?.status === "pending" ? relationship.direction === "outgoing" ? "Request sent" : "Respond in Requests" : "Nearby" : detail;
      const actionKey = isNearby ? person.id : person.id;
      return <View style={styles.personCard} key={person.id}>
        <Avatar initials={initials} imageUrl={getImagePublicUrl("profile-images", person.avatarPath)} size={52} />
        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/users/[id]", params: { id: isNearby ? person.id : person.otherUserId } })} style={styles.personInfo}><Text style={styles.personName}>{person.name}</Text><Text style={styles.personNote}>{detail}</Text>{!!actionErrors[actionKey] && <Text accessibilityRole="alert" style={styles.actionError}>{actionErrors[actionKey]}</Text>}</Pressable>
        {tab === "Nearby" && isNearby && (!relationship || relationship.status === "declined") ? <Pressable accessibilityLabel={`Send friend request to ${person.name}`} disabled={!!busyKey} onPress={() => { haptic.light(); sendRequest(person); }} style={[styles.actionButton, styles.addButton, !!busyKey && styles.actionDisabled]}>{busyKey === person.id ? <ActivityIndicator size="small" color={colors.forest} /> : <Text style={styles.addText}>Add</Text>}</Pressable> : tab === "Requests" && !isNearby && person.direction === "incoming" ? <View style={styles.actions}><Pressable accessibilityLabel={`Accept friend request from ${person.name}`} disabled={!!busyKey} onPress={() => { haptic.success(); answerRequest(person, true); }} style={[styles.actionButton, styles.acceptButton, !!busyKey && styles.actionDisabled]}>{busyKey === person.id ? <ActivityIndicator size="small" color={colors.forest} /> : <Check color={colors.forest} size={16} />}</Pressable><Pressable accessibilityLabel={`Decline friend request from ${person.name}`} disabled={!!busyKey} onPress={() => { haptic.warning(); answerRequest(person, false); }} style={[styles.actionButton, styles.declineButton, !!busyKey && styles.actionDisabled]}><X color={colors.danger} size={15} /></Pressable></View> : tab === "Friends" && !isNearby ? <Pressable accessibilityLabel={`Message ${person.name}`} disabled={!!busyKey} onPress={() => openChat(person)} style={[styles.actionButton, styles.chatButton, !!busyKey && styles.actionDisabled]}>{busyKey === person.id ? <ActivityIndicator size="small" color={colors.forest} /> : <MessageCircle color={colors.forest} size={15} />}</Pressable> : <Text style={styles.statusText}>{status}</Text>}
      </View>;
    })}</View> : <EmptyState icon={tab === "Nearby" ? MapPin : Users} title={tab === "Nearby" ? "No nearby riders yet" : tab === "Friends" ? "No friends yet" : "No pending requests"} description={tab === "Nearby" ? "Nearby suggestions use live location. Turn on Nearby discovery in your profile to appear for other riders." : tab === "Friends" ? "Accepted friend connections will appear here." : "Incoming and outgoing requests involving your account will appear here."} />}
  </PageShell>;
}

const styles = StyleSheet.create({
  locationCard: { marginHorizontal: 16, marginBottom: 16, padding: 14, borderRadius: 22, backgroundColor: colors.infoTint, flexDirection: "row", alignItems: "center", gap: 12 },
  liveLocationCard: { flexDirection: "column", alignItems: "stretch" },
  liveSharingRow: { width: "100%", flexDirection: "row", alignItems: "center", gap: 10 },
  locationIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: colors.paper }, locationCopy: { flex: 1, gap: 3 }, locationTitle: { color: colors.ink, fontSize: 12, fontWeight: "700" }, locationSubtitle: { color: colors.muted, fontSize: 10 },
  liveSharingError: { marginTop: 7, color: colors.danger, fontSize: 9, lineHeight: 13 },
  segments: { marginBottom: 18 },
  searchField: { marginBottom: 14 },
  addText: { color: colors.forest, fontSize: 11, fontWeight: "700" },
  tabs: { marginHorizontal: 20, marginBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.line, flexDirection: "row", justifyContent: "space-between", gap: 12 }, tab: { paddingBottom: 9 }, tabActive: { borderBottomWidth: 2, borderBottomColor: colors.forest }, tabText: { color: colors.muted, fontSize: 10, fontWeight: "600" }, tabTextActive: { color: colors.forest, fontWeight: "800" },
  search: { display: "none" }, searchInput: { flex: 1, color: colors.ink, fontSize: 10 },
  listHeader: { marginHorizontal: 20, marginBottom: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, eyebrow: { color: colors.muted, fontSize: 10, fontWeight: "600" }, count: { color: colors.subtle, fontSize: 10 },
  peopleList: { marginHorizontal: 16, paddingHorizontal: 16, borderRadius: 24, backgroundColor: colors.surface }, personCard: { minHeight: 84, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, flexDirection: "row", alignItems: "center", gap: 14 }, personInfo: { flex: 1, gap: 4 }, personName: { color: colors.ink, fontSize: 13, fontWeight: "700" }, personNote: { marginTop: 2, color: colors.muted, fontSize: 10 }, statusText: { color: colors.muted, fontSize: 10, fontWeight: "500" }, actions: { flexDirection: "row", gap: 5 }, actionButton: { minWidth: 44, height: 40, paddingHorizontal: 16, borderRadius: 999, alignItems: "center", justifyContent: "center" }, addButton: { minWidth: 78, backgroundColor: colors.paleGreen }, acceptButton: { backgroundColor: colors.successTint }, chatButton: { backgroundColor: colors.paleGreen }, declineButton: { backgroundColor: "#FBEDE8" }, actionDisabled: { opacity: 0.55 }, actionError: { color: colors.danger, fontSize: 7, lineHeight: 10 }, loader: { marginVertical: 22 },
});