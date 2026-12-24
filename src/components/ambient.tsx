import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedView } from '@/components/themed-view';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { imageUrl } from '@/lib/tmdb';

/**
 * The colour of a poster, spread behind the top of a page and fading into the
 * background. Changing the poster crossfades the colour.
 *
 * It sits under text, so the veil over it is what keeps every text token at
 * 4.5:1 even when the art is pure white (dark theme) or pure black (light).
 */
export function Ambient({ posterPath }: { posterPath: string | null | undefined }) {
  const c = useTheme();
  const dark = useColorScheme() === 'dark';
  return (
    <View
      pointerEvents="none"
      style={styles.wrap}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Image
        style={StyleSheet.absoluteFill}
        // A thumbnail: it is blurred past recognition anyway.
        source={{ uri: imageUrl(posterPath ?? null, 'w92') ?? undefined }}
        contentFit="cover"
        blurRadius={24}
        transition={700}
      />
      <View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: dark ? 'rgba(0,0,0,0.8)' : 'rgba(255,255,255,0.85)' },
        ]}
      />
      <LinearGradient
        colors={[`${c.background}00`, c.background]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

/**
 * The frame of a page with a header: a poster's colour runs behind it, and the
 * header has no bar or line of its own.
 */
export function AmbientPage({
  posterPath,
  options,
  children,
}: {
  posterPath?: string | null;
  options: ComponentProps<typeof Stack.Screen>['options'];
  children: ReactNode;
}) {
  return (
    <ThemedView style={styles.page}>
      <Stack.Screen
        options={{
          headerShown: true,
          headerTransparent: true,
          headerShadowVisible: false,
          ...options,
        }}
      />
      {posterPath && <Ambient posterPath={posterPath} />}
      <View style={[styles.page, { paddingTop: useHeaderHeight() }]}>{children}</View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  wrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 420,
    overflow: 'hidden',
  },
});
