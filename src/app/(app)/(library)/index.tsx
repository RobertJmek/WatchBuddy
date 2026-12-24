import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { Ambient } from '@/components/ambient';
import { EmptyState } from '@/components/empty-state';
import { FilterChips } from '@/components/filter-chips';
import { IconSymbol } from '@/components/icon-symbol';
import { LibraryFilterSheet } from '@/components/library-filter-sheet';
import { PosterShelf, type PosterItem } from '@/components/poster-shelf';
import { Tip } from '@/components/tip';
import { Pressable } from '@/components/pressable';
import { ShelfSkeleton } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TopSafeAreaView } from '@/components/top-safe-area';
import { UpNext, yourWeekOptions } from '@/components/up-next';
import { Spacing, Type } from '@/constants/theme';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useTabBarSpace } from '@/hooks/use-tab-bar-space';
import { useTheme } from '@/hooks/use-theme';
import { getGenres } from '@/lib/genres';
import { getLibrary, LIBRARY_STATUSES, type MyLibraryEntry } from '@/lib/library';
import { invalidateWatches, keys } from '@/lib/keys';
import { openTitle } from '@/lib/navigation';
import {
  applyFilter,
  EMPTY_FILTER,
  filterToParams,
  genreOptions,
  isActive,
  yearBounds,
} from '@/lib/library-filter';
import { subscribeTabReset } from '@/lib/tab-reset';

function toPosterItem(e: MyLibraryEntry): PosterItem | null {
  if (!e.title) return null;
  return {
    key: e.id,
    tmdb_id: e.title.tmdb_id,
    media_type: e.title.media_type,
    title: e.title.title,
    poster_path: e.title.poster_path,
  };
}

function shelfItems(
  entries: MyLibraryEntry[],
  predicate: (e: MyLibraryEntry) => boolean,
) {
  return entries
    .filter(predicate)
    .map(toPosterItem)
    .filter((i): i is PosterItem => i !== null);
}

export default function LibraryScreen() {
  const router = useRouter();
  const c = useTheme();
  const barSpace = useTabBarSpace();
  // Deliberately no refetch-on-focus: every write that can change this list
  // already invalidates keys.library() (explore, movie-watch-bar, favorite-button,
  // library-status-bar, rating-bar, and a blanket invalidate in both importers),
  // so a blind refetch per tab focus just re-downloaded the whole library —
  // twice a visit, since backing out of a category focuses this screen again.
  // Pull-to-refresh covers "changed on another device".
  const {
    data: entries = [],
    isLoading: loading,
    error,
    refetch,
  } = useQuery({ queryKey: keys.library(), queryFn: getLibrary });

  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refetch(), invalidateWatches(queryClient)]);
    setRefreshing(false);
  }, [refetch, queryClient]);

  const { data: genres = [] } = useQuery({
    queryKey: keys.genres(),
    queryFn: getGenres,
    staleTime: Infinity,
  });

  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const term = useDebouncedValue(query.trim().toLowerCase(), 250);

  const [filter, setFilter] = useState(EMPTY_FILTER);
  const [filterOpen, setFilterOpen] = useState(false);
  const filtered = isActive(filter);

  function toggleSearch() {
    if (searching) setQuery('');
    setSearching(!searching);
  }

  const focused = useIsFocused();
  const listRef = useRef<ScrollView>(null);

  // Re-tapping the active Library tab is the screen's reset gesture: it closes
  // the (optional) inline search, drops any filter, and scrolls the shelves
  // back to the top. Guarded by focus so a plain tab switch leaves state alone.
  useEffect(() => {
    return subscribeTabReset('library', () => {
      if (!focused) return;
      if (searching) {
        setSearching(false);
        setQuery('');
      }
      setFilter(EMPTY_FILTER);
      listRef.current?.scrollTo({ y: 0, animated: true });
    });
  }, [focused, searching]);

  // Everything derived from the library is memoized, and the shelves carry
  // their own press handler, so `PosterShelf` (memoized too) can skip a render
  // entirely. That matters because opening the filter sheet is a `setState` on
  // *this* screen: without it, every tap on the filter icon re-filtered the
  // whole library and re-rendered every poster before the sheet could appear.

  // Search narrows every shelf at once, then the filter narrows what's left —
  // the two combine with AND. Shelves with no matches self-hide below.
  const visible = useMemo(() => {
    const searched = term
      ? entries.filter((e) => e.title?.title.toLowerCase().includes(term))
      : entries;
    return applyFilter(searched, filter);
  }, [entries, term, filter]);

  const openPoster = useCallback(
    (item: PosterItem) => {
      openTitle(router, {
        tmdbId: item.tmdb_id,
        mediaType: item.media_type,
        name: item.title,
      });
    },
    [router],
  );

  // One shelf per status (canonical order), then one for favorites. Favorites
  // used to be split into Movies/TV shelves; media type is a filter axis now,
  // which also matches the single Favorites shelf on the public profile.
  const shelves = useMemo(() => {
    const open = (params: Record<string, string>) => () =>
      router.push({
        pathname: '/library-section',
        // The filter travels into the category and is editable there, but
        // changes never come back — see library-filter.
        params: { ...params, ...filterToParams(filter) },
      });

    const statusShelves = LIBRARY_STATUSES.map(({ value, label }) => ({
      key: `status-${value}`,
      label,
      open: open({ status: value, label }),
      items: shelfItems(visible, (e) => e.status === value),
    }));

    const favoriteShelf = {
      key: 'favorites',
      label: 'Favorites',
      open: open({ favorite: 'true', label: 'Favorites' }),
      items: shelfItems(visible, (e) => e.is_favorite),
    };

    return [...statusShelves, favoriteShelf].filter((s) => s.items.length > 0);
  }, [visible, filter, router]);

  const narrowed = filtered || !!term;
  // The page takes the colour of the show in front in Up next, or of the newest
  // title when nothing is being watched.
  const { data: week } = useQuery(yourWeekOptions);
  const [front, setFront] = useState<string | null>(null);
  const ambient =
    front ?? week?.watching[0]?.poster_path ?? entries.find((e) => e.title)?.title?.poster_path;
  const genreNames = useMemo(
    () => new Map(genres.map((g) => [g.id, g.name])),
    [genres],
  );
  // Only the genres the library actually contains, most-used first — a chip
  // that can only ever return nothing is worse than no chip.
  const genreChoices = useMemo(
    () => genreOptions(entries, genres),
    [entries, genres],
  );
  const yearDomain = useMemo(() => yearBounds(entries), [entries]);
  const counts = useMemo(
    () => ({
      total: entries.filter((e) => e.title).length,
      shown: visible.filter((e) => e.title).length,
    }),
    [entries, visible],
  );

  return (
    <ThemedView style={styles.container}>
      <Ambient posterPath={ambient} />
      <TopSafeAreaView style={styles.safeArea}>
        <ThemedText type="meta" style={[styles.eyebrow, { color: c.textSecondary }]}>
          {(() => {
            const { total, shown } = counts;
            const noun = total === 1 ? 'title' : 'titles';
            // Say so when you're looking at a slice — a vanished shelf is
            // otherwise indistinguishable from an emptied one.
            return narrowed && shown !== total
              ? `${shown} of ${total} ${noun}`
              : `${total} ${noun}`;
          })()}
        </ThemedText>
        <View style={styles.headingRow}>
          <ThemedText type="title" style={styles.heading}>
            Library
          </ThemedText>
          <View style={styles.headerActions}>
            <Pressable
              onPress={toggleSearch}
              hitSlop={8}
              style={styles.searchBtn}
              accessibilityRole="button"
              accessibilityLabel="Search your library">
              <IconSymbol
                name="magnifyingglass"
                size={22}
                tintColor={c.textSecondary}
              />
            </Pressable>
            <Pressable
              onPress={() => setFilterOpen(true)}
              hitSlop={8}
              style={styles.searchBtn}
              accessibilityRole="button"
              accessibilityLabel={filtered ? 'Filters, active' : 'Filters'}
              accessibilityState={{ selected: filtered }}>
              <IconSymbol
                name="line.3.horizontal.decrease"
                size={22}
                tintColor={filtered ? c.tint : c.textSecondary}
              />
            </Pressable>
          </View>
        </View>

        {searching && (
          <View style={styles.inputRow}>
            <TextInput
              style={[styles.input, { color: c.text, backgroundColor: c.backgroundElement }]}
              placeholder="Search your library"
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
                style={styles.inputClear}
                hitSlop={8}
                onPress={toggleSearch}
                accessibilityRole="button"
                accessibilityLabel="Close search">
                <IconSymbol name="xmark" size={18} tintColor={c.textSecondary} />
              </Pressable>
            )}
          </View>
        )}

        <FilterChips
          filter={filter}
          genreNames={genreNames}
          onChange={setFilter}
        />

        <LibraryFilterSheet
          visible={filterOpen}
          onClose={() => setFilterOpen(false)}
          filter={filter}
          onApply={setFilter}
          genres={genreChoices}
          yearDomain={yearDomain}
        />

        {loading ? (
          <ScrollView contentContainerStyle={styles.list} scrollEnabled={false}>
            <ShelfSkeleton />
            <ShelfSkeleton />
            <ShelfSkeleton />
          </ScrollView>
        ) : (
          <ScrollView
            ref={listRef}
            style={styles.bleed}
            contentContainerStyle={[styles.list, styles.inset, { paddingBottom: barSpace }]}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={c.tint}
                colors={[c.tint]}
              />
            }>
            {/* A failed refresh keeps showing the cached shelves. */}
            {error && entries.length === 0 ? (
              <EmptyState
                icon="film"
                title="Couldn't load your library"
                hint="Pull to refresh, or sign out and back in."
              />
            ) : shelves.length === 0 ? (
              term ? (
                <EmptyState
                  icon="magnifyingglass"
                  title={`No titles match “${query.trim()}”`}
                  hint="Try a shorter title."
                />
              ) : filtered ? (
                <EmptyState
                  icon="line.3.horizontal.decrease"
                  title="No titles match your filter"
                  hint="Genres stack: a title has to carry every one you pick."
                />
              ) : (
                <EmptyState
                  icon="film"
                  title="Nothing here yet"
                  hint="Find something in Search and set a status."
                />
              )
            ) : (
              <>
              {!narrowed && (
                <View style={styles.bleed}>
                  <UpNext side={Spacing.three} onCurrent={setFront} />
                </View>
              )}
              <Tip id="hold-menu" text="Hold a poster for quick actions." />
              {shelves.map((s) => (
                <PosterShelf
                  key={s.key}
                  title={s.label}
                  items={s.items}
                  onPressItem={openPoster}
                  onPressHeader={s.open}
                />
              ))}
              </>
            )}
          </ScrollView>
        )}
      </TopSafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1, paddingHorizontal: Spacing.three },
  eyebrow: { marginTop: Spacing.three },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heading: { marginTop: Spacing.half, marginBottom: Spacing.two },
  searchBtn: { padding: Spacing.half },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  inputRow: { justifyContent: 'center', marginBottom: Spacing.two },
  input: {
    fontFamily: Type.body,
    borderRadius: 26,
    paddingLeft: 20,
    paddingRight: Spacing.five + Spacing.two,
    paddingVertical: Spacing.three,
    fontSize: 16,
  },
  inputClear: { position: 'absolute', right: Spacing.three },
  // Out of the page's side padding, so what scrolls sideways reaches the screen's
  // edges instead of being cut 16pt before them.
  bleed: { marginHorizontal: -Spacing.three },
  inset: { paddingHorizontal: Spacing.three },
  list: { gap: Spacing.four, paddingVertical: Spacing.two },
});
