import { Image } from 'expo-image';
import { useEffect, useRef } from 'react';
import { StyleSheet, useWindowDimensions, View, type FlatList } from 'react-native';
import Animated, {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { Glass } from '@/components/glass';
import { Pressable } from '@/components/pressable';
import { ThemedText } from '@/components/themed-text';
import { PlaceholderBg, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { dayLabel, type DiaryDay } from '@/lib/diary-page';
import { hapticTick } from '@/lib/haptics';
import { imageUrl } from '@/lib/tmdb';

const CELL = 52;
const HEIGHT = 96;
const INSET = 4;
const LENS = { damping: 22, stiffness: 260, mass: 0.9 };

/**
 * The Diary's calendar strip: every day from the newest to the oldest one
 * loaded, today at the right edge, a poster on the days with a watch. A lens
 * marks the day the list is on and slides as the list scrolls; a tap on a day
 * moves the list there.
 *
 * Inverted, so older days loaded later are appended and nothing shifts.
 */
export function DiaryStrip({
  days,
  logged,
  selected,
  onSelect,
}: {
  /** Day keys, newest first, without gaps. */
  days: string[];
  logged: ReadonlyMap<string, DiaryDay>;
  selected: string | null;
  onSelect: (day: string) => void;
}) {
  const c = useTheme();
  const width = useWindowDimensions().width - Spacing.three * 2;
  const list = useRef<FlatList<string>>(null);
  const index = Math.max(0, selected ? days.indexOf(selected) : 0);

  const scrollX = useSharedValue(0);
  const lens = useSharedValue(index);
  useEffect(() => {
    lens.value = withSpring(index, LENS);
    list.current?.scrollToOffset({
      offset: Math.max(0, index * CELL - (width - CELL) / 2),
      animated: true,
    });
  }, [index, lens, width]);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollX.value = e.contentOffset.x;
  });
  const lensStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: width - INSET - CELL * (lens.value + 1) + scrollX.value }],
  }));

  return (
    <Glass style={styles.strip}>
      <View style={styles.clip}>
        <Animated.View
          style={[styles.lens, { backgroundColor: c.lens }, lensStyle]}
        />
        <Animated.FlatList
          ref={list}
          horizontal
          inverted
          data={days}
          keyExtractor={(day) => day}
          extraData={selected}
          getItemLayout={(_, i) => ({ length: CELL, offset: CELL * i, index: i })}
          initialNumToRender={10}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.content}
          onScroll={onScroll}
          scrollEventThrottle={16}
          renderItem={({ item: day }) => {
            const entry = logged.get(day);
            const { weekday, date, short, number } = dayLabel(day);
            const count = entry?.stacks.length ?? 0;
            const on = day === days[index];
            return (
              <Pressable
                disabled={!entry}
                onPress={() => {
                  hapticTick();
                  onSelect(day);
                }}
                style={styles.cell}
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled: !entry }}
                accessibilityLabel={`${weekday}, ${date}, ${
                  count === 0 ? 'nothing logged' : count === 1 ? '1 title' : `${count} titles`
                }`}>
                <ThemedText
                  style={styles.weekday}
                  themeColor={on ? 'text' : 'textSecondary'}>
                  {short}
                </ThemedText>
                <ThemedText
                  type="smallBold"
                  themeColor={entry ? 'text' : 'textSecondary'}>
                  {number}
                </ThemedText>
                {entry ? (
                  <Image
                    style={styles.poster}
                    source={{ uri: imageUrl(entry.stacks[0].posterPath, 'w92') ?? undefined }}
                    contentFit="cover"
                    transition={150}
                  />
                ) : (
                  <View style={styles.noPoster} />
                )}
              </Pressable>
            );
          }}
        />
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  strip: { height: HEIGHT, marginHorizontal: Spacing.three, borderRadius: 24 },
  clip: { flex: 1, borderRadius: 24, overflow: 'hidden' },
  content: { paddingHorizontal: INSET },
  lens: {
    position: 'absolute',
    top: INSET,
    left: 0,
    width: CELL,
    height: HEIGHT - INSET * 2,
    borderRadius: 20,
  },
  cell: { width: CELL, height: HEIGHT, alignItems: 'center', justifyContent: 'center', gap: 2 },
  weekday: { fontSize: 12, lineHeight: 16 },
  poster: { width: 22, height: 33, borderRadius: 4, backgroundColor: PlaceholderBg },
  noPoster: { height: 33 },
});
