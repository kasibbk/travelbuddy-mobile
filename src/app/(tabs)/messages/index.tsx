import { useCallback, useMemo, useState } from "react";
import { MessageCircle, Phone, Users } from "lucide-react-native";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { AppText as Text } from "../../../components/app-text";
import { AppHeader } from "../../../components/app-header";
import { SegmentedControl } from "../../../components/segmented-control";
import { SearchField } from "../../../components/ui";
import { haptic } from "../../../lib/haptics";

import { useFocusEffect } from "expo-router";
import { Avatar } from "../../../components/avatar";
import { EmptyState } from "../../../components/empty-state";
import { PageShell } from "../../../components/page-shell";
import { colors } from "../../../components/theme";
import { voiceCallHref } from "../../../lib/call-routing";
import { useAppRouter } from "../../../lib/navigation";
import { useAuth } from "../../../components/auth-provider";
import { useStoreVersion } from "../../../lib/store-events";
import { ConversationData, getImagePublicUrl, loadConversations } from "../../../lib/app-data";
import { loadVoiceCallHistory, VoiceCallData } from "../../../lib/voice-calls";

export default function MessagesScreen() {
  const router = useAppRouter();
  const { ready, userId } = useAuth();
  const [tab, setTab] = useState("All");
  const [search, setSearch] = useState("");
  const [conversations, setConversations] = useState<ConversationData[]>([]);
  const [calls, setCalls] = useState<VoiceCallData[]>([]);
  const [loading, setLoading] = useState(true);
  const [callsLoading, setCallsLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [callsError, setCallsError] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const storeVersion = useStoreVersion();

  useFocusEffect(useCallback(() => {
    if (!ready) return;
    if (!userId) { setConversations([]); setLoading(false); return; }
    let active = true;
    setError("");
    loadConversations(userId)
      .then((rows) => { if (active) setConversations(rows); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load conversations."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [ready, userId, storeVersion]));

  useFocusEffect(useCallback(() => {
    if (!ready || !userId || tab !== "Calls") return;
    let active = true;
    setCallsLoading(true);
    setCallsError("");
    loadVoiceCallHistory()
      .then((rows) => { if (active) setCalls(rows); })
      .catch((cause: unknown) => { if (active) setCallsError(cause instanceof Error ? cause.message : "Could not load call history."); })
      .finally(() => { if (active) setCallsLoading(false); });
    return () => { active = false; };
  }, [ready, userId, storeVersion, tab]));

  async function refreshConversations() {
    if (!userId || refreshing) return;
    setRefreshing(true);
    setRefreshError("");
    try {
      if (tab === "Calls") {
        setCalls(await loadVoiceCallHistory());
        setCallsError("");
      } else {
        setConversations(await loadConversations(userId, true));
        setError("");
      }
    } catch (cause) {
      setRefreshError(cause instanceof Error ? cause.message : "Could not refresh conversations.");
    } finally {
      setRefreshing(false);
    }
  }

  const visible = useMemo(() => conversations.filter((conversation) => {
    const matchesTab = tab === "All" || (tab === "Ride chats" ? conversation.kind === "ride" : conversation.kind !== "ride");
    const query = search.trim().toLocaleLowerCase();
    return matchesTab && (!query || `${conversation.title} ${conversation.lastMessage} ${conversation.detail}`.toLocaleLowerCase().includes(query));
  }), [conversations, search, tab]);
  const visibleCalls = useMemo(() => calls.filter((call) =>
    !search.trim() || `${call.conversationTitle} ${call.status} ${call.participantStatus}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())),
  [calls, search]);

  return <PageShell refreshing={refreshing} onRefresh={refreshConversations} showFloatingActions showAppTopBar>
    <AppHeader title="Messages" />
    <SearchField value={search} onChangeText={setSearch} placeholder={tab === "Calls" ? "Search calls" : "Search messages"} style={styles.searchField} />
    <SegmentedControl style={styles.segments} value={tab} onChange={setTab} options={[{ key: "All", label: "All" }, { key: "Ride chats", label: "Ride chats" }, { key: "Direct", label: "Direct" }, { key: "Calls", label: "Calls" }]} />
    {!!refreshError && <Text accessibilityRole="alert" style={styles.refreshError}>{refreshError}</Text>}
    {tab === "Calls"
      ? callsLoading ? <ActivityIndicator color={colors.leaf} style={styles.loader} />
        : callsError ? <EmptyState icon={Phone} title="Calls couldn’t load" description={callsError} />
          : visibleCalls.length ? <View style={styles.conversationList}>{visibleCalls.map((call) => {
            const date = new Date(call.createdAt);
            const status = call.participantStatus === "missed" ? "Missed"
              : call.participantStatus === "declined" ? "Declined"
                : call.status === "cancelled" ? "Canceled"
                  : call.status === "declined" ? "Declined"
                    : call.status === "missed" ? "Missed"
                      : call.status === "active" || call.status === "ended" ? "Ended"
                        : "Calling";
            return <Pressable key={call.callId} accessibilityRole="button" style={styles.callRow}
              onPress={() => router.push(voiceCallHref(call.callId))}>
              <View style={[styles.callIcon, status === "Missed" && styles.missedCallIcon]}><Phone color={status === "Missed" ? colors.danger : colors.forest} size={18} /></View>
              <View style={styles.conversationContent}><Text numberOfLines={1} style={styles.conversationName}>{call.conversationTitle}</Text><Text style={styles.preview}>{status} · {call.createdBy === userId ? "Outgoing" : "Incoming"} · {call.conversationKind === "ride" ? "Ride chat" : call.conversationKind === "group" ? "Group chat" : "Direct chat"}</Text></View>
              <View style={styles.callTimestamp}><Text style={styles.time}>{date.toLocaleDateString()}</Text><Text style={styles.time}>{date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</Text></View>
            </Pressable>;
          })}</View> : <EmptyState icon={Phone} title={search ? "No matching calls" : "No calls yet"} description={search ? "Try another search." : "Your incoming and outgoing calls will appear here."} />
      : loading ? <ActivityIndicator color={colors.leaf} style={styles.loader} /> : error ? <EmptyState icon={MessageCircle} title="Messages couldn’t load" description={error} /> : visible.length ? <View style={styles.conversationList}>{visible.map((conversation) => { const initials = conversation.title.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase(); const updatedAt = conversation.updatedAt ? new Date(conversation.updatedAt) : null; const showSenderTitle = conversation.kind !== "direct" || conversation.lastMessageSender === "You"; return <Pressable style={styles.conversation} key={conversation.id} onPress={() => { haptic.light(); router.push({ pathname: "/chat/[id]", params: { id: conversation.id } }); }}><View style={styles.avatarWrap}><Avatar initials={initials} imageUrl={conversation.kind === "direct" ? getImagePublicUrl("profile-images", conversation.avatarPath) : null} color={colors.leaf} size={54} />{conversation.kind !== "direct" && <View style={styles.groupMark}><Users color={colors.forest} size={12} /></View>}</View><View style={styles.conversationContent}><View style={styles.conversationTop}><Text numberOfLines={1} ellipsizeMode="tail" style={styles.conversationName}>{conversation.title}</Text>{showSenderTitle && conversation.lastMessageSender && <Text numberOfLines={1} ellipsizeMode="tail" style={styles.senderTitle}>{conversation.lastMessageSender}</Text>}<Text numberOfLines={1} ellipsizeMode="tail" style={styles.preview}>{conversation.lastMessage ?? "No messages yet"}</Text></View></View><View style={styles.conversationActions}><View style={styles.messageTimestamp}>{updatedAt && <><Text style={styles.time}>{updatedAt.toLocaleDateString()}</Text><Text style={styles.time}>{updatedAt.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</Text></>}</View>{conversation.lastMessageStatus && <Text style={styles.deliveryStatus}>{conversation.lastMessageStatus[0].toUpperCase() + conversation.lastMessageStatus.slice(1)}</Text>}{conversation.unreadCount > 0 && <View style={styles.unreadBadge}><Text style={styles.unreadBadgeText}>{conversation.unreadCount > 99 ? "99+" : conversation.unreadCount}</Text></View>}</View></Pressable>; })}</View> : <EmptyState icon={tab === "All" ? MessageCircle : Users} title={search ? "No matching chats" : tab === "All" ? "No conversations yet" : "No ride chats yet"} description={search ? "Try another name or message." : tab === "All" ? "Ride chats and direct conversations available to your account will appear here." : "Ride chats appear once you’re approved for a ride or assigned as its admin."} />}
  </PageShell>;
}

const styles = StyleSheet.create({
  searchBar: { minHeight: 44, marginHorizontal: 16, marginTop: 10, marginBottom: 13, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 20, backgroundColor: colors.surface, flexDirection: "row", alignItems: "center", gap: 9 },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 8, color: colors.ink, fontSize: 11 },
  segments: { marginBottom: 16 },
  searchField: { marginBottom: 14 },
  tabs: { marginHorizontal: 20, marginBottom: 13, borderBottomWidth: 1, borderBottomColor: colors.line, flexDirection: "row", gap: 20 }, tab: { paddingBottom: 9 }, tabActive: { borderBottomWidth: 2, borderBottomColor: colors.forest }, tabText: { color: colors.muted, fontSize: 10, fontWeight: "600" }, tabTextActive: { color: colors.forest, fontWeight: "800" },
  refreshError: { marginHorizontal: 20, marginBottom: 8, color: colors.danger, fontSize: 8, lineHeight: 12 },
  loader: { marginVertical: 24 },
  callRow: { minHeight: 76, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, flexDirection: "row", alignItems: "center", gap: 12 },
  callIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: colors.paleGreen },
  missedCallIcon: { backgroundColor: "#F8E9E6" },
  callTimestamp: { alignItems: "flex-end", gap: 2 },
  conversationList: { marginHorizontal: 16, paddingHorizontal: 16, borderRadius: 24, backgroundColor: colors.surface }, conversation: { minHeight: 88, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, flexDirection: "row", alignItems: "center", gap: 14 }, avatarWrap: { position: "relative" }, groupMark: { position: "absolute", right: -4, bottom: -3, width: 24, height: 24, borderRadius: 20, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.surface, backgroundColor: colors.paleGreen }, unreadBadge: { minWidth: 26, height: 26, paddingHorizontal: 7, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colors.forest }, unreadBadgeText: { color: colors.surface, fontSize: 9, fontWeight: "800" },
  conversationContent: { flex: 1, minWidth: 0, gap: 4 }, conversationTop: { gap: 4 }, conversationName: { color: colors.ink, fontSize: 13, fontWeight: "700" }, messageTimestamp: { alignItems: "flex-end", gap: 2 }, time: { color: colors.muted, fontSize: 9, fontWeight: "500" }, senderTitle: { color: colors.muted, fontSize: 10, fontWeight: "500" }, preview: { color: colors.ink, fontSize: 10 }, conversationActions: { alignItems: "flex-end", justifyContent: "center", gap: 5 }, deliveryStatus: { color: colors.subtle, fontSize: 8, fontWeight: "600" },
});