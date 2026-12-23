import DateTimePicker from '@react-native-community/datetimepicker';
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type FlatList,
  type ViewToken,
} from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';

import { EmptyState } from '@/components/empty-state';
import { IconSymbol } from '@/components/icon-symbol';
import { Pressable } from '@/components/pressable';
import { RowSkeleton } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { DiaryDayCard, titleKey } from '@/components/diary-day-card';
import { DiaryStrip } from '@/components/diary-strip';
import { ThemedView } from '@/components/themed-view';
import { Accent, AccentText, Spacing } from '@/constants/theme';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useTheme } from '@/hooks/use-theme';
import { hapticFailure, hapticSuccess } from '@/lib/haptics';
import {
  DIARY_PERIODS,
  rangeForPeriod,
  type DiaryPeriod,
} from '@/lib/diary-period';
import {
  calendarDays,
  dayLabel,
  diaryDays,
  groupDiary,
  localDayKey,
  type DiaryDay,
  type DiaryEntry,
} from '@/lib/diary-page';
import { keys } from '@/lib/keys';
import { getLibrary } from '@/lib/library';
import { getDiaryPage, updateWatchDay, type DiaryRange } from '@/lib/watches';
import { useBottomGap } from '@/hooks/use-bottom-gap';

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function formatDay(d: Date) {
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}


export default function DiaryScreen() {
  const bottomGap = useBottomGap();
  const c = useTheme();
  // Your week's "Watched this week" opens the Diary on this week (ADR 0040).
  const params = useLocalSearchParams<{ period?: string }>();
  const [period, setPeriod] = useState<DiaryPeriod>(params.period === 'week' ? 'week' : 'all');
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const term = useDebouncedValue(query.trim().toLowerCase(), 250);

  const toggleSearch = useCallback(() => {
    setSearching((s) => {
      if (s) setQuery('');
      return !s;
    });
  }, []);

  // Date-editing state: the entry whose watch day is being changed.
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<DiaryEntry | null>(null);

  const saveWatchDay = useCallback(
    async (entry: DiaryEntry, day: Date) => {
      setEditing(null);
      hapticSuccess();
      try {
        await updateWatchDay(entry.kind, entry.rows, day);
      } catch {
        // The picker is already closed, so this is the only place to say so.
        hapticFailure();
        Alert.alert("Couldn't change the date. Try again.");
      }
      // Either way: a batch can fail halfway, so show what actually landed.
      queryClient.invalidateQueries({ queryKey: keys.diary() });
      queryClient.invalidateQueries({ queryKey: keys.stats() });
    },
    [queryClient],
  );

  // Custom range state. Defaults to [start of this month, today].
  const today = startOfDay(new Date());
  const [customStart, setCustomStart] = useState<Date>(
    new Date(today.getFullYear(), today.getMonth(), 1),
  );
  const [customEnd, setCustomEnd] = useState<Date>(today);
  const [picking, setPicking] = useState<'start' | 'end' | null>(null);

  const range: DiaryRange =
    period === 'custom'
      ? {
          from: startOfDay(customStart).toISOString(),
          // `to` is exclusive, so add a day to make the end date inclusive.
          to: new Date(startOfDay(customEnd).getTime() + 86400000).toISOString(),
        }
      : rangeForPeriod(period);
  // Paged, and searched on the server, so the whole history is reachable
  // past PostgREST's 1000-row cap. The previous result stays up (dimmed)
  // while a new period or term loads.
  const {
    data,
    isLoading: loading,
    isPlaceholderData: stale,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: [...keys.diary(), period, range.from ?? null, range.to ?? null, term],
    queryFn: ({ pageParam }) => getDiaryPage({ ...range, search: term }, pageParam),
    initialPageParam: null as Parameters<typeof getDiaryPage>[1],
    getNextPageParam: (last) => last.nextCursor,
    placeholderData: keepPreviousData,
  });
  // Grouped across every loaded page, so a season logged over a page
  // boundary is still one entry.
  const days = useMemo(
    () => diaryDays(groupDiary(data?.pages.flatMap((p) => p.rows) ?? [])),
    [data],
  );
  const byDay = useMemo(() => new Map(days.map((d) => [d.key, d])), [days]);
  const newest = localDayKey(period === 'custom' ? customEnd : today);
  const oldest = days.at(-1)?.key;
  const calendar = useMemo(
    () => (oldest ? calendarDays(newest > days[0].key ? newest : days[0].key, oldest) : []),
    [newest, oldest, days],
  );

  // The Library already carries the viewer's scores; the Diary borrows them.
  const { data: library } = useQuery({ queryKey: keys.library(), queryFn: getLibrary });
  const ratings = useMemo(() => {
    const map = new Map<string, number>();
    for (const { title, myRating } of library ?? []) {
      if (title && myRating != null) {
        map.set(titleKey({ tmdbId: title.tmdb_id, mediaType: title.media_type }), myRating);
      }
    }
    return map;
  }, [library]);

  // The strip and the list follow each other. A tap wins until the next drag:
  // the scroll it starts passes other days, and the last ones can't reach the top.
  const listRef = useRef<FlatList<DiaryDay>>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [onTop, setOnTop] = useState<string | null>(null);
  const onViewable = useCallback(({ viewableItems }: { viewableItems: ViewToken<DiaryDay>[] }) => {
    if (viewableItems[0]) setOnTop(viewableItems[0].item.key);
  }, []);
  const valid = (day: string | null) => (day && byDay.has(day) ? day : null);
  const current = valid(picked) ?? valid(onTop) ?? days[0]?.key ?? null;
  const goTo = (day: string) => {
    setPicked(day);
    listRef.current?.scrollToIndex({
      index: days.findIndex((d) => d.key === day),
      animated: true,
    });
  };
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch]),
  );

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  }, [refetch]);

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: current ? dayLabel(current).month : 'Diary',
          headerRight: () => (
            <Pressable
              onPress={toggleSearch}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Search the diary">
              <IconSymbol
                name="magnifyingglass"
                size={20}
                tintColor={c.textSecondary}
              />
            </Pressable>
          ),
        }}
      />
      {searching && (
        <View style={styles.searchRow}>
          <TextInput
            style={[styles.searchInput, { color: c.text, backgroundColor: c.backgroundElement }]}
            placeholder="Search your diary"
            placeholderTextColor={c.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            returnKeyType="search"
            value={query}
            onChangeText={setQuery}
          />
          {(
            <Pressable
              style={styles.searchClear}
              hitSlop={8}
              onPress={toggleSearch}
              accessibilityRole="button"
              accessibilityLabel="Close search">
              <IconSymbol name="xmark" size={18} tintColor={c.textSecondary} />
            </Pressable>
          )}
        </View>
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        style={styles.chipBar}>
        {DIARY_PERIODS.map((p) => {
          const active = p.value === period;
          return (
            <Pressable
              key={p.value}
              onPress={() => setPeriod(p.value)}
              // The bar's own 8pt padding is the room this grows into.
              hitSlop={{ top: 8, bottom: 8 }}
              style={[
                styles.chip,
                { backgroundColor: c.backgroundSelected, borderColor: c.backgroundSelected },
                active && styles.chipActive,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}>
              <ThemedText
                type="small"
                style={active ? styles.chipTextActive : undefined}>
                {p.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </ScrollView>

      {period === 'custom' && (
        <View style={styles.customRow}>
          <Pressable
            style={[styles.dateField, { backgroundColor: c.backgroundElement }]}
            onPress={() => setPicking('start')}
            accessibilityRole="button"
            accessibilityLabel={`From ${formatDay(customStart)}`}>
            <ThemedText type="small" style={{ color: c.textSecondary }}>
              From
            </ThemedText>
            <ThemedText type="smallBold">{formatDay(customStart)}</ThemedText>
          </Pressable>
          <Pressable
            style={[styles.dateField, { backgroundColor: c.backgroundElement }]}
            onPress={() => setPicking('end')}
            accessibilityRole="button"
            accessibilityLabel={`To ${formatDay(customEnd)}`}>
            <ThemedText type="small" style={{ color: c.textSecondary }}>
              To
            </ThemedText>
            <ThemedText type="smallBold">{formatDay(customEnd)}</ThemedText>
          </Pressable>
        </View>
      )}

      {/* Android shows its own dialog; iOS renders inline, so we host it in a
          modal so it isn't pushed off-screen below the list. */}
      {picking &&
        Platform.OS === 'android' &&
        (() => {
          const field = picking;
          return (
            <DateTimePicker
              mode="date"
              value={field === 'start' ? customStart : customEnd}
              maximumDate={field === 'start' ? customEnd : today}
              minimumDate={field === 'end' ? customStart : undefined}
              onValueChange={(_, date) => {
                setPicking(null);
                const day = startOfDay(date);
                if (field === 'start') setCustomStart(day);
                else setCustomEnd(day);
              }}
              onDismiss={() => setPicking(null)}
            />
          );
        })()}

      {Platform.OS === 'ios' && (
        <Modal
          visible={!!picking}
          transparent
          animationType="fade"
          onRequestClose={() => setPicking(null)}>
          <Pressable
            dim={false}
            style={styles.backdrop}
            onPress={() => setPicking(null)}
            accessibilityRole="button"
            accessibilityLabel="Close date picker">
            <Pressable
              dim={false}
              style={[styles.sheet, { backgroundColor: c.background }]}
              onPress={(e) => e.stopPropagation()}>
              <DateTimePicker
                mode="date"
                display="inline"
                value={picking === 'end' ? customEnd : customStart}
                maximumDate={picking === 'end' ? today : customEnd}
                minimumDate={picking === 'end' ? customStart : undefined}
                onValueChange={(_, date) => {
                  const day = startOfDay(date);
                  if (picking === 'start') setCustomStart(day);
                  else setCustomEnd(day);
                }}
              />
              <Pressable
                style={styles.doneBtn}
                onPress={() => setPicking(null)}
                accessibilityRole="button">
                <ThemedText style={styles.doneText}>Done</ThemedText>
              </Pressable>
            </Pressable>
          </Pressable>
        </Modal>
      )}

      {/* Watch-day editor: Android uses the system dialog, iOS the same modal
          sheet pattern as the custom range picker above. */}
      {editing && Platform.OS === 'android' && (
        <DateTimePicker
          mode="date"
          value={new Date(editing.watched_at)}
          maximumDate={today}
          onValueChange={(_, date) => {
            const entry = editing;
            saveWatchDay(entry, startOfDay(date));
          }}
          onDismiss={() => setEditing(null)}
        />
      )}

      {Platform.OS === 'ios' && (
        <Modal
          visible={!!editing}
          transparent
          animationType="fade"
          onRequestClose={() => setEditing(null)}>
          <Pressable
            dim={false}
            style={styles.backdrop}
            onPress={() => setEditing(null)}
            accessibilityRole="button"
            accessibilityLabel="Close date picker">
            <Pressable
              dim={false}
              style={[styles.sheet, { backgroundColor: c.background }]}
              onPress={(e) => e.stopPropagation()}>
              {editing && (
                <DateTimePicker
                  mode="date"
                  display="inline"
                  value={new Date(editing.watched_at)}
                  maximumDate={today}
                  onValueChange={(_, date) => {
                    const entry = editing;
                    saveWatchDay(entry, startOfDay(date));
                  }}
                />
              )}
            </Pressable>
          </Pressable>
        </Modal>
      )}

      {!loading && !term && calendar.length > 0 && (
        <View style={styles.strip}>
          <DiaryStrip days={calendar} logged={byDay} selected={current} onSelect={goTo} />
          {/* The list goes under the strip softly instead of being cut by it. */}
          <LinearGradient
            pointerEvents="none"
            colors={[c.background, `${c.background}00`]}
            style={styles.fade}
          />
        </View>
      )}

      {loading ? (
        <View style={styles.skeletons}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <RowSkeleton key={i} />
          ))}
        </View>
      ) : (
        <Animated.FlatList
          ref={listRef}
          data={days}
          keyExtractor={(d) => d.key}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={VIEWABLE}
          onScrollBeginDrag={() => setPicked(null)}
          // A day further down isn't measured yet: get close, then land on it.
          onScrollToIndexFailed={({ index, averageItemLength }) => {
            listRef.current?.scrollToOffset({ offset: index * averageItemLength, animated: true });
            setTimeout(() => listRef.current?.scrollToIndex({ index, animated: true }), 250);
          }}
          style={stale ? styles.stale : undefined}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            isFetchingNextPage ? (
              <ActivityIndicator style={styles.footer} color={c.tint} />
            ) : null
          }
          itemLayoutAnimation={LinearTransition.duration(200)}
          contentContainerStyle={[styles.list, { paddingBottom: bottomGap }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={c.tint}
              colors={[c.tint]}
            />
          }
          ListEmptyComponent={
            term ? (
              <EmptyState
                icon="magnifyingglass"
                title={`No entries match “${query.trim()}”`}
                hint="Try a shorter title."
              />
            ) : (
              <EmptyState
                icon="book.closed"
                title={
                  period === 'all'
                    ? 'No watch history yet'
                    : 'Nothing in this period'
                }
                hint={
                  period === 'all'
                    ? 'Tick off episodes or log a movie to start your diary.'
                    : 'Try a wider period.'
                }
              />
            )
          }
          renderItem={({ item, index }) => (
            <Animated.View
              entering={FadeInDown.delay(Math.min(index, 12) * 30).duration(220)}>
              <DiaryDayCard day={item} ratings={ratings} onEdit={setEditing} />
            </Animated.View>
          )}
        />
      )}
    </ThemedView>
  );
}

// A sliver of a day at the top still counts as the day you're on.
const VIEWABLE = { itemVisiblePercentThreshold: 1 };

const styles = StyleSheet.create({
  container: { flex: 1 },
  // Never shrinks: a horizontal ScrollView gives up height first when the
  // keyboard squeezes the screen, which cut the chips in half.
  chipBar: { flexGrow: 0, flexShrink: 0 },
  searchRow: {
    justifyContent: 'center',
    marginHorizontal: Spacing.three,
    marginTop: Spacing.three,
  },
  searchInput: {
    borderRadius: Spacing.three,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.five + Spacing.two,
    paddingVertical: Spacing.three,
    fontSize: 16,
  },
  searchClear: { position: 'absolute', right: Spacing.three },
  chips: {
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  chip: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipActive: { backgroundColor: Accent, borderColor: Accent },
  chipTextActive: { color: AccentText },
  customRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
  },
  dateField: {
    flex: 1,
    gap: Spacing.half,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.two,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: Spacing.three,
  },
  sheet: {
    borderRadius: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  doneBtn: {
    alignSelf: 'flex-end',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: 999,
    backgroundColor: Accent,
  },
  doneText: { color: AccentText, fontWeight: '700' },
  strip: { zIndex: 1 },
  fade: { position: 'absolute', top: '100%', left: 0, right: 0, height: 24 },
  skeletons: { padding: Spacing.three, gap: Spacing.two },
  list: { padding: Spacing.three, paddingTop: Spacing.four, gap: Spacing.five },
  stale: { opacity: 0.5 },
  footer: { paddingVertical: Spacing.three },
});
