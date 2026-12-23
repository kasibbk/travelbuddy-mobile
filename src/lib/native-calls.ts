import { useEffect, useState } from "react";
import { Platform } from "react-native";
import type {
  AudioRouteChangedEvent,
  CallAnsweredEvent,
  CallEndedEvent,
  CallReportedEnded,
  CallSession,
  SetMutedActionEvent,
  VoIPPushToken,
} from "expo-callkit-telecom";
import type { VoiceCallDetails } from "./voice-calls";

type NativeAnswerRequest = { sessionId: string; requestId: string };
type CallKit = typeof import("expo-callkit-telecom");

const serverCallIdsBySession = new Map<string, string>();
const answerRequestsByCall = new Map<string, NativeAnswerRequest>();

function getCallKit(): CallKit {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("expo-callkit-telecom") as CallKit;
}

export function useNativeVoIPPushToken(): VoIPPushToken | null {
  const [token, setToken] = useState<VoIPPushToken | null>(null);

  useEffect(() => {
    if (Platform.OS === "web") return;
    let active = true;
    let subscription: ReturnType<CallKit["addVoIPPushTokenUpdatedListener"]> | null = null;
    try {
      const calls = getCallKit();
      subscription = calls.addVoIPPushTokenUpdatedListener((event) => {
        setToken(event.token ? { token: event.token, type: event.type } : null);
      });
      void Promise.resolve()
        .then(() => {
          if (active) setToken(calls.getVoIPPushToken());
        })
        .catch((error: unknown) => console.warn("[calls] Could not read the native VoIP token", error));
      calls.registerVoIPPush();
      calls.setRTCAudioSessionConfiguration(false);
    } catch (error) {
      console.warn("[calls] Native call integration is unavailable until the app is rebuilt", error);
    }
    return () => {
      active = false;
      subscription?.remove();
    };
  }, []);

  return token;
}

export function addNativeCallAnsweredListener(listener: (event: CallAnsweredEvent) => void) {
  return getCallKit().addCallAnsweredListener(listener);
}

export function addNativeCallEndedListener(listener: (event: CallEndedEvent) => void) {
  return getCallKit().addCallEndedListener(listener);
}

export function addNativeCallReportedEndedListener(listener: (event: CallReportedEnded) => void) {
  return getCallKit().addReportedCallEndedListener(listener);
}

export function addNativeMuteActionListener(listener: (event: SetMutedActionEvent) => void) {
  return getCallKit().addSetMutedActionListener(listener);
}

export function addNativeAudioRouteChangedListener(listener: (event: AudioRouteChangedEvent) => void) {
  return getCallKit().addAudioRouteChangedListener(listener);
}

export async function getActiveNativeCallSession(): Promise<CallSession | null> {
  return getCallKit().getActiveCallSession();
}

export function serverCallIdForSession(session: CallSession): string | null {
  const incomingCallId = session.incomingCallEvent?.serverCallId;
  if (incomingCallId) return incomingCallId;
  return serverCallIdsBySession.get(session.id)
    ?? session.remoteParticipants.find((participant) => participant.id)?.id
    ?? null;
}

export async function findNativeCallSession(callId: string): Promise<CallSession | null> {
  const session = await getCallKit().getActiveCallSession();
  if (!session || serverCallIdForSession(session) !== callId) return null;
  serverCallIdsBySession.set(session.id, callId);
  return session;
}

export async function ensureIncomingNativeCall(call: VoiceCallDetails): Promise<CallSession> {
  const existing = await findNativeCallSession(call.callId);
  if (existing) return existing;

  const caller = call.participants.find((participant) => participant.userId === call.createdBy);
  await getCallKit().reportIncomingCall({
    eventId: call.callId,
    serverCallId: call.callId,
    hasVideo: false,
    startedAt: call.createdAt,
    caller: {
      id: call.createdBy,
      displayName: caller?.displayName ?? "A rider",
    },
    metadata: { conversationId: call.conversationId },
  });

  const session = await findNativeCallSession(call.callId);
  if (!session) throw new Error("The system could not prepare this incoming call.");
  return session;
}

export async function answerNativeCall(call: VoiceCallDetails): Promise<string> {
  const session = await ensureIncomingNativeCall(call);
  await getCallKit().answerCall(session.id);
  return session.id;
}

export async function startNativeOutgoingCall(call: VoiceCallDetails): Promise<string> {
  const existing = await findNativeCallSession(call.callId);
  if (existing) return existing.id;

  const sessionId = await getCallKit().startOutgoingCall({
    id: call.callId,
    displayName: call.conversationTitle,
  }, { hasVideo: false });
  serverCallIdsBySession.set(sessionId, call.callId);
  return sessionId;
}

export function rememberNativeAnswer(callId: string, sessionId: string, requestId: string): void {
  serverCallIdsBySession.set(sessionId, callId);
  answerRequestsByCall.set(callId, { sessionId, requestId });
}

export async function fulfillNativeIncomingCall(callId: string): Promise<void> {
  const request = answerRequestsByCall.get(callId);
  if (!request) return;
  await getCallKit().fulfillIncomingCallConnected(request.requestId);
}

export async function failNativeIncomingCall(callId: string): Promise<void> {
  const request = answerRequestsByCall.get(callId);
  if (!request) return;
  await getCallKit().failIncomingCallConnected(request.sessionId, request.requestId);
}

export async function endNativeCall(callId: string): Promise<void> {
  const session = await findNativeCallSession(callId);
  if (session) await getCallKit().endCall(session.id);
}

export async function setNativeCallMuted(callId: string, muted: boolean): Promise<void> {
  const session = await findNativeCallSession(callId);
  if (session) await getCallKit().setMuted(session.id, muted);
}

export async function setNativeCallSpeaker(callId: string, enabled: boolean): Promise<void> {
  const session = await findNativeCallSession(callId);
  if (session) getCallKit().setAudioSessionPortOverride(enabled);
}

export async function reportNativeOutgoingCallConnected(callId: string): Promise<void> {
  const session = await findNativeCallSession(callId);
  if (session?.origin === "outgoingApp") {
    await getCallKit().reportOutgoingCallConnected(session.id);
  }
}

export async function reportNativeCallEnded(
  callId: string,
  reason: "remoteEnded" | "answeredElsewhere" | "declinedElsewhere" | "unanswered" | "failed" | "unknown",
): Promise<void> {
  const session = await findNativeCallSession(callId);
  if (session) await getCallKit().reportCallEnded(session.id, reason);
}

export function clearNativeCallState(callId: string): void {
  answerRequestsByCall.delete(callId);
  for (const [sessionId, serverCallId] of serverCallIdsBySession) {
    if (serverCallId === callId) serverCallIdsBySession.delete(sessionId);
  }
}
