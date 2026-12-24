import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Pressable } from '@/components/pressable';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { hapticTick } from '@/lib/haptics';
import { lensAt } from '@/lib/lens';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const PLOT = 120;

type Column = { label: string; count: number };

/**
 * One series as columns, read one at a time: the lens sits on a column and the
 * line above says its number. It opens on the highest; a tap moves it.
 */
export function ColumnChart({
  columns,
  readout,
  testID,
}: {
  columns: Column[];
  /** The number and the words after it: ["2,512", "watches in Jul"]. */
  readout: (column: Column) => [string, string];
  testID?: string;
}) {
  const c = useTheme();
  const max = Math.max(1, ...columns.map((x) => x.count));
  const [picked, setPicked] = useState<number | null>(null);
  const selected = picked ?? columns.findIndex((x) => x.count === max);
  const index = Math.max(0, selected);

  const position = useSharedValue(index);
  const stop = useSharedValue(0);
  useEffect(() => {
    position.set(withSpring(index, { damping: 24, stiffness: 260 }));
  }, [index, position]);
  const lens = useAnimatedStyle(() => {
    const { left, width } = lensAt(position.value, stop.value);
    return { width, transform: [{ translateX: left }] };
  });

  const [value, words] = readout(columns[index]);
  return (
    <View style={styles.wrap} testID={testID}>
      <ThemedText testID="chart-readout" accessibilityLiveRegion="polite">
        <ThemedText style={styles.value}>{value}</ThemedText>
        <ThemedText themeColor="textSecondary"> {words}</ThemedText>
      </ThemedText>
      <View
        style={styles.row}
        onLayout={(e) => stop.set(e.nativeEvent.layout.width / columns.length)}>
        <Animated.View
          pointerEvents="none"
          style={[styles.lens, { backgroundColor: c.lens }, lens]}
        />
        {columns.map((x, i) => (
          <Pressable
            key={`${x.label}-${i}`}
            style={styles.column}
            onPress={() => {
              if (i === index) return;
              hapticTick();
              setPicked(i);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: i === index }}
            accessibilityLabel={`${x.label}, ${x.count.toLocaleString('en-US')}`}>
            <View style={styles.plot}>
              <Bar
                height={x.count === 0 ? 0 : Math.max(4, (x.count / max) * PLOT)}
                order={i}
              />
            </View>
            <ThemedText
              style={[styles.label, { color: i === index ? c.text : c.textSecondary }]}
              numberOfLines={1}>
              {x.label}
            </ThemedText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Grows from the baseline when it appears; an empty column keeps a hairline there. */
function Bar({ height, order }: { height: number; order: number }) {
  const c = useTheme();
  const grown = useSharedValue(0);
  useEffect(() => {
    grown.set(
      withDelay(order * 25, withTiming(height, { duration: 500, easing: EASE_OUT })),
    );
  }, [height, order, grown]);
  const style = useAnimatedStyle(() => ({ height: Math.max(2, grown.value) }));
  return (
    <Animated.View
      style={[styles.bar, { backgroundColor: height === 0 ? c.border : c.tint }, style]}
    />
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  value: { fontFamily: Type.display, fontSize: 28, lineHeight: 34 },
  row: { flexDirection: 'row' },
  lens: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: 14 },
  column: {
    flex: 1,
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
  },
  plot: { height: PLOT, width: '100%', alignItems: 'center', justifyContent: 'flex-end' },
  bar: { width: '56%', maxWidth: 24, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  label: { fontSize: 11, lineHeight: 14 },
});
