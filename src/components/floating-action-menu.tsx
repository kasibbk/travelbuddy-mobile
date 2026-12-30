import { useEffect, useState } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { Bike, BookOpen, MapPin, MessageCircle, Plus } from "lucide-react-native";
import { haptic } from "../lib/haptics";
import { useAppRouter } from "../lib/navigation";
import { FAB_SIZE, SIDE_GAP, useTabBarMetrics } from "./tab-bar-metrics";
import { CreateRideModal } from "./create-ride-modal";
import { colors } from "./theme";
import type { RideCardData } from "../lib/app-data";

type FloatingActionMenuProps = {
  onRideCreated?: (ride: RideCardData) => void;
};

const MAIN_SIZE = FAB_SIZE;
const ACTION_SIZE = 46;
const RADIUS = 92;

export function FloatingActionMenu({ onRideCreated }: FloatingActionMenuProps) {
  const router = useAppRouter();
  const { fabBottom } = useTabBarMetrics();
  const [expanded, setExpanded] = useState(false);
  const [createRideVisible, setCreateRideVisible] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));
  const actions = [
    { label: "New ride", icon: Bike, onPress: () => setCreateRideVisible(true) },
    { label: "New chat", icon: MessageCircle, onPress: () => router.push({ pathname: "/chat-members/[id]", params: { id: "new", mode: "new-chat" } }) },
    { label: "Friends map", icon: MapPin, onPress: () => router.push("/friends-map") },
    { label: "New post", icon: BookOpen, onPress: () => router.push("/blog/new") },
  ];

  useEffect(() => {
    Animated.spring(progress, {
    toValue: expanded ? 1 : 0,
    useNativeDriver: true,
    friction: 7,
    tension: 65,
    }).start();
  }, [expanded, progress]);

  return <View pointerEvents="box-none" style={styles.menuLayer}>
    {expanded && <Pressable accessibilityLabel="Close actions menu" onPress={() => setExpanded(false)} style={styles.backdrop} />}
    {expanded && actions.map((action, index) => {
      const angle = -90 - (90 * index) / (actions.length - 1);
      const radians = (angle * Math.PI) / 180;
      const x = Math.cos(radians) * RADIUS;
      const y = -Math.sin(radians) * RADIUS;
      const Icon = action.icon;
      return <Animated.View key={action.label} style={[
        styles.actionPosition,
        { right: SIDE_GAP + MAIN_SIZE / 2 - x - ACTION_SIZE / 2, bottom: fabBottom + MAIN_SIZE / 2 - ACTION_SIZE / 2 + y },
        { opacity: progress },
      ]}>
        <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel={action.label} onPress={() => { haptic.light(); setExpanded(false); action.onPress(); }} style={styles.actionButton}>
          <Icon color={colors.forest} size={19} />
        </Pressable>
      </Animated.View>;
    })}
    <Pressable
      accessibilityRole="button"
      hitSlop={8}
      accessibilityLabel={expanded ? "Close actions menu" : "Open actions menu"}
      accessibilityState={{ expanded }}
      onPress={() => { haptic.medium(); setExpanded((value) => !value); }}
      style={[styles.mainButton, { right: SIDE_GAP, bottom: fabBottom }]}
    >
      <Animated.View style={{ transform: [{ rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "45deg"] }) }] }}>
        <Plus color={colors.surface} size={25} strokeWidth={2.5} />
      </Animated.View>
    </Pressable>
    <CreateRideModal
      visible={createRideVisible}
      onClose={() => setCreateRideVisible(false)}
      onOpen={() => setCreateRideVisible(true)}
      onCreated={(ride) => {
        if (onRideCreated) onRideCreated(ride);
        else router.push({ pathname: "/rides/[id]", params: { id: ride.id } });
      }}
    />
  </View>;
}

const styles = StyleSheet.create({
  menuLayer: { ...StyleSheet.absoluteFill, zIndex: 20, elevation: 20 },
  backdrop: { ...StyleSheet.absoluteFill, zIndex: 0, backgroundColor: "rgba(20, 48, 42, 0.28)" },
  actionPosition: { position: "absolute", zIndex: 1, elevation: 6, width: ACTION_SIZE, height: ACTION_SIZE, alignItems: "center", justifyContent: "center" },
  actionButton: { width: ACTION_SIZE, height: ACTION_SIZE, borderRadius: ACTION_SIZE / 2, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, elevation: 5, shadowColor: "#193A32", shadowOpacity: 0.16, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  mainButton: { position: "absolute", zIndex: 2, width: MAIN_SIZE, height: MAIN_SIZE, borderRadius: MAIN_SIZE / 2, alignItems: "center", justifyContent: "center", backgroundColor: colors.forest, elevation: 7, shadowColor: "#193A32", shadowOpacity: 0.25, shadowRadius: 9, shadowOffset: { width: 0, height: 4 } },
});
