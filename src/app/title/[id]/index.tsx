import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import {
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import { Pressable } from '@/components/pressable';
import { SwipeNav } from '@/components/swipe-nav';
import { FavoriteButton } from '@/components/favorite-button';
import { IconSymbol } from '@/components/icon-symbol';
import { RatingBar } from '@/components/rating-bar';
import { SeasonRow } from '@/components/season-row';
import { ReviewRow } from '@/components/review-row';
import { Skeleton } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { Overview } from '@/components/overview';
import { Progress } from '@/components/progress';
import { TitleHero } from '@/components/title-hero';
import { seriesPassesOptions } from '@/components/tv-watch-bar';
import { TitleActions } from '@/components/title-actions';
import { ThemedView } from '@/components/themed-view';
import { Hero, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { entityTypeFor, getTitleRatings } from '@/lib/ratings';
import { fetchAllEpisodes, titleQueryOptions, type MediaType } from '@/lib/tmdb';
import { keys } from '@/lib/keys';
import { markTipDone } from '@/lib/onboarding';
import { Tip } from '@/components/tip';
import { usePullToDismiss } from '@/lib/pull-to-dismiss';
import { useSessionLog } from '@/lib/use-session-log';
import { airedOnly, episodeTotal, logManyEpisodeWatches, removeEpisodeWatchesByIds } from '@/lib/watches';
import { useBottomGap } from '@/hooks/use-bottom-gap';

// Roughly the Save/Cancel row below the review composer, plus breathing room.
// Without it the keyboard stops flush against the input and swallows the very
// buttons you opened it to reach.
const COMPOSER_ACTIONS_HEIGHT = 72;

export default function TitleDetailScreen() {
  const bottomGap = useBottomGap();
  // Under half the screen, so the buttons below it are always in view.
  const heroHeight = Math.max(360, Math.min(useWindowDimensions().height * 0.5, 440));
  const router = useRouter();
  const c = useTheme();
  const dark = useColorScheme() === 'dark';
  const { id, type } = useLocalSearchParams<{
    id: string;
    type: MediaType;
    name?: string;
  }>();

  const titleQ = useQuery(titleQueryOptions(Number(id), type));
  const title = titleQ.data?.title ?? null;
  const seasons = titleQ.data?.seasons ?? [];
  const loading = titleQ.isLoading;
  // Never the raw error text (a PostgREST or network message) on screen.
  const error = titleQ.error ? "Couldn't load this title. Try again." : null;

  const ratingsQ = useQuery({
    queryKey: keys.titleRatings(title?.id),
    queryFn: () => getTitleRatings(entityTypeFor(title!.media_type), title!.id),
    enabled: !!title,
  });

  // Reached by the "See all" link and by a leftward swipe anywhere on the
  // screen (SwipeNav). The reviews screen has its own empty state, so the swipe
  // is available whenever the title is known — and disabled until then, so
  // it can't fire into nothing.
  const openReviews = useCallback(() => {
    if (!title) return;
    router.push({
      pathname: '/title/[id]/reviews',
      params: {
        id: String(title.tmdb_id),
        titleId: title.id,
        type: title.media_type,
        name: title.title,
      },
    });
  }, [router, title]);

  // This screen opens from the bottom (see `MODAL_ROUTES` in the root
  // layout); pulling it down closes it the same way — past the top on iOS,
  // from the backdrop on Android (`usePullToDismiss`).
  const dismiss = useCallback(() => router.back(), [router]);
  const { scrollHandler, atTop } = usePullToDismiss(dismiss);

  // Swipe a season row right to log it: one more watch of every aired episode
  // in it (a rewatch counts, like the season screen's "Log whole season").
  // Every swipe adds another; left undoes the latest one. Session-scoped,
  // keyed by season number — see ADR 0011. The row's swipe (11pt) activates
  // before this screen's SwipeNav, so a drag that starts on a season row is
  // the row's (ADR 0023).
  const queryClient = useQueryClient();
  const invalidateWatchData = () => {
    queryClient.invalidateQueries({ queryKey: keys.diary() });
    queryClient.invalidateQueries({ queryKey: keys.stats() });
    queryClient.invalidateQueries({ queryKey: keys.seriesPasses() });
  };
  const seasonLog = useSessionLog<string[]>(async (ids) => {
    await removeEpisodeWatchesByIds(ids);
    invalidateWatchData();
  });
  const logSeason = (tmdbId: number, seasonNumber: number) =>
    seasonLog.log(String(seasonNumber), async () => {
      const episodes = airedOnly(await fetchAllEpisodes(tmdbId, [seasonNumber]));
      // Nothing aired yet → nothing to log; throwing rolls the ✓ back.
      if (episodes.length === 0) throw new Error('no aired episodes');
      const ids = await logManyEpisodeWatches(
        episodes.map((e) => ({ id: e.id, title_id: e.title_id })),
      );
      invalidateWatchData();
      return ids;
    }, { repeat: true });

  // The same query as the actions' "Watched N×": one read, both move together.
  const watched = useQuery({
    ...seriesPassesOptions(title?.id ?? '', title?.tmdb_id ?? 0, seasons),
    enabled: title?.media_type === 'tv' && seasons.length > 0,
  }).data?.watched;
  const total = episodeTotal(seasons, title?.number_of_episodes ?? null);
  const seen = Object.entries(watched ?? {}).reduce(
    (sum, [season, n]) => (Number(season) >= 1 ? sum + n : sum),
    0,
  );
  const reviews = ratingsQ.data?.reviews ?? [];

  return (
    // Back is repeated here on purpose: the root layout's back-swipe wraps
    // this screen in a second SwipeNav, and with two nested, the outer one
    // never takes the drag (seen on Android). The inner one has to own both
    // directions.
    <SwipeNav
      onSwipeLeft={title ? openReviews : undefined}
      onSwipeRight={dismiss}
      // Android: pull down from the backdrop, never from the content below it.
      pullDown={{ onPull: dismiss, zoneHeight: heroHeight, atTop }}>
    <ThemedView style={styles.container}>
      <Stack.Screen
        options={{
          headerShown: true,
          headerTransparent: true,
          headerTitle: '',
          headerTintColor: Hero.headerTint,
          // White over the poster, then the theme's own once the page is over it.
          statusBarStyle:
            Platform.OS === 'android' ? (atTop || dark ? 'light' : 'dark') : undefined,
          // iOS puts its back button on glass. Android's is a bare white arrow,
          // lost over a white page once the poster has scrolled away.
          headerLeft:
            Platform.OS === 'android'
              ? () => (
                  <Pressable
                    onPress={dismiss}
                    hitSlop={8}
                    style={styles.back}
                    accessibilityRole="button"
                    accessibilityLabel="Go back">
                    <IconSymbol name="chevron.left" size={24} tintColor={Hero.headerTint} />
                  </Pressable>
                )
              : undefined,
          headerRight: title
            ? () => <FavoriteButton titleId={title.id} />
            : undefined,
        }}
      />
      {/*
        KeyboardAwareScrollView, not a plain ScrollView: RatingBar's review
        composer is an inline TextInput partway down this page, and on Android
        edge-to-edge the keyboard simply covers it (adjustResize is broken —
        see the review thread's KeyboardStickyView for the pinned-composer half
        of the same problem). This scrolls the focused input above the keyboard
        instead. `bottomOffset` keeps the Save/Cancel row under the input
        visible too, rather than lifting only the field itself.
      */}
      <KeyboardAwareScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomGap }]}
        bottomOffset={COMPOSER_ACTIONS_HEIGHT}
        onScroll={scrollHandler}>
        {loading && (
          <View style={{ gap: Spacing.two }}>
            <Skeleton style={{ width: '100%', height: heroHeight, borderRadius: 0 }} />
            <View style={{ padding: Spacing.three, gap: Spacing.two }}>
              <Skeleton style={{ height: 28, width: '65%' }} />
              <Skeleton style={{ height: 14, width: '40%' }} />
              <Skeleton style={{ height: 14, width: '90%' }} />
              <Skeleton style={{ height: 14, width: '85%' }} />
            </View>
          </View>
        )}
        {error && <ThemedText themeColor="danger" style={styles.error}>{error}</ThemedText>}

        {title && (
          <>
            <TitleHero title={title} episodes={total} community={ratingsQ.data ?? null} height={heroHeight} />

            {/* Body */}
            <View style={styles.body}>
              <TitleActions
                titleId={title.id}
                tmdbId={title.tmdb_id}
                mediaType={title.media_type}
                seasons={seasons}
              />

              {seen > 0 && total > 0 && (
                <View style={styles.progress}>
                  <View style={styles.progressBar}>
                    <Progress share={seen / total} />
                  </View>
                  <ThemedText type="small" themeColor="textSecondary">
                    {`${Math.min(seen, total)} of ${total} episodes`}
                  </ThemedText>
                </View>
              )}

              {title.overview ? <Overview text={title.overview} /> : null}

              <RatingBar
                titleId={title.id}
                tmdbId={title.tmdb_id}
                mediaType={title.media_type}
              />

              {seasons.length > 0 && (
                <View style={styles.seasons}>
                  <ThemedText type="subtitle">Seasons</ThemedText>
                  <Tip id="season-swipe" text="Swipe a season right to log all of it." />
                  {seasons
                    .slice()
                    .sort((a, b) => a.season_number - b.season_number)
                    .map((s) => {
                      const stack = seasonLog.logged.get(String(s.season_number));
                      return (
                        <SeasonRow
                          key={s.id}
                          season={s}
                          watched={watched?.[s.season_number]}
                          logged={
                            stack && { times: stack.length, pending: !!stack.at(-1)!.pending }
                          }
                          onLog={() => {
                            markTipDone('season-swipe');
                            logSeason(title.tmdb_id, s.season_number);
                          }}
                          onUndo={() => seasonLog.undo(String(s.season_number))}
                          onOpen={() =>
                            router.push({
                              pathname: '/season',
                              params: {
                                tmdbId: String(title.tmdb_id),
                                seasonNumber: String(s.season_number),
                                name: s.name ?? `Season ${s.season_number}`,
                                show: title.title,
                              },
                            })
                          }
                        />
                      );
                    })}
                </View>
              )}

              {reviews.length > 0 && (
                <View style={styles.reviews}>
                  {/* Always a way in: the swipe left is only a shortcut. */}
                  <Pressable
                    onPress={openReviews}
                    style={styles.reviewsHeader}
                    accessibilityRole="button"
                    accessibilityLabel="Reviews, see all">
                    <ThemedText type="subtitle">Reviews</ThemedText>
                    <View style={styles.seeAll}>
                      <ThemedText type="label" themeColor="textSecondary">
                        {reviews.length}
                      </ThemedText>
                      <IconSymbol name="chevron.right" size={18} tintColor={c.tint} />
                    </View>
                  </Pressable>
                  {reviews.slice(0, 3).map((r) => (
                    <ReviewRow key={r.userId} review={r} />
                  ))}
                </View>
              )}
            </View>
          </>
        )}
      </KeyboardAwareScrollView>
    </ThemedView>
    </SwipeNav>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingBottom: Spacing.six },
  back: {
    width: 36,
    height: 36,
    borderRadius: 18,
    marginRight: Spacing.two,
    backgroundColor: Hero.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { padding: Spacing.three, gap: Spacing.four },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  progressBar: { flex: 1 },
  reviews: { gap: 12 },
  reviewsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  seasons: { gap: Spacing.two, marginTop: Spacing.two },
  error: { marginTop: Spacing.six, textAlign: 'center' },
});
