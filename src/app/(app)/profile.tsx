import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarButton } from '@/components/bottom-bar';
import { Button } from '@/components/button';
import { Group, GroupRow } from '@/components/group';
import { IconSymbol } from '@/components/icon-symbol';
import { PosterShelf, type PosterItem } from '@/components/poster-shelf';
import { coverPosters, PROFILE_HERO, ProfileHero } from '@/components/profile-hero';
import { HeroButton, HeroStatusBar } from '@/components/title-hero';
import { PressScale } from '@/components/press-scale';
import { ThemedText } from '@/components/themed-text';
import { FollowCounts, Totals } from '@/components/totals';
import { ThemedView } from '@/components/themed-view';
import { Accent, AccentText, PlaceholderBg, Spacing } from '@/constants/theme';
import { useTabBarSpace } from '@/hooks/use-tab-bar-space';
import { useTheme } from '@/hooks/use-theme';
import { plural, watchTime } from '@/lib/format';
import { keys } from '@/lib/keys';
import { useAuth } from '@/lib/auth-context';
import { getLibrary } from '@/lib/library';
import { openTitle } from '@/lib/navigation';
import { usePullToDismiss } from '@/lib/pull-to-dismiss';
import { getMyProfile } from '@/lib/profile';
import { pushSupported } from '@/lib/push';
import { getFollowCounts } from '@/lib/social';
import { getStats } from '@/lib/stats';
import { useThemePreference } from '@/lib/theme-preference';
import { imageUrl } from '@/lib/tmdb';
import { getDiary } from '@/lib/watches';
import { recapYear } from '@/lib/year-recap';

const THEME_LABEL = { light: 'Light', dark: 'Dark', system: 'System' } as const;

/** Enough watches to find a few different posters among them. */
const RECENT = 20;

export default function ProfileScreen() {
  const { session, signOut } = useAuth();
  const { pref, cycle } = useThemePreference();
  const c = useTheme();
  const barSpace = useTabBarSpace();
  const router = useRouter();

  const myId = session?.user.id;

  const { data: profile, refetch } = useQuery({
    queryKey: keys.profile(),
    queryFn: getMyProfile,
  });

  const { data: counts, refetch: refetchCounts } = useQuery({
    queryKey: keys.followCounts(myId),
    queryFn: () => getFollowCounts(myId!),
    enabled: !!myId,
  });

  const { data: stats, refetch: refetchStats } = useQuery({
    queryKey: keys.stats(),
    queryFn: () => getStats(),
  });
  const { data: recent, refetch: refetchRecent } = useQuery({
    queryKey: [...keys.diary(), 'recent'],
    queryFn: () => getDiary({ limit: RECENT }),
  });

  // The Library's own query, so a heart given anywhere shows here too.
  const { data: library } = useQuery({ queryKey: keys.library(), queryFn: getLibrary });
  const favorites = useMemo<PosterItem[]>(
    () =>
      (library ?? []).flatMap((e) =>
        e.is_favorite && e.title ? [{ ...e.title, key: e.id }] : [],
      ),
    [library],
  );
  const cover = useMemo(() => coverPosters(library), [library]);
  const { scrollHandler, over } = usePullToDismiss(null, PROFILE_HERO - 60);
  const insets = useSafeAreaInsets();
  const openPoster = useCallback(
    (item: PosterItem) =>
      openTitle(router, {
        tmdbId: item.tmdb_id,
        mediaType: item.media_type,
        name: item.title,
      }),
    [router],
  );
  const openFavorites = useCallback(
    () =>
      router.push({
        pathname: '/library-section',
        params: { favorite: 'true', label: 'Favorites' },
      }),
    [router],
  );

  useFocusEffect(
    useCallback(() => {
      refetch();
      refetchCounts();
      refetchStats();
      refetchRecent();
    }, [refetch, refetchCounts, refetchStats, refetchRecent]),
  );

  const totals = stats && [
    `${watchTime(stats.totalMinutes)} watched`,
    plural(stats.totalMovieWatches, 'movie'),
    plural(stats.totalEpisodeWatches, 'episode'),
  ];
  const last = recent?.[0];
  const posters = [...new Set((recent ?? []).map((e) => e.posterPath))]
    .filter((path) => path != null)
    .slice(0, 3);

  // Same fallback as every other screen, never the session's email: a profile
  // without a name shows its @username, then a prompt to add one.
  const displayName = profile?.display_name?.trim();
  const name =
    displayName || (profile?.username ? `@${profile.username}` : 'Add your name');

  return (
    <ThemedView style={styles.container}>
      <HeroStatusBar over={over} />
      {/* Scrolls so a small phone or a long bio can't push Sign out under the
          tab bar. */}
      <Animated.ScrollView
        onScroll={scrollHandler}
        contentContainerStyle={{ paddingBottom: barSpace }}>
        <ProfileHero
          posters={cover}
          avatarUri={profile?.avatar_url}
          name={name}
          username={displayName ? profile?.username : null}>
          {myId ? (
            <FollowCounts
              userId={myId}
              followers={counts?.followers ?? 0}
              following={counts?.following ?? 0}
            />
          ) : null}
        </ProfileHero>
        {/* Version, build and the policy pages. */}
        <View style={[styles.about, { top: insets.top + Spacing.two }]}>
          <HeroButton
            icon="info.circle"
            label="About WatchBuddy"
            onPress={() => router.push('/about')}
          />
        </View>

        <View style={styles.content}>
          {profile?.bio ? <ThemedText>{profile.bio}</ThemedText> : null}

          <View style={styles.actions}>
            <BarButton
              title="Edit profile"
              secondary
              style={styles.action}
              onPress={() => router.push('/edit-profile')}
            />
            <BarButton
              title="View profile"
              secondary
              style={styles.action}
              onPress={() =>
                myId && router.push({ pathname: '/user/[id]', params: { id: myId } })
              }
            />
          </View>

          {/* The way back to January's push, and the only way in without it. */}
          {new Date().getMonth() === 0 && (
            <PressScale
              style={[styles.card, styles.diary, styles.recap]}
              onPress={() => router.push('/recap')}
              accessibilityRole="button">
              <View style={styles.cardText}>
                <ThemedText type="subtitle" style={styles.onAccent}>
                  Your {recapYear()}
                </ThemedText>
                <ThemedText style={styles.onAccent}>See your year in movies and TV</ThemedText>
              </View>
              <IconSymbol name="chevron.right" size={18} tintColor={AccentText} />
            </PressScale>
          )}

          <PressScale
            style={[styles.card, { backgroundColor: c.backgroundElement }]}
            onPress={() => router.push('/stats')}
            accessibilityRole="button"
            accessibilityLabel={
              totals ? `Statistics: ${totals.join(', ')}` : 'Statistics'
            }>
            <View style={styles.cardHeading}>
              <ThemedText type="label">Statistics</ThemedText>
              <IconSymbol name="chevron.right" size={18} tintColor={c.textSecondary} />
            </View>
            {totals && (
              <Animated.View entering={FadeIn.duration(300)}>
                <Totals items={totals} />
              </Animated.View>
            )}
          </PressScale>

          <PressScale
            style={[styles.card, styles.diary, { backgroundColor: c.backgroundElement }]}
            onPress={() => router.push('/diary')}
            accessibilityRole="button"
            accessibilityLabel={last ? `Diary, last watched ${last.titleName}` : 'Diary'}>
            {posters.length > 0 && (
              <View style={styles.fan}>
                {posters
                  .map((path, i) => (
                    <Image
                      key={path}
                      source={{ uri: imageUrl(path, 'w185') ?? undefined }}
                      style={[
                        styles.fanPoster,
                        { left: i * 16, transform: [{ rotate: `${i * 5 - 4}deg` }] },
                      ]}
                      contentFit="cover"
                      transition={200}
                    />
                  ))
                  .reverse()}
              </View>
            )}
            <View style={styles.cardText}>
              <ThemedText type="label">Diary</ThemedText>
              {last && (
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {last.titleName}
                </ThemedText>
              )}
            </View>
            <IconSymbol name="chevron.right" size={18} tintColor={c.textSecondary} />
          </PressScale>

          <PosterShelf
            title="Favorites"
            items={favorites}
            onPressItem={openPoster}
            onPressHeader={openFavorites}
          />

          <Group>
            {pushSupported && (
              <GroupRow
                label="Notifications"
                onPress={() => router.push('/notification-settings')}
              />
            )}
            <GroupRow
              label="Theme"
              onPress={cycle}
              accessibilityLabel={`Theme: ${THEME_LABEL[pref]}`}
              accessibilityHint="Cycles between light, dark and system"
              trailing={
                <ThemedText type="small" themeColor="textSecondary">
                  {THEME_LABEL[pref]}
                </ThemedText>
              }
            />
          </Group>

          <Button
            title="Sign out"
            variant="danger"
            style={{ marginTop: Spacing.two }}
            onPress={signOut}
          />
        </View>
      </Animated.ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  about: { position: 'absolute', right: Spacing.two },
  content: { padding: Spacing.three, gap: Spacing.three },
  actions: { flexDirection: 'row', gap: Spacing.two },
  action: { flex: 1 },
  card: { borderRadius: 28, padding: 20, gap: Spacing.three },
  cardHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  recap: { backgroundColor: Accent },
  onAccent: { color: AccentText },
  diary: { flexDirection: 'row', alignItems: 'center' },
  // Wide enough for three posters fanned out, 16pt apart.
  fan: { width: 88, height: 78 },
  fanPoster: {
    position: 'absolute',
    top: 3,
    width: 48,
    height: 72,
    borderRadius: 8,
    backgroundColor: PlaceholderBg,
  },
  cardText: { flex: 1, gap: Spacing.half },
});
