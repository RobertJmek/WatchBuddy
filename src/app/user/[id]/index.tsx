import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Platform,
  RefreshControl,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';

import { Avatar } from '@/components/avatar';
import { Button } from '@/components/button';
import { EmptyState } from '@/components/empty-state';
import { FollowButton } from '@/components/follow-button';
import { IconSymbol } from '@/components/icon-symbol';
import { handleOf, useModerationMenu } from '@/components/moderation-menu';
import { coverPosters, PROFILE_HERO, ProfileHero } from '@/components/profile-hero';
import { HeroButton, HeroStatusBar, useHeroHeader } from '@/components/title-hero';
import { PosterShelf, type PosterItem } from '@/components/poster-shelf';
import { Pressable } from '@/components/pressable';
import { RowSkeletonList, Skeleton } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { DiaryRow } from '@/components/diary-row';
import { RatedReviewRow } from '@/components/rated-review-row';
import { FollowCounts, Totals } from '@/components/totals';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { plural, watchTime } from '@/lib/format';
import { keys } from '@/lib/keys';
import { useAuth } from '@/lib/auth-context';
import { openTitle } from '@/lib/navigation';
import { getLibraryFor, type LibraryEntry } from '@/lib/library';
import { getBlockStatus } from '@/lib/moderation';
import { usePullToDismiss } from '@/lib/pull-to-dismiss';
import { getProfileById } from '@/lib/profile';
import { getUserRatings } from '@/lib/ratings';
import { getFollowCounts, getFollowState } from '@/lib/social';
import { getStats } from '@/lib/stats';
import { getDiary } from '@/lib/watches';
import { useBottomGap } from '@/hooks/use-bottom-gap';

// The landing page in docs/u/ (ADR 0038). Its shape is frozen: every link
// anyone has shared points at it.
const PROFILE_LINK = 'https://robertjmek.github.io/WatchBuddy/u/?id=';

export default function UserProfileScreen() {
  const bottomGap = useBottomGap();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const c = useTheme();
  const { session } = useAuth();
  const isMe = session?.user.id === id;

  const profileQ = useQuery({
    queryKey: keys.profile(id),
    queryFn: () => getProfileById(id),
  });
  const countsQ = useQuery({
    queryKey: keys.followCounts(id),
    queryFn: () => getFollowCounts(id),
  });
  const followQ = useQuery({
    queryKey: keys.follow(id),
    queryFn: () => getFollowState(id),
    enabled: !isMe,
  });
  const statsQ = useQuery({
    queryKey: keys.stats(id),
    queryFn: () => getStats(id),
  });
  const diaryQ = useQuery({
    queryKey: keys.diary(id),
    queryFn: () => getDiary({ userId: id, limit: 12 }),
  });
  const libraryQ = useQuery({
    queryKey: keys.library(id),
    queryFn: () => getLibraryFor(id),
  });
  // Previews of the two "See all" lists (ADR 0026), newest first.
  const ratingsQ = useQuery({
    queryKey: keys.ratingsBy(id, 'ratings', 'recent', 10),
    queryFn: () => getUserRatings(id, { limit: 10 }),
  });
  const reviewsQ = useQuery({
    queryKey: keys.ratingsBy(id, 'reviews', 'recent', 3),
    queryFn: () => getUserRatings(id, { reviewsOnly: true, limit: 3 }),
  });
  // Blocked by you / hidden from you / neither (ADR 0025). Always refetched on
  // open: a cached 'none' from before they blocked you would show a profile
  // whose data the server has already stopped sending.
  const statusQ = useQuery({
    queryKey: keys.blockStatus(id),
    queryFn: () => getBlockStatus(id),
    enabled: !isMe,
    staleTime: 0,
  });
  const { menu, openMenu, report, block, unblock } = useModerationMenu();

  // Optimistic follower count: shift by the difference between the button's
  // current state and the state we originally loaded.
  const initiallyFollowing = followQ.data ?? false;
  const [followingNow, setFollowingNow] = useState<boolean | undefined>(undefined);
  /* eslint-disable react-hooks/set-state-in-effect -- the count is shifted
     optimistically against the state we first loaded, so the button's current
     state has to be held locally rather than derived from the query. */
  useEffect(() => {
    if (followQ.data !== undefined) setFollowingNow(followQ.data);
  }, [followQ.data]);
  /* eslint-enable react-hooks/set-state-in-effect */
  const followers =
    (countsQ.data?.followers ?? 0) +
    ((followingNow ? 1 : 0) - (initiallyFollowing ? 1 : 0));
  const following = countsQ.data?.following ?? 0;

  // Library-derived shelves (entries arrive newest-updated first).
  const toShelfItem = (e: LibraryEntry): PosterItem | null =>
    e.title
      ? {
          key: e.id,
          tmdb_id: e.title.tmdb_id,
          media_type: e.title.media_type,
          title: e.title.title,
          poster_path: e.title.poster_path,
        }
      : null;
  const shelfOf = (pred: (e: LibraryEntry) => boolean): PosterItem[] =>
    (libraryQ.data ?? [])
      .filter(pred)
      .slice(0, 10)
      .map(toShelfItem)
      .filter((i): i is PosterItem => i !== null);
  const watchingShelf = shelfOf((e) => e.status === 'watching');
  const favoritesShelf = shelfOf((e) => e.is_favorite);
  const completedShelf = shelfOf((e) => e.status === 'completed');
  const ratingsShelf: PosterItem[] = (ratingsQ.data?.items ?? []).map((r) => ({
    key: r.ratingId,
    ...r.title,
    score: r.value,
  }));
  const openList = (kind: 'ratings' | 'reviews') =>
    router.push({ pathname: '/user/[id]/ratings', params: { id, kind } });
  const reviewTotal = reviewsQ.data?.total ?? 0;

  const { scrollHandler, over } = usePullToDismiss(null, PROFILE_HERO - 60);

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([
      profileQ.refetch(),
      countsQ.refetch(),
      statsQ.refetch(),
      diaryQ.refetch(),
      libraryQ.refetch(),
      ratingsQ.refetch(),
      reviewsQ.refetch(),
    ]);
    setRefreshing(false);
  };

  function openPoster(item: PosterItem) {
    openTitle(router, {
      tmdbId: item.tmdb_id,
      mediaType: item.media_type,
      name: item.title,
    });
  }

  const profile = profileQ.data;
  const name =
    profile?.display_name?.trim() ||
    (profile?.username ? `@${profile.username}` : 'User');
  const stats = statsQ.data;

  // Someone who blocked you is `unavailable`; someone you blocked is `blocked`.
  // A failed status lookup (say, a backend without blocks yet) reads as `none` —
  // the server hides the data either way.
  const status = isMe ? 'none' : (statusQ.data ?? 'none');
  // Wait for this mount's own answer: a persisted 'none' is not one, and
  // `isLoading` is false while it sits in the cache.
  const statusLoading = !isMe && !statusQ.isFetchedAfterMount;
  // No cover to sit on: a plain header.
  const hidden = profileQ.isLoading || statusLoading || status !== 'none';
  const header = useHeroHeader(over && !hidden, () => router.back());
  const subject = { id, username: profile?.username ?? null, name };
  // Someone who blocked you can still be reported — otherwise blocking you right
  // after harassing you would leave nothing reportable. Blocking them back keeps
  // the pair apart if they later unblock. Neither names them: this state shows
  // no name, so the confirmation must not either.
  const anonymous = { id, username: null, name: 'this account' };
  // Only a profile that renders normally: never one that is hidden from you.
  const shareable = !!profile && !statusLoading && status === 'none';
  // The link inside the message: Android's chooser ignores a separate `url`.
  const shareProfile = () => {
    const line = isMe
      ? "Follow me on WatchBuddy to see what I'm watching."
      : `Follow ${name} on WatchBuddy to see what they're watching.`;
    Share.share({ message: `${line}\n${PROFILE_LINK}${id}` }).catch(() => {});
  };
  const openOptions = () =>
    openMenu(
      status === 'blocked'
        ? [{ label: `Unblock ${handleOf(subject)}`, run: () => void unblock(subject) }]
        : status === 'unavailable'
          ? [
              { label: 'Report profile', run: () => report('user', id) },
              {
                label: 'Block this account',
                destructive: true,
                run: () => block(anonymous),
              },
            ]
          : [
              { label: 'Report profile', run: () => report('user', id) },
              {
                label: `Block ${handleOf(subject)}`,
                destructive: true,
                run: () => block(subject),
              },
            ],
    );

  const top = (
    <View style={styles.header}>
      <View style={styles.cover}>
        <ProfileHero
          posters={coverPosters(libraryQ.data)}
          avatarUri={profile?.avatar_url}
          name={name}
          username={profile?.display_name?.trim() ? profile.username : null}>
          <FollowCounts userId={id} followers={followers} following={following} />
        </ProfileHero>
      </View>
      {profile?.bio ? <ThemedText>{profile.bio}</ThemedText> : null}

      {!isMe && followingNow !== undefined ? (
        <FollowButton
          userId={id}
          initialFollowing={initiallyFollowing}
          onChange={setFollowingNow}
        />
      ) : null}

      {/* First load has no cached stats yet — show placeholders instead of a
          row of zeros (misreads as "this person watched nothing"). */}
      {statsQ.isLoading ? (
        <Skeleton style={styles.stats} />
      ) : (
        <View
          style={[styles.stats, styles.statsCard, { backgroundColor: c.backgroundElement }]}>
          <Totals
            items={[
              `${watchTime(stats?.totalMinutes ?? 0)} watched`,
              plural(stats?.totalMovieWatches ?? 0, 'movie'),
              plural(stats?.totalEpisodeWatches ?? 0, 'episode'),
            ]}
          />
        </View>
      )}

      {/* Taste: what this person actually watches. */}
      {stats && stats.topGenres.length > 0 && (
        <View style={[styles.taste, { backgroundColor: c.backgroundElement }]}>
          <View style={styles.genreChips}>
            {stats.topGenres.slice(0, 4).map((g) => (
              <View
                style={[styles.chip, { backgroundColor: c.backgroundSelected }]}
                key={g.name}>
                <ThemedText type="small">{g.name}</ThemedText>
              </View>
            ))}
          </View>
          {stats.topActors.length > 0 && (
            <View style={styles.tasteBlock}>
              <ThemedText type="small" themeColor="textSecondary">
                Often watches
              </ThemedText>
              <ThemedText type="smallBold" numberOfLines={1}>
                {stats.topActors.slice(0, 3).map((a) => a.name).join(' · ')}
              </ThemedText>
            </View>
          )}
          {stats.topDirectors.length > 0 && (
            <View style={styles.tasteBlock}>
              <ThemedText type="small" themeColor="textSecondary">
                Favorite directors
              </ThemedText>
              <ThemedText type="smallBold" numberOfLines={1}>
                {stats.topDirectors.slice(0, 3).map((d) => d.name).join(' · ')}
              </ThemedText>
            </View>
          )}
        </View>
      )}

      <View style={styles.shelves}>
        {watchingShelf.length > 0 && (
          <PosterShelf title="Watching now" items={watchingShelf} onPressItem={openPoster} />
        )}
        {favoritesShelf.length > 0 && (
          <PosterShelf title="Favorites" items={favoritesShelf} onPressItem={openPoster} />
        )}
        {completedShelf.length > 0 && (
          <PosterShelf title="Recently completed" items={completedShelf} onPressItem={openPoster} />
        )}
        {ratingsShelf.length > 0 && (
          <PosterShelf
            title="Ratings"
            items={ratingsShelf}
            count={ratingsQ.data?.total}
            onPressItem={openPoster}
            onPressHeader={() => openList('ratings')}
          />
        )}
        {reviewTotal > 0 && (
          <View style={styles.reviews}>
            <Pressable
              style={({ pressed }) => [styles.sectionHeader, pressed && styles.pressed]}
              onPress={() => openList('reviews')}
              accessibilityRole="button"
              accessibilityLabel="Reviews, see all">
              <ThemedText type="subtitle">Reviews</ThemedText>
              <View style={styles.sectionHeaderRight}>
                <ThemedText type="meta" style={{ color: c.textSecondary }}>
                  {reviewTotal}
                </ThemedText>
                <IconSymbol name="chevron.right" size={18} tintColor={c.tint} />
              </View>
            </Pressable>
            {reviewsQ.data?.items.map((r) => (
              <RatedReviewRow key={r.ratingId} item={r} userId={id} />
            ))}
          </View>
        )}
      </View>

      <ThemedText type="subtitle" style={styles.recentHeading}>
        Recent activity
      </ThemedText>
    </View>
  );

  return (
    <ThemedView style={styles.container}>
      {!hidden && <HeroStatusBar over={over} />}
      <Stack.Screen
        options={{
          // Options merge, so a profile that gets blocked has to say what changes.
          ...header,
          headerTransparent: !hidden,
          // Share on any profile you can see. No ⋯ on your own; one you cannot
          // open still gets Report and Block (see `openOptions`). On iOS they are
          // native bar buttons, each in its own glass circle: a custom view
          // puts both in one shared capsule on iOS 26.
          unstable_headerRightItems:
            Platform.OS === 'ios'
              ? () => [
                  ...(shareable
                    ? [
                        {
                          type: 'button' as const,
                          label: 'Share',
                          accessibilityLabel: 'Share profile',
                          icon: { type: 'sfSymbol' as const, name: 'square.and.arrow.up' as const },
                          onPress: shareProfile,
                          sharesBackground: false,
                        },
                      ]
                    : []),
                  ...(isMe
                    ? []
                    : [
                        {
                          type: 'button' as const,
                          label: 'Options',
                          accessibilityLabel: 'Profile options',
                          icon: { type: 'sfSymbol' as const, name: 'ellipsis' as const },
                          onPress: openOptions,
                          sharesBackground: false,
                        },
                      ]),
                ]
              : undefined,
          headerRight: () => (
            <View style={styles.headerActions}>
              {shareable && (
                <HeroButton
                  icon="square.and.arrow.up"
                  label="Share profile"
                  onPress={shareProfile}
                />
              )}
              {!isMe && (
                <HeroButton icon="ellipsis" label="Profile options" onPress={openOptions} />
              )}
            </View>
          ),
        }}
      />
      {profileQ.isLoading || statusLoading ? (
        <RowSkeletonList />
      ) : status === 'unavailable' ? (
        // Deliberately says nothing about why — and shows no name or picture.
        <EmptyState icon="person.crop.circle" title="This profile isn't available" />
      ) : status === 'blocked' ? (
        <View style={styles.blocked}>
          <Avatar uri={profile?.avatar_url} name={name} size={88} />
          <ThemedText type="title">{name}</ThemedText>
          <ThemedText style={[styles.blockedText, { color: c.textSecondary }]}>
            You blocked {handleOf(subject)}. You can&apos;t see each other&apos;s
            reviews, replies or activity.
          </ThemedText>
          <Button
            title="Unblock"
            variant="outline"
            style={styles.unblockBtn}
            onPress={() => void unblock(subject)}
          />
        </View>
      ) : (
        <Animated.FlatList
          onScroll={scrollHandler}
          data={diaryQ.data ?? []}
          keyExtractor={(e) => e.id}
          ListHeaderComponent={top}
          contentContainerStyle={[styles.list, { paddingBottom: bottomGap }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={c.tint}
              colors={[c.tint]}
            />
          }
          ListEmptyComponent={
            !diaryQ.isLoading ? (
              <ThemedText style={[styles.empty, { color: c.textSecondary }]}>
                No watch history yet.
              </ThemedText>
            ) : null
          }
          renderItem={({ item }) => (
            <DiaryRow item={item} large />
          )}
        />
      )}
      {menu}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  headerActions: { flexDirection: 'row' },
  container: { flex: 1 },
  list: { padding: Spacing.three, gap: Spacing.two },
  header: { gap: Spacing.three, marginBottom: Spacing.three },
  // Out to the edges of the padded list.
  cover: { margin: -Spacing.three, marginBottom: 0 },
  stats: { alignSelf: 'stretch', height: 92, borderRadius: 28 },
  statsCard: { justifyContent: 'center', paddingHorizontal: 20 },
  recentHeading: { marginTop: Spacing.three },
  taste: {
    borderRadius: 28,
    padding: 20,
    gap: Spacing.three,
  },
  tasteBlock: { gap: Spacing.half },
  genreChips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    borderRadius: 999,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
  shelves: { alignSelf: 'stretch', gap: Spacing.four, marginTop: Spacing.three },
  reviews: { gap: Spacing.two },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionHeaderRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  pressed: { opacity: 0.6 },
  empty: { textAlign: 'center', marginTop: Spacing.five },
  blocked: {
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
    marginTop: Spacing.four,
  },
  blockedText: { textAlign: 'center', lineHeight: 21 },
  unblockBtn: { paddingHorizontal: Spacing.five },
});
