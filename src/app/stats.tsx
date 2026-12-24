import { useQuery } from '@tanstack/react-query';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
} from 'react-native-reanimated';

import { Ambient } from '@/components/ambient';
import { BarButton } from '@/components/bottom-bar';
import { ColumnChart } from '@/components/column-chart';
import { EmptyState } from '@/components/empty-state';
import { PosterShelf, type PosterItem } from '@/components/poster-shelf';
import { Progress } from '@/components/progress';
import { SegmentedControl } from '@/components/segmented-control';
import { Skeleton } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing, Type } from '@/constants/theme';
import { useBottomGap } from '@/hooks/use-bottom-gap';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth-context';
import { plural, watchTime } from '@/lib/format';
import { keys } from '@/lib/keys';
import { openTitle } from '@/lib/navigation';
import { getUserRatings } from '@/lib/ratings';
import { getStats, type Stats } from '@/lib/stats';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const rise = (step: number) => FadeInDown.duration(450).delay(step * 80).easing(EASE_OUT);
const number = (n: number) => n.toLocaleString('en-US');

/**
 * Your statistics: the time first, then the charts and habits, then the lists.
 * Every number comes from the `get_stats` RPC (ADR 0010).
 */
export default function StatsScreen() {
  const bottomGap = useBottomGap();
  const router = useRouter();
  const myId = useAuth().session?.user.id;
  const { data: stats, isError, refetch } = useQuery({
    queryKey: keys.stats(),
    queryFn: () => getStats(),
  });
  const { data: rated, refetch: refetchRated } = useQuery({
    queryKey: keys.ratingsBy(myId, 'ratings', 'highest', 10),
    queryFn: () => getUserRatings(myId!, { sort: 'highest', limit: 10 }),
    enabled: !!myId,
  });

  useFocusEffect(
    useCallback(() => {
      refetch();
      if (myId) refetchRated();
    }, [refetch, refetchRated, myId]),
  );

  const best = useMemo<PosterItem[]>(
    () =>
      (rated?.items ?? []).map((r) => ({ ...r.title, key: r.ratingId, score: r.value })),
    [rated],
  );
  const openPoster = useCallback(
    (item: PosterItem) =>
      openTitle(router, { tmdbId: item.tmdb_id, mediaType: item.media_type, name: item.title }),
    [router],
  );

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ headerShown: true, headerTitle: 'Statistics' }} />
      <ScrollView contentContainerStyle={{ paddingBottom: bottomGap }}>
        {/* Scrolls away with the page: this screen has its own solid header. */}
        <Ambient posterPath={best[0]?.poster_path} />
        <View style={styles.content}>
          {stats ? (
            stats.distinctTitles === 0 && stats.rating.count === 0 ? (
              <EmptyState
                icon="film"
                title="No stats yet"
                hint="Log a movie or an episode and your numbers show up here."
              />
            ) : (
              <Numbers stats={stats} best={best} onOpen={openPoster} />
            )
          ) : isError ? (
            <>
              <ThemedText themeColor="textSecondary">
                {"Couldn't load your statistics. Check your connection and try again."}
              </ThemedText>
              <BarButton title="Try again" secondary onPress={() => void refetch()} />
            </>
          ) : (
            <>
              <Skeleton style={styles.heroSkeleton} />
              <Skeleton style={styles.chartSkeleton} />
              <Skeleton style={styles.chartSkeleton} />
            </>
          )}
        </View>
      </ScrollView>
    </ThemedView>
  );
}

function Numbers({
  stats,
  best,
  onOpen,
}: {
  stats: Stats;
  best: PosterItem[];
  onOpen: (item: PosterItem) => void;
}) {
  const { mediaSplit: split, patterns: p, rating } = stats;
  const splitTotal = split.movies + split.tv;
  const movieShare = Math.round((split.movies / Math.max(1, splitTotal)) * 100);
  const facts: [value: string, label: string, spoken: string][] = [];
  if (p.currentStreak > 0) {
    const days = plural(p.currentStreak, 'day');
    facts.push([days, 'Current streak', `Current streak: ${days}`]);
  }
  if (p.longestStreak > 0) {
    const days = plural(p.longestStreak, 'day');
    facts.push([days, 'Longest streak', `Longest streak: ${days}`]);
  }
  if (p.busiestWeekday) {
    facts.push([p.busiestWeekday, 'Busiest day', `Busiest day: ${p.busiestWeekday}`]);
  }
  if (p.busiestMonth) {
    const { label, count } = p.busiestMonth;
    facts.push([label, `Busiest month, ${number(count)}`, `Busiest month: ${label}, ${number(count)}`]);
  }
  if (p.biggestDay) {
    const { label, count } = p.biggestDay;
    facts.push([number(count), `Biggest day, ${label}`, `Biggest day: ${number(count)} on ${label}`]);
  }
  if (stats.mostRewatched) {
    const { name, times } = stats.mostRewatched;
    facts.push([name, `Most rewatched, ${times} times`, `Most rewatched: ${name}, ${times} times`]);
  }

  return (
    <>
      <Hero stats={stats} />

      {stats.monthly.some((m) => m.count > 0) && (
        <Section title="Last 12 months" step={1}>
          <ColumnChart
            testID="chart-months"
            columns={stats.monthly}
            readout={(m) => [number(m.count), `${m.count === 1 ? 'watch' : 'watches'} in ${m.label}`]}
          />
        </Section>
      )}

      {facts.length > 0 && (
        <Animated.View entering={rise(2)} style={styles.section}>
          <ThemedText type="subtitle" accessibilityRole="header">
            Habits
          </ThemedText>
          <View style={styles.tiles}>
            {facts.map(([value, label, spoken]) => (
              <ThemedView
                key={label}
                type="backgroundElement"
                style={styles.tile}
                accessible
                accessibilityLabel={spoken}>
                <ThemedText style={styles.tileValue} numberOfLines={2}>
                  {value}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {label}
                </ThemedText>
              </ThemedView>
            ))}
          </View>
        </Animated.View>
      )}

      {rating.count > 0 && (
        <Section title="Ratings" step={3}>
          <View
            style={styles.average}
            accessible
            accessibilityLabel={`Average rating: ${rating.average?.toFixed(1)} from ${plural(rating.count, 'rating')}`}>
            <ThemedText style={styles.averageValue}>{rating.average?.toFixed(1)}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              average of {plural(rating.count, 'rating')}
            </ThemedText>
          </View>
          <ColumnChart
            testID="chart-ratings"
            columns={rating.distribution.slice(1).map((count, i) => ({ label: String(i + 1), count }))}
            readout={(r) => [number(r.count), `${r.count === 1 ? 'title' : 'titles'} rated ${r.label}`]}
          />
        </Section>
      )}

      <PosterShelf title="Highest rated" items={best} onPressItem={onOpen} showCount={false} />

      <Bars title="Top genres" rows={stats.topGenres.map((g) => [g.name, g.count])} />
      <Bars
        title="Average by genre"
        max={10}
        rows={stats.ratingByGenre.map((g) => [g.name, g.avg])}
        format={(n) => n.toFixed(1)}
      />

      {splitTotal > 0 && (
        <Section title="Movies and TV">
          <View accessible accessibilityLabel={`Movies ${movieShare}%, TV ${100 - movieShare}%`}>
            <Split movies={split.movies} tv={split.tv} movieShare={movieShare} />
          </View>
        </Section>
      )}

      <Ranking title="Top directors" rows={stats.topDirectors} />
      <Ranking title="Top actors" rows={stats.topActors} />
      <Bars title="Library by status" rows={stats.libraryStatus.map((s) => [s.label, s.count])} />
      <Bars title="Top networks" rows={stats.topNetworks.map((n) => [n.name, n.count])} />
      <Bars title="By decade" rows={stats.decades.map((d) => [d.label, d.count])} />
      <Bars title="By language" rows={stats.languages.map((l) => [l.label, l.count])} />
    </>
  );
}

/** The switch changes only these two lines; everything below is all time. */
function Hero({ stats }: { stats: Stats }) {
  const [range, setRange] = useState<'all' | 'year'>('all');
  const { minutes, episodes, movies } =
    range === 'year'
      ? stats.thisYear
      : {
          minutes: stats.totalMinutes,
          episodes: stats.totalEpisodeWatches,
          movies: stats.totalMovieWatches,
        };
  const counts = [plural(episodes, 'episode'), plural(movies, 'movie')];
  if (range === 'all') counts.push(plural(stats.distinctTitles, 'title'));
  return (
    <Animated.View entering={rise(0)} style={styles.hero}>
      <Animated.View key={range} entering={FadeIn.duration(250)}>
        <ThemedText
          style={styles.heroValue}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}>
          {watchTime(minutes)}
        </ThemedText>
        <ThemedText themeColor="textSecondary">{counts.join(', ')}</ThemedText>
      </Animated.View>
      <SegmentedControl
        segments={[
          { key: 'all', label: 'All time' },
          { key: 'year', label: String(new Date().getFullYear()) },
        ]}
        value={range}
        onChange={setRange}
      />
    </Animated.View>
  );
}

function Section({
  title,
  step,
  children,
}: {
  title: string;
  /** Its turn in the entrance; the sections further down are off screen anyway. */
  step?: number;
  children: ReactNode;
}) {
  return (
    <Animated.View entering={step ? rise(step) : undefined} style={styles.section}>
      <ThemedText type="subtitle" accessibilityRole="header">
        {title}
      </ThemedText>
      <ThemedView type="backgroundElement" style={styles.card}>
        {children}
      </ThemedView>
    </Animated.View>
  );
}

function Bars({
  title,
  rows,
  max = Math.max(1, ...rows.map(([, value]) => value)),
  format = number,
}: {
  title: string;
  rows: [label: string, value: number][];
  max?: number;
  format?: (n: number) => string;
}) {
  if (rows.length === 0) return null;
  return (
    <Section title={title}>
      {rows.map(([label, value], i) => (
        <View key={label} style={styles.bar} accessible accessibilityLabel={`${label}, ${format(value)}`}>
          <View style={styles.line}>
            <ThemedText type="small" numberOfLines={1} style={styles.grow}>
              {label}
            </ThemedText>
            <ThemedText type="smallBold">{format(value)}</ThemedText>
          </View>
          <Progress share={value / max} delay={i * 40} />
        </View>
      ))}
    </Section>
  );
}

function Split({ movies, tv, movieShare }: { movies: number; tv: number; movieShare: number }) {
  const c = useTheme();
  // The light theme's `glow` is too close to its teal to tell two parts apart.
  const amber = useColorScheme() === 'dark' ? c.glow : '#B45309';
  const parts = [
    { name: 'Movies', n: movies, share: movieShare, color: amber },
    { name: 'TV', n: tv, share: 100 - movieShare, color: c.tint },
  ];
  return (
    <View style={styles.split}>
      <View style={styles.splitBar}>
        {parts.map((x) =>
          x.n > 0 ? (
            <View key={x.name} style={[styles.part, { flex: x.n, backgroundColor: x.color }]} />
          ) : null,
        )}
      </View>
      <View style={styles.line}>
        {parts.map((x) => (
          <View key={x.name} style={styles.legend}>
            <View style={[styles.dot, { backgroundColor: x.color }]} />
            <ThemedText type="small">{x.name}</ThemedText>
            <ThemedText type="smallBold">{x.share}%</ThemedText>
          </View>
        ))}
      </View>
    </View>
  );
}

function Ranking({ title, rows }: { title: string; rows: { name: string; count: number }[] }) {
  const c = useTheme();
  if (rows.length === 0) return null;
  return (
    <Section title={title}>
      {rows.map((r, i) => (
        <View key={r.name} style={styles.line} accessible accessibilityLabel={`${r.name}, ${r.count}`}>
          <ThemedText type="smallBold" style={[styles.rank, { color: c.textSecondary }]}>
            {i + 1}
          </ThemedText>
          <ThemedText type="label" numberOfLines={1} style={styles.grow}>
            {r.name}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {plural(r.count, 'title')}
          </ThemedText>
        </View>
      ))}
    </Section>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.three, gap: Spacing.five },
  heroSkeleton: { height: 130, borderRadius: 24 },
  chartSkeleton: { height: 220, borderRadius: 24 },
  hero: { gap: Spacing.three },
  heroValue: { fontFamily: Type.display, fontSize: 64, lineHeight: 72, letterSpacing: -2 },
  section: { gap: 12 },
  card: { borderRadius: 24, padding: Spacing.three, gap: Spacing.three },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    borderRadius: 24,
    padding: Spacing.three,
    gap: Spacing.one,
  },
  tileValue: { fontFamily: Type.display, fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
  average: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two },
  averageValue: { fontFamily: Type.display, fontSize: 44, lineHeight: 50, letterSpacing: -1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  grow: { flex: 1 },
  bar: { gap: Spacing.one },
  rank: { width: 20 },
  split: { gap: 12 },
  splitBar: { flexDirection: 'row', gap: 2, height: 16, borderRadius: 8, overflow: 'hidden' },
  part: { height: 16 },
  legend: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
