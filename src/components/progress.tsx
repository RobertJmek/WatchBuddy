import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/hooks/use-theme';

/**
 * A thin bar filled to `share` (0–1), gliding there when it changes. It says
 * nothing to a screen reader: the number beside it does.
 */
export function Progress({ share, delay = 0 }: { share: number; delay?: number }) {
  const c = useTheme();
  const filled = useSharedValue(0);
  useEffect(() => {
    filled.set(
      withDelay(
        delay,
        withTiming(share, { duration: 500, easing: Easing.bezier(0.23, 1, 0.32, 1) }),
      ),
    );
  }, [share, delay, filled]);
  // Any progress at all shows at least a dot of it.
  const style = useAnimatedStyle(() => ({
    width: `${share === 0 ? 0 : Math.max(2, Math.min(1, filled.value) * 100)}%`,
  }));
  return (
    <View style={[styles.track, { backgroundColor: c.backgroundSelected }]}>
      <Animated.View style={[styles.fill, { backgroundColor: c.tint }, style]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
});
