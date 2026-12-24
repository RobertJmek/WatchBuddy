import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
// Not React Native's: on Android the Feed's segment swipe took the drag from it.
import { FlatList } from 'react-native-gesture-handler';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Avatar } from '@/components/avatar';
import { FollowButton } from '@/components/follow-button';
import { IconSymbol } from '@/components/icon-symbol';
import { PressScale } from '@/components/press-scale';
import { Pressable } from '@/components/pressable';
import { ThemedText } from '@/components/themed-text';
import { nameOf, UserRow } from '@/components/user-row';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { hapticUndo } from '@/lib/haptics';
import { markTipDone, useTipVisible } from '@/lib/onboarding';
import { reasonOf, useSuggestedPeople, type SuggestedPerson } from '@/lib/suggested-people';

/** Suggested people as rows, each with its reason. `empty` stands in when there is nobody. */
export function SuggestedPeople({ empty = null }: { empty?: ReactNode }) {
  const { people, isPending, dismiss } = useSuggestedPeople();
  if (isPending) return null;
  if (people.length === 0) return empty;
  return (
    <Animated.View entering={FadeIn.duration(250)} style={styles.list}>
      <ThemedText type="label" accessibilityRole="header">
        Suggested for you
      </ThemedText>
      {people.map((p) => (
        <UserRow
          key={p.id}
          user={p}
          note={reasonOf(p)}
          onDismiss={() => {
            hapticUndo();
            dismiss(p.id).catch(() => {});
          }}
        />
      ))}
    </Animated.View>
  );
}

/** The same people as one row of cards above the Feed. × puts it away for good on this phone. */
export function SuggestedShelf() {
  const c = useTheme();
  const visible = useTipVisible('feed-suggestions');
  const { people } = useSuggestedPeople();
  if (!visible || people.length === 0) return null;
  return (
    <Animated.View entering={FadeIn.duration(250)} style={styles.shelf}>
      <View style={styles.heading}>
        <ThemedText type="label" accessibilityRole="header">
          Suggested for you
        </ThemedText>
        <Pressable
          onPress={() => markTipDone('feed-suggestions')}
          hitSlop={14}
          accessibilityRole="button"
          accessibilityLabel="Hide suggestions">
          <IconSymbol name="xmark" size={18} tintColor={c.textSecondary} />
        </Pressable>
      </View>
      <FlatList
        horizontal
        data={people}
        keyExtractor={(p) => p.id}
        showsHorizontalScrollIndicator={false}
        style={styles.bleed}
        contentContainerStyle={styles.cards}
        renderItem={({ item }) => <PersonCard person={item} />}
      />
    </Animated.View>
  );
}

function PersonCard({ person }: { person: SuggestedPerson }) {
  const c = useTheme();
  const router = useRouter();
  const name = nameOf(person);
  const reason = reasonOf(person);
  return (
    <PressScale
      style={[styles.card, { backgroundColor: c.backgroundElement }]}
      onPress={() => router.push({ pathname: '/user/[id]', params: { id: person.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${reason}, open profile`}>
      <Avatar uri={person.avatar_url} name={name} size={56} />
      <View style={styles.cardText}>
        <ThemedText type="smallBold" numberOfLines={1}>
          {name}
        </ThemedText>
        <ThemedText
          type="small"
          themeColor="textSecondary"
          numberOfLines={2}
          style={styles.reason}>
          {reason}
        </ThemedText>
      </View>
      <FollowButton userId={person.id} initialFollowing={person.is_following} />
    </PressScale>
  );
}

const styles = StyleSheet.create({
  list: { gap: Spacing.two },
  shelf: { gap: Spacing.two, paddingBottom: Spacing.two },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bleed: { marginHorizontal: -Spacing.three },
  cards: { gap: Spacing.two, paddingHorizontal: Spacing.three },
  card: {
    width: 156,
    borderRadius: 24,
    padding: Spacing.three,
    gap: 12,
    alignItems: 'center',
  },
  cardText: { flex: 1, alignItems: 'center', alignSelf: 'stretch' },
  reason: { textAlign: 'center' },
});
