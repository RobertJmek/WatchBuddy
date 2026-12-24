import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, type ReactNode } from 'react';
import {
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconSymbol } from '@/components/icon-symbol';
import { Colors, Hero, Spacing, Type } from '@/constants/theme';
import { plural, watchTime } from '@/lib/format';
import { imageUrl } from '@/lib/tmdb';
import { viewerType, type RecapTitle, type YearRecap } from '@/lib/year-recap';

/** One page of the story: what it shows, and all of it in words for a screen reader. */
export type RecapCard = {
  label: string;
  /** What colours the page: one poster, blurred, or a wall of them. */
  poster?: string | null;
  wall?: ReactNode;
  body: ReactNode;
};

// Always the dark theater, like a title's cover: the art brings the colour.
const C = Colors.dark;
const MUTED = 'rgba(244,245,247,0.86)';
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
/** Height of the tallest card, the most watched show with three more under it. */
const TALLEST = 600;
const rise = (step: number) =>
  FadeInDown.duration(500)
    .delay(80 + step * 90)
    .easing(EASE_OUT);

const list = (parts: (string | false | undefined)[]) =>
  parts
    .filter(Boolean)
    .join(', ')
    .replace(/, ([^,]*)$/, ' and $1');

/**
 * The story of a year (ADR 0042). A card is there only if the year has something
 * to put on it; a year with nothing logged tells what everyone watched instead.
 */
export function recapCards(r: YearRecap): RecapCard[] {
  const cards: RecapCard[] = [];
  const quiet = r.titles === 0;
  const type = viewerType(r);
  const [show] = r.shows;
  const movie = r.rated.find((t) => t.media_type === 'movie');
  const posters = [...r.shows, ...r.rated, ...r.movie_list, ...r.popular]
    .flatMap((t) => t.poster_path ?? [])
    .filter((path, i, all) => all.indexOf(path) === i);
  const counts = [
    r.movies > 0 && plural(r.movies, 'movie'),
    r.episodes > 0 && plural(r.episodes, 'episode'),
  ];
  const [time, unit] = (
    r.minutes >= 60 ? plural(Math.floor(r.minutes / 60), 'hour') : watchTime(r.minutes)
  ).split(' ');

  cards.push({
    label: quiet ? `${r.year} on WatchBuddy` : `Your ${r.year} in movies and TV`,
    wall: <Wall posters={posters} text={0.27} />,
    body: (
      <View style={styles.bottom}>
        <Rise step={2} style={styles.huge}>
          {quiet ? r.year : `Your ${r.year}`}
        </Rise>
        <Rise step={4} style={styles.lead}>
          {quiet ? 'on WatchBuddy' : 'in movies and TV'}
        </Rise>
      </View>
    ),
  });

  if (r.minutes > 0) {
    const days = Math.floor(r.minutes / 1440);
    const inDays = days > 1 && `That’s ${days} full days.`;
    cards.push({
      label: [`${time} ${unit} watched.`, inDays, `${list(counts)}.`].filter(Boolean).join(' '),
      poster: posters[0],
      body: (
        <View style={styles.middle}>
          <Rise step={0} style={styles.lead}>
            You watched
          </Rise>
          <View>
            <CountUp value={Number(time.replace(/,/g, ''))} />
            <Rise step={1} style={styles.title}>{`${unit} of movies and TV`}</Rise>
          </View>
          {inDays && (
            <Rise step={4} style={styles.lead}>
              {inDays}
            </Rise>
          )}
          <Animated.View entering={rise(6)} style={styles.stats}>
            {counts.map((x) => x && <Stat key={x} text={x} />)}
          </Animated.View>
        </View>
      ),
    });
  }

  if (r.movies > 0) {
    const names = r.movie_list.slice(0, 3).map((t) => t.title);
    cards.push({
      label: `${plural(r.movies, 'movie')} this year${r.movies > 1 ? `, among them ${list(names)}` : `: ${names[0]}`}.`,
      poster: r.movie_list[0].poster_path,
      body: <MovieGrid titles={r.movie_list} total={r.movies} />,
    });
  }

  if (show) {
    const episodes = (t: (typeof r.shows)[number]) => plural(t.episodes, 'episode');
    const rest = r.shows
      .slice(1)
      .map((t) => `${t.title}, ${episodes(t)}.`)
      .join(' ');
    cards.push({
      label: `The show you watched most: ${show.title}, ${episodes(show)}.${rest && ` Then ${rest}`}`,
      poster: show.poster_path,
      body: (
        <View style={styles.middle}>
          <Rise step={0} style={styles.lead}>
            The show you watched most
          </Rise>
          <Animated.View entering={rise(1)}>
            <Poster title={show} width={168} />
          </Animated.View>
          <View>
            <Rise step={2} style={styles.title} lines={2}>
              {show.title}
            </Rise>
            <Rise step={3} style={styles.accent}>
              {episodes(show)}
            </Rise>
          </View>
          <Rows rows={r.shows.slice(1, 4).map((t) => ({ t, end: String(t.episodes) }))} />
        </View>
      ),
    });
  }

  if (r.rated.length > 0) {
    cards.push({
      label: `Your highest rated: ${r.rated.map((t) => `${t.title}, ${t.value} out of 10.`).join(' ')}`,
      poster: r.rated[0].poster_path,
      body: (
        <View style={styles.middle}>
          <Rise step={0} style={styles.title}>
            Your highest rated
          </Rise>
          <Fan titles={r.rated} />
          <Rows bare rows={r.rated.map((t) => ({ t, end: String(t.value) }))} />
        </View>
      ),
    });
  }

  if (r.genres.length > 1) {
    cards.push({
      label: `Your top genres: ${r.genres.map((g) => `${g.name}, ${plural(g.count, 'title')}.`).join(' ')}`,
      poster: posters[1],
      body: (
        <View style={styles.middle}>
          <Rise step={0} style={styles.lead}>
            You kept coming back to
          </Rise>
          <Rise step={1} style={styles.huge}>
            {r.genres[0].name}
          </Rise>
          <View style={styles.genres}>
            {r.genres.map((g, i) => (
              <Animated.View key={g.name} entering={rise(i + 2)} style={styles.genre}>
                <View style={styles.between}>
                  <T style={styles.row}>{g.name}</T>
                  <T style={styles.number}>{g.count}</T>
                </View>
                <View style={styles.track}>
                  <Grow to={g.count / r.genres[0].count} step={i} style={i === 0 && styles.best} />
                </View>
              </Animated.View>
            ))}
          </View>
        </View>
      ),
    });
  }

  if (r.streak > 1 || r.months.filter(Boolean).length > 1) {
    const max = Math.max(...r.months);
    const best = r.months.indexOf(max);
    const month = (m: number, style: 'long' | 'narrow') =>
      new Date(2026, m, 1).toLocaleDateString('en-US', { month: style });
    const streak = r.streak > 1 && `Your longest streak: ${r.streak} days.`;
    cards.push({
      label: [`${month(best, 'long')} was your biggest month.`, streak].filter(Boolean).join(' '),
      poster: posters[2] ?? posters[0],
      body: (
        <View style={styles.middle}>
          <View>
            <Rise step={0} style={styles.huge}>
              {month(best, 'long')}
            </Rise>
            <Rise step={1} style={styles.lead}>
              was your biggest month
            </Rise>
          </View>
          <View style={styles.months}>
            {r.months.map((n, m) => (
              <View key={m} style={styles.month}>
                <View style={styles.plot}>
                  <Grow vertical to={n / max} step={m / 2} style={m === best && styles.best} />
                </View>
                <T style={[styles.tick, m === best && { color: C.text }]}>{month(m, 'narrow')}</T>
              </View>
            ))}
          </View>
          {streak && (
            <Rise step={6} style={styles.lead}>
              {streak}
            </Rise>
          )}
        </View>
      ),
    });
  }

  if (r.popular.length > 2) {
    const seen = r.popular.filter((t) => t.seen).length;
    const mine =
      seen === r.popular.length
        ? 'You watched all of them.'
        : seen
          ? `You watched ${seen} of them.`
          : 'You haven’t watched any of them yet.';
    cards.push({
      label: `Popular on WatchBuddy in ${r.year}: ${r.popular.map((t) => t.title).join(', ')}. ${mine}`,
      poster: r.popular[0].poster_path,
      body: (
        <View style={styles.middle}>
          <Rise
            step={0}
            style={styles.title}
            lines={2}>{`Popular on WatchBuddy in ${r.year}`}</Rise>
          <Rows
            large
            rows={r.popular.map((t) => ({
              t,
              end: t.seen && <IconSymbol name="checkmark" size={22} tintColor={C.tint} />,
            }))}
          />
          <Rise step={7} style={styles.lead}>
            {mine}
          </Rise>
        </View>
      ),
    });
  }

  if (quiet) {
    cards.push({
      label: `Your ${r.year + 1} starts now. Log what you watch and your year will be here.`,
      poster: posters[0],
      body: (
        <View style={styles.middle}>
          <Rise step={0} style={styles.huge}>{`Your ${r.year + 1} starts now`}</Rise>
          <Rise step={2} style={styles.lead}>
            Log what you watch and your year will be here.
          </Rise>
        </View>
      ),
    });
    return cards;
  }

  if (type) {
    cards.push({
      label: `You’re a ${type.name}. ${type.why}`,
      poster: show?.poster_path ?? posters[0],
      body: (
        <View style={styles.middle}>
          <Fan titles={r.shows.length > 2 ? r.shows : [...r.shows, ...r.movie_list]} />
          <Rise step={0} style={styles.lead}>
            {/^[AEIOU]/.test(type.name) ? 'You’re an' : 'You’re a'}
          </Rise>
          <Rise step={2} style={styles.huge}>
            {type.name}
          </Rise>
          <Rise step={5} style={styles.lead}>
            {type.why}
          </Rise>
        </View>
      ),
    });
  }

  const facts = [
    ['Top show', show?.title],
    ['Top movie', movie?.title],
    ['Top genre', r.genres[0]?.name],
  ].filter(([, value]) => value);
  cards.push({
    label: [
      `Your ${r.year}: ${[r.minutes > 0 && `${time} ${unit}`, ...counts].filter(Boolean).join(', ')}.`,
      ...facts.map((f) => `${f.join(' ')}.`),
      type && `You’re a ${type.name}.`,
    ]
      .filter(Boolean)
      .join(' '),
    wall: <Wall posters={posters} text={0.5} />,
    body: (
      <View style={styles.bottom}>
        {type && (
          <Rise step={1} style={styles.accent}>
            {type.name}
          </Rise>
        )}
        <Rise step={1} style={styles.huge}>{`My ${r.year}`}</Rise>
        <Animated.View entering={rise(3)} style={styles.stats}>
          {[r.minutes > 0 && `${time} ${unit}`, ...counts].map(
            (x) => x && <Stat key={x} text={x} />,
          )}
        </Animated.View>
        <Animated.View entering={rise(5)} style={styles.facts}>
          {facts.map(([name, value]) => (
            <View key={name} style={styles.between}>
              <T style={styles.fact}>{name}</T>
              <T style={styles.value} numberOfLines={1}>
                {value}
              </T>
            </View>
          ))}
        </Animated.View>
      </View>
    ),
  });
  return cards;
}

/** The frame of every card, and what a shared picture shows: art, card, wordmark. */
export function RecapPage({ card, bottom }: { card: RecapCard; bottom: number }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const drift = useSharedValue(1.1);
  useEffect(() => {
    if (!reduced) drift.set(withTiming(1.35, { duration: 9000, easing: Easing.out(Easing.quad) }));
  }, [drift, reduced]);
  const drifting = useAnimatedStyle(() => ({ transform: [{ scale: drift.value }] }));
  // The cards are drawn for a tall phone; a short one gets the same card, smaller.
  const paddingTop = insets.top + 64;
  const paddingBottom = bottom + 48 + Spacing.four;
  const fit = Math.min(1, (useWindowDimensions().height - paddingTop - paddingBottom) / TALLEST);
  return (
    <View style={[StyleSheet.absoluteFill, styles.page]}>
      {card.poster && (
        <Animated.View style={[StyleSheet.absoluteFill, drifting]}>
          <Image
            style={StyleSheet.absoluteFill}
            source={{ uri: imageUrl(card.poster, 'w185') ?? undefined }}
            contentFit="cover"
            blurRadius={30}
          />
        </Animated.View>
      )}
      {card.wall}
      {/* Keeps the text at 4.5:1 or more over any art, pure white included. */}
      {!card.wall && (
        <LinearGradient
          colors={['rgba(0,0,0,0.62)', 'rgba(0,0,0,0.62)', 'rgba(0,0,0,0.78)']}
          style={StyleSheet.absoluteFill}
        />
      )}
      <View style={[styles.frame, { paddingTop, paddingBottom }]}>
        <View
          style={{
            width: `${100 / fit}%`,
            height: `${100 / fit}%`,
            transform: [{ scale: fit }],
            transformOrigin: 'top left',
          }}>
          {card.body}
        </View>
      </View>
      <T style={[styles.brand, { bottom: bottom + 12 }]}>WatchBuddy</T>
    </View>
  );
}

/** Tilted posters behind a card, black by the last `text` of the screen, where its words are. */
function Wall({ posters, text }: { posters: string[]; text: number }) {
  const { width, height } = useWindowDimensions();
  const tile = (width + 120) / 4 - 8;
  const rows = Math.ceil((height * (1 - text)) / (tile * 1.5 + 8)) + 1;
  if (posters.length === 0) return null;
  return (
    <View style={[StyleSheet.absoluteFill, styles.clip]}>
      <Animated.View entering={rise(0)}>
        <View style={styles.wall}>
          {Array.from({ length: rows * 4 }, (_, i) => (
            <Image
              key={i}
              style={[styles.poster, { width: tile, height: tile * 1.5, margin: 4 }]}
              source={{ uri: imageUrl(posters[i % posters.length], 'w185') ?? undefined }}
              contentFit="cover"
            />
          ))}
        </View>
      </Animated.View>
      <LinearGradient
        colors={['rgba(0,0,0,0.6)', 'rgba(0,0,0,0.1)', 'rgba(0,0,0,0.1)', '#000']}
        locations={[0, 0.2, 0.6 - text / 2, 1 - text]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

/** Every movie of the year that fits, and how many more there were. */
function MovieGrid({ titles, total }: { titles: RecapTitle[]; total: number }) {
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  const cols = total > 12 ? 4 : total > 4 ? 3 : 2;
  // Whole points: a fraction too many would push the last one to the next row.
  const tile = Math.floor((width - 8 * (cols - 1)) / cols);
  const fits = width && Math.floor((height + 8) / (tile * 1.5 + 8)) * cols;
  const shown = titles.slice(0, Math.max(0, fits));
  const more = total - shown.length;
  return (
    <View style={styles.grid}>
      <Rise step={0} style={styles.title}>{`${plural(total, 'movie')} this year`}</Rise>
      <View style={styles.tiles} onLayout={(e) => setSize(e.nativeEvent.layout)}>
        {shown.map((t, i) => (
          <Animated.View key={t.title_id} entering={rise(i / 3)}>
            <Poster title={t} width={tile} />
            {more > 0 && i === shown.length - 1 && (
              <View style={styles.more}>
                {/* This one is under the number, so it counts too. */}
                <T style={styles.moreText}>+{more + 1}</T>
              </View>
            )}
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

function Poster({ title, width }: { title: RecapTitle; width: number }) {
  return (
    <Image
      style={[styles.poster, { width, height: width * 1.5, borderRadius: Math.min(14, width / 6) }]}
      source={{ uri: imageUrl(title.poster_path) ?? undefined }}
      contentFit="cover"
    />
  );
}

/** Up to three posters: the first in the middle and on top, one leaning out on each side. */
function Fan({ titles }: { titles: RecapTitle[] }) {
  return (
    <View style={styles.fan}>
      {titles.slice(0, 3).map((t, i) => (
        <Animated.View key={t.title_id} entering={rise(3 - i)} style={{ zIndex: 3 - i }}>
          <View style={FAN[i]}>
            <Poster title={t} width={i ? 112 : 144} />
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

/** Titles under each other, with a number or a mark at the end. */
function Rows({
  rows,
  large,
  bare,
}: {
  rows: { t: RecapTitle; end: ReactNode }[];
  large?: boolean;
  /** Without posters, when the card shows them already. */
  bare?: boolean;
}) {
  return (
    <View style={large ? styles.largeRows : styles.rows}>
      {rows.map(({ t, end }, i) => (
        <Animated.View key={t.title_id} entering={rise(i + 3)} style={styles.between}>
          {!bare && <Poster title={t} width={large ? 48 : 32} />}
          <T style={styles.row} numberOfLines={large ? 2 : 1}>
            {t.title}
          </T>
          {typeof end === 'string' ? <T style={styles.number}>{end}</T> : end}
        </Animated.View>
      ))}
    </View>
  );
}

/** A card is a picture, shared as one: its type keeps its size. All of it is in the label. */
const T = (props: TextProps) => <Text allowFontScaling={false} {...props} />;

function Rise({
  step,
  style,
  lines = 1,
  children,
}: {
  step: number;
  style: StyleProp<TextStyle>;
  lines?: number;
  children: ReactNode;
}) {
  const oneLine = style !== styles.lead && lines === 1;
  return (
    <Animated.View entering={rise(step)}>
      <T
        style={style}
        numberOfLines={oneLine ? 1 : undefined}
        adjustsFontSizeToFit={oneLine}
        minimumFontScale={0.4}>
        {children}
      </T>
    </Animated.View>
  );
}

/** "48 movies" → 48 over movies. */
function Stat({ text }: { text: string }) {
  const [n, unit] = text.split(' ');
  return (
    <View>
      <T style={styles.statNumber}>{n}</T>
      <T style={styles.fact}>{unit}</T>
    </View>
  );
}

/** The year's biggest number, counting up to itself. */
function CountUp({ value }: { value: number }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  useEffect(() => {
    if (reduced) return;
    const start = Date.now();
    let frame = requestAnimationFrame(function step() {
      const t = Math.min(1, (Date.now() - start) / 1400);
      setShown(Math.round(value * (1 - (1 - t) ** 4)));
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, reduced]);
  return (
    <T style={styles.count} numberOfLines={1} adjustsFontSizeToFit>
      {shown.toLocaleString('en-US')}
    </T>
  );
}

/** A bar that grows to a share of its track. */
function Grow({
  to,
  step,
  vertical,
  style,
}: {
  to: number;
  step: number;
  vertical?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const size = useSharedValue(0);
  useEffect(() => {
    size.set(withDelay(300 + step * 80, withTiming(to, { duration: 700, easing: EASE_OUT })));
  }, [size, to, step]);
  const grown = useAnimatedStyle(() => {
    const share = `${size.value * 100}%` as const;
    return vertical ? { height: share } : { width: share };
  });
  return <Animated.View style={[vertical ? styles.column : styles.bar, style, grown]} />;
}

/** Where a fan's posters sit: middle, left, right. */
const FAN: ViewStyle[] = [
  {},
  { position: 'absolute', right: 40, top: -192, transform: [{ rotate: '-8deg' }] },
  { position: 'absolute', left: 40, top: -192, transform: [{ rotate: '8deg' }] },
];

const styles = StyleSheet.create({
  page: { backgroundColor: Hero.letterbox, overflow: 'hidden' },
  frame: { flex: 1, paddingHorizontal: Spacing.four },
  brand: {
    position: 'absolute',
    left: Spacing.four,
    fontFamily: Type.display,
    fontSize: 18,
    lineHeight: 24,
    color: C.text,
  },
  clip: { overflow: 'hidden' },
  wall: {
    position: 'absolute',
    top: -60,
    left: -60,
    right: -60,
    flexDirection: 'row',
    flexWrap: 'wrap',
    transform: [{ rotate: '-8deg' }],
  },
  poster: { borderRadius: 14, backgroundColor: '#1B1D22' },
  middle: { flex: 1, justifyContent: 'center', gap: Spacing.four },
  bottom: { flex: 1, justifyContent: 'flex-end', gap: Spacing.two },
  grid: { flex: 1, gap: Spacing.four },
  tiles: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignContent: 'flex-start' },
  more: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreText: { fontFamily: Type.display, fontSize: 24, color: C.text },
  count: {
    fontFamily: Type.display,
    fontSize: 128,
    lineHeight: 136,
    letterSpacing: -5,
    color: C.glow,
  },
  huge: {
    fontFamily: Type.display,
    fontSize: 64,
    lineHeight: 70,
    letterSpacing: -2,
    color: C.text,
  },
  title: {
    fontFamily: Type.display,
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.8,
    color: C.text,
  },
  lead: { fontFamily: Type.medium, fontSize: 20, lineHeight: 28, color: MUTED },
  accent: { fontFamily: Type.bold, fontSize: 20, lineHeight: 28, color: C.glow },
  stats: { flexDirection: 'row', gap: Spacing.five, marginTop: Spacing.two },
  statNumber: {
    fontFamily: Type.display,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.8,
    color: C.text,
  },
  facts: { gap: Spacing.two, marginTop: Spacing.three },
  fact: { fontFamily: Type.medium, fontSize: 16, lineHeight: 22, color: MUTED },
  value: { flexShrink: 1, fontFamily: Type.bold, fontSize: 16, lineHeight: 22, color: C.text },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  rows: { gap: 12 },
  largeRows: { gap: Spacing.three },
  row: { flex: 1, fontFamily: Type.semibold, fontSize: 18, lineHeight: 24, color: C.text },
  number: { fontFamily: Type.display, fontSize: 20, lineHeight: 26, color: C.glow },
  fan: { alignItems: 'center', height: 224, justifyContent: 'center' },
  genres: { gap: Spacing.three },
  genre: { gap: 6 },
  track: { height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.16)' },
  bar: { height: 10, borderRadius: 5, backgroundColor: MUTED },
  best: { backgroundColor: C.glow },
  months: { flexDirection: 'row', gap: 6 },
  month: { flex: 1, alignItems: 'center', gap: Spacing.two },
  plot: { height: 200, alignSelf: 'stretch', justifyContent: 'flex-end' },
  column: { minHeight: 4, borderRadius: 6, backgroundColor: MUTED },
  tick: { fontFamily: Type.semibold, fontSize: 13, lineHeight: 18, color: MUTED },
});
