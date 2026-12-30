import { useCallback, useState } from "react";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { ArrowLeft, ArrowRight, Bike, CalendarDays, FileText, Film, Image as ImageIcon, MessageCircle, Music2, Users } from "lucide-react-native";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText as Text } from "../../components/app-text";
import { useAuth } from "../../components/auth-provider";
import { useAppRouter } from "../../lib/navigation";
import { useStoreVersion } from "../../lib/store-events";
import { Avatar } from "../../components/avatar";
import { EmptyState } from "../../components/empty-state";
import { ImagePreviewModal } from "../../components/image-preview-modal";
import { VideoAttachmentThumbnail } from "../../components/video-attachment-thumbnail";
import { colors } from "../../components/theme";
import { ConversationData, ConversationParticipantData, createDirectConversation, getImagePublicUrl, getMessageImageUrl, loadConversationAttachments, loadConversationParticipants, loadConversations, loadFriendRequests, loadSharedActiveRides, SharedAttachmentData, SharedRideData } from "../../lib/app-data";

type RecentMediaItem = SharedAttachmentData & { signedUrl: string | null };

export default function ChatDetailsScreen() {
  const router = useAppRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready, userId } = useAuth();
  const [conversation, setConversation] = useState<ConversationData | null>(null);
  const [participants, setParticipants] = useState<ConversationParticipantData[]>([]);
  const [sharedRides, setSharedRides] = useState<SharedRideData[]>([]);
  const [recentMedia, setRecentMedia] = useState<RecentMediaItem[]>([]);
  const [sharedMediaCount, setSharedMediaCount] = useState(0);
  const [acceptedFriendIds, setAcceptedFriendIds] = useState<string[]>([]);
  const [directConversations, setDirectConversations] = useState<ConversationData[]>([]);
  const [chattingUserId, setChattingUserId] = useState("");
  const [actionError, setActionError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [bannerPreviewOpen, setBannerPreviewOpen] = useState(false);
  const storeVersion = useStoreVersion();

  useFocusEffect(useCallback(() => {
    if (!ready || !userId || !id || Array.isArray(id)) return;
    const viewerId = userId;
    let active = true;
    setError("");
    async function load() {
      try {
        const [rows, friendships] = await Promise.all([loadConversations(viewerId), loadFriendRequests(viewerId)]);
        const selected = rows.find((row) => row.id === id);
        if (!selected) throw new Error("This conversation isn’t available to your account.");
        const [members, rides, attachments] = await Promise.all([
          loadConversationParticipants(id, viewerId),
          selected.kind === "direct" && selected.otherUserId ? loadSharedActiveRides(selected.otherUserId, viewerId) : Promise.resolve([] as SharedRideData[]),
          loadConversationAttachments(id, viewerId),
        ]);
        const media = attachments.filter((attachment) => attachment.kind !== "document");
        const previews = await Promise.all(media.slice(0, 4).map(async (attachment) => {
          if (attachment.kind !== "image") return { ...attachment, signedUrl: null };
          try {
            return { ...attachment, signedUrl: await getMessageImageUrl(attachment.attachmentPath) };
          } catch (cause) {
            console.warn("[chat-details] Could not load shared media preview", cause);
            return { ...attachment, signedUrl: null };
          }
        }));
        if (!active) return;
        setConversation(selected);
        setParticipants(members);
        setSharedRides(rides);
        setRecentMedia(previews);
        setSharedMediaCount(media.length);
        setDirectConversations(rows.filter((row) => row.kind === "direct"));
        setAcceptedFriendIds(friendships.filter((friend) => friend.status === "accepted").map((friend) => friend.otherUserId));
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load chat details.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [ready, userId, id, storeVersion]));

  async function openDirectChat(participant: ConversationParticipantData) {
    if (!userId || chattingUserId || participant.userId === userId) return;
    setChattingUserId(participant.userId);
    setActionError("");
    try {
      const existing = directConversations.find((item) => item.otherUserId === participant.userId);
      const conversationId = existing?.id ?? await createDirectConversation(participant.userId, userId);
      router.push({ pathname: "/chat/[id]", params: { id: conversationId, title: participant.displayName } });
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Could not open this conversation.");
    } finally {
      setChattingUserId("");
    }
  }

  function openSharedMedia(attachment: RecentMediaItem) {
    router.push({ pathname: "/chat-attachment/[id]", params: { id: attachment.id, conversationId: id } });
  }

  const directPeer = conversation?.kind === "direct"
    ? participants.find((person) => person.userId === conversation.otherUserId)
    : null;
  const groupBannerUrl = conversation?.kind === "ride"
    ? getImagePublicUrl("ride-banners", conversation.bannerImagePath)
    : null;

  return <View style={styles.screen}>
    <View style={styles.header}><Pressable accessibilityLabel="Back to chat" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.ink} size={19} /></Pressable><Text numberOfLines={1} style={styles.headerTitle}>{conversation?.kind !== "direct" ? conversation?.title : "Chat details"}</Text><View style={{ flex: 1 }} /></View>
    {loading ? <ActivityIndicator color={colors.leaf} style={styles.loader} /> : error || !conversation ? <EmptyState icon={MessageCircle} title="Chat details unavailable" description={error || "This conversation is unavailable."} /> : <ScrollView contentContainerStyle={styles.content}>
      {groupBannerUrl && <Pressable accessibilityRole="imagebutton" accessibilityLabel={`View ${conversation.title} banner`} onPress={() => setBannerPreviewOpen(true)} style={styles.groupBannerPressable}><Image source={{ uri: groupBannerUrl }} resizeMode="cover" style={styles.groupBanner} /></Pressable>}
      <View style={styles.titleBlock}>
        {directPeer ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`View ${directPeer.displayName}'s profile`} onPress={() => router.push({ pathname: "/users/[id]", params: { id: directPeer.userId } })} style={styles.directProfileLink}>
            <Avatar initials={directPeer.displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()} imageUrl={getImagePublicUrl("profile-images", directPeer.avatarPath)} size={58} />
            {!groupBannerUrl && <><Text style={[styles.title, styles.directTitleLink]}>{conversation.title}</Text><Text style={styles.subtitle}>{conversation.detail}</Text></>}
          </Pressable>
        ) : (
          <>
            {!groupBannerUrl ? <View style={styles.titleIcon}><MessageCircle color={colors.lime} size={17} /></View> : null}
            {!groupBannerUrl && <><Text style={styles.title}>{conversation.title}</Text><Text style={styles.subtitle}>{conversation.detail}</Text></>}
          </>
        )}
      </View>
      <ImagePreviewModal imageUrl={groupBannerUrl} visible={bannerPreviewOpen} label={conversation.title} onClose={() => setBannerPreviewOpen(false)} />
      {conversation.kind === "ride" && conversation.rideId && <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/rides/[id]", params: { id: conversation.rideId! } })} style={styles.rideLink}><View style={styles.rideIcon}><Bike color={colors.forest} size={16} /></View><View style={styles.rideCopy}><Text style={styles.rideTitle}>Ride details</Text><Text style={styles.rideSubtitle}>View route, members, and ride status</Text></View><ArrowRight color={colors.muted} size={16} /></Pressable>}
      {!!actionError && <Text accessibilityRole="alert" style={styles.error}>{actionError}</Text>}
      <View style={styles.sectionHeader}><Users color={colors.leaf} size={16} /><Text style={styles.sectionTitle}>Participants</Text><Text style={styles.count}>{participants.length}</Text></View>
      {participants.length ? <View style={styles.peopleList}>{participants.map((person) => {
        const isSelf = person.userId === userId;
        const personContent = <><Avatar initials={person.displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()} imageUrl={getImagePublicUrl("profile-images", person.avatarPath)} size={36} /><View style={styles.personCopy}><Text style={styles.personName}>{person.displayName}{isSelf ? " · You" : ""}</Text><Text style={styles.personDetail}>{new Date(person.joinedAt).toLocaleDateString()}</Text></View></>;
        return <View key={person.userId} style={styles.personRow}>
          {isSelf ? <View style={styles.personLink}>{personContent}</View> : <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/users/[id]", params: { id: person.userId } })} style={styles.personLink}>{personContent}</Pressable>}
          {conversation.kind === "ride" && !isSelf && acceptedFriendIds.includes(person.userId) ? <Pressable accessibilityRole="button" accessibilityLabel={`Chat with ${person.displayName}`} disabled={!!chattingUserId} onPress={() => openDirectChat(person)} style={[styles.chatAction, !!chattingUserId && styles.chatActionBusy]}>{chattingUserId === person.userId ? <ActivityIndicator size="small" color={colors.forest} /> : <MessageCircle color={colors.forest} size={15} />}</Pressable> : !isSelf ? <ArrowRight color={colors.subtle} size={14} /> : null}
        </View>;
      })}</View> : <EmptyState icon={Users} title="No participants" description="Conversation members will appear here." />}
      <View style={styles.sectionHeader}>
        <Film color={colors.leaf} size={16} />
        <Text style={styles.sectionTitle}>Shared media</Text>
        <Text style={styles.count}>{sharedMediaCount}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="View all shared media and documents" onPress={() => router.push({ pathname: "/chat-media/[id]", params: { id } })} style={styles.viewAllButton}>
          <Text style={styles.viewAll}>View all</Text><ArrowRight color={colors.forest} size={13} />
        </Pressable>
      </View>
      {recentMedia.length ? <View style={styles.mediaStrip}>{recentMedia.map((attachment) => <Pressable key={attachment.id} accessibilityRole="button" accessibilityLabel={`Open ${attachment.attachmentName}`} onPress={() => void openSharedMedia(attachment)} style={styles.mediaTile}>
        {attachment.kind === "image" && attachment.signedUrl
          ? <Image source={{ uri: attachment.signedUrl }} resizeMode="cover" style={styles.mediaTileImage} />
          : attachment.kind === "video"
            ? <VideoAttachmentThumbnail attachmentPath={attachment.attachmentPath} style={styles.mediaTileImage} />
          : <View style={styles.mediaTilePlaceholder}>{attachment.kind === "image" ? <ImageIcon color={colors.forest} size={20} /> : attachment.kind === "document" ? <FileText color={colors.forest} size={20} /> : <Music2 color={colors.forest} size={20} />}</View>}
        <Text numberOfLines={1} style={styles.mediaTileName}>{attachment.attachmentName}</Text>
      </Pressable>)}</View> : <Text style={styles.noMedia}>No shared media yet.</Text>}
      {conversation.kind === "direct" && <><View style={styles.sectionHeader}><CalendarDays color={colors.leaf} size={16} /><Text style={styles.sectionTitle}>Common active rides</Text><Text style={styles.count}>{sharedRides.length}</Text></View>{sharedRides.length ? <View style={styles.peopleList}>{sharedRides.map((ride) => <Pressable key={ride.id} onPress={() => router.push({ pathname: "/rides/[id]", params: { id: ride.id } })} style={styles.rideRow}><View style={styles.rideCopy}><Text numberOfLines={1} style={styles.rideTitle}>{ride.title}</Text><Text numberOfLines={1} style={styles.rideSubtitle}>{ride.route} · {new Date(ride.startsAt).toLocaleDateString()}</Text><Text numberOfLines={1} style={styles.rideSubtitle}>{ride.distance} · {ride.duration}</Text></View><ArrowRight color={colors.subtle} size={14} /></Pressable>)}</View> : <EmptyState icon={CalendarDays} title="No common active rides" description="Upcoming rides shared by both riders will appear here." />}</>}
    </ScrollView>}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  header: { minHeight: 54, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 9 },
  back: { width: 28, height: 38, justifyContent: "center" },
  headerTitle: { color: colors.ink, fontSize: 12, fontWeight: "800" },
  content: { paddingBottom: 30 },
  loader: { marginTop: 28 },
  titleBlock: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 18, alignItems: "center" },
  directProfileLink: { alignItems: "center" },
  directTitleLink: { color: colors.forest },
  groupBannerPressable: { width: "100%", height: 110 },
  groupBanner: { width: "100%", height: "100%" },
  titleIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: colors.forest },
  title: { marginTop: 9, color: colors.ink, fontFamily: "Georgia", fontSize: 22, textAlign: "center" },
  subtitle: { marginTop: 4, color: colors.muted, fontSize: 9 },
  rideLink: { minHeight: 58, marginHorizontal: 16, paddingHorizontal: 11, borderWidth: 1, borderColor: colors.line, borderRadius: 16, backgroundColor: colors.surface, flexDirection: "row", alignItems: "center", gap: 9 },
  rideIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: colors.paleGreen },
  rideCopy: { flex: 1, gap: 4 },
  rideTitle: { color: colors.ink, fontSize: 9, fontWeight: "700" },
  rideSubtitle: { color: colors.muted, fontSize: 7 },
  sectionHeader: { marginHorizontal: 20, marginTop: 19, marginBottom: 8, flexDirection: "row", alignItems: "center", gap: 7 },
  sectionTitle: { flex: 1, color: colors.ink, fontSize: 10, fontWeight: "800" },
  count: { color: colors.muted, fontSize: 8 },
  viewAllButton: { flexDirection: "row", alignItems: "center", gap: 3 },
  viewAll: { color: colors.forest, fontSize: 8, fontWeight: "800" },
  mediaStrip: { marginHorizontal: 16, flexDirection: "row", gap: 8 },
  mediaTile: { width: 76, alignItems: "center", gap: 4 },
  mediaTileImage: { width: 72, height: 65, borderRadius: 14, backgroundColor: colors.paleGreen },
  mediaTilePlaceholder: { width: 72, height: 65, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.paleGreen },
  mediaTileName: { width: "100%", color: colors.muted, fontSize: 7, textAlign: "center" },
  noMedia: { marginHorizontal: 20, color: colors.muted, fontSize: 8 },
  error: { marginHorizontal: 18, marginTop: 8, color: colors.danger, fontSize: 8, lineHeight: 12 },
  peopleList: { marginHorizontal: 16, paddingHorizontal: 11, borderWidth: 1, borderColor: colors.line, borderRadius: 18, backgroundColor: colors.surface },
  personRow: { minHeight: 58, borderBottomWidth: 1, borderBottomColor: colors.line, flexDirection: "row", alignItems: "center", gap: 9 },
  personLink: { flex: 1, minHeight: 56, flexDirection: "row", alignItems: "center", gap: 9 },
  personCopy: { flex: 1, gap: 3 },
  personName: { color: colors.ink, fontSize: 9, fontWeight: "700" },
  personDetail: { color: colors.muted, fontSize: 7 },
  chatAction: { width: 32, height: 32, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.paleGreen },
  chatActionBusy: { opacity: 0.6 },
  rideRow: { minHeight: 54, borderBottomWidth: 1, borderBottomColor: colors.line, flexDirection: "row", alignItems: "center", gap: 8 },
});