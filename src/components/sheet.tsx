import type { ReactNode } from 'react';
import { Modal, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, FadeInDown } from 'react-native-reanimated';

import { Pressable } from '@/components/pressable';
import { Spacing } from '@/constants/theme';
import { useBottomGap } from '@/hooks/use-bottom-gap';
import { useTheme } from '@/hooks/use-theme';

const MARGIN = Spacing.two;

/**
 * A card that comes up over the page from the bottom. A tap outside, or
 * Android's back, closes it. The dimmed area is the card's sibling, not its
 * parent: a labelled Pressable around the card would hide everything in it
 * from a screen reader.
 */
export function Sheet({
  visible,
  onClose,
  closeLabel,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  closeLabel: string;
  children: ReactNode;
}) {
  const c = useTheme();
  // Read out here: a Modal is its own window, with no insets of the app's.
  const bottomGap = useBottomGap();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* Its own root, or no gesture inside fires on Android. */}
      <GestureHandlerRootView style={styles.root}>
        <Pressable
          dim={false}
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
        />
        <Animated.View
          entering={FadeInDown.duration(320).easing(Easing.bezier(0.23, 1, 0.32, 1))}
          style={[
            styles.sheet,
            { backgroundColor: c.backgroundElement, paddingBottom: bottomGap - MARGIN },
          ]}>
          {children}
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    margin: MARGIN,
    maxHeight: '85%',
    borderRadius: 36,
    paddingTop: Spacing.four,
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
  },
});
