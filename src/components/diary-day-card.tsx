import { memo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';

import { DiaryRow } from '@/components/diary-row';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { dayLabel, type DiaryDay, type DiaryEntry } from '@/lib/diary-page';
import { hapticTick } from '@/lib/haptics';

const LAYOUT = LinearTransition.springify().damping(24).stiffness(260);

/**
 * One day of the Diary: its name, its date and how much was watched, then one
 * card holding that day's rows. The gap between cards is what separates days.
 * A show whose seasons were logged together is a stack that opens in place.
 */
export const DiaryDayCard = memo(function DiaryDayCard({
  day,
  ratings,
  onEdit,
}: {
  day: DiaryDay;
  /** The viewer's own scores, by `titleKey`. */
  ratings: ReadonlyMap<string, number>;
  onEdit: (entry: DiaryEntry) => void;
}) {
  const c = useTheme();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const { name, date } = dayLabel(day.key);
  const count = day.stacks.length;

  const toggle = (id: string) => {
    hapticTick();
    setOpen((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  return (
    <Animated.View layout={LAYOUT} testID={`diary-day-${day.key}`}>
      <View style={styles.heading} accessible accessibilityRole="header">
        <ThemedText style={styles.name}>{name}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={styles.date}>
          {date}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {count === 1 ? '1 title' : `${count} titles`}
        </ThemedText>
      </View>
      <Animated.View
        layout={LAYOUT}
        style={[styles.card, { backgroundColor: c.backgroundElement }]}>
        {day.stacks.map((stack, i) => {
          const stacked = stack.entries.length > 1;
          const expanded = stacked && open.has(stack.id);
          return (
            <Animated.View key={stack.id} layout={LAYOUT}>
              {i > 0 && <View style={[styles.line, { backgroundColor: c.border }]} />}
              <DiaryRow
                item={{ ...stack.entries[0], subtitle: stack.subtitle }}
                rating={ratings.get(titleKey(stack))}
                onEdit={stacked ? undefined : onEdit}
                stack={stacked ? { expanded, onToggle: () => toggle(stack.id) } : undefined}
              />
              {expanded &&
                stack.entries.map((entry, n) => (
                  <Animated.View
                    key={entry.id}
                    entering={FadeInDown.delay(n * 40).duration(220)}
                    style={styles.nested}>
                    <DiaryRow item={entry} onEdit={onEdit} nested />
                  </Animated.View>
                ))}
            </Animated.View>
          );
        })}
      </Animated.View>
    </Animated.View>
  );
});

export const titleKey = (t: { tmdbId: number; mediaType: string }) =>
  `${t.mediaType}_${t.tmdbId}`;

const styles = StyleSheet.create({
  heading: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.two,
    paddingHorizontal: Spacing.one,
    paddingBottom: Spacing.two,
  },
  name: { fontFamily: Type.bold, fontSize: 20, lineHeight: 26, letterSpacing: -0.3 },
  date: { flex: 1 },
  card: { borderRadius: 24, overflow: 'hidden', paddingVertical: Spacing.one },
  // Lined up with the text, past the poster.
  line: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 12 + 52 + Spacing.three,
    marginRight: Spacing.three,
  },
  nested: { paddingLeft: Spacing.four },
});
