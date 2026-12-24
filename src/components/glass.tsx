import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

/**
 * A floating control's surface: iOS 26's Liquid Glass where it exists, and a
 * near-opaque fill with a hairline everywhere else (Android, older iOS), so the
 * text on it reads over any poster without a live blur. ADR 0041.
 *
 * The fallback clips nothing and the glass draws its own edge: put `borderRadius`
 * in `style`. Never fade it with `opacity: 0`, iOS then stops drawing the effect.
 */
export function Glass({
  children,
  style,
  interactive = false,
}: {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** iOS: the glass flexes under the finger. For things you press. */
  interactive?: boolean;
}) {
  const c = useTheme();
  const scheme = useColorScheme();
  if (isGlassEffectAPIAvailable()) {
    return (
      <GlassView
        style={style}
        isInteractive={interactive}
        // Clear glass over a bright poster leaves no contrast for a label.
        tintColor={scheme === 'dark' ? 'rgba(10,11,13,0.5)' : 'rgba(255,255,255,0.5)'}
        colorScheme={scheme === 'dark' ? 'dark' : 'light'}>
        {children}
      </GlassView>
    );
  }
  return (
    <View
      style={[
        { backgroundColor: scheme === 'dark' ? DARK : LIGHT, borderColor: c.border },
        styles.edge,
        style,
      ]}>
      {children}
    </View>
  );
}

const DARK = 'rgba(28,30,34,0.94)';
const LIGHT = 'rgba(255,255,255,0.95)';

const styles = StyleSheet.create({
  edge: { borderWidth: StyleSheet.hairlineWidth },
});
