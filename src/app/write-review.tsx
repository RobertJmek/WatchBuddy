import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import {
  KeyboardAwareScrollView,
  KeyboardStickyView,
} from 'react-native-keyboard-controller';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Ambient } from '@/components/ambient';
import { BarButton, BottomBar } from '@/components/bottom-bar';
import { IconSymbol } from '@/components/icon-symbol';
import { useKeyboardButtonLift } from '@/components/keyboard-dismiss-button';
import { Pressable } from '@/components/pressable';
import { Score } from '@/components/score';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { PlaceholderBg, Spacing, Type } from '@/constants/theme';
import { useBottomGap } from '@/hooks/use-bottom-gap';
import { useTheme } from '@/hooks/use-theme';
import { hapticFailure, hapticSuccess, hapticTick } from '@/lib/haptics';
import { invalidateReviews, keys } from '@/lib/keys';
import { getRating, setRating, type Rating, type RatingEntityType } from '@/lib/ratings';
import { getTitleById, imageUrl } from '@/lib/tmdb';

/** Matches the server's limit (migration 0021). */
const REVIEW_MAX = 2000;
const STARTERS = ['The story', 'The cast', 'The ending', 'The look'];
/** The bar's own height while it rides on the keyboard. */
const BAR = 80;

/**
 * Where a review is written, from the title page and from its own thread: a
 * page, not a box. Leaving without saving keeps the text as a draft on this
 * device, in the persisted query cache, so signing out clears it.
 */
export default function WriteReviewScreen() {
  const { titleId, type } = useLocalSearchParams<{
    titleId: string;
    type: RatingEntityType;
  }>();
  const c = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const bottomGap = useBottomGap();
  useKeyboardButtonLift(BAR);

  const { data: title } = useQuery({
    queryKey: keys.titleById(titleId),
    queryFn: () => getTitleById(titleId),
    staleTime: Infinity,
  });
  const { data: rating } = useQuery({
    queryKey: keys.myRating(titleId),
    queryFn: () => getRating(type, titleId),
  });
  const saved = rating?.review ?? '';

  const [typed, setTyped] = useState(() =>
    queryClient.getQueryData<string | null>(keys.reviewDraft(titleId)),
  );
  const text = typed ?? saved;
  const blank = !text.trim();
  const removes = blank && !!saved;
  const left = REVIEW_MAX - text.length;
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle');

  // What to leave behind on the way out: undefined = untouched, null = no draft.
  const draft = useRef<string | null>(undefined);
  useEffect(
    () => () => {
      queryClient.setQueryData(keys.reviewDraft(titleId), draft.current);
    },
    [queryClient, titleId],
  );

  function write(next: string) {
    setTyped(next);
    draft.current = next === saved ? null : next;
  }

  async function save() {
    if (!rating) return;
    setState('saving');
    const review = text.trim();
    try {
      await setRating(type, titleId, rating.value, review);
    } catch {
      setState('failed');
      hapticFailure();
      return;
    }
    draft.current = null;
    hapticSuccess();
    queryClient.setQueryData<Rating | null>(
      keys.myRating(titleId),
      (r) => r && { ...r, review: review || null },
    );
    invalidateReviews(queryClient);
    router.back();
  }

  return (
    <ThemedView style={styles.page}>
      <Ambient posterPath={title?.poster_path} />
      <SafeAreaView edges={['top']} style={styles.page}>
        <View style={styles.top}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Close">
            <IconSymbol name="xmark" size={22} tintColor={c.text} />
          </Pressable>
          {left <= 200 && (
            <ThemedText type="small" themeColor={left <= 0 ? 'danger' : 'textSecondary'}>
              {left} left
            </ThemedText>
          )}
        </View>
        <KeyboardAwareScrollView
          bottomOffset={BAR + Spacing.four}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag">
          <View style={styles.about}>
            <Image
              style={styles.poster}
              source={{ uri: imageUrl(title?.poster_path ?? null, 'w185') ?? undefined }}
              contentFit="cover"
              transition={150}
            />
            <View style={styles.name}>
              <ThemedText type="subtitle" numberOfLines={2}>
                {title?.title}
              </ThemedText>
              {rating && <Score value={rating.value} />}
            </View>
          </View>
          <TextInput
            style={[styles.text, { color: c.text }]}
            value={text}
            onChangeText={write}
            placeholder={rating ? `What made it a ${rating.value}?` : undefined}
            placeholderTextColor={c.textSecondary}
            selectionColor={c.tint}
            accessibilityLabel="Your review"
            maxLength={REVIEW_MAX}
            multiline
            scrollEnabled={false}
            autoFocus
          />
          {!text && (
            <Animated.View
              entering={FadeIn.duration(200)}
              exiting={FadeOut.duration(120)}
              style={styles.starters}>
              {STARTERS.map((s) => (
                <Pressable
                  key={s}
                  onPress={() => {
                    hapticTick();
                    write(`${s} `);
                  }}
                  accessibilityRole="button"
                  style={[styles.starter, { backgroundColor: c.backgroundElement }]}>
                  <ThemedText type="smallBold">{s}</ThemedText>
                </Pressable>
              ))}
            </Animated.View>
          )}
        </KeyboardAwareScrollView>
        {/* On the keyboard the bar drops its bottom gap and hugs the keys. */}
        <KeyboardStickyView offset={{ closed: 0, opened: bottomGap - Spacing.three }}>
          <BottomBar>
            {state === 'failed' && (
              <ThemedText type="small" themeColor="danger" style={styles.error}>
                Couldn&apos;t save. Your text is still here.
              </ThemedText>
            )}
            <BarButton
              title={removes ? 'Remove review' : 'Save'}
              onPress={save}
              secondary={removes}
              busy={state === 'saving'}
              disabled={!rating || (blank && !removes)}
            />
          </BottomBar>
        </KeyboardStickyView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  top: {
    height: 52,
    paddingHorizontal: Spacing.four,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  content: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.four,
    gap: Spacing.four,
  },
  about: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  poster: { width: 64, height: 96, borderRadius: 14, backgroundColor: PlaceholderBg },
  name: { flex: 1, gap: Spacing.one },
  text: {
    fontFamily: Type.medium,
    fontSize: 24,
    lineHeight: 34,
    padding: 0,
    minHeight: 34,
  },
  starters: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  starter: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: Spacing.three,
    borderRadius: 22,
  },
  error: { textAlign: 'center' },
});
