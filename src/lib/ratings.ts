import { supabase } from '@/lib/supabase';
import {
  allPages,
  currentViewer,
  deleteMine,
  requireViewer,
  selectMine,
  updateMine,
} from '@/lib/viewer';

export type RatingEntityType = 'movie' | 'show';

export function entityTypeFor(mediaType: 'movie' | 'tv'): RatingEntityType {
  return mediaType === 'tv' ? 'show' : 'movie';
}

export type Rating = {
  id: string;
  value: number;
  review: string | null;
  /** Likes received on the written review (0 when none / no text). */
  likeCount: number;
};

export async function getRating(
  entityType: RatingEntityType,
  entityId: string,
): Promise<Rating | null> {
  const { q } = await selectMine('ratings', 'id, value, review');
  const { data, error } = await q
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const { count, error: countError } = await supabase
    .from('review_likes')
    .select('rating_id', { count: 'exact', head: true })
    .eq('rating_id', data.id);
  if (countError) throw countError;
  return {
    id: data.id,
    value: data.value,
    review: data.review,
    likeCount: count ?? 0,
  };
}

export async function setRating(
  entityType: RatingEntityType,
  entityId: string,
  value: number,
  review: string | null,
) {
  const uid = await requireViewer();
  const { error } = await supabase.from('ratings').upsert(
    {
      user_id: uid,
      entity_type: entityType,
      entity_id: entityId,
      value,
      review: review && review.trim() ? review.trim() : null,
    },
    { onConflict: 'user_id,entity_type,entity_id' },
  );
  if (error) throw error;
}

/**
 * Change only the review text of an existing rating, never its score.
 *
 * The review thread edits and deletes through this. Its copy of the score can
 * be older than the title screen's (the thread stays cached), and re-sending it
 * through `setRating` silently undid a score change made since the thread
 * loaded — found on the simulator while testing PR #88.
 */
export async function setReviewText(
  entityType: RatingEntityType,
  entityId: string,
  review: string | null,
) {
  const { q } = await updateMine('ratings', {
    review: review && review.trim() ? review.trim() : null,
  });
  const { error } = await q
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)
    // No rating to write on (removed on another device) is a failure, not a save.
    .select('id')
    .single();
  if (error) throw error;
}

/** What a review is of, for a list that only carries the review's id. */
export async function getRatedEntity(ratingId: string) {
  const { data, error } = await supabase
    .from('ratings')
    .select('entity_type, entity_id')
    .eq('id', ratingId)
    .single();
  if (error) throw error;
  return data as { entity_type: RatingEntityType; entity_id: string };
}

/** One user's written review of a title, for the community list. */
export type ReviewItem = {
  ratingId: string;
  userId: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  is_following: boolean;
  /** The viewer's own review — shown with a "You" badge, heart display-only. */
  isMine: boolean;
  value: number;
  review: string;
  updated_at: string;
  likeCount: number;
  likedByMe: boolean;
  replyCount: number;
};

export type ReviewSort = 'top' | 'recent' | 'highest' | 'lowest';

/**
 * Sort a review list. 'top' pins followed users first (then likes, then
 * newest); every other sort is pure — no followed-first pinning.
 */
export function sortReviews(reviews: ReviewItem[], sort: ReviewSort) {
  const byRecent = (a: ReviewItem, b: ReviewItem) =>
    b.updated_at.localeCompare(a.updated_at);
  const byLikes = (a: ReviewItem, b: ReviewItem) =>
    b.likeCount - a.likeCount || byRecent(a, b);
  const sorted = [...reviews];
  switch (sort) {
    case 'top':
      sorted.sort((a, b) => {
        if (a.is_following !== b.is_following) return a.is_following ? -1 : 1;
        return byLikes(a, b);
      });
      break;
    case 'recent':
      sorted.sort(byRecent);
      break;
    case 'highest':
      sorted.sort((a, b) => b.value - a.value || byLikes(a, b));
      break;
    case 'lowest':
      sorted.sort((a, b) => a.value - b.value || byLikes(a, b));
      break;
  }
  return sorted;
}

/** A `ratings` row with written review text. */
type ReviewRowData = {
  id: string;
  user_id: string;
  value: number;
  review: string;
  updated_at: string;
};

/**
 * Compose `ReviewItem`s for rating rows that carry review text: author profile,
 * whether the viewer follows them, like count + the viewer's like, reply count.
 * Shared by a title's review list and the feed's review rows, so both hand
 * `ReviewRow` the exact same shape.
 */
export async function hydrateReviews(
  rows: ReviewRowData[],
  viewerId: string | null,
): Promise<ReviewItem[]> {
  if (rows.length === 0) return [];
  const authorIds = [...new Set(rows.map((r) => r.user_id))];
  const ratingIds = rows.map((r) => r.id);

  const [profilesRes, followsRes, likesRes, repliesRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, username, display_name, avatar_url')
      .in('id', authorIds),
    viewerId
      ? supabase
          .from('follows')
          .select('followee_id')
          .eq('follower_id', viewerId)
          .in('followee_id', authorIds)
      : Promise.resolve({ data: [], error: null } as any),
    supabase
      .from('review_likes')
      .select('rating_id, user_id')
      .in('rating_id', ratingIds),
    supabase
      .from('review_replies')
      .select('rating_id')
      .is('deleted_at', null)
      .in('rating_id', ratingIds),
  ]);
  if (profilesRes.error) throw profilesRes.error;
  if (followsRes.error) throw followsRes.error;
  if (likesRes.error) throw likesRes.error;
  if (repliesRes.error) throw repliesRes.error;

  const replyCounts = new Map<string, number>();
  for (const r of (repliesRes.data ?? []) as any[]) {
    replyCounts.set(r.rating_id, (replyCounts.get(r.rating_id) ?? 0) + 1);
  }

  const likeCounts = new Map<string, number>();
  const likedByMe = new Set<string>();
  for (const l of (likesRes.data ?? []) as any[]) {
    likeCounts.set(l.rating_id, (likeCounts.get(l.rating_id) ?? 0) + 1);
    if (l.user_id === viewerId) likedByMe.add(l.rating_id);
  }

  const profiles = new Map<string, any>(
    (profilesRes.data ?? []).map((p: any) => [p.id, p]),
  );
  const following = new Set(
    (followsRes.data ?? []).map((f: any) => f.followee_id),
  );

  return rows.map((r) => {
    const p = profiles.get(r.user_id);
    return {
      ratingId: r.id,
      userId: r.user_id,
      username: p?.username ?? null,
      display_name: p?.display_name ?? null,
      avatar_url: p?.avatar_url ?? null,
      is_following: following.has(r.user_id),
      isMine: r.user_id === viewerId,
      value: r.value,
      review: r.review.trim(),
      updated_at: r.updated_at,
      likeCount: likeCounts.get(r.id) ?? 0,
      likedByMe: likedByMe.has(r.id),
      replyCount: replyCounts.get(r.id) ?? 0,
    };
  });
}

export type TitleRatings = {
  /** Mean of every user's score (0 when there are no ratings). */
  average: number;
  /** How many users have rated (with or without a written review). */
  count: number;
  /** Written reviews only (the viewer's own included), in Top order. */
  reviews: ReviewItem[];
};

/**
 * The community rating for a title: average + count over all scores, plus the
 * written reviews joined to their authors. Composed client-side (ratings ->
 * profiles -> follows) since reads are world-open.
 */
export async function getTitleRatings(
  entityType: RatingEntityType,
  entityId: string,
): Promise<TitleRatings> {
  const viewerId = await currentViewer();

  // Every row, past PostgREST's 1000-row cap, or the average and count of a
  // popular title would quietly describe only its first thousand ratings.
  const rows = await allPages<any>(async () => ({
    q: supabase
      .from('ratings')
      .select('id, user_id, value, review, updated_at')
      .eq('entity_type', entityType)
      .eq('entity_id', entityId)
      .order('id'),
  }));

  const count = rows.length;
  const average =
    count > 0 ? rows.reduce((sum, r) => sum + (r.value ?? 0), 0) / count : 0;

  // Every written review, the viewer's own included (marked isMine below).
  const textRows = rows.filter((r) => r.review && r.review.trim());
  if (textRows.length === 0) return { average, count, reviews: [] };

  const reviews = await hydrateReviews(textRows, viewerId);
  return { average, count, reviews: sortReviews(reviews, 'top') };
}

/** Everyone who liked a review, follow state included — for the Liked-by list. */
export async function getReviewLikers(ratingId: string) {
  const viewerId = await currentViewer();
  const { data, error } = await supabase
    .from('review_likes')
    .select('user_id, created_at')
    .eq('rating_id', ratingId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  const ids = (data ?? []).map((l: any) => l.user_id);
  if (ids.length === 0) return [];

  const [profilesRes, followsRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, username, display_name, avatar_url')
      .in('id', ids),
    viewerId
      ? supabase
          .from('follows')
          .select('followee_id')
          .eq('follower_id', viewerId)
          .in('followee_id', ids)
      : Promise.resolve({ data: [], error: null } as any),
  ]);
  if (profilesRes.error) throw profilesRes.error;
  if (followsRes.error) throw followsRes.error;
  const profileById = new Map<string, any>(
    (profilesRes.data ?? []).map((p: any) => [p.id, p]),
  );
  const following = new Set(
    (followsRes.data ?? []).map((f: any) => f.followee_id),
  );

  return ids.map((id) => {
    const p = profileById.get(id);
    return {
      id,
      username: p?.username ?? null,
      display_name: p?.display_name ?? null,
      avatar_url: p?.avatar_url ?? null,
      is_following: following.has(id),
    };
  });
}

export async function likeReview(ratingId: string) {
  const uid = await requireViewer();
  const { error } = await supabase
    .from('review_likes')
    .insert({ rating_id: ratingId, user_id: uid });
  // Double-tap races just mean the like already exists — not an error.
  if (error && !error.message.includes('duplicate')) throw error;
}

export async function unlikeReview(ratingId: string) {
  const { q } = await deleteMine('review_likes');
  const { error } = await q.eq('rating_id', ratingId);
  if (error) throw error;
}

export async function removeRating(
  entityType: RatingEntityType,
  entityId: string,
) {
  const { q } = await deleteMine('ratings');
  const { error } = await q
    .eq('entity_type', entityType)
    .eq('entity_id', entityId);
  if (error) throw error;
}

export type RatingsSort = 'recent' | 'highest' | 'lowest';

/** One of a person's ratings, with the title it rates — for their profile. */
export type UserRating = {
  ratingId: string;
  value: number;
  review: string | null;
  updatedAt: string;
  title: {
    tmdb_id: number;
    media_type: 'movie' | 'tv';
    title: string;
    poster_path: string | null;
  };
};

/**
 * One page of the ratings `userId` gave, plus how many there are in all.
 *
 * Open-read like the rest of watch data; the block policies (0020) already
 * withhold a hidden user's rows. Only titles: the client never writes a season
 * or episode rating. The title arrives from a second select because
 * `ratings.entity_id` is polymorphic and PostgREST cannot nest it.
 */
export async function getUserRatings(
  userId: string,
  {
    reviewsOnly = false,
    sort = 'recent',
    offset = 0,
    limit,
  }: { reviewsOnly?: boolean; sort?: RatingsSort; offset?: number; limit: number },
): Promise<{ items: UserRating[]; total: number }> {
  let q = supabase
    .from('ratings')
    .select('id, entity_id, value, review, updated_at', { count: 'exact' })
    .eq('user_id', userId)
    .in('entity_type', ['movie', 'show']);
  // Non-blank text, the same rule as a title's review list (`r.review.trim()`);
  // a null never matches a regex.
  if (reviewsOnly) q = q.filter('review', 'match', '\\S');
  if (sort !== 'recent') q = q.order('value', { ascending: sort === 'lowest' });
  // `id` last: range paging needs a total order.
  const { data, count, error } = await q
    .order('updated_at', { ascending: false })
    .order('id')
    .range(offset, offset + limit - 1);
  if (error) throw error;
  const rows = data ?? [];
  if (rows.length === 0) return { items: [], total: count ?? 0 };

  const { data: titles, error: titlesError } = await supabase
    .from('titles')
    .select('id, tmdb_id, media_type, title, poster_path')
    .in('id', rows.map((r) => r.entity_id));
  if (titlesError) throw titlesError;
  const byId = new Map((titles ?? []).map((t) => [t.id, t]));

  const items: UserRating[] = [];
  for (const r of rows) {
    const t = byId.get(r.entity_id);
    if (!t) continue;
    items.push({
      ratingId: r.id,
      value: r.value,
      review: r.review,
      updatedAt: r.updated_at,
      title: {
        tmdb_id: t.tmdb_id,
        media_type: t.media_type,
        title: t.title,
        poster_path: t.poster_path,
      },
    });
  }
  return { items, total: count ?? items.length };
}
