import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { IconSymbol } from '@/components/icon-symbol';
import { Pressable } from '@/components/pressable';
import { Progress } from '@/components/progress';
import { SwipeToLogRow } from '@/components/swipe-to-log-row';
import { ThemedText } from '@/components/themed-text';
import { Accent, AccentText, PlaceholderBg, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { plural } from '@/lib/format';
import { imageUrl, type SeasonRow as Season } from '@/lib/tmdb';

/**
 * One season on a series' page: its poster, how much of it is watched, and a
 * swipe right that logs all of it. What was logged here can be taken back from
 * its check, or with a swipe left.
 */
export function SeasonRow({
  season: s,
  watched = 0,
  logged,
  onOpen,
  onLog,
  onUndo,
}: {
  season: Season;
  /** Episodes of it seen at least once. */
  watched?: number;
  /** Logged from this row since the page opened. */
  logged?: { times: number; pending: boolean };
  onOpen: () => void;
  onLog: () => void;
  onUndo: () => void;
}) {
  const c = useTheme();
  const name = s.name ?? `Season ${s.season_number}`;
  const total = s.episode_count ?? 0;
  const seen = Math.min(watched, total || watched);
  const done = total > 0 && seen === total;
  const detail =
    seen === 0
      ? total > 0
        ? plural(total, 'episode')
        : ''
      : total > 0
        ? `${seen} of ${total}`
        : `${seen} watched`;

  return (
    <SwipeToLogRow
      longLog
      logLabel="Log season"
      onLog={onLog}
      onUndo={logged ? onUndo : undefined}>
      <Pressable
        style={[styles.row, { backgroundColor: c.backgroundElement }]}
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={
          seen > 0 && total > 0
            ? `${name}, ${seen} of ${total} episodes watched`
            : [name, detail].filter(Boolean).join(', ')
        }
        // The swipe's two directions, on the focusable row (ADR 0018): a screen
        // reader can't perform a pan.
        accessibilityActions={
          logged
            ? [
                { name: 'log', label: 'Log season again' },
                { name: 'undo', label: 'Undo last season log' },
              ]
            : [{ name: 'log', label: 'Log season' }]
        }
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === 'log') onLog();
          else if (nativeEvent.actionName === 'undo') onUndo();
        }}>
        <Image
          style={styles.poster}
          source={{ uri: imageUrl(s.poster_path, 'w185') ?? undefined }}
          contentFit="cover"
          transition={150}
        />
        <View style={styles.text}>
          <View style={styles.line}>
            <ThemedText type="label" numberOfLines={1} style={styles.name}>
              {name}
            </ThemedText>
            {done && !logged && (
              <IconSymbol name="checkmark" size={18} tintColor={c.tint} />
            )}
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {detail}
          </ThemedText>
          {seen > 0 && total > 0 && <Progress share={seen / total} />}
        </View>
        {logged && (
          // Its own Pressable: tapping the ✓ undoes the latest log instead of
          // opening the season. Dimmed until that write lands.
          <Pressable
            style={[styles.logged, logged.pending && styles.pending]}
            hitSlop={8}
            onPress={onUndo}
            accessibilityRole="button"
            accessibilityLabel={
              logged.times > 1
                ? `Logged ${logged.times} times. Undo the last one`
                : 'Undo this season log'
            }
            accessibilityState={{ busy: logged.pending }}>
            {logged.times > 1 && (
              <ThemedText type="smallBold" themeColor="tint">
                ×{logged.times}
              </ThemedText>
            )}
            <View style={styles.check}>
              <IconSymbol name="checkmark" size={16} tintColor={AccentText} />
            </View>
          </Pressable>
        )}
        <IconSymbol name="chevron.right" size={18} tintColor={c.textSecondary} />
      </Pressable>
    </SwipeToLogRow>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    paddingRight: Spacing.three,
    borderRadius: 24,
  },
  poster: { width: 48, height: 72, borderRadius: 14, backgroundColor: PlaceholderBg },
  text: { flex: 1, gap: Spacing.one },
  line: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  name: { flexShrink: 1 },
  logged: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  pending: { opacity: 0.55 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: Accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
