import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInUp,
  FadeOut,
  useAnimatedStyle,
  withSpring,
} from 'react-native-reanimated';

import { IconSymbol } from '@/components/icon-symbol';
import { ImpliedWatchNote, useImpliedWatch } from '@/components/implied-watch-note';
import { MovieWatchBar, WatchButton } from '@/components/movie-watch-bar';
import { PressScale } from '@/components/press-scale';
import { Pressable } from '@/components/pressable';
import { ThemedText } from '@/components/themed-text';
import { seriesPassesOptions, TvWatchBar } from '@/components/tv-watch-bar';
import { episodeCode, useEpisodeLog } from '@/components/up-next';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { hapticFailure, hapticTick, hapticUndo } from '@/lib/haptics';
import { keys } from '@/lib/keys';
import {
  getLibraryStatus,
  LIBRARY_STATUSES,
  removeFromLibrary,
  setLibraryStatus,
  type LibraryStatus,
} from '@/lib/library';
import type { MediaType, SeasonRow } from '@/lib/tmdb';
import type { UpNext } from '@/lib/your-week';

type Props = { titleId: string; tmdbId: number; mediaType: MediaType };

/**
 * What you can do with a title, in one row: log it (a movie's watch, a show's
 * next episode, or the whole series) and, beside it, its status in your
 * library. The status opens into its menu in place, under the row.
 */
export function TitleActions({
  seasons,
  name,
  ...title
}: Props & { seasons: SeasonRow[]; name: string }) {
  const [open, setOpen] = useState(false);
  const { pending, items, lastLogged, log, undo } = useEpisodeLog();
  const { data: status } = useStatus(title.titleId);
  const { data: passes } = useQuery({
    ...seriesPassesOptions(title.titleId, title.tmdbId, seasons),
    enabled: title.mediaType === 'tv' && seasons.length > 0,
  });
  const pill = <StatusPill titleId={title.titleId} open={open} onPress={() => setOpen(!open)} />;
  const menu = <StatusMenu {...title} open={open} onClose={() => setOpen(false)} />;

  if (title.mediaType === 'movie') {
    return <MovieWatchBar titleId={title.titleId} beside={pill} below={menu} />;
  }

  // The weekly list holds the ten shows watched last; any other one being
  // watched works out its next episode from its own episodes.
  const own = status === 'watching' && passes?.lastAt && passes.next;
  const next: UpNext | undefined =
    items.find((u) => u.title_id === title.titleId) ??
    (own
      ? {
          ...own,
          title_id: title.titleId,
          tmdb_id: title.tmdbId,
          title: name,
          poster_path: null,
          backdrop_path: null,
          episode_id: own.id,
          episode_name: own.name,
        }
      : undefined);
  const last = lastLogged.get(title.titleId);
  return (
    <TvWatchBar
      titleId={title.titleId}
      tmdbId={title.tmdbId}
      seasons={seasons}
      lead={
        next && (
          <WatchButton
            label={`Log ${episodeCode(next)}`}
            accessibilityLabel={`Log ${episodeCode(next)} of ${next.title}`}
            busy={pending.has(next.episode_id)}
            onPress={() => log(next)}
          />
        )
      }
      beside={pill}
      below={
        <>
          {menu}
          {last && last.episode_id !== next?.episode_id && (
            <Animated.View entering={FadeIn.duration(250)} style={styles.note}>
              <ThemedText type="small" themeColor="textSecondary">
                Logged {episodeCode(last)}
              </ThemedText>
              <Pressable
                onPress={() => undo(last)}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={`Undo logging ${episodeCode(last)} of ${last.title}`}>
                <ThemedText type="smallBold" themeColor="tint">
                  Undo
                </ThemedText>
              </Pressable>
            </Animated.View>
          )}
        </>
      }
    />
  );
}

/** The status and its menu alone, starting open: the tutorial's "Tap a status". */
export function StatusControl(title: Props) {
  const [open, setOpen] = useState(true);
  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <StatusPill titleId={title.titleId} open={open} onPress={() => setOpen(!open)} />
      </View>
      <StatusMenu {...title} open={open} onClose={() => setOpen(false)} />
    </View>
  );
}

function useStatus(titleId: string) {
  // Shared source of truth so logging a movie watch (which promotes the title
  // to Completed) can invalidate this key and change the status at once.
  return useQuery({
    queryKey: keys.libraryStatus(titleId),
    queryFn: () => getLibraryStatus(titleId),
  });
}

function StatusPill({
  titleId,
  open,
  onPress,
}: {
  titleId: string;
  open: boolean;
  onPress: () => void;
}) {
  const c = useTheme();
  const { data: status, isLoading } = useStatus(titleId);
  const label = LIBRARY_STATUSES.find((s) => s.value === status)?.label;
  const chevron = useAnimatedStyle(() => ({
    transform: [{ rotate: withSpring(open ? '180deg' : '0deg', { damping: 18, stiffness: 240 }) }],
  }));
  return (
    <PressScale
      onPress={() => {
        hapticTick();
        onPress();
      }}
      // Unknown is not "not in the library": a choice made over it could not be put back.
      disabled={status === undefined}
      style={[styles.pill, { backgroundColor: c.backgroundSelected }]}
      accessibilityRole="button"
      accessibilityLabel={isLoading ? 'Loading your status' : `Status: ${label ?? 'not in your library'}`}
      accessibilityState={{ expanded: open, busy: isLoading }}>
      {isLoading ? (
        <ActivityIndicator />
      ) : (
        <>
          <Animated.View key={label ?? 'none'} entering={FadeIn.duration(250)}>
            <ThemedText type="label">{label ?? 'Add'}</ThemedText>
          </Animated.View>
          <Animated.View style={chevron}>
            <IconSymbol name="chevron.down" size={18} tintColor={c.text} />
          </Animated.View>
        </>
      )}
    </PressScale>
  );
}

function StatusMenu({
  titleId,
  tmdbId,
  mediaType,
  open,
  onClose,
}: Props & { open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const c = useTheme();
  const [saving, setSaving] = useState(false);
  const implied = useImpliedWatch({ id: titleId, tmdbId, mediaType });
  const { data: status } = useStatus(titleId);

  /** `null` removes the title from the library. */
  async function choose(next: LibraryStatus | null) {
    if (saving || status === undefined) return;
    onClose();
    const previous = status;
    if (next === previous) return;
    queryClient.setQueryData(keys.libraryStatus(titleId), next); // optimistic
    if (next) hapticTick();
    else hapticUndo();
    setSaving(true);
    try {
      if (next) await setLibraryStatus(titleId, next);
      else await removeFromLibrary(titleId);
      queryClient.invalidateQueries({ queryKey: keys.library() });
      queryClient.invalidateQueries({ queryKey: keys.yourWeek() });
      // Removing deletes the library row, and the favorite flag lives on it.
      if (!next) queryClient.invalidateQueries({ queryKey: keys.favorite(titleId) });
      // Completed means watched (ADR 0024): fill in whatever isn't logged yet —
      // the movie's one watch, or a series' remaining aired episodes.
      if (next === 'completed') void implied.mark({ onlyIfUntouched: false });
    } catch {
      queryClient.setQueryData(keys.libraryStatus(titleId), previous); // revert on failure
      hapticFailure();
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {open && (
        <Animated.View
          entering={FadeInUp.duration(220)}
          exiting={FadeOut.duration(120)}
          accessibilityRole="menu"
          style={[styles.menu, { backgroundColor: c.backgroundElement }]}>
          {LIBRARY_STATUSES.map(({ value, label }) => (
            <Pressable
              key={value}
              onPress={() => choose(value)}
              style={[styles.item, value === status && { backgroundColor: c.backgroundSelected }]}
              accessibilityRole="menuitem"
              accessibilityLabel={label}
              accessibilityState={{ selected: value === status }}>
              <ThemedText type="label">{label}</ThemedText>
              {value === status && <IconSymbol name="checkmark" size={20} tintColor={c.tint} />}
            </Pressable>
          ))}
          {status && (
            <Pressable
              onPress={() => choose(null)}
              style={styles.item}
              accessibilityRole="menuitem"
              accessibilityLabel="Remove from library">
              <ThemedText type="label" themeColor="danger">
                Remove from library
              </ThemedText>
            </Pressable>
          )}
        </Animated.View>
      )}
      <ImpliedWatchNote note={implied.note} onUndo={implied.undo} />
    </>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  row: { flexDirection: 'row', gap: Spacing.two },
  note: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  pill: {
    minHeight: 50,
    // On its own (no log button) it fills the row; beside one it hugs its label.
    flexGrow: 1,
    borderRadius: 25,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  menu: { borderRadius: 24, padding: 6 },
  item: {
    minHeight: 48,
    borderRadius: 18,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
