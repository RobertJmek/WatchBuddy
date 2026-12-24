import { useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { Alert } from 'react-native';

import type { MenuAction } from '@/components/action-menu';
import { handleOf, useModerationMenu } from '@/components/moderation-menu';
import { plural } from '@/lib/format';
import { hapticFailure } from '@/lib/haptics';
import { invalidateReviews } from '@/lib/keys';
import { getRatedEntity, setReviewText } from '@/lib/ratings';

/**
 * What holding a written review offers, the same on every list and on its
 * thread: Reply first, then Edit and Delete on your own, Report and Block on
 * someone else's.
 * Render `menu` once beside the card (Android's report reasons).
 */
export function useReviewMenu(
  review: {
    ratingId: string;
    review: string | null;
    isMine: boolean;
    likes?: number;
    author: { id: string; username: string | null; name: string };
  },
  /** The review is gone from view: a screen that was about it leaves. */
  onGone?: () => void,
  /** The thread answers in place; a list opens the thread ready to type. */
  onReply?: () => void,
) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { menu, report, block } = useModerationMenu();
  const { ratingId, author, likes = 0 } = review;

  async function edit() {
    try {
      const { entity_type, entity_id } = await getRatedEntity(ratingId);
      router.push({
        pathname: '/write-review',
        params: { titleId: entity_id, type: entity_type },
      });
    } catch {
      hapticFailure();
    }
  }

  // Clears the text but keeps the row: the score, and likes that come back if
  // text does (ADR 0007).
  const remove = () =>
    Alert.alert('Delete your review?', 'Your score stays. Only the text is removed.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            const { entity_type, entity_id } = await getRatedEntity(ratingId);
            await setReviewText(entity_type, entity_id, null);
            invalidateReviews(queryClient);
            onGone?.();
          } catch {
            hapticFailure();
            Alert.alert('Could not delete your review.');
          }
        },
      },
    ]);

  const actions: MenuAction[] = [
    {
      label: 'Reply',
      icon: 'bubble',
      run:
        onReply ??
        (() =>
          router.push({
            pathname: '/review/[ratingId]',
            params: { ratingId, reply: '1' },
          })),
    },
    ...(review.isMine ? [{ label: 'Edit', icon: 'pencil', run: edit } as const] : []),
    {
      label: 'Copy text',
      icon: 'doc.on.doc',
      run: () => void Clipboard.setStringAsync(review.review ?? ''),
    },
    ...(likes > 0
      ? [
          {
            label: plural(likes, 'like'),
            icon: 'heart',
            run: () =>
              router.push({ pathname: '/review/[ratingId]/likes', params: { ratingId } }),
          } as const,
        ]
      : []),
    ...(review.isMine
      ? [{ label: 'Delete', icon: 'trash', destructive: true, run: remove } as const]
      : ([
          { label: 'Report', icon: 'flag', run: () => report('review', ratingId, onGone) },
          {
            label: `Block ${handleOf(author)}`,
            icon: 'nosign',
            destructive: true,
            run: () => block(author, onGone),
          },
        ] as const)),
  ];
  return { actions, menu };
}
