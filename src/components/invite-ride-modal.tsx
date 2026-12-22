import { useEffect, useState } from "react";
import { Bike } from "lucide-react-native";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { loadUserRides, RideCardData } from "../lib/app-data";
import { colors } from "./theme";

type Props = {
  userId: string;
  onClose: () => void;
  onInvite: (ride: RideCardData) => Promise<void>;
};

function errorMessage(cause: unknown, fallback: string): string {
  if (cause instanceof Error) return cause.message;
  if (cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string") return cause.message;
  return fallback;
}

export function InviteRideModal({ userId, onClose, onInvite }: Props) {
  const [rides, setRides] = useState<RideCardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void loadUserRides(userId, true).then((rows) => {
      if (active) setRides(rows.filter((ride) => ride.status === "open"));
    }).catch((cause: unknown) => {
      if (active) setError(errorMessage(cause, "Could not load your rides."));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [userId]);

  async function invite(ride: RideCardData) {
    if (sending) return;
    setSending(true);
    setError("");
    try {
      await onInvite(ride);
      onClose();
    } catch (cause) {
      setError(errorMessage(cause, "Could not send this ride invitation."));
    } finally {
      setSending(false);
    }
  }

  function close() {
    if (!sending) onClose();
  }

  return <Modal visible transparent animationType="fade" onRequestClose={close}>
    <View style={styles.modalLayer}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close ride picker" onPress={close} style={StyleSheet.absoluteFill} />
      <View style={styles.picker}>
        <Text style={styles.pickerTitle}>Invite to a ride</Text>
        {loading ? <ActivityIndicator color={colors.leaf} /> : rides.length ? <ScrollView>
          {rides.map((ride) => <Pressable key={ride.id} accessibilityRole="button" disabled={sending} onPress={() => void invite(ride)} style={styles.ride}>
            <Bike color={colors.forest} size={17} /><Text style={styles.rideTitle}>{ride.title}</Text>
          </Pressable>)}
        </ScrollView> : !error && <Text style={styles.stateText}>No open rides available.</Text>}
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {sending && <ActivityIndicator color={colors.leaf} />}
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  modalLayer: { flex: 1, backgroundColor: "#00000044", justifyContent: "center", paddingHorizontal: 20 },
  picker: { maxHeight: "70%", padding: 16, borderRadius: 12, backgroundColor: colors.surface },
  pickerTitle: { marginBottom: 12, color: colors.ink, fontSize: 15, fontWeight: "700" },
  ride: { minHeight: 44, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 10 },
  rideTitle: { flex: 1, color: colors.ink, fontSize: 11, fontWeight: "700" },
  stateText: { color: colors.muted, fontSize: 9, fontWeight: "700" },
  error: { marginTop: 9, color: "#9B493C", fontSize: 10, lineHeight: 15 },
});
