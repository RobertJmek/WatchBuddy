import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { WatchButton, WatchSummary } from '@/components/movie-watch-bar';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { hapticFailure, hapticSuccess, hapticUndo } from '@/lib/haptics';
import { invalidateWatches, keys } from '@/lib/keys';
import { setLibraryStatus } from '@/lib/library';
import { fetchAllEpisodes, type EpisodeRow, type SeasonRow } from '@/lib/tmdb';
import {
  airedOnly,
  getEpisodeWatchCounts,
  getLastEpisodeWatchAt,
  logManyEpisodeWatches,
  seriesPasses,
  undoSeriesPass,
} from '@/lib/watches';

/**
 * "Log whole series": +1 watch on every aired episode, every press, so on a
 * series you've seen it is a rewatch and the counts go up (the same rule as
 * "Log whole season" and the season swipe). Then marks the series Completed,
 * as logging a movie does.
 *
 * Under it, the same "Watched N× · last <date> · Undo last" line as a movie.
 * N is read from the database — complete passes, the lowest watch count among
 * the aired episodes — so it shows for logs from earlier versions, other
 * visits and other devices too. Undo takes one pass off (the latest watch of
 * every aired episode); a series left with no complete pass goes back to
 * Watching, or to Watchlist when nothing at all is left watched.
 *
 * Both are optimistic: a whole series takes seconds to write, so N changes on
 * the tap and a failed write puts it back.
 */
export type Passes = {
  airedIds: string[];
  passes: number;
  lastAt: string | null;
  /**
   * Episodes seen at least once, by season number. Optional: a cache written by
   * a version before 0041 has none until it refetches.
   */
  watched?: Record<number, number>;
  /** What comes after the furthest episode seen, by the server's rule (0030). Optional: as above. */
  next?: EpisodeRow | null;
};

/** A full-series watch excludes "Specials" (season 0). */
const mainSeasons = (seasons: SeasonRow[]) =>
  seasons
    .map((s) => s.season_number)
    .filter((n) => n >= 1)
    .sort((a, b) => a - b);

/**
 * How many complete passes the viewer has through a series. One query for
 * every place that shows the count (this bar, the hold menu), so a log from
 * either shows in both.
 */
export function seriesPassesOptions(titleId: string, tmdbId: number, seasons: SeasonRow[]) {
  const seasonNumbers = mainSeasons(seasons);
  return {
    queryKey: keys.seriesPasses(titleId),
    queryFn: async (): Promise<Passes> => {
      const [all, counts, lastAt] = await Promise.all([
        fetchAllEpisodes(tmdbId, seasonNumbers),
        getEpisodeWatchCounts(titleId),
        getLastEpisodeWatchAt(titleId),
      ]);
      const aired = airedOnly(all);
      const airedIds = aired.map((e) => e.id);
      const at = (e: EpisodeRow) => e.season_number * 10000 + e.episode_number;
      const furthest = Math.max(0, ...all.filter((e) => counts.has(e.id)).map(at));
      const next =
        aired.filter((e) => at(e) > furthest).sort((a, b) => at(a) - at(b))[0] ?? null;
      const watched: Record<number, number> = {};
      for (const e of all) {
        watched[e.season_number] = (watched[e.season_number] ?? 0) + (counts.has(e.id) ? 1 : 0);
      }
      return { airedIds, passes: seriesPasses(airedIds, counts), lastAt, watched, next };
    },
    enabled: seasonNumbers.length > 0,
  };
}

export function TvWatchBar({
  titleId,
  tmdbId,
  seasons,
  lead,
  beside,
  below,
}: {
  titleId: string;
  tmdbId: number;
  seasons: SeasonRow[];
  /** The next episode's button: it takes the main place, Log whole series goes under. */
  lead?: ReactNode;
  beside?: ReactNode;
  below?: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const seasonNumbers = mainSeasons(seasons);
  const key = keys.seriesPasses(titleId);
  const passesQ = useQuery(seriesPassesOptions(titleId, tmdbId, seasons));

  // The season screen's +/− don't know this key; catch up on coming back.
  const { refetch } = passesQ;
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  const invalidate = () => {
    void invalidateWatches(queryClient);
    queryClient.invalidateQueries({ queryKey: keys.library() });
    queryClient.invalidateQueries({ queryKey: keys.libraryStatus(titleId) });
  };

  async function logSeries() {
    if (busy || seasonNumbers.length === 0) return;
    setBusy(true);
    setMessage(null);
    await queryClient.cancelQueries({ queryKey: key });
    const prev = queryClient.getQueryData<Passes>(key);
    try {
      // The query already holds the aired episodes; fetch only on a cold cache.
      const airedIds =
        prev?.airedIds ??
        airedOnly(await fetchAllEpisodes(tmdbId, seasonNumbers)).map((e) => e.id);
      if (airedIds.length === 0) {
        setMessage('No aired episodes yet');
        hapticFailure();
        return;
      }
      hapticSuccess();
      queryClient.setQueryData<Passes>(key, {
        ...prev,
        airedIds,
        passes: (prev?.passes ?? 0) + 1,
        next: null,
        lastAt: new Date().toISOString(),
      });
      await logManyEpisodeWatches(airedIds.map((id) => ({ id, title_id: titleId })));
      await setLibraryStatus(titleId, 'completed');
    } catch {
      queryClient.setQueryData(key, prev);
      setMessage("Couldn't log the episodes. Try again.");
      hapticFailure();
    } finally {
      setBusy(false);
      invalidate();
    }
  }

  async function undoPass() {
    const current = passesQ.data;
    if (busy || !current || current.passes === 0) return;
    setBusy(true);
    setMessage(null);
    hapticUndo();
    await queryClient.cancelQueries({ queryKey: key });
    queryClient.setQueryData<Passes>(key, { ...current, passes: current.passes - 1 });
    try {
      const left = await undoSeriesPass(titleId, current.airedIds);
      if (current.passes === 1) {
        await setLibraryStatus(titleId, left > 0 ? 'watching' : 'watchlist');
      }
    } catch {
      queryClient.setQueryData(key, current);
      setMessage("Couldn't undo. Try again.");
      hapticFailure();
    } finally {
      setBusy(false);
      invalidate();
    }
  }

  const whole = seasonNumbers.length > 0 && (
    <WatchButton label="Log whole series" quiet={!!lead} busy={busy} onPress={logSeries} />
  );
  return (
    <View style={styles.container}>
      <View style={styles.actions}>
        {lead || whole}
        {beside}
      </View>
      {below}
      {lead && whole && <View style={styles.actions}>{whole}</View>}
      <WatchSummary
        count={passesQ.data?.passes ?? 0}
        lastAt={passesQ.data?.lastAt ?? null}
        busy={busy}
        onUndo={undoPass}
        undoLabel="Undo one series watch"
      />
      {message && <ThemedText type="small">{message}</ThemedText>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  actions: { flexDirection: 'row', gap: Spacing.two },
});
