import { Stack, router } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';

import { Group, GroupRow } from '@/components/group';
import { Intro } from '@/components/intro';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useBottomGap } from '@/hooks/use-bottom-gap';

type Source = {
  route: '/import-tvtime' | '/import-watchbuddy';
  title: string;
  description: string;
};

const SOURCES: Source[] = [
  {
    route: '/import-tvtime',
    title: 'TV Time',
    description:
      'Bring your shows, episodes, rewatches, movies and favorites from a TV Time export (ZIP).',
  },
  {
    route: '/import-watchbuddy',
    title: 'WatchBuddy',
    description:
      'Import the watch history from a WatchBuddy export (JSON), yours or someone else’s.',
  },
];

export default function ImportDataScreen() {
  const bottomGap = useBottomGap();
  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ headerShown: true, title: '' }} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomGap }]}>
        <Intro
          title="Import your data"
          body="Bring your watch history from another app or account."
        />
        <Group>
          {SOURCES.map((s) => (
            <GroupRow
              key={s.route}
              label={s.title}
              note={s.description}
              accessibilityHint={s.description}
              onPress={() => router.push(s.route)}
            />
          ))}
        </Group>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    gap: Spacing.five,
  },
});
