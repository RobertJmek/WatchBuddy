import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { memo, useCallback } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { PosterScore } from '@/components/grid-poster';
import { IconSymbol } from '@/components/icon-symbol';
import { PressScale } from '@/components/press-scale';
import { Pressable } from '@/components/pressable';
import { ThemedText } from '@/components/themed-text';
import { TitleHold } from '@/components/title-menu';
import { PlaceholderBg, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { imageUrl, titleQueryOptions } from '@/lib/tmdb';

export type PosterItem = {
  key: string;
  tmdb_id: number;
  media_type: 'movie' | 'tv';
  title: string;
  poster_path: string | null;
  /** A person's score for the title, shown in the poster's corner. */
  score?: number;
};

function PosterCard({
  posterPath,
  /** The title's name — the only thing a screen reader can announce for a poster. */
  label,
  score,
  onPress,
  onPressIn,
}: {
  posterPath: string | null;
  label?: string;
  score?: number;
  onPress: () => void;
  onPressIn?: () => void;
}) {
  return (
    <PressScale
      style={styles.card}
      onPress={onPress}
      onPressIn={onPressIn}
      accessibilityHint="Hold for more actions"
      accessibilityRole="button"
      accessibilityLabel={label}>
      <Image
        style={styles.cardPoster}
        source={{ uri: imageUrl(posterPath, 'w342') ?? undefined }}
        contentFit="cover"
        transition={150}
      />
      {score != null ? <PosterScore value={score} /> : null}
    </PressScale>
  );
}

/**
 * A titled horizontal row of poster cards. When `onPressHeader` is provided the
 * header becomes a button (label · count · chevron) that, e.g., expands the
 * section; otherwise it's a plain label.
 *
 * Memoized: a screen holding several shelves re-renders for reasons that have
 * nothing to do with them (Library opening its filter sheet is the case that
 * prompted this), and re-rendering every poster of every shelf was showing up
 * as a stutter. Callers that want the saving must keep `items` and the two
 * handlers referentially stable; the ones that don't simply render as before.
 */
export const PosterShelf = memo(function PosterShelf({
  title,
  items,
  onPressItem,
  onPressHeader,
  showCount = true,
  count,
  side = Spacing.three,
}: {
  title: string;
  items: PosterItem[];
  onPressItem: (item: PosterItem) => void;
  onPressHeader?: () => void;
  /**
   * The count next to the header reads as "how many are behind this". That's
   * true for a Library section, but a trending shelf holds one page of a feed
   * that continues past it — there, showing 20 would understate the screen the
   * header opens, so those shelves turn it off.
   */
  showCount?: boolean;
  /** The header's count when the shelf holds only a preview of a longer list. */
  count?: number;
  /** The page's side padding: the posters scroll through it to the screen's edge. */
  side?: number;
}) {
  const c = useTheme();
  const queryClient = useQueryClient();
  const renderItem = useCallback(
    ({ item }: { item: PosterItem }) => (
      <TitleHold
        title={{
          tmdbId: item.tmdb_id,
          mediaType: item.media_type,
          name: item.title,
          posterPath: item.poster_path,
        }}>
        <PosterCard
          posterPath={item.poster_path}
          label={item.score != null ? `${item.title}, rated ${item.score}` : item.title}
          score={item.score}
          onPress={() => onPressItem(item)}
          // Warm the detail cache while the finger is still down.
          onPressIn={() =>
            queryClient.prefetchQuery(titleQueryOptions(item.tmdb_id, item.media_type))
          }
        />
      </TitleHold>
    ),
    [onPressItem, queryClient],
  );
  if (items.length === 0) return null;

  return (
    <Animated.View entering={FadeIn.duration(250)} style={styles.shelf}>
      {onPressHeader ? (
        <Pressable
          style={({ pressed }) => [styles.headerBtn, pressed && styles.pressed]}
          onPress={onPressHeader}
          accessibilityRole="button"
          accessibilityLabel={`${title}, see all`}>
          <ThemedText type="subtitle">{title}</ThemedText>
          <View style={styles.headerRight}>
            {showCount && (
              <ThemedText type="meta" style={{ color: c.textSecondary }}>
                {count ?? items.length}
              </ThemedText>
            )}
            <IconSymbol name="chevron.right" size={18} tintColor={c.tint} />
          </View>
        </Pressable>
      ) : (
        <ThemedText type="subtitle" style={styles.headerLabel}>
          {title}
        </ThemedText>
      )}
      <FlatList
        data={items}
        horizontal
        keyExtractor={(i) => i.key}
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -side }}
        contentContainerStyle={[styles.row, { paddingHorizontal: side }]}
        renderItem={renderItem}
      />
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  shelf: { gap: Spacing.two },
  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLabel: {},
  pressed: { opacity: 0.6 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  row: { gap: Spacing.two },
  card: { width: 110 },
  cardPoster: {
    width: 110,
    height: 165,
    borderRadius: 14,
    backgroundColor: PlaceholderBg,
    // a thin dark frame reads as a film plate on both themes
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.35)',
  },
});
