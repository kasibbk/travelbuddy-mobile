import { useCallback, useEffect, useRef, useState } from "react";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Alert, BackHandler, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LiveKitRoom, useParticipants, useRoomContext } from "@livekit/react-native";
import { ArrowLeft, Check, Mic, MicOff, Phone, PhoneOff, Plus, Volume1, Volume2, X } from "lucide-react-native";
import { AppText as Text, AppTextInput as TextInput } from "../../components/app-text";
import { Avatar } from "../../components/avatar";
import { EmptyState } from "../../components/empty-state";
import { useAuth } from "../../components/auth-provider";
import { colors } from "../../components/theme";
import { getImagePublicUrl } from "../../lib/app-data";
import { useAppRouter } from "../../lib/navigation";
import {
  clearPersistedCallId,
  persistCallId,
} from "../../lib/call-state";
import { supabase } from "../../lib/supabase";
import {
  addNativeAudioRouteChangedListener,
  addNativeMuteActionListener,
  answerNativeCall,
  endNativeCall,
  findNativeCallSession,
  fulfillNativeIncomingCall,
  reportNativeOutgoingCallConnected,
  setNativeCallMuted,
  setNativeCallSpeaker,
  startNativeOutgoingCall,
} from "../../lib/native-calls";
import {
  getLiveKitCallCredentials,
  confirmVoiceCallConnected,
  inviteVoiceCallParticipants,
  leaveVoiceCall,
  loadVoiceCallDetails,
  loadVoiceCallInviteCandidates,
  startVoiceCall,
  type LiveKitCallCredentials,
  type VoiceCallDetails,
  type VoiceCallInviteCandidate,
} from "../../lib/voice-calls";

const LIVEKIT_ROOM_OPTIONS = { adaptiveStream: false };
const LIVEKIT_CONNECT_OPTIONS = {
  websocketTimeout: 25_000,
  peerConnectionTimeout: 20_000,
};

export default function VoiceCallScreen() {
  const router = useRouter();
  const appRouter = useAppRouter();
  const insets = useSafeAreaInsets();
  const { id: routeId, accept: acceptParam } = useLocalSearchParams<{ id: string; accept?: string }>();
  const callId = typeof routeId === "string" ? routeId : "";
  const { ready, userId } = useAuth();
  const [call, setCall] = useState<VoiceCallDetails | null>(null);
  const [credentials, setCredentials] = useState<LiveKitCallCredentials | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  const [nativeSessionId, setNativeSessionId] = useState<string | null>(null);
  const [nativeOutgoingCallId, setNativeOutgoingCallId] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteQuery, setInviteQuery] = useState("");
  const [inviteCandidates, setInviteCandidates] = useState<VoiceCallInviteCandidate[]>([]);
  const [selectedInvitees, setSelectedInvitees] = useState<string[]>([]);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [connectionRetryCount, setConnectionRetryCount] = useState(0);
  const connectionAttempts = useRef(new Set<string>());
  const credentialsRef = useRef<LiveKitCallCredentials | null>(null);
  const callRef = useRef<VoiceCallDetails | null>(null);
  const handleRoomConnectedRef = useRef<() => Promise<void>>(async () => {});
  const insetsTop = Math.max(12, insets.top + 6);

  useEffect(() => {
    credentialsRef.current = credentials;
  }, [credentials]);

  const refreshCall = useCallback(async () => {
    if (!callId || !userId) return;
    const details = await loadVoiceCallDetails(callId);
    callRef.current = details;
    setCall(details);
    syncPersistedCallBanner(details);
    if (!isCallStillAvailable(details)) {
      if (__DEV__) console.warn("[calls] clearing credentials (call no longer available)", { callId: details.callId, status: details.status, participantStatus: details.participantStatus });
      credentialsRef.current = null;
      setCredentials(null);
    }
  }, [callId, userId]);

  useEffect(() => {
    if (!ready || !userId || !callId) return;
    let active = true;
    void loadVoiceCallDetails(callId)
      .then((details) => {
        if (active) {
          callRef.current = details;
          setCall(details);
          syncPersistedCallBanner(details);
        }
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load this call."); })
      .finally(() => { if (active) setLoading(false); });
    // Unique topic per mount: supabase.channel() returns an existing channel with the same topic,
    // and adding listeners to an already-subscribed channel throws.
    const channel = supabase.channel(`voice-call:${callId}:${userId}:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "voice_calls",
        filter: `id=eq.${callId}`,
      }, () => {
        void refreshCall().catch((cause: unknown) => console.warn("[calls] Could not refresh call state", cause));
      })
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "voice_call_participants",
        filter: `call_id=eq.${callId}`,
      }, () => {
        void refreshCall().catch((cause: unknown) => console.warn("[calls] Could not refresh participant state", cause));
      })
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") console.warn("[calls] Call status listener unavailable", status);
      });
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [ready, userId, callId, refreshCall]);

  const isLive = call?.status === "ringing" || call?.status === "active";
  const isOutgoing = call?.createdBy === userId;
  const shouldJoin = !!call && isLive
    && (call.participantStatus === "joined" || acceptParam === "1")
    && (!isOutgoing || nativeOutgoingCallId === call.callId);
  const isIncoming = (call?.participantStatus === "ringing" || call?.participantStatus === "invited")
    && acceptParam !== "1";
  const callerName = call?.participants.find((participant) => participant.userId === call.createdBy)?.displayName;

  useEffect(() => {
    const outgoingCall = callRef.current;
    const outgoingCallId = call?.callId;
    if (!outgoingCall || !outgoingCallId || !userId || !isLive || !isOutgoing || Platform.OS === "web") return;
    let active = true;
    void startNativeOutgoingCall(outgoingCall)
      .then(async (sessionId) => {
        if (!active) {
          await endNativeCall(outgoingCallId);
          return;
        }
        setNativeSessionId(sessionId);
        setNativeOutgoingCallId(outgoingCallId);
      })
      .catch((cause: unknown) => {
        if (!active) {
          console.warn("[calls] Could not close a late native outgoing call", cause);
          return;
        }
        console.warn("[calls] Could not start native outgoing call UI", cause);
        setNativeOutgoingCallId(outgoingCallId);
      });
    return () => { active = false; };
  }, [call?.callId, isLive, isOutgoing, userId]);

  useEffect(() => {
    const activeCallId = call?.callId;
    if (!activeCallId || Platform.OS === "web") return;
    let active = true;
    void findNativeCallSession(activeCallId).then((session) => {
      if (!active || !session) return;
      setNativeSessionId(session.id);
      setMuted(session.isMuted);
    }).catch((cause: unknown) => console.warn("[calls] Could not inspect native call session", cause));
    return () => { active = false; };
  }, [acceptParam, call?.callId]);

  useFocusEffect(useCallback(() => {
    if (!isLive) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (isIncoming && !credentials) {
        if (router.canGoBack()) router.back();
        else router.replace("/(tabs)/discover");
      } else {
        router.push("/(tabs)/discover");
      }
      return true;
    });
    return () => subscription.remove();
  }, [credentials, isLive, isIncoming, router]));

  useEffect(() => {
    const attempts = connectionAttempts.current;
    const activeCallId = call?.callId;
    if (!shouldJoin || !activeCallId || !userId || attempts.has(activeCallId) || credentialsRef.current?.callId === activeCallId) return;
    attempts.add(activeCallId);
    let active = true;
    setConnecting(true);
    setError("");
    void getLiveKitCallCredentials(activeCallId)
      .then((details) => {
        if (active) {
          if (__DEV__) console.log("[calls] credentials ready", { callId: activeCallId, userId, url: details.url });
          credentialsRef.current = details;
          setCredentials(details);
        }
      })
      .catch((cause: unknown) => {
        attempts.delete(activeCallId);
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not connect to this call.");
        }
      })
      .finally(() => { if (active) setConnecting(false); });
    return () => {
      active = false;
      attempts.delete(activeCallId);
    };
  }, [shouldJoin, call?.callId, userId, connectionRetryCount]);

  useEffect(() => {
    if (!inviteOpen || !callId) return;
    let active = true;
    void loadVoiceCallInviteCandidates(callId, inviteQuery)
      .then((rows) => { if (active) setInviteCandidates(rows); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load friends to invite."); })
      .finally(() => { if (active) setInviteLoading(false); });
    return () => { active = false; };
  }, [inviteOpen, callId, inviteQuery]);

  async function handleRoomConnected() {
    if (!call) return;
    setConnected(true);
    try {
      await confirmVoiceCallConnected(call.callId);
    } catch (cause) {
      console.warn("[calls] Could not confirm the connected call", cause);
      setError(cause instanceof Error ? cause.message : "Could not confirm the call connection.");
    }
    try {
      await fulfillNativeIncomingCall(call.callId);
    } catch (cause) {
      console.warn("[calls] Could not fulfill the native answer", cause);
      setError(cause instanceof Error ? cause.message : "Could not sync the answered system call.");
    }
    try {
      await reportNativeOutgoingCallConnected(call.callId);
    } catch (cause) {
      console.warn("[calls] Could not report the outgoing call as connected", cause);
      setError(cause instanceof Error ? cause.message : "Could not sync the system call.");
    }
    try {
      await refreshCall();
    } catch (cause) {
      console.warn("[calls] Could not refresh the connected call", cause);
      setError(cause instanceof Error ? cause.message : "Could not refresh the call.");
    }
  }

  useEffect(() => {
    handleRoomConnectedRef.current = handleRoomConnected;
  });

  const onRoomConnected = useCallback(() => {
    void handleRoomConnectedRef.current();
  }, []);
  const onRoomDisconnected = useCallback(() => {
    if (__DEV__) console.warn("[calls] LiveKitRoom onDisconnected", { callId: callRef.current?.callId, userId });
    setConnected(false);
  }, [userId]);
  const onRoomError = useCallback((cause: Error) => {
    console.warn("[calls] LiveKitRoom onError", { callId: callRef.current?.callId, userId, message: cause.message, cause });
    setError(cause.message);
  }, [userId]);

  function retryConnection() {
    if (!call || connecting || (!shouldJoin && !credentials)) return;
    connectionAttempts.current.delete(call.callId);
    credentialsRef.current = null;
    setConnected(false);
    setCredentials(null);
    setError("");
    setConnectionRetryCount((count) => count + 1);
  }

  function openInviteList() {
    setInviteCandidates([]);
    setInviteLoading(true);
    setError("");
    setInviteOpen(true);
  }

  function changeInviteQuery(query: string) {
    setInviteQuery(query);
    setInviteLoading(true);
  }

  async function finishCall(decline = false) {
    if (!call) return;
    setError("");
    try {
      await endNativeCall(call.callId);
      await leaveVoiceCall(call.callId, decline);
      await clearPersistedCallId(call.callId);
      credentialsRef.current = null;
      setCredentials(null);
      if (router.canGoBack()) router.back();
      else router.replace("/(tabs)/discover");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not leave this call.");
    }
  }

  function navigateBack() {
    if (isLive && (!isIncoming || credentials)) {
      router.push("/(tabs)/discover");
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/discover");
  }

  async function toggleSpeaker() {
    const next = !speaker;
    try {
      if (!call) return;
      await setNativeCallSpeaker(call.callId, next);
      setSpeaker(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not change the audio output.");
    }
  }

  async function answerIncomingCall() {
    if (!call || connecting) return;
    setConnecting(true);
    setError("");
    try {
      setNativeSessionId(await answerNativeCall(call));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not answer this call.");
    } finally {
      setConnecting(false);
    }
  }

  async function submitInvites() {
    if (!call || selectedInvitees.length === 0 || inviting) return;
    setInviting(true);
    setError("");
    try {
      await inviteVoiceCallParticipants(call.callId, selectedInvitees);
      setInviteOpen(false);
      setSelectedInvitees([]);
      setInviteQuery("");
      await refreshCall();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not invite these friends.");
    } finally {
      setInviting(false);
    }
  }

  async function callAgain() {
    if (!call) return;
    setConnecting(true);
    setError("");
    try {
      const newCallId = await startVoiceCall(call.conversationId);
      callRef.current = null;
      credentialsRef.current = null;
      setCall(null);
      setCredentials(null);
      setLoading(true);
      router.replace({ pathname: "/call/[id]", params: { id: newCallId } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start another call.");
    } finally {
      setConnecting(false);
    }
  }

  const canInvite = call?.conversationKind === "direct" && call.status === "active" && connected;

  return <>
    <Stack.Screen options={{ gestureEnabled: !!isIncoming && !credentials }} />
    <View style={styles.screen}>
      {!(isIncoming && !credentials) && <View style={[styles.header, { paddingTop: insetsTop }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={isLive ? "Minimize call" : "Back"} onPress={navigateBack} style={styles.back}><ArrowLeft color={colors.ink} size={20} /></Pressable>
        <View style={styles.headerCopy}><Text style={styles.headerTitle}>{call?.conversationTitle ?? "Voice call"}</Text><Text style={styles.headerSubtitle}>{call?.conversationKind === "ride" ? "Ride chat" : call?.conversationKind === "group" ? "Group call" : "Direct call"}</Text></View>
        <View style={styles.callBadge}><Phone color={colors.forest} size={17} /></View>
      </View>}
    {loading ? <ActivityIndicator color={colors.leaf} style={styles.loader} />
      : error && !call ? <EmptyState icon={Phone} title="Call unavailable" description={error} />
        : !call ? <EmptyState icon={Phone} title="Call unavailable" description="This call is not available." />
        : call && !isLive ? <View style={styles.endedState}>
          <View style={styles.endedIcon}><PhoneOff color={colors.muted} size={28} /></View>
          <Text style={styles.title}>{call.status === "missed" || call.participantStatus === "missed" ? "Missed call" : call.status === "declined" || call.participantStatus === "declined" ? "Call declined" : call.status === "cancelled" ? "Call canceled" : "Call ended"}</Text>
          <Text style={styles.subtitle}>{call.conversationTitle} · {new Date(call.createdAt).toLocaleString()}</Text>
          <View style={styles.participantList}>{call.participants.map((participant) => {
            const isSelf = participant.userId === userId;
            const rowContent = <>
              <Avatar initials={participant.displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()} imageUrl={getImagePublicUrl("profile-images", participant.avatarPath)} color={colors.leaf} size={40} />
              <Text numberOfLines={1} style={[styles.participantName, !isSelf && styles.participantLink]}>{participant.displayName}</Text>
              <Text style={styles.participantStatus}>{participant.status}</Text>
            </>;
            return isSelf
              ? <View key={participant.userId} style={styles.participantRow}>{rowContent}</View>
              : <Pressable key={participant.userId} accessibilityRole="button" accessibilityLabel={`View ${participant.displayName}'s profile`} onPress={() => appRouter.push({ pathname: "/users/[id]", params: { id: participant.userId } })} style={styles.participantRow}>{rowContent}</Pressable>;
          })}</View>
          <Pressable accessibilityRole="button" disabled={connecting} onPress={() => void callAgain()} style={styles.primaryButton}>
            {connecting ? <ActivityIndicator size="small" color={colors.surface} /> : <Phone color={colors.surface} size={17} />}
            <Text style={styles.primaryButtonText}>Call again</Text>
          </Pressable>
        </View>
        : !credentials ? <View style={styles.incomingState}>
          <View style={styles.callAvatar}><Avatar initials={(call?.conversationTitle ?? "C").split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()} color={colors.leaf} size={88} /></View>
          <Text style={styles.title}>{isIncoming ? "Incoming voice call" : "Calling..."}</Text>
          <Text style={styles.subtitle}>{isIncoming ? `${callerName ?? "A rider"} is calling · ${call?.conversationTitle}` : call?.conversationTitle}</Text>
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {!!error && shouldJoin && <Pressable accessibilityRole="button" disabled={connecting} onPress={retryConnection} style={[styles.primaryButton, connecting && styles.disabledButton]}>
            {connecting ? <ActivityIndicator size="small" color={colors.surface} /> : <Phone color={colors.surface} size={17} />}
            <Text style={styles.primaryButtonText}>Retry connection</Text>
          </Pressable>}
          {isIncoming ? <View style={styles.incomingActions}>
            <Pressable accessibilityRole="button" onPress={() => void finishCall(true)} style={[styles.roundButton, styles.declineButton]}><PhoneOff color={colors.surface} size={23} /><Text style={styles.roundButtonLabel}>Decline</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={connecting} onPress={() => void answerIncomingCall()} style={[styles.roundButton, styles.answerButton]}>{connecting ? <ActivityIndicator color={colors.surface} /> : <Phone color={colors.surface} size={23} />}<Text style={styles.roundButtonLabel}>Answer</Text></Pressable>
          </View> : <Pressable accessibilityRole="button" onPress={() => void finishCall()} style={[styles.roundButton, styles.declineButton]}><PhoneOff color={colors.surface} size={23} /><Text style={styles.roundButtonLabel}>Cancel call</Text></Pressable>}
        </View>
          : <LiveKitRoom serverUrl={credentials.url} token={credentials.token} connect audio video={false}
            onConnected={onRoomConnected}
            onDisconnected={onRoomDisconnected}
            onError={onRoomError}
            options={LIVEKIT_ROOM_OPTIONS}
            connectOptions={LIVEKIT_CONNECT_OPTIONS}>
            <ActiveVoiceRoom
              call={call}
              userId={userId ?? ""}
              nativeSessionId={nativeSessionId}
              muted={muted}
              speaker={speaker}
              canInvite={canInvite}
              onMutedChange={setMuted}
              onSpeakerChange={setSpeaker}
              onToggleSpeaker={() => void toggleSpeaker()}
              onInvite={openInviteList}
              onHangUp={() => void finishCall()}
              onRetry={retryConnection}
              error={error}
            />
          </LiveKitRoom>}
    <Modal transparent visible={inviteOpen} animationType="slide" onRequestClose={() => setInviteOpen(false)}>
      <View style={styles.modalBackdrop}>
        <View style={[styles.invitePanel, { paddingBottom: Math.max(16, insets.bottom + 8) }]}>
          <View style={styles.modalHeader}><View><Text style={styles.modalTitle}>Add people to call</Text><Text style={styles.modalSubtitle}>Choose accepted friends</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close invite list" onPress={() => setInviteOpen(false)}><X color={colors.muted} size={20} /></Pressable></View>
          <View style={styles.searchBox}><TextInput value={inviteQuery} onChangeText={changeInviteQuery} placeholder="Search friends" placeholderTextColor={colors.subtle} style={styles.searchInput} /></View>
          {inviteLoading ? <ActivityIndicator color={colors.leaf} style={styles.loader} />
            : inviteCandidates.length ? <ScrollView style={styles.inviteList}>
              {inviteCandidates.map((candidate) => {
                const selected = selectedInvitees.includes(candidate.userId);
                return <Pressable key={candidate.userId} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => setSelectedInvitees((ids) => selected ? ids.filter((id) => id !== candidate.userId) : [...ids, candidate.userId])} style={styles.participantRow}>
                  <Avatar initials={candidate.displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()} imageUrl={getImagePublicUrl("profile-images", candidate.avatarPath)} color={colors.leaf} size={40} />
                  <Text numberOfLines={1} style={styles.participantName}>{candidate.displayName}</Text>
                  <View style={[styles.checkbox, selected && styles.checkboxSelected]}>{selected && <Check color={colors.surface} size={13} />}</View>
                </Pressable>;
              })}
            </ScrollView>
              : <Text style={styles.emptyFriends}>No eligible friends to add.</Text>}
          {!!error && <Text accessibilityRole="alert" style={styles.inviteError}>{error}</Text>}
          <Pressable accessibilityRole="button" disabled={selectedInvitees.length === 0 || inviting} onPress={() => void submitInvites()} style={[styles.primaryButton, (!selectedInvitees.length || inviting) && styles.disabledButton]}>
            {inviting ? <ActivityIndicator size="small" color={colors.surface} /> : <Plus color={colors.surface} size={17} />}
            <Text style={styles.primaryButtonText}>Add to call</Text>
          </Pressable>
        </View>
      </View>
      </Modal>
    </View>
  </>;
}

function ActiveVoiceRoom({
  call,
  userId,
  nativeSessionId,
  muted,
  speaker,
  canInvite,
  onMutedChange,
  onSpeakerChange,
  onToggleSpeaker,
  onInvite,
  onHangUp,
  onRetry,
  error,
}: {
  call: VoiceCallDetails;
  userId: string;
  nativeSessionId: string | null;
  muted: boolean;
  speaker: boolean;
  canInvite: boolean;
  onMutedChange: (muted: boolean) => void;
  onSpeakerChange: (speaker: boolean) => void;
  onToggleSpeaker: () => void;
  onInvite: () => void;
  onHangUp: () => void;
  onRetry: () => void;
  error: string;
}) {
  const room = useRoomContext();
  const participants = useParticipants();
  useEffect(() => {
    if (!nativeSessionId) return;
    const muteSubscription = addNativeMuteActionListener((event) => {
      if (event.id !== nativeSessionId || event.isMuted === muted) return;
      void room.localParticipant.setMicrophoneEnabled(!event.isMuted)
        .then(() => onMutedChange(event.isMuted))
        .catch((cause: unknown) => Alert.alert(
          "Microphone unavailable",
          cause instanceof Error ? cause.message : "Could not sync the system mute state.",
        ));
    });
    const routeSubscription = addNativeAudioRouteChangedListener((event) => {
      onSpeakerChange(event.currentRoute.outputs.some((output) => output.portType === "builtInSpeaker"));
    });
    return () => {
      muteSubscription.remove();
      routeSubscription.remove();
    };
  }, [nativeSessionId, muted, onMutedChange, onSpeakerChange, room]);

  const onlineIds = new Set(participants.map((participant) => participant.identity));
  const onlineParticipants = call.participants.filter((participant) => participant.userId !== userId && onlineIds.has(participant.userId));
  const pendingParticipants = call.participants.filter((participant) =>
    participant.userId !== userId && !onlineIds.has(participant.userId)
      && (participant.status === "ringing" || participant.status === "invited"));
  const connectingParticipants = call.participants.filter((participant) =>
    participant.userId !== userId && !onlineIds.has(participant.userId) && participant.status === "joined");

  async function toggleMicrophone() {
    const nextMuted = !muted;
    try {
      await room.localParticipant.setMicrophoneEnabled(!nextMuted);
      onMutedChange(nextMuted);
      await setNativeCallMuted(call.callId, nextMuted);
    } catch (cause) {
      Alert.alert("Microphone unavailable", cause instanceof Error ? cause.message : "Could not change microphone state.");
    }
  }

  return <View style={styles.activeState}>
    <View style={styles.activeIndicator}><View style={styles.liveDot} /><Text style={styles.activeLabel}>VOICE CALL</Text></View>
    <Text style={styles.title}>{call.conversationTitle}</Text>
    <Text style={styles.subtitle}>{onlineParticipants.length + 1} {onlineParticipants.length === 0 ? "person" : "people"} connected</Text>
    <View style={styles.participantList}>
      {onlineParticipants.map((participant) => <View key={participant.userId} style={styles.participantRow}>
        <Avatar initials={participant.displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()} imageUrl={getImagePublicUrl("profile-images", participant.avatarPath)} color={colors.leaf} size={42} />
        <Text numberOfLines={1} style={styles.participantName}>{participant.displayName}</Text>
        <Text style={styles.onlineStatus}>Connected</Text>
      </View>)}
      {pendingParticipants.map((participant) => <View key={participant.userId} style={styles.participantRow}>
        <Avatar initials={participant.displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()} imageUrl={getImagePublicUrl("profile-images", participant.avatarPath)} color={colors.leaf} size={42} />
        <Text numberOfLines={1} style={styles.participantName}>{participant.displayName}</Text>
        <Text style={styles.pendingStatus}>{participant.status === "invited" ? "Invited" : "Ringing"}</Text>
      </View>)}
      {connectingParticipants.map((participant) => <View key={participant.userId} style={styles.participantRow}>
        <Avatar initials={participant.displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()} imageUrl={getImagePublicUrl("profile-images", participant.avatarPath)} color={colors.leaf} size={42} />
        <Text numberOfLines={1} style={styles.participantName}>{participant.displayName}</Text>
        <Text style={styles.pendingStatus}>Connecting</Text>
      </View>)}
      <View style={styles.participantRow}>
        <Avatar initials="You" color={colors.forest} size={42} />
        <Text style={styles.participantName}>You</Text>
        <Text style={styles.onlineStatus}>{muted ? "Muted" : "Connected"}</Text>
      </View>
    </View>
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {!!error && <Pressable accessibilityRole="button" onPress={onRetry} style={styles.primaryButton}>
      <Phone color={colors.surface} size={17} /><Text style={styles.primaryButtonText}>Retry connection</Text>
    </Pressable>}
    <View style={styles.controls}>
      <Pressable accessibilityRole="button" accessibilityLabel={muted ? "Unmute microphone" : "Mute microphone"} onPress={() => void toggleMicrophone()} style={styles.controlButton}>
        {muted ? <MicOff color={colors.danger} size={22} /> : <Mic color={colors.forest} size={22} />}
        <Text style={styles.controlLabel}>{muted ? "Unmute" : "Mute"}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={speaker ? "Turn speaker off" : "Turn speaker on"} onPress={onToggleSpeaker} style={styles.controlButton}>
        {speaker ? <Volume2 color={colors.forest} size={22} /> : <Volume1 color={colors.forest} size={22} />}
        <Text style={styles.controlLabel}>{speaker ? "Speaker" : "Earpiece"}</Text>
      </Pressable>
      {canInvite && <Pressable accessibilityRole="button" accessibilityLabel="Add people to this call" onPress={onInvite} style={styles.controlButton}>
        <Plus color={colors.forest} size={22} /><Text style={styles.controlLabel}>Add people</Text>
      </Pressable>}
      <Pressable accessibilityRole="button" accessibilityLabel="End call" onPress={onHangUp} style={[styles.controlButton, styles.hangupButton]}>
        <PhoneOff color={colors.surface} size={22} /><Text style={[styles.controlLabel, styles.hangupLabel]}>End</Text>
      </Pressable>
    </View>
  </View>;
}

function isCallStillAvailable(call: VoiceCallDetails): boolean {
  return (call.status === "ringing" || call.status === "active")
    && (call.participantStatus === "joined" || call.participantStatus === "ringing" || call.participantStatus === "invited");
}

function syncPersistedCallBanner(call: VoiceCallDetails) {
  const update = isCallStillAvailable(call)
    ? persistCallId(call.callId)
    : clearPersistedCallId(call.callId);
  void update.catch((cause: unknown) => console.warn("[calls] Could not update persisted call banner", cause));
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  header: { minHeight: 76, paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.surface, flexDirection: "row", alignItems: "center", gap: 12 },
  back: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 18, backgroundColor: colors.paper },
  headerCopy: { flex: 1, gap: 3 },
  headerTitle: { color: colors.ink, fontSize: 13, fontWeight: "800" },
  headerSubtitle: { color: colors.muted, fontSize: 9 },
  callBadge: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 18, backgroundColor: colors.paleGreen },
  loader: { marginVertical: 28 },
  incomingState: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 14 },
  callAvatar: { marginBottom: 8, padding: 8, borderRadius: 56, backgroundColor: colors.paleGreen },
  title: { color: colors.ink, fontSize: 21, fontWeight: "800", textAlign: "center" },
  subtitle: { color: colors.muted, fontSize: 11, textAlign: "center" },
  incomingActions: { marginTop: 32, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 46 },
  roundButton: { minWidth: 76, minHeight: 76, paddingHorizontal: 14, borderRadius: 40, alignItems: "center", justifyContent: "center", gap: 6 },
  declineButton: { backgroundColor: colors.danger },
  answerButton: { backgroundColor: colors.success },
  roundButtonLabel: { color: colors.surface, fontSize: 9, fontWeight: "800" },
  error: { marginHorizontal: 16, color: colors.danger, fontSize: 10, lineHeight: 15, textAlign: "center" },
  connectingState: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  activeState: { flex: 1, alignItems: "center", paddingHorizontal: 20, paddingTop: 34, paddingBottom: 22 },
  activeIndicator: { flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 14 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.success },
  activeLabel: { color: colors.forest, fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  participantList: { width: "100%", marginTop: 24, paddingHorizontal: 14, borderRadius: 22, backgroundColor: colors.surface },
  participantRow: { minHeight: 60, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, flexDirection: "row", alignItems: "center", gap: 10 },
  participantName: { flex: 1, color: colors.ink, fontSize: 11, fontWeight: "700" },
  participantLink: { color: colors.forest },
  participantStatus: { color: colors.muted, fontSize: 9, textTransform: "capitalize" },
  onlineStatus: { color: colors.success, fontSize: 9, fontWeight: "700" },
  pendingStatus: { color: colors.muted, fontSize: 9, fontWeight: "700" },
  controls: { width: "100%", marginTop: "auto", paddingHorizontal: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-around", gap: 8 },
  controlButton: { minWidth: 64, minHeight: 68, paddingHorizontal: 8, borderRadius: 18, alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: colors.surface },
  controlLabel: { color: colors.ink, fontSize: 8, fontWeight: "700" },
  hangupButton: { backgroundColor: colors.danger },
  hangupLabel: { color: colors.surface },
  endedState: { flex: 1, alignItems: "center", justifyContent: "center", padding: 20, gap: 13 },
  endedIcon: { width: 68, height: 68, marginBottom: 6, borderRadius: 34, alignItems: "center", justifyContent: "center", backgroundColor: colors.line },
  primaryButton: { minHeight: 46, marginTop: 18, paddingHorizontal: 20, borderRadius: 17, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: colors.forest },
  primaryButtonText: { color: colors.surface, fontSize: 10, fontWeight: "800" },
  disabledButton: { opacity: 0.5 },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(20, 32, 24, 0.42)" },
  invitePanel: { maxHeight: "82%", paddingHorizontal: 18, paddingTop: 18, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: colors.paper },
  modalHeader: { marginBottom: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  modalTitle: { color: colors.ink, fontSize: 15, fontWeight: "800" },
  modalSubtitle: { marginTop: 3, color: colors.muted, fontSize: 9 },
  inviteError: { marginTop: 8, color: colors.danger, fontSize: 9, lineHeight: 14, textAlign: "center" },
  searchBox: { minHeight: 42, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 15, backgroundColor: colors.surface, justifyContent: "center" },
  searchInput: { paddingVertical: 8, color: colors.ink, fontSize: 10 },
  inviteList: { maxHeight: 360, marginTop: 8 },
  checkbox: { width: 22, height: 22, borderWidth: 1, borderColor: colors.line, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  checkboxSelected: { borderColor: colors.forest, backgroundColor: colors.forest },
  emptyFriends: { paddingVertical: 24, color: colors.muted, fontSize: 10, textAlign: "center" },
});
