import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';

/** The floating tab bar's height (`app-tabs.tsx`). */
export const TAB_BAR_HEIGHT = 64;

/** How far the bar floats above the screen's bottom edge. */
export function useTabBarBottom() {
  // Overlaps the home indicator's inset a little, as iOS 26's own bar does.
  return Math.max(useSafeAreaInsets().bottom - 10, 12);
}

/**
 * Bottom padding for anything that scrolls inside a tab: the bar floats over
 * the page, so the last row has to be able to scroll clear of it.
 */
export function useTabBarSpace() {
  return useTabBarBottom() + TAB_BAR_HEIGHT + Spacing.three;
}
