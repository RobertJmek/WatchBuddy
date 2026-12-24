import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { memo, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { IconSymbol } from '@/components/icon-symbol';
import { handleOf, useModerationMenu } from '@/components/moderation-menu';
import { Pressable } from '@/components/pressable';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { hapticFailure, hapticToggle } from '@/lib/haptics';
import { keys } from '@/lib/keys';
import { likeReview, unlikeReview, type ReviewItem } from '@/lib/ratings';

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * A single community review: author, score, text — taps through to the
 * profile. `showThreadAction` adds the 💬 reply-count button (off on the
 * thread screen itself, where the row is the header).
 */
export const ReviewRow = memo(function ReviewRow({
  review,
  showThreadAction = true,
  titleName,
  onTitlePress,
  onDismiss,
}: {
  review: ReviewItem;
  showThreadAction?: boolean;
  /** Shown next to the author in feed context, where the card has no title. */
  titleName?: string;
  /** Makes the title tappable (navigates to the title) in feed context. */
  onTitlePress?: () => void;
  /** Feed context: the swipe-to-dismiss, as an accessibility action. */
  onDismiss?: () => void;
}) {
  const router = useRouter();
  const c = useTheme();
  const queryClient = useQueryClient();

  // Optimistic like state, re-seeded from the server truth whenever a refetch
  // changes it. Rows are keyed by author, so the component outlives a refetch:
  // without the re-seed a like made in the thread never showed here, and the
  // next tap counted it twice.
  const [liked, setLiked] = useState(review.likedByMe);
  const [likes, setLikes] = useState(review.likeCount);
  useEffect(() => {
    setLiked(review.likedByMe);
    setLikes(review.likeCount);
  }, [review.ratingId, review.likedByMe, review.likeCount]);

  // Long-press on the heart shows who liked (only when there's someone).
  function openLikers() {
    if (likes === 0) return;
    router.push({
      pathname: '/review/[ratingId]/likes',
      params: { ratingId: review.ratingId },
    });
  }

  async function toggleLike() {
    const next = !liked;
    setLiked(next);
    setLikes((n) => n + (next ? 1 : -1));
    hapticToggle(next);
    try {
      if (next) await likeReview(review.ratingId);
      else await unlikeReview(review.ratingId);
      queryClient.invalidateQueries({ queryKey: keys.titleRatings() });
      // Keep the feed's copy of this review's heart in sync (no-op off-feed).
      queryClient.invalidateQueries({ queryKey: keys.feed() });
    } catch {
      setLiked(!next);
      setLikes((n) => n + (next ? -1 : 1));
      hapticFailure();
    }
  }
  const name =
    review.display_name?.trim() ||
    (review.username ? `@${review.username}` : 'User');

  // Report / Block on someone else's review (ADR 0025). Both hide it from you
  // straight away: the lists that show it refetch.
  const { menu, openMenu, report, block } = useModerationMenu();
  const author = { id: review.userId, username: review.username, name };
  const openOptions = () =>
    openMenu([
      { label: 'Report', run: () => report('review', review.ratingId) },
      {
        label: `Block ${handleOf(author)}`,
        destructive: true,
        run: () => block(author),
      },
    ]);
  // The same two as accessibility actions, on the row's own focusable Pressable
  // (ADR 0018): the ⋯ below is a separate control a screen reader also reaches,
  // but a custom action is the path that does not need a precise swipe to it.
  const moderationActions = [
    ...(review.isMine
      ? []
      : [
          { name: 'report', label: 'Report review' },
          { name: 'block', label: `Block ${handleOf(author)}` },
        ]),
    ...(onDismiss ? [{ name: 'dismiss', label: 'Dismiss' }] : []),
  ];

  return (
    <>
    <Pressable
      style={[styles.card, { backgroundColor: c.backgroundElement }]}
      onPress={() =>
        router.push({ pathname: '/user/[id]', params: { id: review.userId } })
      }
      accessibilityActions={moderationActions.length ? moderationActions : undefined}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'report') report('review', review.ratingId);
        else if (e.nativeEvent.actionName === 'block') block(author);
        else if (e.nativeEvent.actionName === 'dismiss') onDismiss?.();
      }}>
      <View style={styles.top}>
        <Avatar uri={review.avatar_url} name={name} />
        <View style={styles.who}>
          <ThemedText type="label" numberOfLines={1}>
            {name}
          </ThemedText>
          {titleName ? (
            <Pressable onPress={onTitlePress} hitSlop={6} disabled={!onTitlePress}>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                on <ThemedText type="smallBold">{titleName}</ThemedText>
              </ThemedText>
            </Pressable>
          ) : null}
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {[review.isMine ? 'You' : review.is_following ? 'Following' : null, formatDate(review.updated_at)]
              .filter(Boolean)
              .join(' · ')}
          </ThemedText>
        </View>
        <View
          style={styles.score}
          accessible
          accessibilityLabel={`Rated ${review.value} out of 10`}>
          <ThemedText themeColor="glow" style={styles.scoreValue}>
            {review.value}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            /10
          </ThemedText>
        </View>
      </View>

      <ThemedText>{review.review}</ThemedText>
      <View style={styles.footer}>
        {showThreadAction && (
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/review/[ratingId]',
                params: { ratingId: review.ratingId },
              })
            }
            hitSlop={10}
            style={[styles.action, { backgroundColor: c.backgroundSelected }]}
            accessibilityRole="button"
            accessibilityLabel={
              review.replyCount > 0
                ? `Open thread, ${review.replyCount} replies`
                : 'Open thread'
            }>
            <IconSymbol name="bubble" size={16} tintColor={c.textSecondary} />
            {review.replyCount > 0 && (
              <ThemedText type="small" style={{ color: c.textSecondary }}>
                {review.replyCount}
              </ThemedText>
            )}
          </Pressable>
        )}
        {review.isMine ? (
          // Own review: display-only counter (no self-likes); long-press
          // opens the Liked-by list.
          likes > 0 && (
            <Pressable
              onLongPress={openLikers}
              hitSlop={10}
              style={[styles.action, { backgroundColor: c.backgroundSelected }]}
              accessibilityRole="button"
              accessibilityLabel={`${likes} likes`}
              accessibilityHint="Opens the list of people who liked this">
              <IconSymbol name="heart" size={16} tintColor={c.textSecondary} />
              <ThemedText type="small" style={{ color: c.textSecondary }}>
                {likes}
              </ThemedText>
            </Pressable>
          )
        ) : (
          <Pressable
            onPress={toggleLike}
            onLongPress={openLikers}
            hitSlop={10}
            style={[styles.action, { backgroundColor: c.backgroundSelected }]}
            accessibilityRole="button"
            accessibilityLabel={liked ? 'Unlike review' : 'Like review'}
            accessibilityState={{ selected: liked }}
            accessibilityHint={
              likes > 0 ? `${likes} likes. Long press to see who` : undefined
            }>
            <IconSymbol
              name="heart"
              size={16}
              tintColor={liked ? c.tint : c.textSecondary}
            />
            {likes > 0 && (
              <ThemedText
                type="small"
                style={{ color: liked ? c.tint : c.textSecondary }}>
                {likes}
              </ThemedText>
            )}
          </Pressable>
        )}
        {!review.isMine && (
          <Pressable
            onPress={openOptions}
            hitSlop={10}
            style={styles.options}
            accessibilityRole="button"
            accessibilityLabel="Review options">
            <IconSymbol name="ellipsis" size={16} tintColor={c.textSecondary} />
          </Pressable>
        )}
      </View>
    </Pressable>
    {/* Outside the card: a Modal's React children would otherwise bubble
        touches to the card's own onPress. */}
    {menu}
    </>
  );
});

const styles = StyleSheet.create({
  card: { borderRadius: 24, padding: Spacing.three, gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  who: { flex: 1 },
  score: { flexDirection: 'row', alignItems: 'baseline' },
  scoreValue: { fontFamily: Type.display, fontSize: 30, lineHeight: 36, letterSpacing: -0.6 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  // The heart and the replies are buttons, so they look like ones.
  action: {
    minWidth: 48,
    height: 36,
    borderRadius: 18,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  options: { marginLeft: 'auto', width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
});
