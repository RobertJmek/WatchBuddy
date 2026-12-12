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
  still_path: string | null;
  backdrop_path: string | null;
};

/** A title the viewer logged this week. */
type WeekTitle = {
  title_id: string;
  tmdb_id: number;
  media_type: 'movie' | 'tv';
  title: string;
  poster_path: string | null;
};

/** Someone the viewer follows and what they logged this week. */
export type FriendWeek = {
  user_id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  /** Distinct titles logged since Monday. */
  titles: number;
  /** Up to four of them, latest first. */
  posters: Omit<WeekTitle, 'title_id'>[];
};

export type YourWeek = {
  /** Monday 00:00 in the phone's time zone, as an ISO timestamp. */
  from: string;
  episodes: number;
  movies: number;
  /** Runtime of everything logged this week. */
  minutes: number;
  watching: UpNext[];
  friends: FriendWeek[];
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

/** "4h 20m", "45m", "0m". */
export function formatWeekTime(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

/** "Dec 7 – Dec 13": the Monday the week started and the Sunday it ends. */
export function weekRange(from: string) {
  const start = new Date(from);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${fmt(start)} – ${fmt(end)}`;
}
