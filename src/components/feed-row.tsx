import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Pressable } from '@/components/pressable';
import { ReviewRow } from '@/components/review-row';
import { ThemedText } from '@/components/themed-text';
import { PlaceholderBg, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { FeedActor, FeedItem } from '@/lib/feed';
import { openTitle } from '@/lib/navigation';
import { imageUrl } from '@/lib/tmdb';

function actorName(a: FeedActor) {
  return a.display_name?.trim() || (a.username ? `@${a.username}` : 'Someone');
}

/** Absolute date + time in the device's locale and timezone (timestamptz is UTC). */
export function formatEventTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * A single feed entry. Review events reuse `ReviewRow` (inline like + tap into
 * the thread); every other event is a compact avatar + sentence that taps
 * through to the relevant title, profile, or review thread.
 *
 * Everyone the sentence names is reachable: the avatar and each person's name
 * open that profile, over and above the row press. Without them the actor was
 * unreachable from every row -- most visibly on a follow, where the row press
 * goes to the *target* while the avatar shows the actor.
 */
const DISMISS_ACTIONS = [{ name: 'dismiss', label: 'Dismiss' }];

export const FeedRow = memo(function FeedRow({
  item,
  onDismiss,
}: {
  item: FeedItem;
  /**
   * The swipe-to-dismiss, as an accessibility action on the row's focusable
   * element: a screen reader can't perform the swipe.
   */
  onDismiss?: () => void;
}) {
  const router = useRouter();
  const c = useTheme();

  const openUser = (id: string) =>
    router.push({ pathname: '/user/[id]', params: { id } });
  const openThread = (ratingId: string) =>
    router.push({ pathname: '/review/[ratingId]', params: { ratingId } });

  // Reviews get the full card, with its own like + thread affordances. In the
  // feed we also pass the title (tappable), since there's no title context
  // around the card.
  if (item.type === 'review') {
    return (
      <ReviewRow
        review={item.review}
        titleName={item.title?.name}
        onTitlePress={item.title ? () => openTitle(router, item.title!) : undefined}
        onDismiss={onDismiss}
      />
    );
  }

  let onPress: () => void;
  let body: React.ReactNode;
  // Titles are emphasised but not interactive -- the row press already opens
  // them. People are, so a row can reach everyone it names, not just whoever the
  // row press happens to favour.
  const strong = (t: string) => (
    <ThemedText type="smallBold">{t}</ThemedText>
  );
  const person = (a: FeedActor) => (
    <ThemedText type="smallBold" onPress={() => openUser(a.id)}>
      {actorName(a)}
    </ThemedText>
  );

  switch (item.type) {
    case 'episode_watch':
      onPress = () => openTitle(router, item.title);
      body = (
        <ThemedText type="small">
          {person(item.actor)} watched {item.count}{' '}
          {item.count === 1 ? 'episode' : 'episodes'} of {strong(item.title.name)}
        </ThemedText>
      );
      break;
    case 'movie_watch':
      onPress = () => openTitle(router, item.title);
      body = (
        <ThemedText type="small">
          {person(item.actor)} watched {strong(item.title.name)}
        </ThemedText>
      );
      break;
    case 'rating':
      onPress = () => openTitle(router, item.title);
      body = (
        <ThemedText type="small">
          {person(item.actor)} rated {strong(item.title.name)}{' '}
          {item.value}/10
        </ThemedText>
      );
      break;
    case 'follow':
      onPress = () => openUser(item.target.id);
      body = (
        <ThemedText type="small">
          {person(item.actor)} followed {person(item.target)}
        </ThemedText>
      );
      break;
    case 'like':
      onPress = () => openThread(item.ratingId);
      body = (
        <ThemedText type="small">
          {person(item.actor)} liked a review
          {item.titleName ? <> of {strong(item.titleName)}</> : null}
        </ThemedText>
      );
      break;
    case 'reply':
      onPress = () => openThread(item.ratingId);
      body = (
        <ThemedText type="small">
          {person(item.actor)} replied to a review
          {item.titleName ? <> of {strong(item.titleName)}</> : null}
        </ThemedText>
      );
      break;
  }

  const poster = 'title' in item ? imageUrl(item.title?.posterPath ?? null, 'w185') : null;

  return (
    <Pressable
      style={[styles.row, { backgroundColor: c.backgroundElement }]}
      onPress={onPress}
      accessibilityActions={onDismiss ? DISMISS_ACTIONS : undefined}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === 'dismiss') onDismiss?.();
      }}>
      <Pressable
        hitSlop={6}
        onPress={() => openUser(item.actor.id)}
        accessibilityRole="button"
        accessibilityLabel={`${actorName(item.actor)}, open profile`}>
        <Avatar uri={item.actor.avatar_url} name={actorName(item.actor)} />
      </Pressable>
      <View style={styles.body}>
        {body}
        <ThemedText type="small" style={{ color: c.textSecondary }}>
          {formatEventTime(item.createdAt)}
        </ThemedText>
      </View>
      {poster && (
        <Image
          testID="feed-poster"
          source={{ uri: poster }}
          style={styles.poster}
          contentFit="cover"
          transition={200}
        />
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: 24,
    padding: Spacing.three,
  },
  poster: { width: 48, height: 72, borderRadius: 12, backgroundColor: PlaceholderBg },
  body: { flex: 1, gap: Spacing.half },
});
