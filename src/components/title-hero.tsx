import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused } from 'expo-router';
import { Platform, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconSymbol, type IconName } from '@/components/icon-symbol';
import { Pressable } from '@/components/pressable';
import { Glow, Hero, Spacing, Type } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { plural } from '@/lib/format';
import { imageUrl, type TitleRow } from '@/lib/tmdb';

/** The strip under the hero's text where the still fades into the page. */
export const HERO_FADE = 44;

/**
 * Dark behind the text, then the picture dissolves into the page in the strip
 * below it, so light text never sits on the fade to white.
 */
export function HeroScrim({ height }: { height: number }) {
  const c = useTheme();
  return (
    <LinearGradient
      colors={[
        'rgba(0,0,0,0.35)',
        'rgba(0,0,0,0.1)',
        'rgba(0,0,0,0.62)',
        'rgba(0,0,0,0.72)',
        c.background,
      ]}
      locations={[0, 0.3, 0.62, 1 - HERO_FADE / height, 1]}
      style={StyleSheet.absoluteFill}
    />
  );
}

/** White status icons while a hero is under them, the theme's own after. */
export function HeroStatusBar({ over }: { over: boolean }) {
  const dark = useColorScheme() === 'dark';
  const focused = useIsFocused();
  const light = (over && focused) || dark;
  const c = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <>
      <StatusBar barStyle={light ? 'light-content' : 'dark-content'} animated />
      {/* Past the picture the page itself scrolls under the clock. */}
      {!over && (
        <View
          pointerEvents="none"
          style={[styles.statusStrip, { height: insets.top, backgroundColor: c.background }]}
        />
      )}
    </>
  );
}

/** The header of a page that opens on a hero: only its buttons, over the picture. */
export function useHeroHeader(over: boolean, onBack: () => void) {
  const dark = useColorScheme() === 'dark';
  if (Platform.OS !== 'android')
    return { headerShown: true, headerTransparent: true, headerTitle: '' } as const;
  return {
    headerShown: true,
    headerTransparent: true,
    headerTitle: '',
    statusBarStyle: over || dark ? 'light' : 'dark',
    // Android's own is a bare arrow, lost over the page once the picture has
    // scrolled away; iOS puts its back button on glass.
    headerLeft: () => <HeroButton icon="chevron.left" label="Go back" onPress={onBack} />,
  } as const;
}

/** A round button over a picture. */
export function HeroButton({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      style={styles.button}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <IconSymbol name={icon} size={20} tintColor={Hero.headerTint} />
    </Pressable>
  );
}

/**
 * The top of a title: its still, dark enough to read on, with the poster, the
 * name, how long it is and each score in a chip of its own, fading into the
 * page below. Always the theater's dark palette, whichever theme the app is in.
 */
export function TitleHero({
  title,
  episodes,
  community,
  height,
}: {
  title: TitleRow;
  episodes: number;
  /** What WatchBuddy's own users gave it. */
  community: { average: number; count: number } | null;
  height: number;
}) {
  const tv = title.media_type === 'tv';
  const facts = [
    title.release_date?.slice(0, 4),
    tv && title.number_of_seasons ? plural(title.number_of_seasons, 'season') : null,
    tv && episodes ? plural(episodes, 'episode') : null,
    !tv && title.runtime ? `${title.runtime} min` : null,
  ].filter(Boolean);

  return (
    <View style={[styles.wrap, { height }]}>
      <Image
        style={StyleSheet.absoluteFill}
        source={{
          uri:
            imageUrl(title.backdrop_path, 'w780') ??
            imageUrl(title.poster_path, 'w780') ??
            undefined,
        }}
        contentFit="cover"
        transition={250}
      />
      <HeroScrim height={height} />
      <View style={styles.row}>
        <Image
          style={styles.poster}
          source={{ uri: imageUrl(title.poster_path, 'w342') ?? undefined }}
          contentFit="cover"
          transition={150}
        />
        <View style={styles.text}>
          <Text style={styles.kind}>{tv ? 'TV series' : 'Movie'}</Text>
          <Text
            accessibilityRole="header"
            style={[styles.title, title.title.length > 28 && styles.longTitle]}
            numberOfLines={3}>
            {title.title}
          </Text>
          <Text style={styles.facts}>{facts.join(' · ')}</Text>
          <View style={styles.scores}>
            {title.tmdb_rating != null && <Score name="TMDB" value={title.tmdb_rating} />}
            {title.imdb_rating != null && <Score name="IMDb" value={title.imdb_rating} />}
            {community && community.count > 0 && (
              <Score name="WB" value={community.average} count={community.count} />
            )}
          </View>
        </View>
      </View>
    </View>
  );
}

function Score({ name, value, count }: { name: string; value: number; count?: number }) {
  return (
    <View
      style={[styles.score, count != null && styles.ours]}
      accessible
      accessibilityLabel={
        count != null
          ? `WatchBuddy ${value.toFixed(1)}, ${plural(count, 'rating')}`
          : `${name} ${value.toFixed(1)}`
      }>
      <Text style={styles.scoreName}>{name}</Text>
      <Text style={[styles.scoreValue, count != null && styles.oursText]}>
        {value.toFixed(1)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  statusStrip: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 1 },
  button: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginRight: Spacing.two,
    backgroundColor: Hero.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wrap: { justifyContent: 'flex-end', backgroundColor: Hero.letterbox },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingBottom: HERO_FADE,
  },
  poster: {
    width: 116,
    height: 174,
    borderRadius: 12,
    backgroundColor: Hero.scrim,
    borderWidth: 1,
    borderColor: Hero.hairline,
  },
  text: { flex: 1, gap: 6 },
  kind: { fontFamily: Type.semibold, fontSize: 14, lineHeight: 18, color: Glow },
  title: {
    fontFamily: Type.display,
    color: Hero.text,
    fontSize: 32,
    lineHeight: 36,
    letterSpacing: -0.8,
  },
  longTitle: { fontSize: 24, lineHeight: 28, letterSpacing: -0.4 },
  facts: {
    fontFamily: Type.medium,
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(244,245,247,0.85)',
  },
  scores: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  score: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: Hero.pill,
    borderWidth: 1,
    borderColor: Hero.border,
  },
  ours: { borderColor: Glow },
  scoreName: { fontFamily: Type.medium, fontSize: 12, color: 'rgba(244,245,247,0.8)' },
  scoreValue: { fontFamily: Type.bold, fontSize: 14, color: Hero.text },
  oursText: { color: Glow },
});
