import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { IconSymbol } from '@/components/icon-symbol';
import { Pressable } from '@/components/pressable';
import { HERO_FADE, HeroScrim } from '@/components/title-hero';
import { Accent, AccentText, Hero, Spacing, Type } from '@/constants/theme';
import { imageUrl } from '@/lib/tmdb';

export const PROFILE_HERO = 360;
const COLS = 5;
const ROWS = 3;
/** Fewer different posters than this would read as a repeat: one, blurred, instead. */
const WALL_MIN = 4;

/** What a cover is made of: the favorites first, then whatever else is in the library. */
export const coverPosters = (
  library: { is_favorite: boolean; title: { poster_path: string | null } | null }[] = [],
) =>
  [...library]
    .sort((a, b) => Number(b.is_favorite) - Number(a.is_favorite))
    .flatMap((e) => e.title?.poster_path ?? [])
    .slice(0, COLS * ROWS);

/**
 * The top of a person, built like the top of a title: a wall of their own
 * posters fading into the page, with who they are on it.
 */
export function ProfileHero({
  posters,
  avatarUri,
  name,
  username,
  onPhoto,
  children,
}: {
  posters: string[];
  avatarUri: string | null | undefined;
  name: string;
  /** Left out when the name already is the @username. */
  username?: string | null;
  /** Makes the photo a button that changes it. */
  onPhoto?: () => void;
  /** On the cover, under the name. */
  children?: ReactNode;
}) {
  // The wall runs 50pt past each side; four points of air around every poster.
  const tile = (useWindowDimensions().width + 100) / COLS - 8;
  const photo = <Avatar uri={avatarUri} name={name} size={96} />;
  return (
    <View style={styles.wrap}>
      <View
        style={StyleSheet.absoluteFill}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        {posters.length >= WALL_MIN ? (
          <View style={styles.wall}>
            {Array.from({ length: COLS * ROWS }, (_, i) => (
              <Image
                key={i}
                style={[styles.tile, { width: tile, height: tile * 1.5 }]}
                source={{ uri: imageUrl(posters[i % posters.length], 'w185') ?? undefined }}
                contentFit="cover"
                transition={300}
              />
            ))}
          </View>
        ) : (
          <Image
            style={[StyleSheet.absoluteFill, styles.plain]}
            source={{ uri: imageUrl(posters[0] ?? null, 'w185') ?? undefined }}
            contentFit="cover"
            blurRadius={20}
          />
        )}
      </View>
      <HeroScrim height={PROFILE_HERO} />
      <View style={styles.row}>
        {onPhoto ? (
          <Pressable
            onPress={onPhoto}
            accessibilityRole="button"
            accessibilityLabel={avatarUri ? 'Change photo' : 'Choose a photo'}>
            <View style={styles.ring}>{photo}</View>
            <View style={styles.badge}>
              <IconSymbol name="camera" size={16} tintColor={AccentText} />
            </View>
          </Pressable>
        ) : (
          <View style={styles.ring}>{photo}</View>
        )}
        <View style={styles.text}>
          <Text
            accessibilityRole="header"
            style={[styles.name, name.length > 14 && styles.longName]}
            numberOfLines={2}>
            {name}
          </Text>
          {username ? <Text style={styles.username}>@{username}</Text> : null}
          {children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    height: PROFILE_HERO,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    backgroundColor: Hero.letterbox,
  },
  // Bigger than the cover and tilted, so no edge of it shows.
  wall: {
    position: 'absolute',
    top: -70,
    left: -50,
    right: -50,
    flexDirection: 'row',
    flexWrap: 'wrap',
    transform: [{ rotate: '-9deg' }],
  },
  tile: {
    margin: 4,
    borderRadius: 12,
    backgroundColor: '#1B1D22',
  },
  plain: { backgroundColor: Accent },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingBottom: HERO_FADE + Spacing.one,
  },
  ring: { borderRadius: 52, borderWidth: 3, borderColor: Hero.text },
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Accent,
    borderWidth: 2,
    borderColor: Hero.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 2 },
  name: {
    fontFamily: Type.display,
    fontSize: 34,
    lineHeight: 38,
    letterSpacing: -0.8,
    color: Hero.text,
  },
  longName: { fontSize: 25, lineHeight: 29, letterSpacing: -0.4 },
  username: { fontFamily: Type.medium, fontSize: 15, color: 'rgba(244,245,247,0.85)' },
});
