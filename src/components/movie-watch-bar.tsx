import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { PressScale } from '@/components/press-scale';
import { Pressable } from '@/components/pressable';
import { ThemedText } from '@/components/themed-text';
import { Accent, AccentText, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { hapticFailure, hapticSuccess, hapticUndo } from '@/lib/haptics';
import { keys } from '@/lib/keys';
import {
  getMovieWatches,
  logMovieWatch,
  removeMovieWatch,
  type MovieWatch,
} from '@/lib/watches';

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  });
}

/** The log button. Dimmed, with a spinner in it, while a write is in flight. */
export function WatchButton({
  label,
  accessibilityLabel = label,
  quiet,
  busy,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  /** Neutral instead of teal: another button above it is the main one. */
  quiet?: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  const c = useTheme();
  const color = quiet ? c.text : AccentText;
  return (
    <PressScale
      style={[
        styles.button,
        { backgroundColor: quiet ? c.backgroundElement : Accent },
        busy && styles.buttonBusy,
      ]}
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: busy, busy }}>
      <ThemedText type="label" numberOfLines={1} style={{ color }}>
        ＋ {label}
      </ThemedText>
      {busy && <ActivityIndicator color={color} style={styles.spinner} />}
    </PressScale>
  );
}

/** "Watched N× · last <date>   Undo last", shared by the movie and series bars. */
export function WatchSummary({
  count,
  lastAt,
  busy,
  onUndo,
  undoLabel,
}: {
  count: number;
  lastAt: string | null;
  busy: boolean;
  onUndo: () => void;
  undoLabel: string;
}) {
  if (count === 0) return null;
  return (
    <View style={styles.row}>
      <ThemedText type="small">
        Watched {count}×{lastAt ? ` · last ${formatDate(lastAt)}` : ''}
      </ThemedText>
      <Pressable
        onPress={onUndo}
        disabled={busy}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={undoLabel}
        accessibilityState={{ disabled: busy }}>
        <ThemedText type="small" themeColor="tint">
          Undo last
        </ThemedText>
      </Pressable>
    </View>
  );
}

export function MovieWatchBar({
  titleId,
  beside,
  below,
}: {
  titleId: string;
  /** Shares the button's row (the status). */
  beside?: ReactNode;
  /** Right under that row (the status menu). */
  below?: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  // A query rather than local state, so a watch logged from elsewhere on the
  // screen — rating the title, or marking it Completed (ADR 0024) — shows up.
  const key = keys.movieWatches(titleId);
  const watchesQ = useQuery({
    queryKey: key,
    queryFn: () => getMovieWatches(titleId),
  });
  const watches = watchesQ.data ?? [];

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: key });
    queryClient.invalidateQueries({ queryKey: keys.diary() });
    queryClient.invalidateQueries({ queryKey: keys.stats() });
    // logMovieWatch also promotes the title to Completed — refresh the status
    // chips on this screen and the Library list so both reflect it.
    queryClient.invalidateQueries({ queryKey: keys.libraryStatus(titleId) });
    queryClient.invalidateQueries({ queryKey: keys.library() });
  };

  // Optimistic: the count changes on the tap, the write follows, and a failed
  // write puts the list back.
  async function write(next: MovieWatch[], run: () => Promise<unknown>) {
    setBusy(true);
    await queryClient.cancelQueries({ queryKey: key });
    const prev = queryClient.getQueryData<MovieWatch[]>(key);
    queryClient.setQueryData(key, next);
    try {
      await run();
    } catch {
      queryClient.setQueryData(key, prev);
      hapticFailure();
    } finally {
      setBusy(false);
      invalidate();
    }
  }

  function log() {
    if (busy) return;
    hapticSuccess();
    void write(
      [{ id: 'pending', watched_at: new Date().toISOString() }, ...watches],
      async () => {
        const id = await logMovieWatch(titleId);
        // Swap in the real id, so an Undo before the refetch deletes the right row.
        queryClient.setQueryData<MovieWatch[]>(key, (w) =>
          w?.map((x) => (x.id === 'pending' ? { ...x, id } : x)),
        );
      },
    );
  }

  function undo() {
    if (busy || watches.length === 0) return;
    hapticUndo();
    void write(watches.slice(1), () => removeMovieWatch(watches[0].id));
  }

  return (
    <View style={styles.container}>
      <View style={styles.actions}>
        <WatchButton label="Log watch" busy={busy} onPress={log} />
        {beside}
      </View>
      {below}
      <WatchSummary
        count={watches.length}
        lastAt={watches[0]?.watched_at ?? null}
        busy={busy}
        onUndo={undo}
        undoLabel="Undo last watch"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  actions: { flexDirection: 'row', gap: Spacing.two },
  spinner: { position: 'absolute', right: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  button: {
    flexGrow: 3,
    minHeight: 50,
    paddingHorizontal: Spacing.three,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonBusy: { opacity: 0.6 },
});
