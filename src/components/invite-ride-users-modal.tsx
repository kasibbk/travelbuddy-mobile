import { useEffect, useMemo, useState } from "react";
import { Bike, Check, MessageCircle, X } from "lucide-react-native";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Avatar } from "./avatar";
import { colors } from "./theme";
import { ConversationData, createDirectConversation, FriendData, getImagePublicUrl, loadBlockedUsers, RideCardData, RideParticipantData, sendMessage } from "../lib/app-data";

type Props = {
  ride: RideCardData;
  userId: string;
  friends: FriendData[];
  participants: RideParticipantData[];
  conversations: ConversationData[];
  onClose: () => void;
};

function getErrorMessage(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string") return cause.message;
  return "Could not send this invitation.";
}

export function InviteRideUsersModal({ ride, userId, friends, participants, conversations, onClose }: Props) {
  const [blockedIds, setBlockedIds] = useState<string[] | null>(null);
  const [blockLoadError, setBlockLoadError] = useState("");
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [invitedIds, setInvitedIds] = useState<string[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void loadBlockedUsers().then((users) => {
      if (active) setBlockedIds(users.map((item) => item.id));
    }).catch((cause: unknown) => {
      if (active) setBlockLoadError(getErrorMessage(cause));
    });
    return () => { active = false; };
  }, []);

  const candidates = useMemo(() => {
    const memberIds = new Set(participants.map((member) => member.userId));
    const blocked = new Set(blockedIds ?? []);
    return friends.filter((friend) =>
      friend.status === "accepted"
      && !memberIds.has(friend.otherUserId)
      && !blocked.has(friend.otherUserId));
  }, [friends, participants, blockedIds]);

  async function invite(friend: FriendData) {
    if (invitingId || blockedIds === null) return;
    setInvitingId(friend.otherUserId);
    setError("");
    try {
      const existing = conversations.find((item) => item.kind === "direct" && item.otherUserId === friend.otherUserId);
      const conversationId = existing?.id ?? await createDirectConversation(friend.otherUserId, userId);
      await sendMessage(conversationId, userId, "Ride invitation", { sharedRideId: ride.id });
      setInvitedIds((current) => current.includes(friend.otherUserId) ? current : [...current, friend.otherUserId]);
    } catch (cause) {
      setError(`${friend.name}: ${getErrorMessage(cause)}`);
    } finally {
      setInvitingId(null);
    }
  }

  return <Modal visible transparent animationType="slide" onRequestClose={() => { if (!invitingId) onClose(); }}>
    <View style={styles.backdrop}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close ride invitations" disabled={!!invitingId} onPress={onClose} style={StyleSheet.absoluteFill} />
      <View style={styles.sheet}>
        <View style={styles.header}>
          <View style={styles.icon}><Bike color={colors.lime} size={17} /></View>
          <View style={styles.heading}><Text style={styles.title}>Invite friends</Text><Text numberOfLines={1} style={styles.subtitle}>{ride.title}</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" disabled={!!invitingId} onPress={onClose}><X color={colors.muted} size={19} /></Pressable>
        </View>
        <Text style={styles.helper}>Send a clickable ride card in a direct chat. Inviting does not add someone to the ride.</Text>
        {blockedIds === null && !blockLoadError ? <ActivityIndicator color={colors.leaf} style={styles.loader} />
          : blockLoadError ? <Text accessibilityRole="alert" style={styles.error}>Could not check blocked users: {blockLoadError}</Text>
            : candidates.length ? <ScrollView style={styles.list}>
              {candidates.map((friend) => {
                const isInviting = invitingId === friend.otherUserId;
                const isInvited = invitedIds.includes(friend.otherUserId);
                const initials = friend.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
                return <View key={friend.otherUserId} style={styles.friendRow}>
                  <Avatar initials={initials} imageUrl={getImagePublicUrl("profile-images", friend.avatarPath)} size={36} />
                  <Text numberOfLines={1} style={styles.friendName}>{friend.name}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={isInvited ? `Invitation sent to ${friend.name}` : `Invite ${friend.name}`} disabled={!!invitingId || isInvited} onPress={() => void invite(friend)} style={[styles.inviteButton, isInvited && styles.invitedButton]}>
                    {isInviting ? <ActivityIndicator size="small" color={colors.surface} /> : isInvited ? <><Check color={colors.surface} size={13} /><Text style={styles.inviteText}>Sent</Text></> : <><MessageCircle color={colors.surface} size={13} /><Text style={styles.inviteText}>Invite</Text></>}
                  </Pressable>
                </View>;
              })}
            </ScrollView> : <Text style={styles.empty}>No eligible accepted friends to invite.</Text>}
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "#13251FD9" },
  sheet: { maxHeight: "78%", minHeight: 260, paddingHorizontal: 18, paddingTop: 17, paddingBottom: 22, borderTopLeftRadius: 18, borderTopRightRadius: 18, backgroundColor: colors.paper },
  header: { flexDirection: "row", alignItems: "center", gap: 9 },
  icon: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.forest },
  heading: { flex: 1, gap: 3 },
  title: { color: colors.ink, fontFamily: "Georgia", fontSize: 20 },
  subtitle: { color: colors.muted, fontSize: 9 },
  helper: { marginTop: 14, marginBottom: 10, color: colors.muted, fontSize: 9, lineHeight: 14 },
  loader: { marginTop: 24 },
  list: { flexGrow: 0 },
  friendRow: { minHeight: 56, borderTopWidth: 1, borderTopColor: colors.line, flexDirection: "row", alignItems: "center", gap: 9 },
  friendName: { flex: 1, color: colors.ink, fontSize: 10, fontWeight: "700" },
  inviteButton: { minWidth: 80, minHeight: 32, paddingHorizontal: 9, borderRadius: 7, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 5, backgroundColor: colors.forest },
  invitedButton: { backgroundColor: colors.leaf },
  inviteText: { color: colors.surface, fontSize: 8, fontWeight: "700" },
  empty: { paddingVertical: 20, color: colors.muted, fontSize: 10, textAlign: "center" },
  error: { marginTop: 8, color: "#9B493C", fontSize: 9, lineHeight: 14 },
});
