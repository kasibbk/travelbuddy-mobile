import AsyncStorage from "@react-native-async-storage/async-storage";

const activeCallIdKey = "@travelbuddy/active-voice-call";
const callIdListeners = new Set<(callId: string | null) => void>();
let currentCallId: string | null = null;

function publishCallId(callId: string | null) {
  currentCallId = callId;
  for (const listener of callIdListeners) listener(callId);
}

export async function persistCallId(callId: string): Promise<void> {
  await AsyncStorage.setItem(activeCallIdKey, callId);
  publishCallId(callId);
}

export async function clearPersistedCallId(callId?: string): Promise<boolean> {
  const storedCallId = await AsyncStorage.getItem(activeCallIdKey);
  const existingCallId = storedCallId ?? currentCallId;
  if (callId && existingCallId && existingCallId !== callId) return false;

  await AsyncStorage.removeItem(activeCallIdKey);
  publishCallId(null);
  return true;
}

export async function getPersistedCallId(): Promise<string | null> {
  const callId = await AsyncStorage.getItem(activeCallIdKey);
  currentCallId = callId;
  return callId;
}

export function subscribeToPersistedCallId(listener: (callId: string | null) => void): () => void {
  callIdListeners.add(listener);
  return () => callIdListeners.delete(listener);
}
