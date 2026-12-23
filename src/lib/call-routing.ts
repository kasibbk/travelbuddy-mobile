export function voiceCallHref(callId: string, accept = false) {
  return {
    pathname: "/call/[id]" as const,
    params: { id: callId, ...(accept ? { accept: "1" } : {}) },
  };
}
