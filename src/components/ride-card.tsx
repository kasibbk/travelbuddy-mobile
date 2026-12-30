import { CalendarDays, ChevronRight, Clock3, Map as MapIcon, MapPin, Route as RouteIcon, Users } from "lucide-react-native";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { useState } from "react";
import { AppText as Text } from "./app-text";
import { getImagePublicUrl, RideCardData, RideRequestData } from "../lib/app-data";
import { ImagePreviewModal } from "./image-preview-modal";
import { Avatar } from "./avatar";
import { colors } from "./theme";
import { haptic } from "../lib/haptics";
import { PillButton, StatusChip, type ChipTone } from "./ui";

type RideCardProps = {
  ride: RideCardData;
  /** "board" = Discover card with request button; "compact" = My rides list card with status chips. */
  variant?: "board" | "compact";
  requestState?: RideRequestData;
  viewerIsOwner?: boolean;
  viewerIsAdmin?: boolean;
  actionPending?: boolean;
  actionDisabled?: boolean;
  actionError?: string;
  chips?: { label: string; tone: ChipTone }[];
  onViewDetails?: () => void;
  onViewMap: () => void;
  onPressHost?: () => void;
  onRequestSpot?: () => void;
  onCancelRequest?: () => void;
  /** For the screen gallery: show this image URL instead of the stored banner. */
  bannerUri?: string;
};

function splitRoute(route: string | null | undefined): [string, string] {
  if (!route) return ["Route not set", ""];
  const [start, ...rest] = route.split(" → ");
  return [start ?? route, rest.join(" → ")];
}

function initialsOf(name: string) {
  return name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "R";
}

export function RideCard(props: RideCardProps) {
  return props.variant === "compact" ? <CompactRideCard {...props} /> : <BoardRideCard {...props} />;
}

function Banner({ ride, height, bannerUri, children, onViewMap }: { ride: RideCardData; height: number; bannerUri?: string; children?: React.ReactNode; onViewMap: () => void }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const bannerUrl = getImagePublicUrl("ride-banners", ride.bannerImagePath);
  const hasImage = !!bannerUrl || !!bannerUri;
  return <View style={[styles.banner, { height }]}>
    {hasImage
      ? <Pressable accessibilityRole="imagebutton" accessibilityLabel={`View ${ride.title} banner`} disabled={!bannerUrl} onPress={() => setPreviewOpen(true)} style={StyleSheet.absoluteFill}>
          <Image source={{ uri: bannerUri ?? bannerUrl! }} style={styles.bannerImage} />
        </Pressable>
      : <View style={styles.bannerEmpty}><RouteIcon color={colors.leaf} size={30} strokeWidth={1.6} /></View>}
    {children}
    <Pressable accessibilityRole="button" accessibilityLabel={`Open ${ride.title} route map`} hitSlop={8} onPress={() => { haptic.light(); onViewMap(); }} style={styles.mapButton}>
      <MapIcon color="#FFFFFF" size={19} strokeWidth={2.2} />
    </Pressable>
    {!!bannerUrl && <ImagePreviewModal imageUrl={bannerUrl} visible={previewOpen} label={ride.title} onClose={() => setPreviewOpen(false)} />}
  </View>;
}

function BoardRideCard({ ride, requestState, viewerIsOwner = false, viewerIsAdmin = false, actionPending = false, actionDisabled = false, actionError = "", onViewDetails, onViewMap, onPressHost, onRequestSpot, onCancelRequest, bannerUri }: RideCardProps) {
  const [start, destination] = splitRoute(ride.route);
  const pending = requestState?.status === "pending";
  const approved = requestState?.status === "approved";
  const onHold = requestState?.status === "on_hold";
  let action: React.ReactNode = null;
  if (viewerIsOwner) action = <StatusChip label="You host" tone="gold" />;
  else if (viewerIsAdmin || approved) action = <StatusChip label="Confirmed" tone="green" />;
  else if (onHold) action = <StatusChip label="On hold" tone="amber" />;
  else if (onRequestSpot) action = <PillButton
    label={pending ? "Cancel request" : "Request"}
    tone={pending ? "ghost" : "primary"}
    loading={actionPending}
    disabled={actionDisabled}
    accessibilityLabel={pending ? `Cancel request for ${ride.title}` : `Request a spot on ${ride.title}`}
    onPress={pending ? onCancelRequest : onRequestSpot}
  />;

  return <Pressable accessibilityRole="button" accessibilityLabel={`${ride.title}, ${ride.date} ${ride.time}`} disabled={!onViewDetails} onPress={() => { haptic.light(); onViewDetails?.(); }} style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}>
    <Banner ride={ride} height={170} bannerUri={bannerUri} onViewMap={onViewMap}>
      <View style={styles.dateChip}><Text maxFontSizeMultiplier={1.3} style={styles.dateChipText}>{ride.date} · {ride.time}</Text></View>
      {ride.status === "started" && <View style={styles.liveChip}><StatusChip label="Live" tone="live" /></View>}
    </Banner>
    <View style={styles.body}>
      <Text numberOfLines={2} style={styles.title}>{ride.title}</Text>
      <View style={styles.routeBlock}>
        <View style={styles.routeRow}><View style={styles.dotFilled} /><Text numberOfLines={1} style={styles.routeText}>{start}</Text></View>
        {!!destination && <><View style={styles.routeLine} /><View style={styles.routeRow}><View style={styles.dotHollow} /><Text numberOfLines={1} style={styles.routeText}>{destination}</Text></View></>}
      </View>
      <View style={styles.metrics}>
        <Metric icon={<RouteIcon color={colors.muted} size={17} />} text={ride.distance} />
        <View style={styles.metricDivider} />
        <Metric icon={<Clock3 color={colors.muted} size={17} />} text={ride.duration} />
        <View style={styles.metricDivider} />
        <Metric icon={<Users color={colors.muted} size={17} />} text={`${ride.capacity} spots`} />
      </View>
      <View style={styles.footer}>
        {!viewerIsOwner && onPressHost
          ? <Pressable accessibilityRole="button" accessibilityLabel={`View ${ride.host}'s profile`} hitSlop={6} onPress={(event) => { event.stopPropagation(); haptic.light(); onPressHost(); }} style={styles.host}>
              <Avatar initials={initialsOf(ride.host)} size={40} />
              <Text numberOfLines={1} style={[styles.hostName, styles.hostLink]}>{ride.host}</Text>
            </Pressable>
          : <View style={styles.host}><Avatar initials={initialsOf(ride.host)} size={40} /><Text numberOfLines={1} style={styles.hostName}>{ride.host}</Text></View>}
        {action}
      </View>
      {!!actionError && <Text accessibilityRole="alert" style={styles.actionError}>{actionError}</Text>}
    </View>
  </Pressable>;
}

function Metric({ icon, text }: { icon: React.ReactNode; text: string }) {
  return <View style={styles.metric}>{icon}<Text numberOfLines={1} style={styles.metricText}>{text}</Text></View>;
}

function CompactRideCard({ ride, chips = [], onViewDetails, onViewMap, bannerUri }: RideCardProps) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${ride.title}, ${ride.date} ${ride.time}${chips.length ? `, ${chips.map((chip) => chip.label).join(", ")}` : ""}`} onPress={() => { haptic.light(); onViewDetails?.(); }} style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}>
    <Banner ride={ride} height={130} bannerUri={bannerUri} onViewMap={onViewMap} />
    <View style={styles.compactBody}>
      <View style={styles.compactCopy}>
        <Text numberOfLines={1} style={styles.compactTitle}>{ride.title}</Text>
        <View style={styles.infoRow}><CalendarDays color={colors.muted} size={17} /><Text numberOfLines={1} style={styles.infoText}>{ride.date}  ·  </Text><Clock3 color={colors.muted} size={16} /><Text numberOfLines={1} style={styles.infoText}>{ride.time}</Text></View>
        <View style={styles.infoRow}><MapPin color={colors.info} size={17} /><Text numberOfLines={1} style={[styles.infoText, styles.flexText]}>{ride.route}</Text></View>
        {chips.length > 0 && <View style={styles.chips}>{chips.map((chip) => <StatusChip key={chip.label} label={chip.label} tone={chip.tone} />)}</View>}
      </View>
      <ChevronRight color={colors.muted} size={22} />
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { overflow: "hidden", borderRadius: 26, backgroundColor: colors.surface, shadowColor: "#14302A", shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  cardPressed: { transform: [{ scale: 0.99 }], opacity: 0.95 },
  banner: { overflow: "hidden", backgroundColor: colors.paleGreen },
  bannerImage: { width: "100%", height: "100%", resizeMode: "cover" },
  bannerEmpty: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  // Dark see-through overlays stay readable on any banner photo.
  mapButton: { position: "absolute", right: 12, top: 12, width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(10, 20, 18, 0.55)" },
  dateChip: { position: "absolute", left: 12, top: 12, minHeight: 34, paddingHorizontal: 14, justifyContent: "center", borderRadius: 999, backgroundColor: "rgba(10, 20, 18, 0.55)" },
  dateChipText: { color: "#FFFFFF", fontSize: 10, fontWeight: "700" },
  liveChip: { position: "absolute", left: 12, bottom: 12 },
  body: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 18 },
  title: { color: colors.ink, fontSize: 21, fontWeight: "800", letterSpacing: -0.3 },
  routeBlock: { marginTop: 12 },
  routeRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  routeText: { flex: 1, color: colors.ink, fontSize: 12 },
  dotFilled: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.forest },
  dotHollow: { width: 12, height: 12, borderRadius: 6, borderWidth: 2.5, borderColor: colors.mapEnd },
  routeLine: { width: 2, height: 16, marginLeft: 5, marginVertical: 3, backgroundColor: colors.line },
  metrics: { marginTop: 16, flexDirection: "row", alignItems: "center" },
  metric: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  metricText: { flexShrink: 1, color: colors.muted, fontSize: 10, fontWeight: "500" },
  metricDivider: { width: 1, height: 22, backgroundColor: colors.line },
  footer: { marginTop: 16, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  host: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
  hostName: { flexShrink: 1, color: colors.ink, fontSize: 12, fontWeight: "700" },
  hostLink: { color: colors.forest },
  actionError: { marginTop: 10, color: colors.danger, fontSize: 9, lineHeight: 13 },
  compactBody: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 16, flexDirection: "row", alignItems: "center", gap: 10 },
  compactCopy: { flex: 1, minWidth: 0, gap: 6 },
  compactTitle: { color: colors.ink, fontSize: 19, fontWeight: "800", letterSpacing: -0.3 },
  infoRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  infoText: { color: colors.muted, fontSize: 11 },
  flexText: { flex: 1 },
  chips: { marginTop: 4, flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
