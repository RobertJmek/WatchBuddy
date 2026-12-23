import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';

import { IconSymbol } from '@/components/icon-symbol';
import { PressScale } from '@/components/press-scale';
import { Pressable } from '@/components/pressable';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { PlaceholderBg, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { TitleHold } from '@/components/title-menu';
import { openTitle } from '@/lib/navigation';
import { imageUrl } from '@/lib/tmdb';
import type { DiaryEntry } from '@/lib/diary-page';

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * One watch in a diary list: poster, title, subtitle; opens the title. On its
 * own (a profile's preview, `large`) it is a card and carries its date; inside
 * a Diary day the card and the date belong to the day.
 * `onEdit` adds the calendar button (only your own diary can be re-dated).
 */
export function DiaryRow({
  item,
  onEdit,
  large = false,
  rating,
  stack,
  nested = false,
}: {
  item: DiaryEntry;
  onEdit?: (item: DiaryEntry) => void;
  large?: boolean;
  /** The viewer's own score. */
  rating?: number;
  /** Several entries of one show behind this row: a press opens them in place. */
  stack?: { expanded: boolean; onToggle: () => void };
  /** An entry of an open stack: smaller, and named by what was watched. */
  nested?: boolean;
}) {
  const c = useTheme();
  const router = useRouter();
  const heading = nested && item.subtitle ? item.subtitle : item.titleName;
  const detail = nested ? null : item.subtitle;
  const poster = (
    <Image
      style={[styles.poster, large && styles.posterLarge, nested && styles.posterNested]}
      source={{ uri: imageUrl(item.posterPath, 'w185') ?? undefined }}
      contentFit="cover"
      transition={150}
    />
  );
  return (
    <TitleHold
      title={{
        tmdbId: item.tmdbId,
        mediaType: item.mediaType,
        name: item.titleName,
        posterPath: item.posterPath,
      }}>
      <PressScale
        style={[styles.row, large && { backgroundColor: c.backgroundElement }]}
        onPress={
          stack
            ? stack.onToggle
            : () =>
                openTitle(router, {
                  tmdbId: item.tmdbId,
                  mediaType: item.mediaType,
                  name: item.titleName,
                })
        }
        accessibilityRole="button"
        accessibilityLabel={[
          item.titleName,
          item.subtitle,
          large ? formatDate(item.watched_at) : null,
          rating != null ? `rated ${rating}` : null,
        ]
          .filter(Boolean)
          .join(', ')}
        accessibilityState={stack ? { expanded: stack.expanded } : undefined}
        accessibilityHint={
          stack ? 'Shows each season. Hold for more actions' : 'Hold for more actions'
        }>
        {stack ? <PosterStack open={stack.expanded}>{poster}</PosterStack> : poster}
        <ThemedView style={styles.rowText}>
          <ThemedText type="smallBold" numberOfLines={1}>
            {heading}
          </ThemedText>
          {detail ? (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {detail}
            </ThemedText>
          ) : null}
          {large ? (
            <ThemedText type="small" themeColor="textSecondary">
              {formatDate(item.watched_at)}
            </ThemedText>
          ) : null}
        </ThemedView>
        {rating != null && (
          <ThemedText type="label" themeColor="glow">
            {rating}
          </ThemedText>
        )}
        {stack && <Chevron open={stack.expanded} />}
        {onEdit && (
          <Pressable
            hitSlop={8}
            style={styles.editBtn}
            onPress={() => onEdit(item)}
            accessibilityRole="button"
            accessibilityLabel="Change the date this was watched">
            <IconSymbol name="calendar" size={18} tintColor={c.textSecondary} />
          </Pressable>
        )}
      </PressScale>
    </TitleHold>
  );
}

/** Two more posters peeking out behind the first; they tuck in when it opens. */
function PosterStack({ open, children }: { open: boolean; children: React.ReactNode }) {
  const c = useTheme();
  const back = useAnimatedStyle(() => ({
    transform: [{ translateX: withSpring(open ? 0 : 10, SPRING) }, { scale: 0.86 }],
  }));
  const middle = useAnimatedStyle(() => ({
    transform: [{ translateX: withSpring(open ? 0 : 5, SPRING) }, { scale: 0.93 }],
  }));
  return (
    <View>
      <Animated.View
        style={[styles.poster, styles.behind, { backgroundColor: c.border }, back]}
      />
      <Animated.View
        style={[styles.poster, styles.behind, { backgroundColor: c.textSecondary }, middle]}
      />
      {children}
    </View>
  );
}

function Chevron({ open }: { open: boolean }) {
  const c = useTheme();
  const turn = useAnimatedStyle(() => ({
    transform: [{ rotate: withSpring(open ? '180deg' : '0deg', SPRING) }],
  }));
  return (
    <Animated.View style={[styles.editBtn, turn]}>
      <IconSymbol name="chevron.down" size={18} tintColor={c.textSecondary} />
    </Animated.View>
  );
}

const SPRING = { damping: 20, stiffness: 300 };

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: Spacing.three,
    alignItems: 'center',
    padding: Spacing.two,
    borderRadius: Spacing.three,
  },
  poster: {
    width: 44,
    height: 66,
    borderRadius: Spacing.two,
    backgroundColor: PlaceholderBg,
  },
  posterLarge: { width: 52, height: 78 },
  posterNested: { width: 32, height: 48, borderRadius: 6 },
  behind: { position: 'absolute' },
  rowText: { flex: 1, gap: Spacing.half, backgroundColor: 'transparent' },
  editBtn: { alignSelf: 'center', padding: Spacing.two },
});
