import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { IconSymbol } from '@/components/icon-symbol';
import { Pressable } from '@/components/pressable';
import { HERO_FADE, HeroScrim } from '@/components/title-hero';
import { Accent, AccentText, Hero, Spacing, Type } from '@/constants/theme';

export const PROFILE_HERO = 300;

/**
 * The top of a person, built like the top of a title, with who they are on it. The
 * colour is their own photo's: art from their library passed for a banner they chose.
 */
export function ProfileHero({
  avatarUri,
  name,
  username,
  onPhoto,
  children,
}: {
  avatarUri: string | null | undefined;
  name: string;
  /** Left out when the name already is the @username. */
  username?: string | null;
  /** Makes the photo a button that changes it. */
  onPhoto?: () => void;
  /** On the cover, under the name. */
  children?: ReactNode;
}) {
  const photo = <Avatar uri={avatarUri} name={name} size={96} />;
  return (
    <View style={styles.wrap}>
      {avatarUri && (
        <>
          <Image
            style={styles.photo}
            source={{ uri: avatarUri }}
            contentFit="cover"
            blurRadius={40}
            transition={300}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
          <View style={[StyleSheet.absoluteFill, styles.veil]} />
        </>
      )}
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
    backgroundColor: Accent,
  },
  // iOS darkens the edges of a blurred picture: keep them outside the cover.
  photo: { position: 'absolute', top: -60, right: -60, bottom: -60, left: -60 },
  // With the scrim, white text stays at 4.5:1 or more over any photo, pure white included.
  veil: { backgroundColor: 'rgba(0,0,0,0.25)' },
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
