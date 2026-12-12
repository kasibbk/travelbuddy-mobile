import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

// One place for vibration feedback, following Apple's guidance:
// selection  - moving between tabs, segments, options
// light      - pressing an ordinary button
// medium     - opening a menu or sheet
// success    - a ride created, a request sent
// warning    - before a destructive action (delete, leave, block)
// error      - something failed
// Android devices vary a lot, so failures are ignored silently.
const enabled = Platform.OS === "ios" || Platform.OS === "android";
function run(fn: () => Promise<void>) { if (enabled) fn().catch(() => undefined); }

export const haptic = {
  selection: () => run(() => Haptics.selectionAsync()),
  light: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  medium: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  error: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
