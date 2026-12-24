import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { FlatList, StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { AmbientPage } from '@/components/ambient';
import { BarButton, BottomBar } from '@/components/bottom-bar';
import { IconSymbol } from '@/components/icon-symbol';
import { PressScale } from '@/components/press-scale';
import { Pressable } from '@/components/pressable';
import { Progress } from '@/components/progress';
import { RowSkeletonList } from '@/components/skeleton';
import { SwipeToLogRow } from '@/components/swipe-to-log-row';
import { ThemedText } from '@/components/themed-text';
import { Accent, AccentText, PlaceholderBg, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { hapticFailure, hapticSuccess, hapticTick, hapticUndo } from '@/lib/haptics';
import { calendarDate } from '@/lib/stats';
import { fetchSeason, imageUrl, titleQueryOptions, type EpisodeRow } from '@/lib/tmdb';
import { invalidateWatches } from '@/lib/keys';
import {
  airedOnly,
  getEpisodeWatchCounts,
  logEpisodeWatch,
  logManyEpisodeWatches,
  removeOneEpisodeWatch,
} from '@/lib/watches';

/** "Jan 20, 2008 · 59 min", from whichever of the two the catalog has. */
function episodeMeta(ep: EpisodeRow) {
  return [
    ep.air_date &&
      calendarDate(ep.air_date).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
    ep.runtime && `${ep.runtime} min`,
  ]
    .filter(Boolean)
    .join(' · ');
}

export default function SeasonScreen() {
  const { tmdbId, seasonNumber, name, show } = useLocalSearchParams<{
    tmdbId: string;
    seasonNumber: string;
    name?: string;
    /** The series' own name. */
    show?: string;
  }>();

  const queryClient = useQueryClient();
  const [episodes, setEpisodes] = useState<EpisodeRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});

  // On the device already: the show's page is where this one opens from.
  const { data: detail } = useQuery(titleQueryOptions(Number(tmdbId), 'tv'));
  const poster =
    detail?.seasons.find((s) => s.season_number === Number(seasonNumber))?.poster_path ??
    detail?.title.poster_path;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seasonBusy, setSeasonBusy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const eps = await fetchSeason(Number(tmdbId), Number(seasonNumber));
        const map =
          eps.length > 0
            ? await getEpisodeWatchCounts(eps[0].title_id)
            : new Map<string, number>();
        if (!active) return;
        setEpisodes(eps);
        setCounts(Object.fromEntries(map));
      } catch {
        if (active) setError("Couldn't load this season. Try again.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [tmdbId, seasonNumber]);

  function bump(id: string, delta: number) {
    setCounts((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + delta) }));
  }

  async function addWatch(ep: EpisodeRow) {
    bump(ep.id, +1);
    hapticTick();
    try {
      await logEpisodeWatch(ep.id, ep.title_id);
      invalidateWatches(queryClient);
    } catch {
      bump(ep.id, -1);
      hapticFailure();
    }
  }

  async function removeWatch(ep: EpisodeRow) {
    if ((counts[ep.id] ?? 0) === 0) return;
    bump(ep.id, -1);
    hapticUndo();
    try {
      await removeOneEpisodeWatch(ep.id);
      invalidateWatches(queryClient);
    } catch {
      bump(ep.id, +1);
      hapticFailure();
    }
  }

  // A whole-season log covers only what has aired (see `isAired`); a single
  // episode's Log is still yours to press on anything. Halfway through, it logs
  // what is left; before the first episode or after the last, all of it.
  const aired = airedOnly(episodes);
  const left = aired.filter((e) => !counts[e.id]);
  const partly = left.length > 0 && left.length < aired.length;
  const batch = partly ? left : aired;
  const batchLabel = partly
    ? `Log the ${left.length === 1 ? 'episode' : `${left.length} episodes`} left`
    : left.length === 0 && aired.length > 0
      ? 'Log whole season again'
      : 'Log whole season';

  async function logWholeSeason() {
    if (seasonBusy || batch.length === 0) return;
    setSeasonBusy(true);
    hapticSuccess();
    setCounts((c) => {
      const next = { ...c };
      for (const e of batch) next[e.id] = (next[e.id] ?? 0) + 1;
      return next;
    });
    try {
      await logManyEpisodeWatches(batch.map((e) => ({ id: e.id, title_id: e.title_id })));
      invalidateWatches(queryClient);
    } catch {
      setCounts((c) => {
        const next = { ...c };
        for (const e of batch) next[e.id] = Math.max(0, (next[e.id] ?? 0) - 1);
        return next;
      });
      hapticFailure();
    } finally {
      setSeasonBusy(false);
    }
  }

  const nextUp = left[0]?.id;
  const watchedCount = episodes.filter((e) => (counts[e.id] ?? 0) > 0).length;

  return (
    <AmbientPage posterPath={poster} options={{ title: name ?? 'Season' }}>
      {loading ? (
        <RowSkeletonList />
      ) : error ? (
        <ThemedText themeColor="danger" style={styles.error}>
          {error}
        </ThemedText>
      ) : (
        <>
          <View style={styles.header}>
            <Image
              style={styles.poster}
              source={{ uri: imageUrl(poster ?? null, 'w185') ?? undefined }}
              contentFit="cover"
              transition={150}
            />
            <View style={styles.about}>
              <ThemedText type="subtitle" numberOfLines={2}>
                {show ?? detail?.title.title}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {`${watchedCount} of ${episodes.length} episodes`}
              </ThemedText>
              <Progress share={episodes.length ? watchedCount / episodes.length : 0} />
            </View>
          </View>
          <FlatList
            data={episodes}
            keyExtractor={(e) => e.id}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => (
              <Episode
                ep={item}
                n={counts[item.id] ?? 0}
                next={item.id === nextUp}
                onLog={() => addWatch(item)}
                onUndo={() => removeWatch(item)}
              />
            )}
          />
          <BottomBar divided>
            <BarButton
              title={`＋ ${batchLabel}`}
              accessibilityLabel={batchLabel}
              // One teal button at a time: the next episode's Log.
              secondary
              onPress={logWholeSeason}
              busy={seasonBusy}
              disabled={aired.length === 0}
            />
          </BottomBar>
        </>
      )}
    </AmbientPage>
  );
}

/**
 * One episode. Not watched: a Log button, teal on the next one up. Watched: how
 * many times, between a minus and a plus. A swipe right logs, left takes back.
 */
function Episode({
  ep,
  n,
  next,
  onLog,
  onUndo,
}: {
  ep: EpisodeRow;
  n: number;
  next: boolean;
  onLog: () => void;
  onUndo: () => void;
}) {
  const c = useTheme();
  const num = ep.episode_number;
  const seen = n > 0;
  // The swipe's two directions, on a focusable element of the row (ADR 0018).
  const actions = {
    accessibilityActions: seen
      ? [
          { name: 'log', label: 'Log episode' },
          { name: 'undo', label: 'Undo' },
        ]
      : [{ name: 'log', label: 'Log episode' }],
    onAccessibilityAction: ({ nativeEvent }: { nativeEvent: { actionName: string } }) => {
      if (nativeEvent.actionName === 'log') onLog();
      else if (nativeEvent.actionName === 'undo') onUndo();
    },
  };
  return (
    // An opaque row background keeps the reveal from bleeding through.
    <SwipeToLogRow
      onLog={onLog}
      logLabel="Log episode"
      onUndo={seen ? onUndo : undefined}>
      <View style={[styles.row, { backgroundColor: c.backgroundElement }]}>
        <Image
          style={[
            styles.still,
            { backgroundColor: c.backgroundSelected },
            seen && styles.seen,
          ]}
          source={{ uri: imageUrl(ep.still_path, 'w300') ?? undefined }}
          contentFit="cover"
          transition={150}
        />
        <View style={styles.rowText}>
          <ThemedText
            type="smallBold"
            themeColor={seen ? 'textSecondary' : 'text'}
            numberOfLines={2}>
            {num}. {ep.name ?? 'Episode'}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
            {episodeMeta(ep)}
          </ThemedText>
        </View>
        {seen ? (
          <Animated.View
            entering={ZoomIn.springify().damping(18).stiffness(260)}
            style={[styles.stepper, { backgroundColor: c.backgroundSelected }]}>
            <Pressable
              onPress={onUndo}
              style={styles.step}
              hitSlop={{ top: 6, bottom: 6, left: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`Remove one watch of episode ${num}`}>
              <ThemedText type="label" themeColor="textSecondary">
                −
              </ThemedText>
            </Pressable>
            <View
              accessible
              accessibilityLabel={`Episode ${num}, watched ${n === 1 ? 'once' : `${n} times`}`}>
              {n === 1 ? (
                <IconSymbol name="checkmark" size={18} tintColor={c.tint} />
              ) : (
                <ThemedText type="smallBold" themeColor="tint">
                  ×{n}
                </ThemedText>
              )}
            </View>
            <Pressable
              onPress={onLog}
              style={styles.step}
              hitSlop={{ top: 6, bottom: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`Log episode ${num} again`}
              {...actions}>
              <ThemedText type="label" themeColor="textSecondary">
                +
              </ThemedText>
            </Pressable>
          </Animated.View>
        ) : (
          <PressScale
            onPress={onLog}
            hitSlop={6}
            style={[
              styles.log,
              { backgroundColor: next ? Accent : c.backgroundSelected },
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Log episode ${num}${ep.name ? `, ${ep.name}` : ''}`}
            {...actions}>
            <ThemedText type="smallBold" style={{ color: next ? AccentText : c.text }}>
              ＋ Log
            </ThemedText>
          </PressScale>
        )}
      </View>
    </SwipeToLogRow>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 12,
  },
  poster: { width: 64, height: 96, borderRadius: 14, backgroundColor: PlaceholderBg },
  about: { flex: 1, gap: Spacing.two },
  list: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    gap: Spacing.three,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 24,
  },
  still: { width: 104, height: 60, borderRadius: 14 },
  seen: { opacity: 0.55 },
  rowText: { flex: 1, gap: Spacing.half },
  log: {
    height: 38,
    borderRadius: 19,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepper: { height: 38, borderRadius: 19, flexDirection: 'row', alignItems: 'center' },
  step: { width: 34, height: 38, alignItems: 'center', justifyContent: 'center' },
  error: { margin: Spacing.three },
});
