import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { BarButton, BottomBar } from '@/components/bottom-bar';
import { FeedRow } from '@/components/feed-row';
import { Intro } from '@/components/intro';
import { PosterShelf, type PosterItem } from '@/components/poster-shelf';
import { Pressable } from '@/components/pressable';
import { RowSkeletonList } from '@/components/skeleton';
import { SwipeToLogRow } from '@/components/swipe-to-log-row';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Accent, AccentText, PlaceholderBg, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getFeed } from '@/lib/feed';
import { hapticFailure, hapticTick } from '@/lib/haptics';
import { keys } from '@/lib/keys';
import { openTitle } from '@/lib/navigation';
import { imageUrl } from '@/lib/tmdb';
import { logEpisodeWatch } from '@/lib/watches';
import { getYourWeek, weekSummary, type UpNext } from '@/lib/your-week';

const FRIEND_ROWS = 5;

const episodeCode = (u: UpNext) => `S${u.season_number} E${u.episode_number}`;

/**
 * The weekly reminder's screen (ADR 0040), reachable only from that push: what
 * the viewer logged since Monday, the next episode of each show they're
 * watching (log it right here), what the people they follow have been doing,
 * and a way into Search for anything else.
 */
export default function YourWeekScreen() {
  const c = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  // Episodes logged here, shown as done until the refetch brings the next one.
  const [logged, setLogged] = useState<ReadonlySet<string>>(new Set());

  const week = useQuery({ queryKey: keys.yourWeek(), queryFn: getYourWeek });
  const from = week.data?.from;
  const friends = useQuery({
    queryKey: keys.feedWeek(),
    queryFn: () => getFeed({ limit: 30 }),
    enabled: !!from,
  });

  const friendItems = useMemo(() => {
    if (!from || !friends.data) return [];
    const start = new Date(from).getTime();
    return friends.data.items
      .filter((item) => new Date(item.createdAt).getTime() >= start)
      .slice(0, FRIEND_ROWS);
  }, [friends.data, from]);

  const logItems = useMemo<PosterItem[]>(
    () =>
      (week.data?.log ?? []).map((t) => ({
        key: t.title_id,
        tmdb_id: t.tmdb_id,
        media_type: t.media_type,
        title: t.title,
        poster_path: t.poster_path,
      })),
    [week.data],
  );
  const openPoster = useCallback(
    (item: PosterItem) =>
      openTitle(router, { tmdbId: item.tmdb_id, mediaType: item.media_type, name: item.title }),
    [router],
  );
  const openDiary = useCallback(
    () => router.push({ pathname: '/diary', params: { period: 'week' } }),
    [router],
  );

  async function log(u: UpNext) {
    if (logged.has(u.episode_id)) return;
    hapticTick();
    setLogged((s) => new Set(s).add(u.episode_id));
    try {
      await logEpisodeWatch(u.episode_id, u.title_id);
      for (const queryKey of [keys.yourWeek(), keys.diary(), keys.stats(), keys.library()]) {
        queryClient.invalidateQueries({ queryKey });
      }
    } catch {
      hapticFailure();
      setLogged((s) => {
        const next = new Set(s);
        next.delete(u.episode_id);
        return next;
      });
    }
  }

  const summary = week.data ? weekSummary(week.data) : null;
  const intro = week.isError
    ? "Couldn't load your week. Check your connection and try again."
    : week.data
      ? (summary ?? 'Nothing logged yet. What did you watch?')
      : undefined;

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ headerShown: true, title: '' }} />
      <ScrollView contentContainerStyle={styles.content}>
        <Intro title="Your week" body={intro} />

        {week.isPending && <RowSkeletonList count={3} />}
        {week.isError && (
          <BarButton title="Try again" secondary onPress={() => void week.refetch()} />
        )}

        {week.data && week.data.watching.length > 0 && (
          <View style={styles.section}>
            <ThemedText type="subtitle" accessibilityRole="header">
              Still watching
            </ThemedText>
            {week.data.watching.map((u) => {
              const done = logged.has(u.episode_id);
              const label = `${episodeCode(u)} of ${u.title}`;
              return (
                <SwipeToLogRow key={u.title_id} onLog={() => log(u)} logLabel="Log episode">
                  <View style={[styles.upNext, { backgroundColor: c.background }]}>
                    <Pressable
                      style={[styles.check, done && styles.checkOn]}
                      onPress={() => log(u)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={done ? `Logged ${label}` : `Log ${label}`}
                      accessibilityState={{ selected: done }}
                      accessibilityActions={[{ name: 'log', label: 'Log episode' }]}
                      onAccessibilityAction={({ nativeEvent }) => {
                        if (nativeEvent.actionName === 'log') log(u);
                      }}>
                      <ThemedText style={done ? styles.checkMark : styles.checkEmpty}>✓</ThemedText>
                    </Pressable>
                    <Pressable
                      style={styles.upNextBody}
                      onPress={() =>
                        openTitle(router, { tmdbId: u.tmdb_id, mediaType: 'tv', name: u.title })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`${u.title}, next: ${episodeCode(u)}`}>
                      <Image
                        style={styles.poster}
                        source={{ uri: imageUrl(u.poster_path, 'w185') ?? undefined }}
                        contentFit="cover"
                        transition={150}
                      />
                      <View style={styles.upNextText}>
                        <ThemedText type="smallBold" numberOfLines={1}>
                          {u.title}
                        </ThemedText>
                        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                          {u.episode_name
                            ? `${episodeCode(u)} · ${u.episode_name}`
                            : episodeCode(u)}
                        </ThemedText>
                      </View>
                    </Pressable>
                  </View>
                </SwipeToLogRow>
              );
            })}
          </View>
        )}

        {friendItems.length > 0 && (
          <View style={styles.section}>
            <Pressable
              style={styles.sectionHead}
              onPress={() => router.push('/feed')}
              accessibilityRole="button"
              accessibilityLabel="Friends this week, see all">
              <ThemedText type="subtitle">Friends this week</ThemedText>
              <ThemedText type="smallBold" themeColor="tint">
                See all
              </ThemedText>
            </Pressable>
            {friendItems.map((item) => (
              <FeedRow key={item.key} item={item} />
            ))}
          </View>
        )}

        <PosterShelf
          title="Your log"
          items={logItems}
          onPressItem={openPoster}
          onPressHeader={openDiary}
        />
      </ScrollView>

      <BottomBar divided>
        <BarButton title="Log something" onPress={() => router.push('/explore')} />
      </BottomBar>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.five,
    gap: Spacing.five,
  },
  section: { gap: Spacing.three },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  upNext: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  upNextBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  upNextText: { flex: 1, gap: Spacing.half },
  poster: { width: 48, height: 72, borderRadius: Spacing.two, backgroundColor: PlaceholderBg },
  check: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: Accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: Accent },
  checkMark: { color: AccentText, fontWeight: '700', fontSize: 13 },
  checkEmpty: { color: 'transparent' },
});
