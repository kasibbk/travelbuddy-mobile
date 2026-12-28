import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { ArrowLeft, Bell, Check, Settings, MapPin, MessageCircle, Route, Users, X } from "lucide-react-native";
import { AppText as Text } from "../../components/app-text";
import { Avatar } from "../../components/avatar";
import { EmptyState } from "../../components/empty-state";
import { RideCard } from "../../components/ride-card";
import { SegmentedControl } from "../../components/segmented-control";
import { colors } from "../../components/theme";
import { FilterChips, ListGroup, PillButton, SearchField, SectionLabel, StatusChip } from "../../components/ui";
import type { RideCardData } from "../../lib/app-data";
import { haptic } from "../../lib/haptics";
import { demoBanner, demoRide } from "../../lib/demo-data";

// Developer-only screen gallery (Settings > Developer). Every screen's main pieces rendered with
// sample data in each state, so the design can be checked without real rides, friends or chats.

type Screen = "discover" | "rides" | "friends" | "messages" | "parts";
type State = "full" | "empty" | "loading" | "error" | "long";

const SCREENS: { key: Screen; label: string }[] = [
  { key: "discover", label: "Rides" }, { key: "rides", label: "My rides" }, { key: "friends", label: "Friends" }, { key: "messages", label: "Chats" }, { key: "parts", label: "Parts" },
];
const STATES: { key: State; label: string }[] = [
  { key: "full", label: "With data" }, { key: "empty", label: "Empty" }, { key: "loading", label: "Loading" }, { key: "error", label: "Error" }, { key: "long", label: "Long text" },
];

const banner = demoBanner;
let demoCount = 0;
function ride(overrides: Partial<RideCardData>): RideCardData {
  demoCount += 1;
  return demoRide({ id: `demo-${demoCount}`, ...overrides });
}

const LONG = "Sunday sunrise loop through the Western Ghats with breakfast at the top and a long scenic way back";

export default function ScreenGallery() {
  const router = useRouter();
  const [screen, setScreen] = useState<Screen>("discover");
  const [state, setState] = useState<State>("full");
  const long = state === "long";

  useEffect(() => {
    if (!__DEV__) router.replace("/(tabs)/discover");
  }, [router]);

  if (!__DEV__) return null;

  return <View style={styles.screen}>
    <View style={styles.top}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.ink} size={22} /></Pressable>
      <Text accessibilityRole="header" style={styles.topTitle}>Screen gallery</Text>
    </View>
    <SegmentedControl options={SCREENS} value={screen} onChange={setScreen} style={styles.segment} />
    {screen !== "parts" && <View style={styles.states}><FilterChips options={STATES} value={state} onChange={setState} /></View>}
    <ScrollView contentContainerStyle={styles.content}>
      {screen === "parts" ? <Parts /> : state === "loading" ? <ActivityIndicator color={colors.leaf} style={styles.loader} />
        : state === "error" ? <EmptyState icon={X} title="Couldn’t load" description="Check your connection and pull down to try again." />
        : state === "empty" ? <EmptyFor screen={screen} />
        : screen === "discover" ? <DiscoverPreview long={long} />
        : screen === "rides" ? <MyRidesPreview long={long} />
        : screen === "friends" ? <FriendsPreview long={long} />
        : <MessagesPreview long={long} />}
    </ScrollView>
  </View>;
}

function TitleRow({ title }: { title: string }) {
  return <View style={styles.titleRow}>
    <Text style={styles.largeTitle}>{title}</Text>
    <View style={styles.bell}><Bell color={colors.ink} size={21} /></View>
    <View style={styles.bell}><Settings color={colors.ink} size={21} /></View>
    <Avatar initials="S" size={44} />
  </View>;
}

function EmptyFor({ screen }: { screen: Screen }) {
  if (screen === "discover") return <><TitleRow title="Rides" /><EmptyState icon={MapPin} title="No open rides yet" description="Rides other riders open to the public will show up here." /></>;
  if (screen === "rides") return <><TitleRow title="My rides" /><EmptyState icon={Route} title="No active rides yet" description="Rides you create, administer, or are approved to join will appear here." /></>;
  if (screen === "friends") return <><TitleRow title="Friends" /><EmptyState icon={Users} title="No nearby riders yet" description="Turn on Nearby discovery in your profile to appear for other riders." /></>;
  return <><TitleRow title="Messages" /><EmptyState icon={MessageCircle} title="No conversations yet" description="Ride chats and direct messages will appear here." /></>;
}

function DiscoverPreview({ long }: { long: boolean }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [when, setWhen] = useState("all");
  // Request / Cancel really toggle here: a short "sending" spin, then the new state.
  const [requests, setRequests] = useState<Record<string, "none" | "busy" | "pending">>({ "demo-b": "pending" });
  const openMap = (id: string) => router.push({ pathname: "/rides/[id]/map", params: { id } });
  const [shownPending, setShownPending] = useState<Record<string, boolean>>({ "demo-b": true });
  const toggle = (id: string) => {
    const next = requests[id] === "pending" ? "none" : "pending";
    setTimeout(() => setShownPending((current) => ({ ...current, [id]: next === "pending" })), 700);
    setRequests((current) => ({ ...current, [id]: "busy" }));
    setTimeout(() => { setRequests((current) => ({ ...current, [id]: next })); if (next === "pending") haptic.success(); }, 700);
  };
  const stateOf = (id: string) => shownPending[id] ? { id: "r", rideId: id, status: "pending" as const, vehicleType: null, shareProviderId: null } : undefined;
  const cardProps = (id: string) => ({ onViewMap: () => openMap(id), onRequestSpot: () => toggle(id), onCancelRequest: () => toggle(id), actionPending: requests[id] === "busy", requestState: stateOf(id) });
  return <>
    <TitleRow title="Rides" />
    <View style={styles.location}><MapPin color={colors.accentDeep} size={18} /><Text style={styles.locationText}>Set your location</Text></View>
    <SearchField value={search} onChangeText={setSearch} placeholder="Search rides or routes" style={styles.gap} />
    <FilterChips value={when} onChange={setWhen} options={[{ key: "all", label: "All" }, { key: "today", label: "Today" }, { key: "week", label: "This week" }, { key: "weekend", label: "Weekend" }]} />
    <View style={styles.list}>
      <SectionLabel>Request (default)</SectionLabel>
      <RideCard ride={ride(long ? { id: "demo-a", title: LONG, route: `${LONG} → ${LONG}` } : { id: "demo-a", title: "Coorg weekend run" })} bannerUri={banner("coorg")} {...cardProps("demo-a")} />
      <SectionLabel>Request pending</SectionLabel>
      <RideCard ride={ride({ id: "demo-b", title: "Nandi Hills sunrise" })} bannerUri={banner("nandi")} {...cardProps("demo-b")} />
      <SectionLabel>Confirmed</SectionLabel>
      <RideCard ride={ride({ title: "Hulimangala weekend loop" })} requestState={{ id: "r", rideId: "x", status: "approved", vehicleType: null, shareProviderId: null }} onViewMap={() => router.push({ pathname: "/rides/[id]/map", params: { id: "demo-map" } })} />
      <SectionLabel>You host · Live now</SectionLabel>
      <RideCard ride={ride({ title: "Sunday sunrise ride", status: "started" })} bannerUri={banner("sunrise")} viewerIsOwner onViewMap={() => router.push({ pathname: "/rides/[id]/map", params: { id: "demo-map" } })} />
      <SectionLabel>Button busy / error</SectionLabel>
      <RideCard ride={ride({ title: "Malshej ghat dawn ride" })} bannerUri={banner("ghat")} actionPending actionError="Couldn’t send your request. Try again." onViewMap={() => router.push({ pathname: "/rides/[id]/map", params: { id: "demo-map" } })} onRequestSpot={() => undefined} />
    </View>
  </>;
}

function MyRidesPreview({ long }: { long: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState("Active");
  return <>
    <TitleRow title="My rides" />
    <View style={styles.stats}>
      {[["2", "Active"], ["1", "To review"], ["14", "Ended"]].map(([value, label]) => <View key={label} style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>)}
    </View>
    <SegmentedControl value={tab} onChange={setTab} options={[{ key: "Active", label: "Active" }, { key: "Requests", label: "Requests", count: 1 }, { key: "Past", label: "Past" }, { key: "Admins", label: "Admin" }]} style={styles.gap} />
    <View style={styles.list}>
      <RideCard variant="compact" ride={ride({ title: long ? LONG : "Bengaluru to Coorg" })} bannerUri={banner("hills")} chips={[{ label: "Confirmed", tone: "green" }, { label: "Admin", tone: "grey" }]} onViewMap={() => router.push({ pathname: "/rides/[id]/map", params: { id: "demo-map" } })} />
      <RideCard variant="compact" ride={ride({})} bannerUri={banner("sunset")} chips={[{ label: "Pending", tone: "amber" }]} onViewMap={() => router.push({ pathname: "/rides/[id]/map", params: { id: "demo-map" } })} />
      <RideCard variant="compact" ride={ride({ title: "Night ride to Nandi", status: "started" })} chips={[{ label: "Live", tone: "live" }, { label: "Host", tone: "gold" }]} onViewMap={() => router.push({ pathname: "/rides/[id]/map", params: { id: "demo-map" } })} />
      <RideCard variant="compact" ride={ride({ title: "Old ride", status: "cancelled" })} chips={[{ label: "Cancelled", tone: "red" }]} onViewMap={() => router.push({ pathname: "/rides/[id]/map", params: { id: "demo-map" } })} />
    </View>
  </>;
}

function PersonRow({ name, detail, action, last }: { name: string; detail: string; action: React.ReactNode; last?: boolean }) {
  return <View style={[styles.row, !last && styles.rowDivider]}>
    <Avatar initials={name.slice(0, 1)} size={52} />
    <View style={styles.rowCopy}><Text numberOfLines={1} style={styles.rowTitle}>{name}</Text><Text numberOfLines={1} style={styles.rowDetail}>{detail}</Text></View>
    {action}
  </View>;
}

function FriendsPreview({ long }: { long: boolean }) {
  const [tab, setTab] = useState("Nearby");
  const [query, setQuery] = useState("");
  return <>
    <TitleRow title="Friends" />
    <SearchField value={query} onChangeText={setQuery} placeholder="Search riders worldwide" style={styles.gap} />
    <SegmentedControl value={tab} onChange={setTab} options={[{ key: "Nearby", label: "Nearby" }, { key: "Friends", label: "Friends" }, { key: "Requests", label: "Requests", count: 2 }]} style={styles.gap} />
    <SectionLabel>Riders near you</SectionLabel>
    <ListGroup>
      <PersonRow name={long ? "Aarav Krishnamurthy Venkataraman" : "Aarav"} detail="Bengaluru · 1.2 km away" action={<PillButton size="small" tone="tint" label="Add" />} />
      <PersonRow name="Meera" detail="Indiranagar · 3.4 km away" action={<PillButton size="small" tone="tint" label="Add" loading />} />
      <PersonRow name="Karthik" detail="Koramangala · 5.0 km away" action={<Text style={styles.muted}>Requested</Text>} />
      <PersonRow name="Diya" detail="Incoming request" last action={<View style={styles.actions}><PillButton size="small" tone="tint" label="Accept" icon={<Check color={colors.forest} size={16} />} /><PillButton size="small" tone="danger" label="Decline" /></View>} />
    </ListGroup>
  </>;
}

function MessagesPreview({ long }: { long: boolean }) {
  const [tab, setTab] = useState("All");
  const [query, setQuery] = useState("");
  const rows = [
    { title: long ? LONG : "Bengaluru to Coorg", detail: "Ride chat · Sat 28 Nov", preview: "Meera: I’ll bring the extra helmet", time: "9:41", unread: 3, ride: true },
    { title: "Aarav", detail: "", preview: "See you at the petrol station", time: "Yesterday", unread: 0, ride: false },
    { title: "Hulimangala weekend loop", detail: "Ride chat · Tue", preview: "Karthik: Route looks good", time: "Tue", unread: 1, ride: true },
    { title: "Diya", detail: "", preview: "Thanks for the ride!", time: "Mon", unread: 0, ride: false },
  ];
  return <>
    <TitleRow title="Messages" />
    <SearchField value={query} onChangeText={setQuery} placeholder="Search messages" style={styles.gap} />
    <SegmentedControl value={tab} onChange={setTab} options={[{ key: "All", label: "All" }, { key: "Ride chats", label: "Ride chats" }, { key: "Direct", label: "Direct" }]} style={styles.gap} />
    <ListGroup>
      {rows.map((row, index) => <View key={row.title} style={[styles.row, index < rows.length - 1 && styles.rowDivider]}>
        <View><Avatar initials={row.title.slice(0, 2).toUpperCase()} size={54} />{row.ride && <View style={styles.rideMark}><Route color={colors.forest} size={12} /></View>}</View>
        <View style={styles.rowCopy}>
          <Text numberOfLines={1} style={styles.rowTitle}>{row.title}</Text>
          {!!row.detail && <Text numberOfLines={1} style={styles.rowDetail}>{row.detail}</Text>}
          <Text numberOfLines={1} style={[styles.preview, row.unread > 0 && styles.previewUnread]}>{row.preview}</Text>
        </View>
        <View style={styles.meta}><Text style={styles.rowDetail}>{row.time}</Text>{row.unread > 0 && <View style={styles.unread}><Text style={styles.unreadText}>{row.unread}</Text></View>}</View>
      </View>)}
    </ListGroup>
  </>;
}

function Parts() {
  return <View style={styles.parts}>
    <SectionLabel>Colours and what they mean</SectionLabel>
    <ListGroup style={styles.gapBottom}>
      {[
        [colors.forest, "Sea · actions", "Buttons, active tab, + button, links, map route"],
        [colors.success, "Ground · go / live", "Live rides, Confirmed, Accept, start of a route"],
        [colors.info, "Sky · places", "Location, Nearby, live-location cards, you on the map"],
        [colors.attention, "Mud · waiting", "Pending, unread and request counts, destination"],
        [colors.danger, "Red · destructive", "Delete, decline, errors (kept as a warning red)"],
      ].map(([swatch, name, use], index, all) => <View key={name} style={[styles.row, index < all.length - 1 && styles.rowDivider]}>
        <View style={[styles.colourDot, { backgroundColor: swatch }]} />
        <View style={styles.rowCopy}><Text style={styles.rowTitle}>{name}</Text><Text style={styles.rowDetail}>{use}</Text></View>
      </View>)}
    </ListGroup>
    <View style={styles.wrap}><StatusChip label="Live" tone="live" /><StatusChip label="Nearby" tone="info" /></View>
    <SectionLabel>Buttons</SectionLabel>
    <View style={styles.wrap}>
      <PillButton label="Primary" onPress={() => haptic.success()} />
      <PillButton label="Tint" tone="tint" />
      <PillButton label="Outline" tone="ghost" />
      <PillButton label="Delete" tone="danger" onPress={() => haptic.warning()} />
      <PillButton label="Loading" loading />
      <PillButton label="Disabled" disabled />
    </View>
    <View style={styles.padded}><PillButton label="Create ride" size="large" /></View>
    <SectionLabel>Status chips</SectionLabel>
    <View style={styles.wrap}>
      <StatusChip label="Confirmed" tone="green" /><StatusChip label="Pending" tone="amber" /><StatusChip label="Admin" tone="grey" /><StatusChip label="Live" tone="live" /><StatusChip label="Cancelled" tone="red" />
    </View>
    <SectionLabel>Vibrations (tap to feel)</SectionLabel>
    <View style={styles.wrap}>
      {(["selection", "light", "medium", "success", "warning", "error"] as const).map((kind) => <PillButton key={kind} size="small" tone="tint" label={kind} onPress={() => haptic[kind]()} />)}
    </View>
    <SectionLabel>Empty state</SectionLabel>
    <EmptyState icon={Users} title="No friends yet" description="Accepted friend connections will appear here." />
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  top: { minHeight: 52, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 6 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  topTitle: { color: colors.ink, fontSize: 13, fontWeight: "700" },
  segment: { marginBottom: 10 },
  states: { marginBottom: 8 },
  content: { paddingTop: 8, paddingBottom: 60 },
  loader: { marginTop: 60 },
  titleRow: { paddingHorizontal: 20, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 10 },
  largeTitle: { flex: 1, color: colors.ink, fontSize: 34, fontWeight: "800", letterSpacing: -0.6 },
  bell: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.track },
  location: { marginHorizontal: 20, marginBottom: 14, flexDirection: "row", alignItems: "center", gap: 6 },
  locationText: { color: colors.ink, fontSize: 10, fontWeight: "500" },
  gap: { marginBottom: 14 },
  list: { gap: 14, paddingHorizontal: 16, paddingTop: 16 },
  stats: { marginHorizontal: 16, marginBottom: 16, flexDirection: "row", gap: 10 },
  stat: { flex: 1, minHeight: 92, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: 18, backgroundColor: colors.track },
  statValue: { color: colors.ink, fontSize: 30, fontWeight: "800" },
  statLabel: { color: colors.muted, fontSize: 10, fontWeight: "500" },
  row: { minHeight: 84, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 14 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { color: colors.ink, fontSize: 13, fontWeight: "700" },
  rowDetail: { color: colors.muted, fontSize: 10 },
  preview: { color: colors.ink, fontSize: 10 },
  previewUnread: { fontWeight: "700" },
  meta: { alignItems: "flex-end", gap: 6 },
  unread: { minWidth: 26, height: 26, paddingHorizontal: 7, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colors.forest },
  unreadText: { color: colors.surface, fontSize: 9, fontWeight: "800" },
  rideMark: { position: "absolute", right: -4, bottom: -3, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.surface, backgroundColor: colors.paleGreen },
  muted: { color: colors.muted, fontSize: 10 },
  colourDot: { width: 40, height: 40, borderRadius: 20 },
  gapBottom: { marginBottom: 16 },
  actions: { flexDirection: "row", gap: 6 },
  parts: { paddingTop: 8, gap: 6 },
  wrap: { paddingHorizontal: 16, marginBottom: 16, flexDirection: "row", flexWrap: "wrap", gap: 10 },
  padded: { paddingHorizontal: 16, marginBottom: 16 },
});
