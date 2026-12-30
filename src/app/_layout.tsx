import { Stack, usePathname, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from "react-native";
import * as Notifications from "expo-notifications";
import { registerGlobals } from "@livekit/react-native";
import { ChevronRight, Phone } from "lucide-react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { AppText as Text } from "../components/app-text";
import { AuthProvider, useAuth } from "../components/auth-provider";
import { FontProvider } from "../components/font-provider";
import { SyncProvider } from "../components/sync-provider";
import { colors } from "../components/theme";
import {
  clearPersistedCallId,
  getPersistedCallId,
  persistCallId,
  subscribeToPersistedCallId,
} from "../lib/call-state";
import { voiceCallHref } from "../lib/call-routing";
import { markNotificationRead, notificationHref, registerVoIPPushToken } from "../lib/notifications";
import {
  addNativeCallAnsweredListener,
  addNativeCallEndedListener,
  addNativeCallReportedEndedListener,
  getActiveNativeCallSession,
  rememberNativeAnswer,
  reportNativeCallEnded,
  serverCallIdForSession,
  useNativeVoIPPushToken,
  clearNativeCallState,
} from "../lib/native-calls";
import { leaveVoiceCall, loadVoiceCallDetails, type VoiceCallDetails } from "../lib/voice-calls";
import { supabase } from "../lib/supabase";
import "../services/location/live-tracking";

if (Platform.OS !== "web") registerGlobals({ autoConfigureAudioSession: false });

export default function RootLayout() {
  return (
    <AuthProvider>
      <FontProvider>
        <SafeAreaProvider>
          <StatusBar style="dark" />
          <SafeAreaView style={{ flex: 1, backgroundColor: colors.paper }} edges={["top"]}>
            <SyncProvider><RouteGuard /></SyncProvider>
          </SafeAreaView>
        </SafeAreaProvider>
      </FontProvider>
    </AuthProvider>
  );
}

function RouteGuard() {
  const pathname = usePathname();
  const router = useRouter();
  const { ready, isSignedIn, userId } = useAuth();
  const voipPushToken = useNativeVoIPPushToken();
  const lastResponseId = useRef<string | null>(null);
  const incomingCalls = useRef(new Set<string>());
  const pathnameRef = useRef(pathname);
  const callBannerId = useRef<string | null>(null);
  const [callBanner, setCallBanner] = useState<VoiceCallDetails | null>(null);
  const [callBannerUserId, setCallBannerUserId] = useState<string | null>(null);
  const updateCallBanner = useCallback((call: VoiceCallDetails | null) => {
    callBannerId.current = call?.callId ?? null;
    setCallBannerUserId(call ? userId ?? null : null);
    setCallBanner(call);
  }, [userId]);

  useLayoutEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    if (!ready || !isSignedIn || !userId || !voipPushToken) return;
    void registerVoIPPushToken(userId, voipPushToken)
      .catch((cause: unknown) => console.warn("[push] Could not register VoIP push token", cause));
  }, [isSignedIn, ready, userId, voipPushToken]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    let answered: ReturnType<typeof addNativeCallAnsweredListener>;
    let ended: ReturnType<typeof addNativeCallEndedListener>;
    let reportedEnded: ReturnType<typeof addNativeCallReportedEndedListener>;
    try {
      answered = addNativeCallAnsweredListener((event) => {
        void getActiveNativeCallSession().then((session) => {
          if (!session || session.id !== event.id) {
            throw new Error("The accepted system call session is unavailable.");
          }
          const callId = serverCallIdForSession(session);
          if (!callId) throw new Error("The accepted system call has no server call id.");
          rememberNativeAnswer(callId, event.id, event.requestId);
          if (pathnameRef.current === `/call/${callId}`) {
            router.setParams({ accept: "1" });
          } else {
            router.replace(voiceCallHref(callId, true));
          }
        }).catch((cause: unknown) => console.warn("[calls] Could not open the accepted system call", cause));
      });
      ended = addNativeCallEndedListener(({ session }) => {
        const callId = serverCallIdForSession(session);
        if (__DEV__) console.warn("[calls] native onCallEnded", { callId, origin: session.origin, status: session.status, pathname: pathnameRef.current });
        if (!callId) return;
        clearNativeCallState(callId);
        void loadVoiceCallDetails(callId).then(async (call) => {
          const decline = call.participantStatus === "ringing" || call.participantStatus === "invited";
          await leaveVoiceCall(callId, decline);
          await clearCallBannerState(callId);
        }).catch((cause: unknown) => console.warn("[calls] Could not sync system call end", cause));
        if (pathnameRef.current === `/call/${callId}`) router.replace("/(tabs)/discover");
      });
      reportedEnded = addNativeCallReportedEndedListener(({ session, reason }) => {
        const callId = serverCallIdForSession(session);
        if (__DEV__) console.warn("[calls] native onReportedCallEnded", { callId, reason, origin: session.origin, status: session.status, pathname: pathnameRef.current });
        if (!callId) return;
        clearNativeCallState(callId);
        void clearCallBannerState(callId)
          .catch((cause: unknown) => console.warn("[calls] Could not clear ended system call", cause));
        if (pathnameRef.current === `/call/${callId}`) router.replace("/(tabs)/discover");
      });
    } catch (cause) {
      console.warn("[calls] Native call event listeners are unavailable until the app is rebuilt", cause);
      return;
    }
    return () => {
      answered.remove();
      ended.remove();
      reportedEnded.remove();
    };
  }, [router]);

  useEffect(() => {
    if (!isSignedIn || Platform.OS === "web") return;

    function openResponse(response: Notifications.NotificationResponse) {
      const requestId = response.notification.request.identifier;
      if (lastResponseId.current === requestId) return;
      lastResponseId.current = requestId;
      const data = response.notification.request.content.data ?? {};
      const notificationId = typeof data.notificationId === "string" ? data.notificationId : null;
      if (userId && notificationId) {
        void markNotificationRead(userId, notificationId, typeof data.type === "string" ? data.type : "")
          .catch((error: unknown) => console.warn("[notifications] Could not mark push as read", error));
      }
      const href = notificationHref(data);
      if (typeof data.callId === "string") router.replace(href);
      else router.push(href);
      Notifications.clearLastNotificationResponse();
    }

    const subscription = Notifications.addNotificationResponseReceivedListener(openResponse);
    Notifications.getLastNotificationResponseAsync()
      .then((response) => { if (response) openResponse(response); })
      .catch((error: unknown) => console.warn("[notifications] Failed to read the launch response", error));
    return () => subscription.remove();
  }, [isSignedIn, router, userId]);

  useEffect(() => {
    if (!isSignedIn || !userId || Platform.OS === "web") return;
    const channel = supabase.channel(`incoming-voice-calls:${userId}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "voice_call_participants",
        filter: `user_id=eq.${userId}`,
      }, (payload) => {
        const row = payload.new as { call_id?: unknown; status?: unknown };
        if (typeof row.call_id !== "string") return;
        const incomingCallId = row.call_id;
        const isIncoming = row.status === "ringing" || row.status === "invited";
        const isParticipantActive = isIncoming || row.status === "joined";
        if (!isParticipantActive) {
          incomingCalls.current.delete(incomingCallId);
          if (callBannerId.current === incomingCallId) updateCallBanner(null);
          void reportNativeCallEnded(incomingCallId, "remoteEnded")
            .catch((cause: unknown) => console.warn("[calls] Could not end native call after realtime update", cause));
          void clearCallBannerState(incomingCallId)
            .catch((cause: unknown) => console.warn("[calls] Could not clear ended call state", cause));
          return;
        }
        if (isIncoming && incomingCalls.current.has(incomingCallId)) return;
        if (isIncoming) incomingCalls.current.add(incomingCallId);
        void loadVoiceCallDetails(incomingCallId).then((call) => {
          if (!isCallBannerActive(call)) {
            incomingCalls.current.delete(incomingCallId);
            if (callBannerId.current === incomingCallId) updateCallBanner(null);
            void clearCallBannerState(incomingCallId)
              .catch((cause: unknown) => console.warn("[calls] Could not clear ended call state", cause));
            return;
          }
          updateCallBanner(call);
          void persistCallId(incomingCallId)
            .catch((cause: unknown) => console.warn("[calls] Could not persist call banner", cause));
          if (!isIncoming || (pathnameRef.current.startsWith("/call/")
            && pathnameRef.current.slice("/call/".length) === incomingCallId)) return;
          router.replace(voiceCallHref(incomingCallId));
        }).catch((cause: unknown) => {
          incomingCalls.current.delete(incomingCallId);
          console.warn("[calls] Could not load incoming call", cause);
        });
      })
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") console.warn("[calls] Incoming-call listener unavailable", status);
      });
    return () => { void supabase.removeChannel(channel); };
  }, [isSignedIn, router, updateCallBanner, userId]);

  useEffect(() => {
    if (!isSignedIn || !userId || Platform.OS === "web") return;
    let active = true;

    async function refreshCallBanner(callId: string | null) {
      if (!callId) {
        updateCallBanner(null);
        return;
      }
      try {
        const call = await loadVoiceCallDetails(callId);
        if (!active) return;
        if (!isCallBannerActive(call)) {
          updateCallBanner(null);
          void reportNativeCallEnded(callId, "remoteEnded")
            .catch((cause: unknown) => console.warn("[calls] Could not end native call after status refresh", cause));
          await clearCallBannerState(callId);
          return;
        }
        updateCallBanner(call);
      } catch (cause) {
        console.warn("[calls] Could not refresh the call banner", cause);
      }
    }

    const unsubscribe = subscribeToPersistedCallId((callId) => {
      void refreshCallBanner(callId);
    });
    void getPersistedCallId().then((callId) => {
      if (active) void refreshCallBanner(callId);
    }).catch((cause: unknown) => {
      console.warn("[calls] Could not read the persisted call banner", cause);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [isSignedIn, updateCallBanner, userId]);

  const callBannerCallId = callBanner?.callId;
  useEffect(() => {
    if (!isSignedIn || !userId || !callBannerCallId) return;
    let active = true;
    const callId = callBannerCallId;
    const refresh = async () => {
      try {
        const call = await loadVoiceCallDetails(callId);
        if (!active) return;
        if (isCallBannerActive(call)) {
          updateCallBanner(call);
        } else {
          updateCallBanner(null);
          await clearCallBannerState(callId);
        }
      } catch (cause) {
        if (active) console.warn("[calls] Could not refresh call banner status", cause);
      }
    };
    const channel = supabase.channel(`call-banner:${callId}`)
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "voice_calls",
        filter: `id=eq.${callId}`,
      }, () => { void refresh(); })
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "voice_call_participants",
        filter: `call_id=eq.${callId}`,
      }, () => { void refresh(); })
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") console.warn("[calls] Call banner listener unavailable", status);
      });
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [callBannerCallId, isSignedIn, updateCallBanner, userId]);

  const isSignInRoute = pathname === "/login" || pathname === "/register";
  const isPublicRoute = pathname === "/" || isSignInRoute || pathname === "/activate"
    || pathname === "/forgot-password" || pathname === "/reset-password";
  const isBlockedDebugRoute = !__DEV__ && pathname.startsWith("/debug");

  useEffect(() => {
    if (!ready) return;
    if (isBlockedDebugRoute) {
      router.replace(isSignedIn ? "/(tabs)/discover" : "/");
      return;
    }
    if (!isSignedIn && !isPublicRoute) router.replace("/");
    if (isSignedIn && pathname === "/account") router.replace("/account/settings");
    if (isSignedIn && isSignInRoute) router.replace("/(tabs)/discover");
  }, [isBlockedDebugRoute, isPublicRoute, isSignInRoute, isSignedIn, pathname, ready, router]);

  if ((!ready && !isPublicRoute) || isBlockedDebugRoute) {
    return (
      <View style={styles.authGate}>
        <ActivityIndicator color={colors.leaf} />
      </View>
    );
  }

  const showingCall = pathname.startsWith("/call/");
  return (
    <View style={styles.root}>
      {isSignedIn && callBanner && callBannerUserId === userId && !showingCall && <ActiveCallBanner
        call={callBanner}
        // The minimized call screen stays mounted under the tabs (it owns the LiveKit room), so pop back
        // to it instead of mounting a second call screen that would reconnect and drop the call.
        onPress={() => router.dismissTo(voiceCallHref(callBanner.callId))}
      />}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="login" />
        <Stack.Screen name="register" />
        <Stack.Screen name="activate" />
        <Stack.Screen name="forgot-password" />
        <Stack.Screen name="reset-password" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="profile/index" options={{ presentation: "modal" }} />
        <Stack.Screen name="account/settings" options={{ presentation: "modal" }} />
        <Stack.Screen name="notifications" options={{ presentation: "modal" }} />
        <Stack.Screen name="notifications/[group]" />
        <Stack.Screen name="call/[id]" options={{ gestureEnabled: true }} />
        <Stack.Screen name="location-picker" options={{ presentation: "card" }} />
        <Stack.Screen name="friends-map" />
      </Stack>
    </View>
  );
}

function isCallBannerActive(call: VoiceCallDetails): boolean {
  return (call.status === "ringing" || call.status === "active")
    && (call.participantStatus === "joined" || call.participantStatus === "ringing" || call.participantStatus === "invited");
}

async function clearCallBannerState(callId: string): Promise<void> {
  await clearPersistedCallId(callId);
}

function ActiveCallBanner({ call, onPress }: { call: VoiceCallDetails; onPress: () => void }) {
  const isIncoming = call.participantStatus === "ringing" || call.participantStatus === "invited";
  const caller = call.participants.find((participant) => participant.userId === call.createdBy)?.displayName;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={isIncoming ? `Return to incoming call from ${caller ?? "a rider"}` : "Return to active voice call"}
      onPress={onPress}
      style={styles.callBanner}
    >
      <View style={styles.callIcon}><Phone color={colors.forest} size={19} /></View>
      <View style={styles.callCopy}>
        <View style={styles.callEyebrow}>
          <View style={styles.callLiveDot} />
          <Text style={styles.callLabel}>{isIncoming ? "INCOMING CALL" : "LIVE CALL"}</Text>
        </View>
        <Text numberOfLines={1} style={styles.callTitle}>{call.conversationTitle}</Text>
        <Text numberOfLines={1} style={styles.callSubtitle}>
          {isIncoming ? `${caller ?? "A rider"} is calling · Tap to answer` : "Tap to return to the call"}
        </Text>
      </View>
      <ChevronRight color="#FFFFFF" size={20} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  authGate: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.paper },
  callBanner: { minHeight: 72, marginHorizontal: 16, marginTop: 8, marginBottom: 8, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.forest },
  callIcon: { width: 36, height: 36, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: colors.paleGreen },
  callCopy: { flex: 1, minWidth: 0, gap: 1 },
  callEyebrow: { flexDirection: "row", alignItems: "center", gap: 5 },
  callLiveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
  callLabel: { color: colors.success, fontSize: 8, fontWeight: "800", letterSpacing: 0.6 },
  callTitle: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  callSubtitle: { color: "#DCE7DE", fontSize: 9, fontWeight: "500" },
});