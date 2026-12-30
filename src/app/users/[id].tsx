import { useCallback, useState } from "react";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { ArrowLeft, Ban, Bike, Check, MapPin, MessageCircle, MoreHorizontal, Share2, Trash2, UserMinus, UserPlus, Users, X } from "lucide-react-native";
import { ActivityIndicator, Alert, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { AppText as Text } from "../../components/app-text";
import { useAuth } from "../../components/auth-provider";
import { useAppRouter } from "../../lib/navigation";
import { useStoreVersion } from "../../lib/store-events";
import { Avatar } from "../../components/avatar";
import { EmptyState } from "../../components/empty-state";
import { ImagePreviewModal } from "../../components/image-preview-modal";
import { InviteRideModal } from "../../components/invite-ride-modal";
import { colors } from "../../components/theme";
import { addGroupConversationMembers, blockUser, ConversationData, createDirectConversation, createFriendRequest, deleteFriendRequest, FriendData, getImagePublicUrl, loadBlockedUsers, loadConversationParticipants, loadConversations, loadFriendRequests, loadPublicProfile, PublicProfileData, respondToFriendRequest, RideCardData, sendMessage, unblockUser, unfriendUser } from "../../lib/app-data";
import { loadLiveFriendLocations } from "../../services/location/live-tracking";

export default function PublicUserProfileScreen() {
  const router = useAppRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready, userId } = useAuth();
  const [profile, setProfile] = useState<PublicProfileData | null>(null);
  const [friendship, setFriendship] = useState<FriendData | null>(null);
  const [friendLocationAccess, setFriendLocationAccess] = useState<{ viewerId: string; friendId: string; available: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [confirmingBlock, setConfirmingBlock] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [groupPickerOpen, setGroupPickerOpen] = useState(false);
  const [groups, setGroups] = useState<ConversationData[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [ridePickerOpen, setRidePickerOpen] = useState(false);
  const [picturePreviewOpen, setPicturePreviewOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const storeVersion = useStoreVersion();

  useFocusEffect(useCallback(() => {
    if (!ready || !userId || !id || Array.isArray(id)) return;
    if (id === userId) { router.replace("/profile"); return; }
    let active = true;
    setError("");
    Promise.all([loadPublicProfile(id, userId), loadFriendRequests(userId), loadBlockedUsers()])
      .then(([row, friendships, blockedUsers]) => {
        if (!active) return;
        const currentFriendship = friendships.find((item) => item.otherUserId === id) ?? null;
        setProfile(row);
        setFriendship(currentFriendship);
        setIsBlocked(blockedUsers.some((blocked) => blocked.id === id));
        if (currentFriendship?.status === "accepted") {
          void loadLiveFriendLocations(userId)
            .then((locations) => {
              if (!active) return;
              setFriendLocationAccess({ viewerId: userId, friendId: id, available: locations.some((location) => location.userId === id) });
            })
            .catch((cause: unknown) => {
              if (!active) return;
              setFriendLocationAccess({ viewerId: userId, friendId: id, available: false });
              console.warn("[profile] Could not check friend location sharing", cause);
            });
        } else {
          setFriendLocationAccess({ viewerId: userId, friendId: id, available: false });
        }
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load this profile."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [ready, userId, id, router, storeVersion]));

  async function refreshProfile() {
    if (!userId || !id || Array.isArray(id) || refreshing) return;
    setRefreshing(true);
    setError("");
    try {
      const [row, friendships, blockedUsers] = await Promise.all([loadPublicProfile(id, userId, true), loadFriendRequests(userId, true), loadBlockedUsers()]);
      const currentFriendship = friendships.find((item) => item.otherUserId === id) ?? null;
      setProfile(row);
      setFriendship(currentFriendship);
      setIsBlocked(blockedUsers.some((blocked) => blocked.id === id));
      if (currentFriendship?.status === "accepted") {
        const locations = await loadLiveFriendLocations(userId);
        setFriendLocationAccess({ viewerId: userId, friendId: id, available: locations.some((location) => location.userId === id) });
      } else {
        setFriendLocationAccess({ viewerId: userId, friendId: id, available: false });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not refresh this profile.");
    } finally {
      setRefreshing(false);
    }
  }

  async function sendFriendRequest() {
    if (!userId || !id || Array.isArray(id) || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await createFriendRequest(userId, id);
      setFriendship((await loadFriendRequests(userId, true)).find((item) => item.otherUserId === id) ?? null);
      setNotice("Friend request sent.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send the friend request.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelFriendRequest() {
    if (!userId || !friendship || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await deleteFriendRequest(friendship.id, userId);
      setFriendship(null);
      setNotice("Friend request deleted.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete the friend request.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRespondFriendRequest(accept: boolean) {
    if (!userId || !friendship || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await respondToFriendRequest(friendship.id, accept, userId);
      setFriendship((await loadFriendRequests(userId, true)).find((item) => item.otherUserId === id) ?? null);
      setNotice(accept ? "Friend request accepted." : "Friend request declined.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not respond to the friend request.");
    } finally {
      setBusy(false);
    }
  }

  function confirmUnfriend() {
    if (!userId || !id || Array.isArray(id) || busy) return;
    setMenuOpen(false);
    Alert.alert(
      "Unfriend rider?",
      `Remove ${profile?.displayName ?? "this rider"} from your friends list? You can send a new friend request later.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Unfriend",
          style: "destructive",
          onPress: () => {
            setBusy(true);
            setError("");
            setNotice("");
            void unfriendUser(id, userId)
              .then(() => {
                setFriendship(null);
                setFriendLocationAccess({ viewerId: userId, friendId: id, available: false });
                setNotice("Removed from friends.");
              })
              .catch((cause: unknown) => {
                setError(cause instanceof Error ? cause.message : "Could not unfriend this user.");
              })
              .finally(() => setBusy(false));
          },
        },
      ],
    );
  }

  async function openChat() {
    if (!id || Array.isArray(id) || busy) return;
    setBusy(true);
    setError("");
    try {
      const conversationId = await createDirectConversation(id, userId ?? "");
      router.push({ pathname: "/chat/[id]", params: { id: conversationId, title: profile?.displayName ?? "Friend" } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open this conversation.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleBlock() {
    if (!id || Array.isArray(id) || busy) return;
    if (!isBlocked && !confirmingBlock) {
      setConfirmingBlock(true);
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (isBlocked) await unblockUser(id);
      else await blockUser(id);
      setIsBlocked(!isBlocked);
      setMenuOpen(false);
      setNotice(isBlocked ? "User unblocked." : "User blocked. They cannot find you in search or add you to a ride or custom group. Existing shared rides and groups remain visible.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the block.");
    } finally {
      setConfirmingBlock(false);
      setBusy(false);
    }
  }

  async function openGroupPicker() {
    if (!userId || !id || Array.isArray(id) || busy) return;
    setMenuOpen(false);
    setGroupPickerOpen(true);
    setGroupsLoading(true);
    setError("");
    try {
      const conversations = await loadConversations(userId, true);
      setGroups(conversations.filter((item) => item.kind === "group"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load group chats.");
      setGroupPickerOpen(false);
    } finally {
      setGroupsLoading(false);
    }
  }

  async function addToGroup(group: ConversationData) {
    if (!userId || !id || Array.isArray(id) || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const members = await loadConversationParticipants(group.id, userId, true);
      if (members.some((member) => member.userId === id)) {
        setGroupPickerOpen(false);
        setNotice(`Already a member of ${group.title}.`);
        return;
      }
      await addGroupConversationMembers(group.id, [id], userId);
      setGroupPickerOpen(false);
      setNotice(`Added to ${group.title}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add this user to the group.");
      setGroupPickerOpen(false);
    } finally {
      setBusy(false);
    }
  }

  async function inviteToRide(ride: RideCardData) {
    if (!userId || !id || Array.isArray(id)) throw new Error("This profile is unavailable.");
    const conversationId = await createDirectConversation(id, userId);
    await sendMessage(conversationId, userId, "Ride invitation", { sharedRideId: ride.id });
    router.push({ pathname: "/chat/[id]", params: { id: conversationId, title: profile?.displayName ?? "Friend" } });
  }

  const initials = profile?.displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() ?? "";
  const profilePictureUrl = getImagePublicUrl("profile-images", profile?.avatarPath ?? null);
  const pace = profile?.ridingPace ? profile.ridingPace[0].toUpperCase() + profile.ridingPace.slice(1) : "Not shared";
  const profileFriendId = typeof id === "string" ? id : null;
  const canShowOnMap = friendship?.status === "accepted"
    && profileFriendId !== null
    && friendLocationAccess?.viewerId === userId
    && friendLocationAccess.friendId === profileFriendId
    && friendLocationAccess.available;

  return <View style={styles.screen}>
    <View style={styles.header}><Pressable accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.ink} size={19} /></Pressable><Text style={styles.headerTitle}>Rider profile</Text>{!!profile && <Pressable accessibilityRole="button" accessibilityLabel="Profile options" onPress={() => setMenuOpen(true)} style={styles.menuButton}><MoreHorizontal color={colors.ink} size={20} /></Pressable>}</View>
    {loading ? <ActivityIndicator color={colors.leaf} style={styles.loader} /> : error && !profile ? <EmptyState icon={Users} title="Profile unavailable" description={error} /> : profile ? <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshProfile} tintColor={colors.leaf} colors={[colors.leaf]} />} contentContainerStyle={styles.content}>
      <View style={styles.profileCard}>{profilePictureUrl ? <Pressable accessibilityRole="button" accessibilityLabel="View profile picture" onPress={() => setPicturePreviewOpen(true)}><Avatar initials={initials || "R"} imageUrl={profilePictureUrl} size={62} /></Pressable> : <Avatar initials={initials || "R"} size={62} />}<Text style={styles.name}>{profile.displayName}</Text>
        {!!profile.homeCity && <View style={styles.city}><MapPin color={colors.leaf} size={13} /><Text style={styles.cityText}>{profile.homeCity}</Text></View>}
        <Text style={styles.bio}>{profile.bio || "No bio shared."}</Text>
        <View style={styles.pace}><Bike color={colors.leaf} size={14} /><Text style={styles.paceText}>{pace} pace</Text></View>
      </View>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!!notice && <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text>}
      {friendship?.status === "accepted" ? <View style={styles.actionRow}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={openChat} style={[styles.primaryButton, styles.actionFlex]}>{busy ? <ActivityIndicator color={colors.surface} /> : <><MessageCircle color={colors.surface} size={15} /><Text style={styles.buttonText}>Message</Text></>}</Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Unfriend ${profile.displayName}`} disabled={busy} onPress={confirmUnfriend} style={styles.unfriendButton}><UserMinus color={colors.danger} size={15} /><Text style={styles.blockText}>Unfriend</Text></Pressable>
      </View> : friendship?.status === "pending" && friendship.direction === "outgoing" ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => void handleCancelFriendRequest()} style={styles.deleteRequestButton}>{busy ? <ActivityIndicator color={colors.danger} /> : <><Trash2 color={colors.danger} size={15} /><Text style={styles.blockText}>Delete friend request</Text></>}</Pressable>
        : friendship?.status === "pending" && friendship.direction === "incoming" ? <View style={styles.actionRow}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void handleRespondFriendRequest(true)} style={[styles.primaryButton, styles.actionFlex]}>{busy ? <ActivityIndicator color={colors.surface} /> : <><Check color={colors.surface} size={15} /><Text style={styles.buttonText}>Accept</Text></>}</Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void handleRespondFriendRequest(false)} style={styles.unfriendButton}><X color={colors.danger} size={15} /><Text style={styles.blockText}>Decline</Text></Pressable>
        </View>
          : <Pressable accessibilityRole="button" disabled={busy} onPress={sendFriendRequest} style={styles.primaryButton}>{busy ? <ActivityIndicator color={colors.surface} /> : <><UserPlus color={colors.surface} size={15} /><Text style={styles.buttonText}>Add friend</Text></>}</Pressable>}
      {canShowOnMap && <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Show ${profile.displayName} on map`}
        onPress={() => {
          if (!profileFriendId) return;
          router.push({ pathname: "/friends-map", params: { friendId: profileFriendId } });
        }}
        style={styles.mapButton}
      >
        <MapPin color={colors.forest} size={15} />
        <Text style={styles.mapButtonText}>Show on map</Text>
      </Pressable>}
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void toggleBlock()} style={styles.blockButton}><Ban color={colors.danger} size={14} /><Text style={styles.blockText}>{isBlocked ? "Unblock user" : confirmingBlock ? "Tap again to confirm block" : "Block user"}</Text></Pressable>
    </ScrollView> : <EmptyState icon={Users} title="Profile unavailable" description="This rider hasn’t shared a public profile, or the account no longer exists." />}
    <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => { setMenuOpen(false); setConfirmingBlock(false); }}>
      <View style={styles.modalLayer}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close profile options" onPress={() => { setMenuOpen(false); setConfirmingBlock(false); }} style={StyleSheet.absoluteFill} />
        <View style={styles.menu}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => { setMenuOpen(false); router.push({ pathname: "/share", params: { profileId: id } }); }} style={styles.menuItem}><Share2 color={colors.forest} size={17} /><Text style={styles.menuText}>Share profile</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={busy || isBlocked || friendship?.status !== "accepted"} onPress={() => { setMenuOpen(false); setRidePickerOpen(true); }} style={[styles.menuItem, (isBlocked || friendship?.status !== "accepted") && styles.menuItemDisabled]}><Bike color={colors.forest} size={17} /><Text style={styles.menuText}>Invite to ride</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={busy || isBlocked || friendship?.status !== "accepted"} onPress={() => void openGroupPicker()} style={[styles.menuItem, (isBlocked || friendship?.status !== "accepted") && styles.menuItemDisabled]}><Users color={colors.forest} size={17} /><Text style={styles.menuText}>Add to group</Text></Pressable>
          {friendship?.status === "accepted" && <Pressable accessibilityRole="button" disabled={busy} onPress={confirmUnfriend} style={styles.menuItem}><UserMinus color={colors.danger} size={17} /><Text style={styles.blockText}>Unfriend</Text></Pressable>}
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void toggleBlock()} style={styles.menuItem}><Ban color="#A25743" size={17} /><Text style={styles.blockText}>{isBlocked ? "Unblock user" : confirmingBlock ? "Tap again to confirm block" : "Block user"}</Text></Pressable>
        </View>
      </View>
    </Modal>
    {ridePickerOpen && !!userId && <InviteRideModal userId={userId} onClose={() => setRidePickerOpen(false)} onInvite={inviteToRide} />}
    <Modal visible={groupPickerOpen} transparent animationType="fade" onRequestClose={() => { if (!busy) setGroupPickerOpen(false); }}>
      <View style={styles.modalLayer}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close group picker" onPress={() => { if (!busy) setGroupPickerOpen(false); }} style={StyleSheet.absoluteFill} />
        <View style={styles.picker}>
          <Text style={styles.pickerTitle}>Add to a group</Text>
          {groupsLoading ? <ActivityIndicator color={colors.leaf} /> : groups.length ? <ScrollView>{groups.map((group) => <Pressable key={group.id} accessibilityRole="button" disabled={busy} onPress={() => void addToGroup(group)} style={styles.menuItem}><Users color={colors.forest} size={17} /><Text style={styles.menuText}>{group.title}</Text></Pressable>)}</ScrollView> : <Text style={styles.stateText}>No custom group chats available.</Text>}
        </View>
      </View>
    </Modal>
    <ImagePreviewModal imageUrl={profilePictureUrl} visible={picturePreviewOpen} label={profile?.displayName ?? "Profile"} onClose={() => setPicturePreviewOpen(false)} />
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  header: { height: 54, paddingHorizontal: 17, flexDirection: "row", alignItems: "center", gap: 10 },
  back: { width: 28, height: 38, justifyContent: "center" },
  headerTitle: { flex: 1, color: colors.ink, fontSize: 12, fontWeight: "700" },
  menuButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  modalLayer: { flex: 1, backgroundColor: "#00000044", justifyContent: "center", paddingHorizontal: 20 },
  menu: { position: "absolute", right: 16, top: 54, width: 220, padding: 8, borderRadius: 10, backgroundColor: colors.surface, elevation: 8 },
  menuItem: { minHeight: 44, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 10 },
  menuItemDisabled: { opacity: 0.4 },
  menuText: { flex: 1, color: colors.ink, fontSize: 11, fontWeight: "700" },
  picker: { maxHeight: "70%", padding: 16, borderRadius: 12, backgroundColor: colors.surface },
  pickerTitle: { marginBottom: 12, color: colors.ink, fontSize: 15, fontWeight: "700" },
  content: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 },
  profileCard: { padding: 20, alignItems: "center", borderWidth: 1, borderColor: colors.line, borderRadius: 20, backgroundColor: colors.surface },
  name: { marginTop: 12, color: colors.ink, fontFamily: "Georgia", fontSize: 23 },
  city: { marginTop: 7, flexDirection: "row", alignItems: "center", gap: 5 },
  cityText: { color: colors.muted, fontSize: 9 },
  bio: { marginTop: 14, color: colors.ink, fontSize: 10, lineHeight: 16, textAlign: "center" },
  pace: { marginTop: 14, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 14, backgroundColor: colors.paleGreen, flexDirection: "row", alignItems: "center", gap: 6 },
  paceText: { color: colors.forest, fontSize: 8, fontWeight: "700" },
  primaryButton: { minHeight: 42, marginTop: 12, borderRadius: 14, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 7, backgroundColor: colors.forest },
  actionRow: { marginTop: 12, flexDirection: "row", gap: 8 },
  actionFlex: { flex: 1, marginTop: 0 },
  unfriendButton: { minHeight: 42, paddingHorizontal: 14, borderWidth: 1, borderColor: "#EBD6CF", borderRadius: 14, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6, backgroundColor: "#FBF1EB" },
  deleteRequestButton: { minHeight: 42, marginTop: 12, borderWidth: 1, borderColor: "#EBD6CF", borderRadius: 14, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6, backgroundColor: "#FBF1EB" },
  buttonText: { color: colors.surface, fontSize: 10, fontWeight: "700" },
  mapButton: { minHeight: 42, marginTop: 8, borderWidth: 1, borderColor: colors.line, borderRadius: 14, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 7, backgroundColor: colors.surface },
  mapButtonText: { color: colors.forest, fontSize: 10, fontWeight: "700" },
  blockButton: { minHeight: 40, marginTop: 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  blockText: { color: colors.danger, fontSize: 9, fontWeight: "700" },
  state: { minHeight: 42, marginTop: 12, alignItems: "center", justifyContent: "center" },
  stateText: { color: colors.muted, fontSize: 9, fontWeight: "700" },
  error: { marginTop: 9, color: colors.danger, fontSize: 8, lineHeight: 12 },
  notice: { marginTop: 9, color: colors.leaf, fontSize: 8, lineHeight: 12 },
  loader: { marginTop: 28 },
});