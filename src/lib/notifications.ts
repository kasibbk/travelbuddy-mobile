import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import type { VoIPPushToken } from "expo-callkit-telecom";
import { localFirst } from "./local-first";
import { updateStored } from "./local-store";
import { supabase } from "./supabase";
import { voiceCallHref } from "./call-routing";

export type NotificationData = {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, string>;
  createdAt: string;
  readAt: string | null;
};

export type NotificationGroup = { key: string; title: string; types: readonly string[] };

export const notificationGroups: NotificationGroup[] = [
  { key: "friends", title: "Friends notifications", types: ["friend_request", "friend_accepted", "friend_declined"] },
  { key: "rides", title: "Ride notifications", types: ["ride_request", "ride_request_update", "ride_request_cancelled", "ride_update", "ride_admin"] },
  { key: "calls", title: "Calls", types: ["incoming_call"] },
];

const notificationsKey = "notifications";
let foregroundConversationId: string | null = null;

export function setForegroundConversation(conversationId: string | null): void {
  foregroundConversationId = conversationId;
}

export function notificationRequiresAction(type: string): boolean {
  return type === "friend_request" || type === "ride_request";
}

export function notificationGroupForType(type: string): NotificationGroup {
  return notificationGroups.find((group) => group.types.includes(type)) ?? {
    key: "other",
    title: "Other updates",
    types: [],
  };
}

export async function loadNotificationHistory(userId: string, groupKey: string): Promise<NotificationData[]> {
  const group = notificationGroups.find((item) => item.key === groupKey);
  if (!group) throw new Error("This notification category is unavailable.");

  const pageSize = 500;
  const history: NotificationData[] = [];
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await supabase.from("notifications")
      .select("id, type, title, body, data, actor_id, created_at, read_at")
      .eq("user_id", userId)
      .in("type", [...group.types])
      .order("created_at", { ascending: false })
      .range(start, start + pageSize - 1);
    if (error) throw error;
    const page = (data ?? []).map((row) => mapNotification(row));
    history.push(...page);
    if (page.length < pageSize) return history;
  }
}

export async function loadUnreadNotificationCounts(): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc("unread_notification_counts");
  if (error) throw error;
  return Object.fromEntries(((data ?? []) as { notification_type: string; unread_count: number | string }[])
    .map((row) => [row.notification_type, Number(row.unread_count)]));
}

if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const data = notification.request.content.data ?? {};
      const isIncomingCall = data.type === "incoming_call";
      const isActiveChatMessage = data.type === "message"
        && typeof data.conversationId === "string"
        && data.conversationId === foregroundConversationId;
      return {
        shouldPlaySound: !isActiveChatMessage && !isIncomingCall,
        shouldSetBadge: false,
        shouldShowBanner: !isActiveChatMessage && !isIncomingCall,
        shouldShowList: !isActiveChatMessage && !isIncomingCall,
      };
    },
  });
}

function readString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === "string" ? value : null;
}

function mapNotification(row: {
  id: string;
  type: string;
  title: string;
  body: string;
  data: unknown;
  actor_id?: string | null;
  created_at: string;
  read_at: string | null;
}): NotificationData {
  const rawData = typeof row.data === "object" && row.data !== null && !Array.isArray(row.data)
    ? row.data as Record<string, unknown>
    : {};
  const data: Record<string, string> = {};
  for (const key of ["conversationId", "rideId", "friendRequestId", "callId", "userId", "blogPostId"]) {
    const value = readString(rawData, key);
    if (value) data[key] = value;
  }
  if (row.type.startsWith("friend_") && !data.userId && typeof row.actor_id === "string" && row.actor_id) {
    data.userId = row.actor_id;
  }
  return { id: row.id, type: row.type, title: row.title, body: row.body, data, createdAt: row.created_at, readAt: row.read_at };
}

export async function loadNotifications(userId: string, force = false): Promise<NotificationData[]> {
  const cached = await localFirst(userId, notificationsKey, async () => {
    const { data, error } = await supabase.from("notifications")
      .select("id, type, title, body, data, actor_id, created_at, read_at")
      .eq("user_id", userId)
      .neq("type", "message")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    return (data ?? []).map((row) => mapNotification(row));
  }, { force });
  const visible = cached.filter((item) => item.type !== "message");
  if (visible.length !== cached.length) {
    await updateStored<NotificationData[]>(userId, notificationsKey, () => visible);
  }
  return visible;
}

export async function markNotificationRead(userId: string, notificationId: string, type: string): Promise<void> {
  if (notificationRequiresAction(type)) return;
  const readAt = new Date().toISOString();
  const { error } = await supabase.from("notifications")
    .update({ read_at: readAt })
    .eq("id", notificationId)
    .eq("user_id", userId)
    .is("read_at", null);
  if (error) throw error;
  await updateStored<NotificationData[]>(userId, notificationsKey, (rows) => rows
    .filter((row) => row.type !== "message")
    .map((row) => row.id === notificationId ? { ...row, readAt } : row));
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const readAt = new Date().toISOString();
  const { error } = await supabase.from("notifications")
    .update({ read_at: readAt })
    .eq("user_id", userId)
    .neq("type", "message")
    .not("type", "in", "(friend_request,ride_request)")
    .is("read_at", null);
  if (error) throw error;
  await updateStored<NotificationData[]>(userId, notificationsKey, (rows) =>
    rows.filter((row) => row.type !== "message").map((row) =>
      row.readAt || notificationRequiresAction(row.type) ? row : { ...row, readAt }));
}

export async function getPushPermissionStatus(): Promise<Notifications.PermissionStatus | "unsupported"> {
  if (Platform.OS === "web") return "unsupported";
  const { status } = await Notifications.getPermissionsAsync();
  return status;
}

export async function registerPushNotifications(userId: string): Promise<void> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") {
    throw new Error("Push notifications are only available in the TravelBuddy mobile app.");
  }

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "TravelBuddy updates",
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#6D8A43",
    });
  }

  const existing = await Notifications.getPermissionsAsync();
  const permission = existing.status === "granted" ? existing : await Notifications.requestPermissionsAsync();
  if (permission.status !== "granted") {
    throw new Error("Notification permission was not granted. You can enable it in your device settings.");
  }

  const token = await Notifications.getDevicePushTokenAsync();
  if (token.type !== "ios" && token.type !== "android") {
    throw new Error("TravelBuddy did not receive a native iOS or Android push token.");
  }

  const storageKey = `@travelbuddy/push-token/${userId}`;
  const previousToken = await AsyncStorage.getItem(storageKey);
  await AsyncStorage.setItem(storageKey, token.data);
  const { error } = await supabase.rpc("register_push_token", {
    p_token: token.data,
    p_platform: token.type,
  });
  if (error) {
    if (previousToken) await AsyncStorage.setItem(storageKey, previousToken);
    else await AsyncStorage.removeItem(storageKey);
    throw error;
  }
}

export async function registerVoIPPushToken(userId: string, token: VoIPPushToken): Promise<void> {
  if ((Platform.OS === "ios" && token.type !== "APNS_VOIP")
    || (Platform.OS === "android" && token.type !== "FCM")
    || (Platform.OS !== "ios" && Platform.OS !== "android")) {
    throw new Error("TravelBuddy received a VoIP token for an unsupported platform.");
  }

  const storageKey = `@travelbuddy/voip-push-token/${userId}`;
  const previous = await AsyncStorage.getItem(storageKey);
  const { error } = await supabase.rpc("register_voip_push_token", {
    p_token: token.token,
    p_platform: token.type,
  });
  if (error) throw error;

  await AsyncStorage.setItem(storageKey, JSON.stringify(token));
  if (previous) {
    const previousToken = JSON.parse(previous) as VoIPPushToken;
    if (previousToken.token !== token.token) {
      const { error: unregisterError } = await supabase.rpc("unregister_voip_push_token", {
        p_token: previousToken.token,
      });
      if (unregisterError) throw unregisterError;
    }
  }
}

export async function unregisterPushTokens(userId: string): Promise<void> {
  const pushStorageKey = `@travelbuddy/push-token/${userId}`;
  const voipStorageKey = `@travelbuddy/voip-push-token/${userId}`;
  const [pushToken, voipTokenJson] = await Promise.all([
    AsyncStorage.getItem(pushStorageKey),
    AsyncStorage.getItem(voipStorageKey),
  ]);
  const voipToken = voipTokenJson ? JSON.parse(voipTokenJson) as VoIPPushToken : null;
  const [pushResult, voipResult] = await Promise.allSettled([
    pushToken
      ? supabase.rpc("unregister_push_token", { p_token: pushToken })
      : Promise.resolve({ error: null }),
    voipToken
      ? supabase.rpc("unregister_voip_push_token", { p_token: voipToken.token })
      : Promise.resolve({ error: null }),
  ]);
  if (pushResult.status === "rejected") throw pushResult.reason;
  if (pushResult.value.error) throw pushResult.value.error;
  if (voipResult.status === "rejected") throw voipResult.reason;
  if (voipResult.value.error) throw voipResult.value.error;
  await Promise.all([
    AsyncStorage.removeItem(pushStorageKey),
    AsyncStorage.removeItem(voipStorageKey),
  ]);
}

export function notificationHref(data: unknown) {
  const row = typeof data === "object" && data !== null ? data as Record<string, unknown> : {};
  const conversationId = readString(row, "conversationId");
  const rideId = readString(row, "rideId");
  const callId = readString(row, "callId");
  const blogPostId = readString(row, "blogPostId");
  const userId = readString(row, "userId");
  const type = readString(row, "type");
  if (callId) return voiceCallHref(callId);
  if (type?.startsWith("friend_")) {
    if (userId) return { pathname: "/users/[id]" as const, params: { id: userId } };
    return "/(tabs)/friends" as const;
  }
  if (conversationId) return { pathname: "/chat/[id]" as const, params: { id: conversationId } };
  if (rideId) return { pathname: "/rides/[id]" as const, params: { id: rideId } };
  if (blogPostId) return { pathname: "/blog/[id]" as const, params: { id: blogPostId } };
  return "/notifications" as const;
}
