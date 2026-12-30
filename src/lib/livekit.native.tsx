import { registerGlobals } from "@livekit/react-native";

export { LiveKitRoom, useParticipants, useRoomContext } from "@livekit/react-native";

export function registerLiveKitGlobals(): void {
  registerGlobals({ autoConfigureAudioSession: false });
}
