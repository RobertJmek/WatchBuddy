import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Ambient } from '@/components/ambient';
import { Avatar } from '@/components/avatar';
import { Button } from '@/components/button';
import { IconSymbol } from '@/components/icon-symbol';
import { PosterShelf, type PosterItem } from '@/components/poster-shelf';
import { PressScale } from '@/components/press-scale';
import { Pressable } from '@/components/pressable';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TopSafeAreaView } from '@/components/top-safe-area';
import { PlaceholderBg, Spacing } from '@/constants/theme';
import { useTabBarSpace } from '@/hooks/use-tab-bar-space';
import { useTheme } from '@/hooks/use-theme';
import { plural, watchTime } from '@/lib/format';
import { keys } from '@/lib/keys';
import { useAuth } from '@/lib/auth-context';
import { getLibrary } from '@/lib/library';
import { openTitle } from '@/lib/navigation';
import { getMyProfile } from '@/lib/profile';
import { pushSupported } from '@/lib/push';
import { getFollowCounts } from '@/lib/social';
import { getStats } from '@/lib/stats';
import { useThemePreference } from '@/lib/theme-preference';
import { imageUrl } from '@/lib/tmdb';
import { getDiary } from '@/lib/watches';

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
      (library ?? []).flatMap((e) => (e.is_favorite && e.title ? [{ ...e.title, key: e.id }] : [])),
    [library],
  );
  const openPoster = useCallback(
    (item: PosterItem) =>
      openTitle(router, { tmdbId: item.tmdb_id, mediaType: item.media_type, name: item.title }),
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
  const name = displayName || (profile?.username ? `@${profile.username}` : 'Add your name');

  return (
    <ThemedView style={styles.container}>
      <Ambient posterPath={posters[0]} />
      <TopSafeAreaView style={styles.safeArea}>
        {/* Scrolls so a small phone or a long bio can't push Sign out under
            the tab bar. */}
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: barSpace }]}>
          <View style={styles.headingRow}>
            <ThemedText type="title">Profile</ThemedText>
            {/* Version, build and the policy pages. Nothing here is needed while
                using the app, so it sits behind one tap instead of taking up the
                bottom of this screen. */}
            <Pressable
              onPress={() => router.push('/about')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="About WatchBuddy">
              <IconSymbol name="info.circle" size={22} tintColor={c.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.identity}>
            <Avatar uri={profile?.avatar_url} name={name} size={64} />
            <View style={styles.identityText}>
              <ThemedText type="subtitle" numberOfLines={1}>
                {name}
              </ThemedText>
              {/* Hidden when the heading above already is the @username. */}
              {profile?.username && displayName ? (
                <ThemedText type="small" style={{ color: c.textSecondary }}>
                  @{profile.username}
                </ThemedText>
              ) : null}
            </View>
          </View>

          {profile?.bio ? (
            <ThemedText style={styles.bio}>{profile.bio}</ThemedText>
          ) : null}

          {myId ? (
            <View style={styles.counts}>
              <Pressable
                style={styles.countItem}
                onPress={() =>
                  router.push({
                    pathname: '/user/[id]/followers',
                    params: { id: myId },
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={`${counts?.followers ?? 0} followers`}>
                <ThemedText type="smallBold">{counts?.followers ?? 0}</ThemedText>
                <ThemedText type="small" style={{ color: c.textSecondary }}>
                  {' followers'}
                </ThemedText>
              </Pressable>
              <Pressable
                style={styles.countItem}
                onPress={() =>
                  router.push({
                    pathname: '/user/[id]/following',
                    params: { id: myId },
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={`Following ${counts?.following ?? 0} people`}>
                <ThemedText type="smallBold">{counts?.following ?? 0}</ThemedText>
                <ThemedText type="small" style={{ color: c.textSecondary }}>
                  {' following'}
                </ThemedText>
              </Pressable>
            </View>
          ) : null}

          <Button
            title="Edit Profile"
            variant="outline"
            onPress={() => router.push('/edit-profile')}
          />

          <PressScale
            style={[styles.card, { backgroundColor: c.backgroundElement }]}
            onPress={() => router.push('/stats')}
            accessibilityRole="button"
            accessibilityLabel={totals ? `Statistics: ${totals.join(', ')}` : 'Statistics'}>
            <View style={styles.cardHeading}>
              <ThemedText type="label">Statistics</ThemedText>
              <IconSymbol name="chevron.right" size={18} tintColor={c.textSecondary} />
            </View>
            {totals && (
              <Animated.View entering={FadeIn.duration(300)} style={styles.totals}>
                {totals.map((total) => {
                  const [n, ...unit] = total.split(' ');
                  return (
                    <View key={unit.join(' ')} style={styles.total}>
                      <ThemedText type="subtitle" numberOfLines={1} adjustsFontSizeToFit>
                        {n}
                      </ThemedText>
                      <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                        {unit.join(' ')}
                      </ThemedText>
                    </View>
                  );
                })}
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

          <View style={[styles.group, { backgroundColor: c.backgroundElement }]}>
            <Pressable
              style={styles.link}
              onPress={() =>
                myId && router.push({ pathname: '/user/[id]', params: { id: myId } })
              }
              accessibilityRole="button"
              accessibilityLabel="View my profile">
              <ThemedText type="label">View my profile</ThemedText>
              <IconSymbol name="chevron.right" size={18} tintColor={c.textSecondary} />
            </Pressable>
            {pushSupported && (
              <Pressable
                style={[styles.link, styles.divided, { borderTopColor: c.border }]}
                onPress={() => router.push('/notification-settings')}
                accessibilityRole="button"
                accessibilityLabel="Notifications">
                <ThemedText type="label">Notifications</ThemedText>
                <IconSymbol name="chevron.right" size={18} tintColor={c.textSecondary} />
              </Pressable>
            )}
            <Pressable
              style={[styles.link, styles.divided, { borderTopColor: c.border }]}
              onPress={cycle}
              accessibilityRole="button"
              accessibilityLabel={`Theme: ${THEME_LABEL[pref]}`}
              accessibilityHint="Cycles between light, dark and system">
              <ThemedText type="label">Theme</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {THEME_LABEL[pref]}
              </ThemedText>
            </Pressable>
          </View>

          <Button
            title="Sign out"
            variant="danger"
            style={{ marginTop: Spacing.two }}
            onPress={signOut}
          />
        </ScrollView>
      </TopSafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.three,
    gap: Spacing.three,
  },
  // The top margin lives on the row, not on the title: with it on the child,
  // `alignItems: center` would measure the title's margin box and sit the ⓘ
  // above the text it belongs beside.
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.three,
  },
  identity: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  identityText: { flex: 1, gap: Spacing.half },
  bio: { lineHeight: 21 },
  counts: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
  },
  countItem: { flexDirection: 'row', alignItems: 'center' },
  card: { borderRadius: 28, padding: 20, gap: Spacing.three },
  cardHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totals: { flexDirection: 'row', gap: Spacing.three },
  total: { flex: 1 },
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
  group: { borderRadius: 28, paddingHorizontal: 20 },
  link: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
});
