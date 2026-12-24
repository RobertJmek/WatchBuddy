import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/pressable';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

/** Longer than about four lines on a phone. */
const LONG = 190;

/** What a title is about: four lines, and the rest behind More. */
export function Overview({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > LONG;
  return (
    <View style={styles.wrap}>
      <ThemedText numberOfLines={long && !open ? 4 : undefined}>{text}</ThemedText>
      {long && (
        <Pressable onPress={() => setOpen(!open)} hitSlop={12} accessibilityRole="button">
          <ThemedText type="smallBold" themeColor="tint">
            {open ? 'Less' : 'More'}
          </ThemedText>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.one, alignItems: 'flex-start' },
});
