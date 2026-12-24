import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Pressable } from '@/components/pressable';
import { ThemedText } from '@/components/themed-text';
import { Hero, Spacing, Type } from '@/constants/theme';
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

/** "1 follower" and "2 following" on a profile's cover, each opening its list. */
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
        hitSlop={8}
        style={styles.pill}
        accessibilityRole="button"
        accessibilityLabel={`${n} ${noun}`}>
        <Text style={styles.count}>
          <Text style={styles.number}>{n}</Text> {noun}
        </Text>
      </Pressable>
      <Pressable
        onPress={() =>
          router.push({ pathname: '/user/[id]/following', params: { id: userId } })
        }
        hitSlop={8}
        style={styles.pill}
        accessibilityRole="button"
        accessibilityLabel={`Following ${following} ${following === 1 ? 'person' : 'people'}`}>
        <Text style={styles.count}>
          <Text style={styles.number}>{following}</Text> following
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  totals: { flexDirection: 'row', gap: Spacing.three },
  total: { flex: 1 },
  counts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: Spacing.one },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: Hero.pill,
    borderWidth: 1,
    borderColor: Hero.border,
  },
  count: { fontFamily: Type.medium, fontSize: 13, color: 'rgba(244,245,247,0.85)' },
  number: { fontFamily: Type.bold, fontSize: 14, color: Hero.text },
});
