import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { BarButton, BottomBar } from '@/components/bottom-bar';
import { Intro } from '@/components/intro';
import { PosterShelf, type PosterItem } from '@/components/poster-shelf';
import { PressScale } from '@/components/press-scale';
import { Pressable } from '@/components/pressable';
import { Skeleton } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Accent, AccentText, PlaceholderBg, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { hapticFailure, hapticSuccess, hapticUndo } from '@/lib/haptics';
import { keys } from '@/lib/keys';
import { openTitle } from '@/lib/navigation';
import { imageUrl } from '@/lib/tmdb';
import { logEpisodeWatch, removeOneEpisodeWatch } from '@/lib/watches';
import {
  formatWeekTime,
  getYourWeek,
  weekRange,
  type FriendWeek,
  type UpNext,
  type YourWeek,
} from '@/lib/your-week';

const SIDE = Spacing.four;
const CARD_GAP = Spacing.three;

const episodeCode = (u: UpNext) => `S${u.season_number} E${u.episode_number}`;

/**
 * The weekly reminder's screen (ADR 0040), reachable only from that push.
 * Numbers first (what you logged since Monday), then the one thing to do (log
 * the next episode of each show you're watching, with a labelled button; the
 * card then moves on to the episode after it), then what the people you follow
 * watched, then this week's posters.
 */
export default function YourWeekScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  // Episodes being logged: their card says Logged until the refetch brings the
  // next episode.
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  // The episode last logged from each card (by show), offered as Undo under it.
  const [lastLogged, setLastLogged] = useState<ReadonlyMap<string, UpNext>>(new Map());

  const week = useQuery({ queryKey: keys.yourWeek(), queryFn: getYourWeek });
  // This screen stays mounted under the ones it opens: a watch logged there must
  // move Up next on before its button can be pressed again.
  const refetchWeek = week.refetch;
  useFocusEffect(
    useCallback(() => {
      refetchWeek();
    }, [refetchWeek]),
  );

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

  const setPendingFor = (u: UpNext, on: boolean) =>
    setPending((s) => {
      const next = new Set(s);
      if (on) next.add(u.episode_id);
      else next.delete(u.episode_id);
      return next;
    });
  const setLastFor = (u: UpNext, episode: UpNext | null) =>
    setLastLogged((m) => {
      const next = new Map(m);
      if (episode) next.set(u.title_id, episode);
      else next.delete(u.title_id);
      return next;
    });
  // The count moves at once; the refetch then brings the true numbers and the
  // next episode (computed by the server, the same way the push does).
  const bumpEpisodes = (by: number) =>
    queryClient.setQueryData<YourWeek>(keys.yourWeek(), (w) =>
      w ? { ...w, episodes: Math.max(0, w.episodes + by) } : w,
    );
  const settle = async () => {
    for (const queryKey of [keys.diary(), keys.stats(), keys.library()]) {
      queryClient.invalidateQueries({ queryKey });
    }
    await refetchWeek();
  };

  async function log(u: UpNext) {
    if (pending.has(u.episode_id)) return;
    hapticSuccess();
    setPendingFor(u, true);
    bumpEpisodes(1);
    try {
      await logEpisodeWatch(u.episode_id, u.title_id);
      setLastFor(u, u);
      await settle();
    } catch {
      hapticFailure();
      bumpEpisodes(-1);
    }
    setPendingFor(u, false);
  }

  async function undo(u: UpNext) {
    const prev = lastLogged.get(u.title_id);
    if (!prev) return;
    hapticUndo();
    setLastFor(u, null);
    bumpEpisodes(-1);
    try {
      await removeOneEpisodeWatch(prev.episode_id);
      await settle();
    } catch {
      hapticFailure();
      bumpEpisodes(1);
      setLastFor(u, prev);
    }
  }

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

        {data && data.watching.length > 0 && (
          <View style={styles.section}>
            <ThemedText type="subtitle" accessibilityRole="header" style={styles.side}>
              Up next
            </ThemedText>
            <UpNextCards
              items={data.watching}
              pending={pending}
              lastLogged={lastLogged}
              onLog={log}
              onUndo={undo}
              onOpen={(u) =>
                openTitle(router, { tmdbId: u.tmdb_id, mediaType: 'tv', name: u.title })
              }
            />
          </View>
        )}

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

/**
 * One card per show: the episode's still, what it is, and a labelled button that
 * logs it. A row of cards that scrolls sideways, the next one peeking in.
 */
function UpNextCards({
  items,
  pending,
  lastLogged,
  onLog,
  onUndo,
  onOpen,
}: {
  items: UpNext[];
  pending: ReadonlySet<string>;
  lastLogged: ReadonlyMap<string, UpNext>;
  onLog: (u: UpNext) => void;
  onUndo: (u: UpNext) => void;
  onOpen: (u: UpNext) => void;
}) {
  const { width } = useWindowDimensions();
  const cardWidth = items.length === 1 ? width - SIDE * 2 : width - SIDE * 2 - 40;

  return (
    <FlatList
      data={items}
      horizontal
      keyExtractor={(u) => u.title_id}
      showsHorizontalScrollIndicator={false}
      snapToInterval={cardWidth + CARD_GAP}
      decelerationRate="fast"
      contentContainerStyle={styles.upNextRow}
      renderItem={({ item: u }) => {
        const busy = pending.has(u.episode_id);
        const prev = lastLogged.get(u.title_id);
        const image =
          imageUrl(u.still_path, 'w300') ??
          imageUrl(u.backdrop_path, 'w780') ??
          imageUrl(u.poster_path, 'w342');
        return (
          <ThemedView type="backgroundElement" style={[styles.upNext, { width: cardWidth }]}>
            <PressScale
              onPress={() => onOpen(u)}
              accessibilityRole="button"
              accessibilityLabel={`${u.title}, ${episodeCode(u)}${u.episode_name ? `, ${u.episode_name}` : ''}`}
              accessibilityHint="Opens the show">
              <Image
                style={styles.still}
                source={{ uri: image ?? undefined }}
                contentFit="cover"
                transition={150}
              />
              <View style={styles.upNextText}>
                <ThemedText type="label" numberOfLines={1}>
                  {u.title}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {u.episode_name ? `${episodeCode(u)} · ${u.episode_name}` : episodeCode(u)}
                </ThemedText>
              </View>
            </PressScale>
            <PressScale
              onPress={() => onLog(u)}
              disabled={busy}
              style={styles.logButton}
              accessibilityRole="button"
              accessibilityState={{ busy }}
              accessibilityLabel={`Log ${episodeCode(u)} of ${u.title}`}>
              <ThemedText type="label" style={{ color: AccentText }}>
                {busy ? `✓ Logged ${episodeCode(u)}` : `＋ Log ${episodeCode(u)}`}
              </ThemedText>
            </PressScale>
            {/* Always takes its line, so the card doesn't grow after the first log. */}
            <View style={styles.undoRow}>
              {prev && prev.episode_id !== u.episode_id && (
                <>
                  <ThemedText type="small" themeColor="textSecondary">
                    ✓ {episodeCode(prev)} logged
                  </ThemedText>
                  <Pressable
                    onPress={() => onUndo(u)}
                    hitSlop={12}
                    accessibilityRole="button"
                    accessibilityLabel={`Undo logging ${episodeCode(prev)} of ${u.title}`}>
                    <ThemedText type="smallBold" themeColor="tint">
                      Undo
                    </ThemedText>
                  </Pressable>
                </>
              )}
            </View>
          </ThemedView>
        );
      }}
    />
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
  upNextRow: { paddingHorizontal: SIDE, gap: CARD_GAP },
  upNext: { borderRadius: Spacing.three, overflow: 'hidden', paddingBottom: Spacing.two },
  still: { width: '100%', aspectRatio: 16 / 9, backgroundColor: PlaceholderBg },
  upNextText: { paddingHorizontal: Spacing.three, paddingTop: Spacing.three, gap: Spacing.half },
  logButton: {
    marginHorizontal: Spacing.three,
    marginTop: Spacing.three,
    height: 48,
    borderRadius: Spacing.three,
    backgroundColor: Accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoRow: {
    marginHorizontal: Spacing.three,
    marginTop: Spacing.two,
    height: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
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
