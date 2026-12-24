import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, LinearTransition, ZoomIn, ZoomOut } from 'react-native-reanimated';

import { IconSymbol } from '@/components/icon-symbol';
import { PressScale } from '@/components/press-scale';
import { Progress } from '@/components/progress';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Accent, AccentText, PlaceholderBg, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { hapticFailure, hapticSuccess, hapticUndo } from '@/lib/haptics';
import { invalidateWatches, keys } from '@/lib/keys';
import { openTitle } from '@/lib/navigation';
import { imageUrl } from '@/lib/tmdb';
import { getShowProgress, logEpisodeWatch, removeOneEpisodeWatch } from '@/lib/watches';
import { getYourWeek, type UpNext as Episode, type YourWeek } from '@/lib/your-week';

const CARD_GAP = 12;
const LAYOUT = LinearTransition.springify().damping(22).stiffness(260);

export const episodeCode = (u: Episode) => `S${u.season_number} E${u.episode_number}`;

/** The viewer's week: one query for Your week and the Library's Up next. */
export const yourWeekOptions = { queryKey: keys.yourWeek(), queryFn: getYourWeek };

/**
 * The next episode of every show the viewer is watching, and logging it: Up next
 * and the title page share this, so both move on together.
 */
export function useEpisodeLog() {
  const queryClient = useQueryClient();
  // Episodes being logged: their card says Logged until the refetch brings the
  // next episode.
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  // The episode last logged from each card (by show), offered as Undo.
  const [lastLogged, setLastLogged] = useState<ReadonlyMap<string, Episode>>(new Map());

  // The show whose last episode was just logged: gone from the server's list, it
  // keeps its card for the Undo until you leave. Any other show that goes, goes.
  const [finished, setFinished] = useState<string | null>(null);

  const { data, refetch } = useQuery(yourWeekOptions);
  // The page stays mounted under the ones it opens: a watch logged there must
  // move Up next on before its button can be pressed again.
  useFocusEffect(
    useCallback(() => {
      setFinished(null);
      refetch();
    }, [refetch]),
  );

  // The server sends the show watched last first, so a log would pull its card
  // to the front from under the finger. Cards keep the place they first had.
  const [order, setOrder] = useState<string[]>([]);
  const added = (data?.watching ?? []).map((u) => u.title_id).filter((id) => !order.includes(id));
  if (added.length > 0) setOrder([...order, ...added]);
  const items = data?.watching ?? [];
  const cards = [
    ...items,
    ...[...lastLogged.values()].filter(
      (u) =>
        (u.title_id === finished || pending.has(u.episode_id)) &&
        !items.some((i) => i.title_id === u.title_id),
    ),
  ].sort((a, b) => order.indexOf(a.title_id) - order.indexOf(b.title_id));

  const setPendingFor = (u: Episode, on: boolean) =>
    setPending((s) => {
      const next = new Set(s);
      if (on) next.add(u.episode_id);
      else next.delete(u.episode_id);
      return next;
    });
  const setLastFor = (u: Episode, episode: Episode | null) =>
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
    queryClient.invalidateQueries({ queryKey: keys.library() });
    await invalidateWatches(queryClient);
  };

  async function log(u: Episode) {
    if (pending.has(u.episode_id)) return;
    hapticSuccess();
    setPendingFor(u, true);
    bumpEpisodes(1);
    try {
      await logEpisodeWatch(u.episode_id, u.title_id);
      setLastFor(u, u);
      await settle();
      const week = queryClient.getQueryData<YourWeek>(keys.yourWeek());
      if (!week?.watching.some((w) => w.title_id === u.title_id)) setFinished(u.title_id);
    } catch {
      hapticFailure();
      bumpEpisodes(-1);
    }
    setPendingFor(u, false);
  }

  async function undo(u: Episode) {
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
  return { items, cards, pending, lastLogged, log, undo };
}

/**
 * Up next: one card per show being watched, with the episode's still, what it
 * is, and a labelled button that logs it. The card then moves on to the episode
 * after it, and an Undo grows in beside the button.
 *
 * `side` is the page's own side padding: the row runs to the screen's edges.
 */
export function UpNext({
  side,
  onCurrent,
}: {
  side: number;
  /** The show whose card is in front, as the row is swiped. */
  onCurrent?: (posterPath: string | null) => void;
}) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { items, cards, pending, lastLogged, log, undo } = useEpisodeLog();
  const ids = cards.map((u) => u.title_id).sort();
  const { data: progress } = useQuery({
    // Under `seriesPasses`, so every log and undo of an episode refreshes it.
    queryKey: [...keys.seriesPasses(), 'progress', ...ids],
    queryFn: () => getShowProgress(ids),
    enabled: ids.length > 0,
    placeholderData: (old) => old,
  });
  if (cards.length === 0) return null;
  const cardWidth = width - side * 2 - (cards.length === 1 ? 0 : 40);

  return (
    <View style={styles.section}>
      <ThemedText type="subtitle" accessibilityRole="header" style={{ paddingHorizontal: side }}>
        Up next
      </ThemedText>
      <FlatList
        data={cards}
        horizontal
        keyExtractor={(u) => u.title_id}
        showsHorizontalScrollIndicator={false}
        snapToInterval={cardWidth + CARD_GAP}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: side, gap: CARD_GAP }}
        onMomentumScrollEnd={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.x / (cardWidth + CARD_GAP));
          onCurrent?.(cards[Math.min(Math.max(i, 0), cards.length - 1)].poster_path);
        }}
        renderItem={({ item: u }) => {
          const prev = lastLogged.get(u.title_id);
          const done = !items.includes(u);
          return (
            <Card
              episode={u}
              width={cardWidth}
              progress={progress?.[u.title_id]}
              busy={done || pending.has(u.episode_id)}
              logged={prev && (done || prev.episode_id !== u.episode_id) ? prev : undefined}
              onLog={() => log(u)}
              onUndo={() => undo(u)}
              onOpen={() =>
                openTitle(router, { tmdbId: u.tmdb_id, mediaType: 'tv', name: u.title })
              }
            />
          );
        }}
      />
    </View>
  );
}

function Card({
  episode: u,
  width,
  progress,
  busy,
  logged,
  onLog,
  onUndo,
  onOpen,
}: {
  episode: Episode;
  width: number;
  /** Unknown until it loads; the card shows without it. */
  progress: { watched: number; total: number } | undefined;
  busy: boolean;
  /** The episode logged just before this one: what Undo takes back. */
  logged: Episode | undefined;
  onLog: () => void;
  onUndo: () => void;
  onOpen: () => void;
}) {
  const c = useTheme();
  const image =
    imageUrl(u.still_path, 'w780') ??
    imageUrl(u.backdrop_path, 'w780') ??
    imageUrl(u.poster_path, 'w342');
  return (
    <ThemedView type="backgroundElement" style={[styles.card, { width }]}>
      <PressScale
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${u.title}, ${episodeCode(u)}${u.episode_name ? `, ${u.episode_name}` : ''}`}
        accessibilityHint="Opens the show">
        {/* The same view for every episode, so the next still dissolves into it. */}
        <Image
          style={styles.still}
          source={{ uri: image ?? undefined }}
          contentFit="cover"
          transition={450}
        />
        <View style={styles.text}>
          <ThemedText type="label" numberOfLines={1}>
            {u.title}
          </ThemedText>
          <Animated.View key={u.episode_id} entering={FadeIn.duration(350)}>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {u.episode_name ? `${episodeCode(u)} · ${u.episode_name}` : episodeCode(u)}
            </ThemedText>
          </Animated.View>
          {/* Its height is there from the start, so the card doesn't jump. */}
          <View style={styles.progress}>
            {progress && progress.total > 0 && (
              <>
                <View style={styles.bar}>
                  <Progress share={progress.watched / progress.total} />
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  {progress.watched} of {progress.total}
                </ThemedText>
              </>
            )}
          </View>
        </View>
      </PressScale>
      <View style={styles.actions}>
        <Animated.View layout={LAYOUT} style={styles.logWrap}>
          <PressScale
            onPress={onLog}
            disabled={busy}
            style={styles.log}
            accessibilityRole="button"
            accessibilityState={{ busy }}
            accessibilityLabel={`Log ${episodeCode(u)} of ${u.title}`}>
            <Animated.View key={`${u.episode_id}${busy}`} entering={FadeIn.duration(200)}>
              <ThemedText type="label" style={{ color: AccentText }}>
                {busy ? `✓ Logged ${episodeCode(u)}` : `＋ Log ${episodeCode(u)}`}
              </ThemedText>
            </Animated.View>
          </PressScale>
        </Animated.View>
        {logged && (
          <Animated.View
            entering={ZoomIn.springify().damping(16).stiffness(240)}
            exiting={ZoomOut.duration(150)}>
            <PressScale
              onPress={onUndo}
              style={[styles.undo, { backgroundColor: c.backgroundSelected }]}
              accessibilityRole="button"
              accessibilityLabel={`Undo logging ${episodeCode(logged)} of ${u.title}`}>
              <IconSymbol name="arrow.uturn" size={18} tintColor={c.text} />
              <ThemedText type="smallBold">Undo</ThemedText>
            </PressScale>
          </Animated.View>
        )}
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.three },
  card: { borderRadius: 28, padding: 10, gap: Spacing.three },
  still: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 20,
    backgroundColor: PlaceholderBg,
  },
  text: { paddingHorizontal: Spacing.two, paddingTop: 12, gap: Spacing.half },
  progress: { height: 24, flexDirection: 'row', alignItems: 'center', gap: 12 },
  bar: { flex: 1 },
  actions: { flexDirection: 'row', gap: Spacing.two },
  logWrap: { flex: 1 },
  log: {
    height: 50,
    borderRadius: 25,
    backgroundColor: Accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undo: {
    height: 50,
    borderRadius: 25,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
});
