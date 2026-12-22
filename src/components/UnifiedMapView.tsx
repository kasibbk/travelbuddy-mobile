import { Linking, Pressable, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import { AppText as Text } from "./app-text";
import type { AppCoords } from "../services/location/types";
import { USE_GOOGLE_MAPS } from "../services/location";
import { colors } from "./theme";

type UnifiedMapViewProps = {
  userLocation: AppCoords | null;
  currentLocation?: AppCoords | null;
  currentLocationTitle?: string;
  destinationLocation: AppCoords | null;
  routePoints: AppCoords[];
  friendMarkers?: { id: string; location: AppCoords; title: string }[];
  style?: StyleProp<ViewStyle>;
  selectionMode?: boolean;
  readOnly?: boolean;
  fitToMarkers?: boolean;
  showUserLocationTitle?: boolean;
  userLocationTitle?: string;
  destinationTitle?: string;
  cameraTarget?: AppCoords | null;
  selectedLocation?: AppCoords | null;
  onLocationSelect?: (location: AppCoords) => void;
  onMapPress?: () => void;
  onFriendMarkerPress?: (friendId: string) => void;
  routeProgress?: number | null;
  cameraCommand?: { id: number; action: "center" | "zoom-in" | "zoom-out" | "overview" | "north"; target?: AppCoords; bearing?: number; zoom?: number; pitch?: number } | null;
};

export function UnifiedMapView({ userLocation, currentLocation = null, currentLocationTitle = "You", destinationLocation, routePoints, friendMarkers = [], style, selectionMode = false, readOnly = false, fitToMarkers = false, showUserLocationTitle = false, userLocationTitle = "You", selectedLocation, onLocationSelect, onMapPress, onFriendMarkerPress }: UnifiedMapViewProps) {
  const mapUrl = USE_GOOGLE_MAPS
    ? "https://maps.google.com"
    : "https://www.openstreetmap.org/fixthemap";
  const openMap = () => {
    void Linking.openURL(mapUrl).catch((error: unknown) => console.warn("[map] Could not open map link", error));
  };

  return <View style={[styles.container, selectionMode && styles.selectionContainer, style]}>
    <Text style={styles.title}>Map preview is available in the mobile app</Text>
    <Text style={styles.details}>
      {friendMarkers.length || currentLocation || (showUserLocationTitle && userLocation)
        ? `${showUserLocationTitle && userLocation ? `${userLocationTitle}: ${userLocation.lat.toFixed(4)}, ${userLocation.lng.toFixed(4)}\n` : ""}${currentLocation ? `${currentLocationTitle}: ${currentLocation.lat.toFixed(4)}, ${currentLocation.lng.toFixed(4)}\n` : ""}${friendMarkers.length ? `${friendMarkers.length} friend${friendMarkers.length === 1 ? "" : "s"} sharing live location\n${friendMarkers.map((friend) => friend.title).join(", ")}` : "No friends sharing live location"}`
        : `Start: ${userLocation ? `${userLocation.lat.toFixed(4)}, ${userLocation.lng.toFixed(4)}` : "not set"}\nDestination: ${destinationLocation ? `${destinationLocation.lat.toFixed(4)}, ${destinationLocation.lng.toFixed(4)}` : "not set"}\nRoute points: ${routePoints.length}`}
    </Text>
      {onFriendMarkerPress && friendMarkers.map((friend) => <Pressable key={friend.id} accessibilityRole="button" onPress={() => onFriendMarkerPress(friend.id)}><Text style={styles.link}>Select {friend.title}</Text></Pressable>)}
    {onMapPress && <Pressable accessibilityRole="button" onPress={onMapPress}><Text style={styles.link}>Open full-screen map</Text></Pressable>}
    {selectionMode && <View style={styles.webPicker}>
      <Text style={styles.webPickerText}>Map pin selection is available in the mobile app.</Text>
      <Pressable accessibilityRole="button" disabled={!userLocation} onPress={() => userLocation && onLocationSelect?.(userLocation)} style={[styles.webButton, !userLocation && styles.disabled]}>
        <Text style={styles.webButtonText}>{selectedLocation ? "Use selected coordinates" : "Use my current location"}</Text>
      </Pressable>
      {selectedLocation && <Text style={styles.details}>{`${selectedLocation.lat.toFixed(5)}, ${selectedLocation.lng.toFixed(5)}`}</Text>}
    </View>}
    {!readOnly && !fitToMarkers && <Pressable accessibilityRole="link" onPress={openMap}><Text style={styles.link}>Open map</Text></Pressable>}
    {!USE_GOOGLE_MAPS && <Text style={styles.attribution}>© OpenStreetMap contributors · OpenFreeMap</Text>}
  </View>;
}

const styles = StyleSheet.create({
  container: { minHeight: 260, alignItems: "center", justifyContent: "center", gap: 12, padding: 20, borderRadius: 20, backgroundColor: colors.paleGreen },
  selectionContainer: { flex: 1, borderRadius: 0 },
  title: { color: colors.ink, fontSize: 13, fontWeight: "700", textAlign: "center" },
  details: { color: colors.muted, fontSize: 10, lineHeight: 16, textAlign: "center" },
  link: { color: colors.forest, fontSize: 11, fontWeight: "700" },
  attribution: { color: colors.muted, fontSize: 8 },
  webPicker: { alignItems: "center", gap: 8 },
  webPickerText: { color: colors.muted, fontSize: 9, textAlign: "center" },
  webButton: { minHeight: 36, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, borderRadius: 14, backgroundColor: colors.forest },
  webButtonText: { color: "#FFFFFF", fontSize: 9, fontWeight: "700" },
  disabled: { opacity: 0.5 },
});
