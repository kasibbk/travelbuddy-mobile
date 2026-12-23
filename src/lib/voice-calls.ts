import { supabase } from "./supabase";

export type VoiceCallStatus = "ringing" | "active" | "ended" | "declined" | "missed" | "cancelled";
export type VoiceCallParticipantStatus = "ringing" | "invited" | "joined" | "declined" | "left" | "missed";
export type VoiceCallKind = "direct" | "group" | "ride";

export type VoiceCallData = {
  callId: string;
  conversationId: string;
  conversationKind: VoiceCallKind;
  conversationTitle: string;
  status: VoiceCallStatus;
  createdBy: string;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  participantStatus: VoiceCallParticipantStatus;
};

export type VoiceCallParticipantData = {
  userId: string;
  displayName: string;
  avatarPath: string | null;
  status: VoiceCallParticipantStatus;
};

export type VoiceCallDetails = VoiceCallData & {
  participants: VoiceCallParticipantData[];
};

export type VoiceCallInviteCandidate = {
  userId: string;
  displayName: string;
  avatarPath: string | null;
};

export type LiveKitCallCredentials = {
  url: string;
  token: string;
  callId: string;
  conversationId: string;
};

type VoiceCallRow = {
  call_id: string;
  conversation_id: string;
  conversation_kind: VoiceCallKind;
  conversation_title: string;
  call_status: VoiceCallStatus;
  created_by: string;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  participant_status: VoiceCallParticipantStatus;
};

function mapCall(row: VoiceCallRow): VoiceCallData {
  return {
    callId: row.call_id,
    conversationId: row.conversation_id,
    conversationKind: row.conversation_kind,
    conversationTitle: row.conversation_title,
    status: row.call_status,
    createdBy: row.created_by,
    createdAt: row.created_at,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    participantStatus: row.participant_status,
  };
}

export async function loadVoiceCallHistory(): Promise<VoiceCallData[]> {
  const { data, error } = await supabase.rpc("voice_call_history");
  if (error) throw error;
  return ((data ?? []) as VoiceCallRow[]).map(mapCall);
}

export async function loadVoiceCallDetails(callId: string): Promise<VoiceCallDetails> {
  const { data, error } = await supabase.rpc("voice_call_details", { p_call_id: callId });
  if (error) throw error;
  const row = (data ?? [])[0] as (VoiceCallRow & { participants: VoiceCallParticipantData[] }) | undefined;
  if (!row) throw new Error("This call is unavailable.");
  return { ...mapCall(row), participants: row.participants ?? [] };
}

export async function startVoiceCall(conversationId: string): Promise<string> {
  const { data, error } = await supabase.rpc("start_voice_call", { p_conversation_id: conversationId });
  if (error) throw new Error(error.message);
  if (typeof data !== "string") throw new Error("The call could not be started.");
  return data;
}

export async function confirmVoiceCallConnected(callId: string): Promise<void> {
  const { error } = await supabase.rpc("confirm_voice_call_connected", { p_call_id: callId });
  if (error) throw error;
}

function isFunctionErrorResponse(value: unknown): value is Response {
  return typeof value === "object" && value !== null
    && "status" in value && typeof value.status === "number"
    && "clone" in value && typeof value.clone === "function";
}

export async function getLiveKitCallCredentials(callId: string): Promise<LiveKitCallCredentials> {
  const { data, error } = await supabase.functions.invoke("livekit-call-token", {
    body: { callId },
  });
  if (error) {
    const response = error.context;
    if (isFunctionErrorResponse(response)) {
      const responseText = await response.clone().text();
      let responseBody: unknown;
      try {
        responseBody = JSON.parse(responseText);
      } catch {
        throw new Error(`Call token request failed (${response.status}): ${responseText || error.message}`);
      }
      if (typeof responseBody === "object" && responseBody !== null
        && "error" in responseBody && typeof responseBody.error === "string") {
        throw new Error(responseBody.error);
      }
      throw new Error(`Call token request failed (${response.status}): ${error.message}`);
    }
    throw error;
  }
  if (!data || typeof data.url !== "string" || typeof data.token !== "string"
    || typeof data.callId !== "string" || typeof data.conversationId !== "string") {
    throw new Error("The call service returned an invalid response.");
  }
  return data as LiveKitCallCredentials;
}

export async function leaveVoiceCall(callId: string, decline = false): Promise<void> {
  const { error } = await supabase.rpc("leave_voice_call", {
    p_call_id: callId,
    p_decline: decline,
  });
  if (error) throw error;
}

export async function loadVoiceCallInviteCandidates(callId: string, query: string): Promise<VoiceCallInviteCandidate[]> {
  const { data, error } = await supabase.rpc("voice_call_invite_candidates", {
    p_call_id: callId,
    p_query: query,
  });
  if (error) throw new Error(error.message);
  return ((data ?? []) as { user_id: string; display_name: string; avatar_path: string | null }[])
    .map((row) => ({ userId: row.user_id, displayName: row.display_name, avatarPath: row.avatar_path }));
}

export async function inviteVoiceCallParticipants(callId: string, userIds: string[]): Promise<void> {
  const { error } = await supabase.rpc("invite_voice_call_participants", {
    p_call_id: callId,
    p_user_ids: userIds,
  });
  if (error) throw new Error(error.message);
}
