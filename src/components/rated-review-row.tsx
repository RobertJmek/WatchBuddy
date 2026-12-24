import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { PressScale } from '@/components/press-scale';
import { useReviewMenu } from '@/components/review-menu';
import { Score } from '@/components/score';
import { ThemedText } from '@/components/themed-text';
import { a11yActions, CardHold } from '@/components/title-menu';
import { PlaceholderBg, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth-context';
import { keys } from '@/lib/keys';
import { getProfileById } from '@/lib/profile';
import type { UserRating } from '@/lib/ratings';
import { imageUrl } from '@/lib/tmdb';

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * One of a person's written reviews on their profile: poster, title, score,
 * the first lines of the text. The author is the profile, so unlike
 * `ReviewRow` it names the title instead; it opens the thread, where the likes
 * and replies are.
 */
export const RatedReviewRow = memo(function RatedReviewRow({
  item,
  userId,
}: {
  item: UserRating;
  userId: string;
}) {
  const c = useTheme();
  const router = useRouter();
  const { session } = useAuth();
  // The profile these rows sit under has loaded it already.
  const { data: author } = useQuery({
    queryKey: keys.profile(userId),
    queryFn: () => getProfileById(userId),
  });
  const { actions, menu } = useReviewMenu({
    ratingId: item.ratingId,
    review: item.review,
    isMine: session?.user.id === userId,
    author: {
      id: userId,
      username: author?.username ?? null,
      name: author?.display_name?.trim() || 'this account',
    },
  });
  return (
    <>
      <CardHold actions={actions}>
        <PressScale
          style={[styles.row, { backgroundColor: c.backgroundElement }]}
          onPress={() =>
            router.push({
              pathname: '/review/[ratingId]',
              params: { ratingId: item.ratingId },
            })
          }
          accessibilityRole="button"
          // The start of the text, like the three lines on screen — not all 2,000 characters.
          accessibilityLabel={`Review of ${item.title.title}, rated ${item.value}. ${(item.review ?? '').slice(0, 160)}`}
          accessibilityHint="Opens the review thread"
          {...a11yActions(actions)}>
          <Image
            style={styles.poster}
            source={{ uri: imageUrl(item.title.poster_path, 'w185') ?? undefined }}
            contentFit="cover"
            transition={150}
          />
          <View style={styles.body}>
            <View style={styles.head}>
              <ThemedText type="label" numberOfLines={1} style={styles.title}>
                {item.title.title}
              </ThemedText>
              <Score value={item.value} />
            </View>
            <ThemedText type="small" numberOfLines={3}>
              {item.review}
            </ThemedText>
            <ThemedText type="small" style={{ color: c.textSecondary }}>
              {formatDate(item.updatedAt)}
            </ThemedText>
          </View>
        </PressScale>
      </CardHold>
      {menu}
    </>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: Spacing.three,
    padding: 12,
    borderRadius: 24,
  },
  poster: {
    width: 64,
    height: 96,
    borderRadius: 14,
    backgroundColor: PlaceholderBg,
  },
  body: { flex: 1, gap: Spacing.half },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  title: { flex: 1 },
});
