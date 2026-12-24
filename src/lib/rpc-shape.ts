import type { FeedItem, FeedRow } from '@/lib/feed';
import type { RawStats } from '@/lib/stats';
import type { SuggestedPerson } from '@/lib/suggested-people';
import type { YearRecap } from '@/lib/year-recap';
import type { YourWeek } from '@/lib/your-week';

/**
 * Shape guards for the SQL RPCs, kept in their own dependency-free module.
 *
 * Both are called at the data-layer seam, before a payload can reach a screen
 * or the cache. `query.ts` persists the whole TanStack cache to AsyncStorage
 * for seven days, so a malformed response accepted once keeps crashing every
 * cold open long after the server is fixed — that is exactly how the Hot
 * section broke in v1.16.0. A throw is a state the screens already render and
 * never reaches the cache; a guard inside a component would store the garbage
 * instead.
 *
 * Nothing here imports the Supabase client, so the module runs (and can be
 * exercised) on its own — the type imports are erased at build time.
 */

const FEED_TYPES: ReadonlySet<string> = new Set<FeedItem['type']>([
  'episode_watch',
  'movie_watch',
  'rating',
  'review',
  'follow',
  'like',
  'reply',
]);

/** Every row the `get_feed` RPC returned, or a throw naming what was wrong. */
export function parseFeedRows(data: unknown): FeedRow[] {
  // An empty result set legitimately comes back as null from PostgREST.
  if (data == null) return [];
  if (!Array.isArray(data)) throw new Error('get_feed returned an unexpected shape');
  for (const row of data) {
    if (!row || typeof row !== 'object') {
      throw new Error('get_feed returned a malformed row');
    }
    const r = row as Record<string, unknown>;
    if (typeof r.type !== 'string' || !FEED_TYPES.has(r.type)) {
      throw new Error(`get_feed returned an unknown event type: ${String(r.type)}`);
    }
    if (typeof r.actor_id !== 'string' || typeof r.created_at !== 'string') {
      throw new Error('get_feed returned a row without an actor or a timestamp');
    }
  }
  return data as FeedRow[];
}

/**
 * The `get_stats` payload, or a throw naming what was wrong. Only the fields
 * `formatStats` actually dereferences are checked: a missing scalar would
 * render as a wrong number, a missing array throws on `.map`.
 */
export function parseRawStats(data: unknown): RawStats {
  const fail = (what: string): never => {
    throw new Error(`get_stats returned an unexpected shape: ${what}`);
  };
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    fail('not an object');
  }
  const raw = data as Record<string, unknown>;

  const numbers = [
    'distinctTitles',
    'totalMovieWatches',
    'totalEpisodeWatches',
    'totalMinutes',
  ];
  for (const key of numbers) {
    if (typeof raw[key] !== 'number') fail(`${key} is not a number`);
  }

  const objects = ['thisYear', 'mediaSplit', 'rating', 'patterns'];
  for (const key of objects) {
    const v = raw[key];
    if (!v || typeof v !== 'object' || Array.isArray(v)) fail(`${key} is not an object`);
  }

  const arrays = [
    'topGenres',
    'topDirectors',
    'topActors',
    'ratingByGenre',
    'topRated',
    'libraryStatus',
    'topNetworks',
    'decades',
    'languages',
    'monthly',
  ];
  for (const key of arrays) {
    if (!Array.isArray(raw[key])) fail(`${key} is not a list`);
  }

  if (!Array.isArray((raw.rating as Record<string, unknown>).distribution)) {
    fail('rating.distribution is not a list');
  }

  return raw as unknown as RawStats;
}

/**
 * The uuids an id-list RPC (`hidden_user_ids`) returned, or a throw naming what
 * was wrong. A `setof uuid` comes back as a JSON array of strings, and null when
 * empty. This one feeds a filter — a non-string slipping through would quietly
 * stop hiding somebody — so it is checked like the two above.
 */
export function parseIdList(data: unknown, rpc: string): string[] {
  if (data == null) return [];
  if (!Array.isArray(data)) throw new Error(`${rpc} returned an unexpected shape`);
  for (const id of data) {
    if (typeof id !== 'string') throw new Error(`${rpc} returned a non-id row`);
  }
  return data as string[];
}

/** Checks on one RPC's payload: its numbers, and the fields each row of a list needs. */
function shape(rpc: string, data: unknown) {
  const fail = (what: string): never => {
    throw new Error(`${rpc} returned an unexpected shape: ${what}`);
  };
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail('not an object');
  const raw = data as Record<string, unknown>;
  return {
    raw,
    fail,
    numbers(...names: string[]) {
      for (const key of names) {
        if (typeof raw[key] !== 'number') fail(`${key} is not a number`);
      }
    },
    rows(key: string, fields: Record<string, 'string' | 'number' | 'boolean'>) {
      const list = raw[key];
      if (!Array.isArray(list)) return fail(`${key} is not a list`);
      for (const row of list) {
        if (!row || typeof row !== 'object') fail(`${key} has a malformed row`);
        for (const [field, type] of Object.entries(fields)) {
          if (typeof (row as Record<string, unknown>)[field] !== type) {
            fail(`${key}.${field} is not a ${type}`);
          }
        }
      }
    },
  };
}

const TITLE = {
  title_id: 'string',
  tmdb_id: 'number',
  media_type: 'string',
  title: 'string',
} as const;

/**
 * The `get_your_week` payload, or a throw naming what was wrong. Checks what the
 * Your week screen dereferences: the counts, and each list row's ids and numbers.
 */
export function parseYourWeek(data: unknown): YourWeek {
  const { raw, fail, numbers, rows } = shape('get_your_week', data);
  if (typeof raw.from !== 'string') fail('from is not a string');
  numbers('episodes', 'movies', 'minutes');
  rows('watching', {
    title_id: 'string',
    tmdb_id: 'number',
    title: 'string',
    episode_id: 'string',
    season_number: 'number',
    episode_number: 'number',
  });
  rows('friends', { user_id: 'string', titles: 'number' });
  for (const f of raw.friends as Record<string, unknown>[]) {
    if (!Array.isArray(f.posters)) fail('friends.posters is not a list');
  }
  rows('log', TITLE);
  return raw as unknown as YourWeek;
}

/** The `get_year_recap` payload, or a throw naming what was wrong. */
export function parseYearRecap(data: unknown): YearRecap {
  const { raw, fail, numbers, rows } = shape('get_year_recap', data);
  numbers('year', 'minutes', 'episodes', 'movies', 'titles', 'rated_titles', 'streak');
  if (!Array.isArray(raw.months) || raw.months.length !== 12) fail('months is not 12 numbers');
  rows('movie_list', TITLE);
  rows('shows', { ...TITLE, episodes: 'number' });
  rows('rated', { ...TITLE, value: 'number' });
  rows('genres', { name: 'string', count: 'number' });
  rows('popular', { ...TITLE, seen: 'boolean' });
  return raw as unknown as YearRecap;
}

/** Every row `get_suggested_people` returned, or a throw naming what was wrong. */
export function parseSuggestedPeople(data: unknown): SuggestedPerson[] {
  const { raw, fail, rows } = shape('get_suggested_people', { people: data ?? [] });
  rows('people', {
    id: 'string',
    username: 'string',
    follows_you: 'boolean',
    mutuals: 'number',
    shared_titles: 'number',
  });
  const people = raw.people as SuggestedPerson[];
  if (people.some((p) => !Array.isArray(p.mutual_names))) fail('mutual_names is not a list');
  return people;
}
