import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/pressable';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { plural } from '@/lib/format';

/** Big numbers side by side, each over its unit: "50 episodes" → 50 / episodes. */
export function Totals({ items }: { items: string[] }) {
  return (
    <View style={styles.totals}>
      {items.map((item) => {
        const [n, ...unit] = item.split(' ');
        return (
          <View
            key={unit.join(' ')}
            style={styles.total}
            accessible
            accessibilityLabel={item}>
            <ThemedText type="subtitle" numberOfLines={1} adjustsFontSizeToFit>
              {n}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {unit.join(' ')}
            </ThemedText>
          </View>
        );
      })}
    </View>
  );
}

/** "1 follower  2 following", each opening its list. */
export function FollowCounts({
  userId,
  followers,
  following,
}: {
  userId: string;
  followers: number;
  following: number;
}) {
  const router = useRouter();
  const [n, noun] = plural(followers, 'follower').split(' ');
  return (
    <View style={styles.counts}>
      <Pressable
        onPress={() =>
          router.push({ pathname: '/user/[id]/followers', params: { id: userId } })
        }
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={`${n} ${noun}`}>
        <ThemedText type="small" themeColor="textSecondary">
          <ThemedText type="smallBold">{n}</ThemedText> {noun}
        </ThemedText>
      </Pressable>
      <Pressable
        onPress={() =>
          router.push({ pathname: '/user/[id]/following', params: { id: userId } })
        }
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={`Following ${following} ${following === 1 ? 'person' : 'people'}`}>
        <ThemedText type="small" themeColor="textSecondary">
          <ThemedText type="smallBold">{following}</ThemedText> following
        </ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  totals: { flexDirection: 'row', gap: Spacing.three },
  total: { flex: 1 },
  counts: { flexDirection: 'row', gap: Spacing.four },
});
