import { useSafeAreaInsets } from "react-native-safe-area-context";

// Shared measurements so the floating tab bar, the + button and page padding stay aligned.
export const TAB_BAR_HEIGHT = 64;
export const FAB_SIZE = 58;
export const SIDE_GAP = 16;

export function useTabBarMetrics() {
  const insets = useSafeAreaInsets();
  // Sit just above the home indicator on iPhones, a little off the edge on phones without one.
  const bottom = insets.bottom > 0 ? Math.max(10, insets.bottom - 8) : 12;
  return {
    bottom,
    // The tab bar runs full width; the + button floats just above its right end.
    barRight: SIDE_GAP,
    fabBottom: bottom + TAB_BAR_HEIGHT + 12,
    // Space a scrolling page needs at the end so the last item isn't hidden behind the bar and the + button.
    contentPadding: bottom + TAB_BAR_HEIGHT + 12 + FAB_SIZE + 20,
  };
}
