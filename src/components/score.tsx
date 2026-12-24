import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Type } from '@/constants/theme';

/** What a review gave: the number large, "/10" beside it. */
export function Score({ value }: { value: number }) {
  return (
    <View style={styles.score} accessible accessibilityLabel={`Rated ${value} out of 10`}>
      <ThemedText themeColor="glow" style={styles.value}>
        {value}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        /10
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  score: { flexDirection: 'row', alignItems: 'baseline' },
  value: { fontFamily: Type.display, fontSize: 30, lineHeight: 36, letterSpacing: -0.6 },
});
