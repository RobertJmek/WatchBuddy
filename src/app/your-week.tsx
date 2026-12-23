import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { BarButton, BottomBar } from '@/components/bottom-bar';
import { Intro } from '@/components/intro';
import { PosterShelf, type PosterItem } from '@/components/poster-shelf';
import { Pressable } from '@/components/pressable';
import { Skeleton } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { UpNext, yourWeekOptions } from '@/components/up-next';
import { PlaceholderBg, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { openTitle } from '@/lib/navigation';
import { imageUrl } from '@/lib/tmdb';
import {
  formatWeekTime,
  weekRange,
  type FriendWeek,
} from '@/lib/your-week';

const SIDE = Spacing.four;

/**
 * The weekly reminder's screen (ADR 0040), reachable only from that push.
 * Numbers first (what you logged since Monday), then the one thing to do (log
 * the next episode of each show you're watching, with a labelled button; the
 * card then moves on to the episode after it), then what the people you follow
 * watched, then this week's posters.
 */
export default function YourWeekScreen() {
  const router = useRouter();
  const week = useQuery(yourWeekOptions);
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

  const data = week.data;
  const episodes = data?.episodes ?? 0;
  const nothing = !!data && episodes === 0 && data.movies === 0;

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ headerShown: true, title: '' }} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.side}>
          <Intro
            title="Your week"
            body={
              week.isError
                ? "Couldn't load your week. Check your connection and try again."
                : data
                  ? weekRange(data.from)
                  : undefined
            }
          />
        </View>

        {week.isPending && (
          <View style={[styles.side, styles.cards]}>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} style={styles.cardSkeleton} />
            ))}
          </View>
        )}
        {week.isError && (
          <View style={styles.side}>
            <BarButton title="Try again" secondary onPress={() => void week.refetch()} />
          </View>
        )}

        {data &&
          (nothing ? (
            <ThemedView type="backgroundElement" style={[styles.sideMargin, styles.emptyCard]}>
              <ThemedText type="label">Nothing logged yet</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                What you watch this week shows up here.
              </ThemedText>
            </ThemedView>
          ) : (
            <View style={[styles.side, styles.cards]}>
              <StatCard label={episodes === 1 ? 'Episode' : 'Episodes'} value={String(episodes)} />
              <StatCard label={data.movies === 1 ? 'Movie' : 'Movies'} value={String(data.movies)} />
              <StatCard label="Watched" value={formatWeekTime(data.minutes)} />
            </View>
          ))}

        <UpNext side={SIDE} />

        {data && data.friends.length > 0 && (
          <View style={[styles.side, styles.section]}>
            <ThemedText type="subtitle" accessibilityRole="header">
              Friends this week
            </ThemedText>
            <View>
              {data.friends.map((f) => (
                <FriendRow
                  key={f.user_id}
                  friend={f}
                  onPress={() =>
                    router.push({ pathname: '/user/[id]', params: { id: f.user_id } })
                  }
                />
              ))}
            </View>
          </View>
        )}

        <View style={styles.side}>
          <PosterShelf
            side={SIDE}
            title="Watched this week"
            items={logItems}
            onPressItem={openPoster}
            onPressHeader={openDiary}
          />
        </View>
      </ScrollView>

      <BottomBar divided>
        <BarButton
          title={nothing ? 'Log what you watched' : 'Log something else'}
          // One teal button at a time: the cards' Log buttons come first.
          secondary={!!data && data.watching.length > 0}
          // The tabs are already under this screen: go back to them, don't stack another copy.
          onPress={() => router.navigate('/explore')}
        />
      </BottomBar>
    </ThemedView>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  const c = useTheme();
  return (
    <ThemedView
      type="backgroundElement"
      style={styles.card}
      accessible
      accessibilityLabel={`${value} ${label}`}>
      <ThemedText style={styles.cardValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </ThemedText>
      <ThemedText type="meta" style={{ color: c.textSecondary }}>
        {label}
      </ThemedText>
    </ThemedView>
  );
}

function FriendRow({ friend: f, onPress }: { friend: FriendWeek; onPress: () => void }) {
  const c = useTheme();
  const name = f.display_name?.trim() || (f.username ? `@${f.username}` : 'Someone');
  const count = `${f.titles} ${f.titles === 1 ? 'title' : 'titles'}`;
  return (
    <Pressable
      onPress={onPress}
      style={[styles.friend, { borderBottomColor: c.border }]}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${count} this week`}>
      <Avatar uri={f.avatar_url} name={name} size={40} />
      <View style={styles.friendText}>
        <ThemedText type="label" numberOfLines={1}>
          {name}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {count}
        </ThemedText>
      </View>
      <View style={styles.friendPosters}>
        {f.posters.slice(0, 3).map((p) => (
          <Image
            key={`${p.media_type}-${p.tmdb_id}`}
            style={styles.miniPoster}
            source={{ uri: imageUrl(p.poster_path, 'w185') ?? undefined }}
            contentFit="cover"
          />
        ))}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingTop: Spacing.two, paddingBottom: Spacing.five, gap: Spacing.five },
  side: { paddingHorizontal: SIDE },
  sideMargin: { marginHorizontal: SIDE },
  section: { gap: Spacing.three },
  cards: { flexDirection: 'row', gap: Spacing.two },
  card: {
    flex: 1,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.three,
    gap: Spacing.one,
    alignItems: 'center',
  },
  cardSkeleton: { flex: 1, height: 88, borderRadius: Spacing.three },
  cardValue: { fontFamily: Type.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.5 },
  emptyCard: { borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.one },
  friend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  friendText: { flex: 1, gap: Spacing.half },
  friendPosters: { flexDirection: 'row', gap: Spacing.one },
  miniPoster: { width: 32, height: 48, borderRadius: 4, backgroundColor: PlaceholderBg },
});
