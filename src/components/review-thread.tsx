import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Alert, StyleSheet, TextInput, View } from 'react-native';
import { KeyboardStickyView, useKeyboardState } from 'react-native-keyboard-controller';
import Animated from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Image } from 'expo-image';

import type { MenuAction } from '@/components/action-menu';
import { Ambient } from '@/components/ambient';
import { Avatar } from '@/components/avatar';
import { EmptyState } from '@/components/empty-state';
import { IconSymbol } from '@/components/icon-symbol';
import { handleOf, useModerationMenu } from '@/components/moderation-menu';
import { PressScale } from '@/components/press-scale';
import { Pressable } from '@/components/pressable';
import { RowSkeletonList } from '@/components/skeleton';
import { Score } from '@/components/score';
import { SwipeNav } from '@/components/swipe-nav';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Accent, AccentText, PlaceholderBg, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { hapticFailure, hapticSuccess, hapticToggle } from '@/lib/haptics';
import { plural } from '@/lib/format';
import { keys } from '@/lib/keys';
import { openTitle } from '@/lib/navigation';
import { usePullToDismiss } from '@/lib/pull-to-dismiss';
import { likeReview, setReviewText, unlikeReview } from '@/lib/ratings';
import { useKeyboardButtonLift } from '@/components/keyboard-dismiss-button';
import {
  ReviewUnavailableError,
  addReply,
  deleteReply,
  getReviewThread,
  type ReplyItem,
} from '@/lib/replies';
import { getTitleById, imageUrl } from '@/lib/tmdb';

function nameOf(r: { display_name: string | null; username: string | null }) {
  return r.display_name?.trim() || (r.username ? `@${r.username}` : 'User');
}

const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

/**
 * A review plus its reply thread and like footer. Mounted by /review/[ratingId],
 * a root screen that covers the tab bar (reached from a title's review list).
 * ADR 0005's Library-nested twin at /thread/[ratingId] is gone — notifications
 * moved to the Feed tab, which was the only thing that ever reached it.
 */
export function ReviewThread({ ratingId }: { ratingId: string }) {
  const c = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error } = useQuery({
    queryKey: keys.reviewThread(ratingId),
    queryFn: () => getReviewThread(ratingId),
    // A hidden review stays hidden; asking again only delays the message.
    retry: (count, err) => !(err instanceof ReviewUnavailableError) && count < 1,
  });
  // Hidden from you (reported, or blocked either way) beats any cached copy of
  // the thread — the cache is persisted for a week. A plain failure only takes
  // over the screen when there is nothing to show.
  const unavailable = error instanceof ReviewUnavailableError || (isError && !data);

  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ReplyItem | null>(null);
  const [sending, setSending] = useState(false);
  // The ⋯ menus (iOS action sheet / Android bottom sheet) and the Report / Block
  // flows they offer on other people's replies and reviews.
  const { menu, openMenu, report, block } = useModerationMenu();

  // Inline review editing (own review only).
  const [editing, setEditing] = useState(false);
  const [reviewDraft, setReviewDraft] = useState('');
  const [savingReview, setSavingReview] = useState(false);

  function refresh() {
    queryClient.invalidateQueries({ queryKey: keys.reviewThread(ratingId) });
    queryClient.invalidateQueries({ queryKey: keys.titleRatings() });
    queryClient.invalidateQueries({ queryKey: keys.ratingsBy() });
  }

  async function send() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      await addReply(ratingId, body, replyTo?.id);
      setDraft('');
      setReplyTo(null);
      refresh();
    } catch {
      Alert.alert('Could not post the reply. Try again.');
    } finally {
      setSending(false);
    }
  }

  // ⋯ menu on each reply: Reply / Copy / Delete (own). Native action sheet on
  // iOS, themed bottom-sheet Modal on Android.
  function actionsFor(item: ReplyItem): MenuAction[] {
    const actions: MenuAction[] = [
      { label: 'Reply', run: () => setReplyTo(item) },
      { label: 'Copy text', run: () => void Clipboard.setStringAsync(item.body) },
    ];
    if (item.isMine) {
      actions.push({
        label: 'Delete',
        destructive: true,
        run: () => confirmDelete(item),
      });
    } else {
      // Someone else's reply. Reporting hides it for you at once (the thread
      // refetches); blocking drops all of their replies from the list.
      const author = { id: item.userId, username: item.username, name: nameOf(item) };
      actions.push(
        { label: 'Report', run: () => report('reply', item.id) },
        {
          label: `Block ${handleOf(author)}`,
          destructive: true,
          run: () => block(author),
        },
      );
    }
    return actions;
  }

  const openReplyMenu = (item: ReplyItem) => openMenu(actionsFor(item));

  function confirmDelete(item: ReplyItem) {
    Alert.alert('Delete this reply?', '"Deleted reply" stays in its place.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteReply(item.id);
            refresh();
          } catch {
            Alert.alert('Could not delete the reply.');
          }
        },
      },
    ]);
  }

  const review = data?.review;
  // Which title it is about. Its own query: the thread's cached shape is shipped.
  const titleId = review?.entityId ?? '';
  const { data: title } = useQuery({
    queryKey: keys.titleById(titleId),
    queryFn: () => getTitleById(titleId),
    enabled: !!titleId,
    staleTime: Infinity,
  });

  // Own-review actions (⋯ menu on the review card). Edit is text-only; the score
  // is changed from the title page. Delete clears the text but keeps the row
  // (score, and likes that revive if text returns) — see CONTEXT.md / ADR 0007.
  function startEditing() {
    setReviewDraft(review?.review ?? '');
    setEditing(true);
  }

  function openReviewMenu() {
    openMenu([
      { label: 'Edit', run: startEditing },
      { label: 'Delete', destructive: true, run: confirmDeleteReview },
    ]);
  }

  // Someone else's review. Either action hides the whole review from you, so the
  // thread it was the header of has nothing left to show — leave it.
  function openOthersReviewMenu() {
    if (!review) return;
    const author = {
      id: review.userId,
      username: review.username,
      name: nameOf(review),
    };
    openMenu([
      {
        label: 'Report',
        run: () => report('review', review.ratingId, () => router.back()),
      },
      {
        label: `Block ${handleOf(author)}`,
        destructive: true,
        run: () => block(author, () => router.back()),
      },
    ]);
  }

  async function saveReview() {
    if (!review || savingReview) return;
    const text = reviewDraft.trim();
    setSavingReview(true);
    try {
      await setReviewText(review.entityType, review.entityId, text);
      // Refresh the thread + community lists so the new/empty text shows even if
      // this screen is revisited from a cached notification tap — and the title
      // screen's rating bar, which would otherwise write the old text back.
      refresh();
      queryClient.invalidateQueries({ queryKey: keys.myRating(review.entityId) });
      queryClient.invalidateQueries({ queryKey: keys.feed() });
      hapticSuccess();
      // Emptying the text removes the review (score kept) — nothing left to show.
      if (!text) {
        router.back();
        return;
      }
      setEditing(false);
    } catch {
      hapticFailure();
      Alert.alert('Could not save your review. Try again.');
    } finally {
      setSavingReview(false);
    }
  }

  function confirmDeleteReview() {
    Alert.alert(
      'Delete your review?',
      'Your score stays — only the written review is removed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (!review) return;
            try {
              await setReviewText(review.entityType, review.entityId, null);
              // Invalidate the thread cache too, or a later notification tap
              // reopens this screen showing the deleted text (refresh = thread +
              // titleRatings) — and the rating bar, or its next score change
              // would bring the deleted text back.
              refresh();
              queryClient.invalidateQueries({ queryKey: keys.myRating(review.entityId) });
              queryClient.invalidateQueries({ queryKey: keys.feed() });
              router.back();
            } catch {
              Alert.alert('Could not delete your review.');
            }
          },
        },
      ],
    );
  }

  // Optimistic like state on the review card, seeded from (and re-synced to) the
  // server truth whenever the thread refetches — mirrors ReviewRow.
  const [liked, setLiked] = useState(false);
  const [likes, setLikes] = useState(0);
  /* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
     -- `liked`/`likes` are optimistic: they move on tap and are re-seeded from
     the server here. */
  useEffect(() => {
    if (review) {
      setLiked(review.likedByMe);
      setLikes(review.likeCount);
    } else {
      // Different thread (or still loading): clear so stale like state from the
      // previous review can't linger.
      setLiked(false);
      setLikes(0);
    }
    // ratingId keyed so a new thread re-syncs even if its counts coincide.
    // Depending on `review` itself would re-run on every refetch that changes
    // nothing here.
  }, [ratingId, review?.likedByMe, review?.likeCount]);
  /* eslint-enable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */

  function openLikers() {
    if (likes === 0) return;
    router.push({ pathname: '/review/[ratingId]/likes', params: { ratingId } });
  }

  async function toggleLike() {
    const next = !liked;
    setLiked(next);
    setLikes((n) => n + (next ? 1 : -1));
    hapticToggle(next);
    try {
      if (next) await likeReview(ratingId);
      else await unlikeReview(ratingId);
      queryClient.invalidateQueries({ queryKey: keys.titleRatings() });
    } catch {
      setLiked(!next);
      setLikes((n) => n + (next ? -1 : 1));
      hapticFailure();
    }
  }

  // The composer sticks above the keyboard; the list gets matching bottom
  // padding so the last replies can still scroll into view.
  const keyboard = useKeyboardState();
  // The composer rides on the keyboard, so the root's hide-keyboard button
  // goes above it instead of over Send. Its height grows with the text and the
  // "Replying to" banner, so it's measured. With the keyboard up, the
  // composer's bottom safe-area padding is offset away (see KeyboardStickyView
  // below), so that part doesn't count.
  const [composerHeight, setComposerHeight] = useState(0);
  const insets = useSafeAreaInsets();
  useKeyboardButtonLift(Math.max(0, composerHeight - insets.bottom));

  // The thread opens from the bottom (`MODAL_ROUTES` in the root layout);
  // pulling it down closes it the same way — past the top on iOS, from the
  // review card at the top on Android (`usePullToDismiss`).
  const dismiss = useCallback(() => router.back(), [router]);
  const { scrollHandler, atTop } = usePullToDismiss(dismiss);

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ headerShown: true, title: 'Review' }} />
      <Ambient posterPath={title?.poster_path} />
      {/* Its own SwipeNav (for the pull) must also own back: nested inside the
          root layout's, the outer one never fires. */}
      <SwipeNav
        onSwipeRight={dismiss}
        pullDown={{ onPull: dismiss, zoneHeight: PULL_ZONE_HEIGHT, atTop }}>
        <View style={styles.container}>
          {unavailable ? (
            // The review is gone or hidden from you (removed, reported, or its
            // author and you have blocked each other) — a skeleton would spin forever.
            <EmptyState
              icon="bubble"
              title="This review isn't available"
              hint="It may have been removed."
            />
          ) : isLoading || !review ? (
            <RowSkeletonList count={3} />
          ) : (
            <Animated.FlatList
              data={data.replies}
              keyExtractor={(r) => r.id}
              onScroll={scrollHandler}
              contentContainerStyle={[
                styles.list,
                keyboard.isVisible && { paddingBottom: keyboard.height + 72 },
              ]}
              keyboardShouldPersistTaps="handled"
              ListHeaderComponent={
                <View style={styles.header}>
                  {/* Its height is there from the start, so the review doesn't jump. */}
                  <View style={styles.titleSlot}>
                    {title && (
                      <PressScale
                        style={styles.titleRow}
                        onPress={() =>
                          openTitle(router, {
                            tmdbId: title.tmdb_id,
                            mediaType: title.media_type,
                            name: title.title,
                          })
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`${title.title}, open title`}>
                        <Image
                          style={styles.titlePoster}
                          source={{
                            uri: imageUrl(title.poster_path, 'w185') ?? undefined,
                          }}
                          contentFit="cover"
                          transition={150}
                        />
                        <View style={styles.who}>
                          <ThemedText type="subtitle" numberOfLines={2}>
                            {title.title}
                          </ThemedText>
                          <ThemedText type="small" themeColor="textSecondary">
                            {[
                              title.media_type === 'tv' ? 'TV series' : 'Movie',
                              title.release_date?.slice(0, 4),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </ThemedText>
                        </View>
                        <IconSymbol
                          name="chevron.right"
                          size={18}
                          tintColor={c.textSecondary}
                        />
                      </PressScale>
                    )}
                  </View>
                  <View
                    style={[styles.reviewCard, { backgroundColor: c.backgroundElement }]}>
                    <View style={styles.top}>
                      <Pressable
                        style={styles.topProfile}
                        onPress={() =>
                          router.push({
                            pathname: '/user/[id]',
                            params: { id: review.userId },
                          })
                        }>
                        <Avatar uri={review.avatar_url} name={nameOf(review)} size={40} />
                        <View style={styles.who}>
                          <ThemedText type="label" numberOfLines={1}>
                            {nameOf(review)}
                          </ThemedText>
                          <ThemedText type="small" themeColor="textSecondary">
                            {formatDay(review.updated_at)}
                          </ThemedText>
                        </View>
                      </Pressable>
                      <Score value={review.value} />
                      {!editing && (
                        <Pressable
                          hitSlop={10}
                          onPress={review.isMine ? openReviewMenu : openOthersReviewMenu}
                          accessibilityRole="button"
                          accessibilityLabel="Review options">
                          <IconSymbol
                            name="ellipsis"
                            size={18}
                            tintColor={c.textSecondary}
                          />
                        </Pressable>
                      )}
                    </View>
                    {editing ? (
                      <View style={styles.editWrap}>
                        <TextInput
                          style={[
                            styles.editInput,
                            { color: c.text, backgroundColor: c.background },
                          ]}
                          value={reviewDraft}
                          onChangeText={setReviewDraft}
                          placeholder="Write your review"
                          placeholderTextColor={c.textSecondary}
                          maxLength={REVIEW_MAX}
                          multiline
                          autoFocus
                        />
                        <View style={styles.editActions}>
                          <Pressable
                            hitSlop={8}
                            disabled={savingReview}
                            onPress={() => setEditing(false)}>
                            <ThemedText
                              type="smallBold"
                              style={{ color: c.textSecondary }}>
                              Cancel
                            </ThemedText>
                          </Pressable>
                          <PressScale
                            hitSlop={6}
                            disabled={savingReview}
                            onPress={saveReview}
                            style={[styles.save, savingReview && styles.sendDisabled]}
                            accessibilityRole="button">
                            <ThemedText type="smallBold" style={{ color: AccentText }}>
                              Save
                            </ThemedText>
                          </PressScale>
                        </View>
                      </View>
                    ) : review.review ? (
                      <ThemedText>{review.review}</ThemedText>
                    ) : null}
                    {(!review.isMine || likes > 0) && (
                      <View style={styles.reviewFooter}>
                        {/* No like button on your own: self-likes don't exist. */}
                        {!review.isMine && (
                          <PressScale
                            onPress={toggleLike}
                            onLongPress={openLikers}
                            hitSlop={6}
                            style={[
                              styles.likeBtn,
                              { backgroundColor: c.backgroundSelected },
                            ]}
                            accessibilityRole="button"
                            accessibilityLabel={liked ? 'Unlike review' : 'Like review'}
                            accessibilityState={{ selected: liked }}>
                            <IconSymbol
                              name="heart"
                              size={16}
                              tintColor={liked ? c.tint : c.textSecondary}
                            />
                            <ThemedText
                              type="smallBold"
                              themeColor={liked ? 'tint' : 'textSecondary'}>
                              {liked ? 'Liked' : 'Like'}
                            </ThemedText>
                          </PressScale>
                        )}
                        {likes > 0 && (
                          <Pressable
                            onPress={openLikers}
                            hitSlop={12}
                            accessibilityRole="button"
                            accessibilityLabel={`${plural(likes, 'like')}, see who`}>
                            <ThemedText type="small" themeColor="textSecondary">
                              {plural(likes, 'like')}
                            </ThemedText>
                          </Pressable>
                        )}
                      </View>
                    )}
                  </View>
                  {data.replies.length > 0 && (
                    <ThemedText type="label" accessibilityRole="header">
                      {data.replies.length === 1
                        ? '1 reply'
                        : `${data.replies.length} replies`}
                    </ThemedText>
                  )}
                </View>
              }
              ListEmptyComponent={
                <ThemedText style={[styles.empty, { color: c.textSecondary }]}>
                  No replies yet. Write the first one.
                </ThemedText>
              }
              renderItem={({ item }) => (
                <View style={[styles.reply, item.level === 1 && styles.replyNested]}>
                  <Avatar uri={item.avatar_url} name={nameOf(item)} size={32} />
                  <View
                    style={[styles.replyBody, { backgroundColor: c.backgroundElement }]}>
                    <View style={styles.replyHeader}>
                      <ThemedText
                        type="smallBold"
                        numberOfLines={1}
                        style={styles.replyName}>
                        {nameOf(item)}
                        {item.isMine ? ' · You' : ''}
                      </ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {formatDay(item.created_at)}
                      </ThemedText>
                      {!item.isDeleted && (
                        <Pressable
                          hitSlop={12}
                          onPress={() => openReplyMenu(item)}
                          accessibilityRole="button"
                          accessibilityLabel="Reply options">
                          <IconSymbol
                            name="ellipsis"
                            size={16}
                            tintColor={c.textSecondary}
                          />
                        </Pressable>
                      )}
                    </View>
                    {item.isDeleted ? (
                      <ThemedText
                        type="small"
                        style={[styles.deleted, { color: c.textSecondary }]}>
                        Deleted reply
                      </ThemedText>
                    ) : (
                      <ThemedText>
                        {item.replyToUsername ? (
                          <ThemedText type="smallBold" themeColor="tint">
                            @{item.replyToUsername}{' '}
                          </ThemedText>
                        ) : null}
                        {item.body}
                      </ThemedText>
                    )}
                  </View>
                </View>
              )}
            />
          )}

          {!editing && !unavailable && (
            <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }}>
              <SafeAreaView
                edges={['bottom']}
                onLayout={(e) => setComposerHeight(e.nativeEvent.layout.height)}>
                {replyTo && (
                  <View style={[styles.replyingTo, { borderTopColor: c.border }]}>
                    <ThemedText type="small" style={{ color: c.textSecondary }}>
                      Replying to @{replyTo.username ?? nameOf(replyTo)}
                    </ThemedText>
                    <Pressable
                      hitSlop={8}
                      onPress={() => setReplyTo(null)}
                      accessibilityRole="button"
                      accessibilityLabel="Stop replying">
                      <IconSymbol name="xmark" size={16} tintColor={c.textSecondary} />
                    </Pressable>
                  </View>
                )}
                {/* Send sits as high as every other screen's lowest button
              (the SafeAreaView's inset + 32 here, the same as useBottomGap) until the
              keyboard opens, when it hugs the keyboard instead. */}
                <View
                  style={[
                    styles.composer,
                    !keyboard.isVisible && { paddingBottom: Spacing.five },
                  ]}>
                  <TextInput
                    style={[
                      styles.input,
                      { color: c.text, backgroundColor: c.backgroundElement },
                    ]}
                    placeholder="Add a reply"
                    placeholderTextColor={c.textSecondary}
                    maxLength={REPLY_MAX}
                    multiline
                    value={draft}
                    onChangeText={setDraft}
                  />
                  <Pressable
                    onPress={send}
                    disabled={!draft.trim() || sending}
                    style={[
                      styles.sendBtn,
                      (!draft.trim() || sending) && styles.sendDisabled,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Send reply"
                    accessibilityState={{ disabled: !draft.trim() || sending }}>
                    <IconSymbol name="paperplane.fill" size={18} tintColor={AccentText} />
                  </Pressable>
                </View>
              </SafeAreaView>
            </KeyboardStickyView>
          )}
        </View>
      </SwipeNav>

      {menu}
    </ThemedView>
  );
}

/** The server's limits (migration 0021). */
const REVIEW_MAX = 2000;
const REPLY_MAX = 1000;

/** Android: a pull may start in this much of the top of the thread (the review card). */
const PULL_ZONE_HEIGHT = 200;

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { padding: Spacing.three, gap: Spacing.three },
  header: { gap: Spacing.three },
  titleSlot: { height: 84 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titlePoster: {
    width: 56,
    height: 84,
    borderRadius: 12,
    backgroundColor: PlaceholderBg,
  },
  reviewCard: { borderRadius: 24, padding: 20, gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  topProfile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  who: { flex: 1 },
  editWrap: { gap: Spacing.two },
  editInput: {
    fontFamily: Type.body,
    borderRadius: 16,
    padding: 12,
    fontSize: 16,
    lineHeight: 24,
    minHeight: 96,
    maxHeight: 180,
  },
  editActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: Spacing.four,
  },
  save: {
    backgroundColor: Accent,
    borderRadius: 20,
    minHeight: 40,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  reviewFooter: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  likeBtn: {
    height: 36,
    borderRadius: 18,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  empty: { textAlign: 'center', marginTop: Spacing.four },
  reply: { flexDirection: 'row', gap: Spacing.two },
  replyNested: { marginLeft: 40 },
  replyBody: {
    flex: 1,
    gap: Spacing.half,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  replyHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  replyName: { flex: 1 },
  deleted: { fontStyle: 'italic' },
  replyingTo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.two,
    padding: Spacing.three,
  },
  input: {
    flex: 1,
    fontFamily: Type.body,
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 13,
    fontSize: 16,
    maxHeight: 120,
  },
  sendBtn: {
    backgroundColor: Accent,
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: { opacity: 0.5 },
});
