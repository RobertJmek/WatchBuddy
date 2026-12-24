import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { AmbientPage } from '@/components/ambient';
import { ReviewRow } from '@/components/review-row';
import { SegmentedControl } from '@/components/segmented-control';
import { RowSkeletonList } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { Tip } from '@/components/tip';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  entityTypeFor,
  getTitleRatings,
  sortReviews,
  type ReviewSort,
} from '@/lib/ratings';
import { plural } from '@/lib/format';
import type { MediaType } from '@/lib/tmdb';
import { keys } from '@/lib/keys';
import { getTitleById } from '@/lib/tmdb';
import { useBottomGap } from '@/hooks/use-bottom-gap';

const SORTS: { value: ReviewSort; label: string }[] = [
  { value: 'top', label: 'Top' },
  { value: 'recent', label: 'Recent' },
  { value: 'highest', label: 'Highest' },
  { value: 'lowest', label: 'Lowest' },
];

export default function ReviewsScreen() {
  const bottomGap = useBottomGap();
  const c = useTheme();
  const { titleId, type } = useLocalSearchParams<{
    id: string;
    titleId: string;
    type: MediaType;
    name?: string;
  }>();

  const { data, isLoading } = useQuery({
    queryKey: keys.titleRatings(titleId),
    queryFn: () => getTitleRatings(entityTypeFor(type), titleId),
  });

  const [sort, setSort] = useState<ReviewSort>('top');
  const reviews = useMemo(
    () => sortReviews(data?.reviews ?? [], sort),
    [data?.reviews, sort],
  );

  const { data: title } = useQuery({
    queryKey: keys.titleById(titleId),
    queryFn: () => getTitleById(titleId),
    staleTime: Infinity,
  });

  return (
    <AmbientPage posterPath={title?.poster_path} options={{ title: 'Reviews' }}>
      {isLoading ? (
        <RowSkeletonList />
      ) : (
        <FlatList
          data={reviews}
          keyExtractor={(r) => r.userId}
          contentContainerStyle={[styles.list, { paddingBottom: bottomGap }]}
          ListHeaderComponent={
            data && data.count > 0 ? (
              <View style={styles.summary}>
                <ThemedText style={[styles.average, { color: c.glow }]}>
                  {data.average.toFixed(1)}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {plural(data.count, 'rating')} · {plural(data.reviews.length, 'review')}
                </ThemedText>
                {data.reviews.length > 1 && (
                  <View style={styles.sort}>
                    <SegmentedControl
                      segments={SORTS.map(({ value, label }) => ({ key: value, label }))}
                      value={sort}
                      onChange={setSort}
                    />
                  </View>
                )}
                <Tip id="review-hold" text="Hold a review for more." />
              </View>
            ) : null
          }
          ListEmptyComponent={
            <ThemedText style={[styles.empty, { color: c.textSecondary }]}>
              No written reviews yet.
            </ThemedText>
          }
          renderItem={({ item }) => <ReviewRow review={item} />}
        />
      )}
    </AmbientPage>
  );
}

const styles = StyleSheet.create({
  list: { padding: Spacing.three, gap: 12 },
  summary: { alignItems: 'center', gap: Spacing.half, marginBottom: Spacing.two },
  average: { fontFamily: Type.display, fontSize: 46, lineHeight: 52, letterSpacing: -1 },
  sort: { alignSelf: 'stretch', marginTop: Spacing.three },
  empty: { textAlign: 'center', marginTop: Spacing.five },
});
