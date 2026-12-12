import { parseYourWeek } from '@/lib/rpc-shape';
import { deviceTimeZone } from '@/lib/stats';
import { supabase } from '@/lib/supabase';

/** A Watching series and the episode that comes next for the viewer. */
export type UpNext = {
  title_id: string;
  tmdb_id: number;
  title: string;
  poster_path: string | null;
  episode_id: string;
  season_number: number;
  episode_number: number;
  episode_name: string | null;
};

/** A title the viewer logged this week. */
type WeekTitle = {
  title_id: string;
  tmdb_id: number;
  media_type: 'movie' | 'tv';
  title: string;
  poster_path: string | null;
};

export type YourWeek = {
  /** Monday 00:00 in the phone's time zone, as an ISO timestamp. */
  from: string;
  episodes: number;
  movies: number;
  watching: UpNext[];
  log: WeekTitle[];
};

/**
 * The viewer's week for the Your week screen (ADR 0040), from the
 * `get_your_week` RPC (migration 0030). The week starts Monday 00:00 on this
 * phone's clock, like the Diary's.
 */
export async function getYourWeek(): Promise<YourWeek> {
  const { data, error } = await supabase.rpc('get_your_week', { p_tz: deviceTimeZone() });
  if (error) throw error;
  return parseYourWeek(data);
}

/** "5 episodes · 1 movie", or null when nothing was logged. */
export function weekSummary({ episodes, movies }: Pick<YourWeek, 'episodes' | 'movies'>) {
  const parts = [
    episodes > 0 && `${episodes} ${episodes === 1 ? 'episode' : 'episodes'}`,
    movies > 0 && `${movies} ${movies === 1 ? 'movie' : 'movies'}`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}
