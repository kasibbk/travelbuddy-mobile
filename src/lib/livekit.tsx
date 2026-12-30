import { useEffect, useRef, type ReactNode } from "react";
import type { Room } from "livekit-client";

export type LiveKitRoomProps = {
  serverUrl: string | undefined;
  token: string | undefined;
  connect?: boolean;
  audio?: boolean;
  video?: boolean;
  onConnected?: () => void;
  onDisconnected?: () => void;
  onError?: (error: Error) => void;
  options?: unknown;
  connectOptions?: unknown;
  children?: ReactNode;
};

export function registerLiveKitGlobals(): void {}

export function LiveKitRoom({ onError, children }: LiveKitRoomProps) {
  const notified = useRef(false);
  useEffect(() => {
    if (notified.current) return;
    notified.current = true;
    onError?.(new Error("Voice calls are available in the TravelBuddy mobile app."));
  }, [onError]);
  return <>{children}</>;
}

export function useParticipants(): { identity: string }[] {
  return [];
}

export function useRoomContext(): Room {
  return {
    localParticipant: {
      setMicrophoneEnabled: async () => {
        throw new Error("Voice calls are available in the TravelBuddy mobile app.");
      },
    },
  } as unknown as Room;
}
