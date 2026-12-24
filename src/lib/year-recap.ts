import { plural } from '@/lib/format';
import { parseYearRecap } from '@/lib/rpc-shape';
import { deviceTimeZone } from '@/lib/stats';
import { supabase } from '@/lib/supabase';

export type RecapTitle = {
  title_id: string;
  tmdb_id: number;
  media_type: 'movie' | 'tv';
  title: string;
  poster_path: string | null;
};

/** A year of the viewer's watching (ADR 0042), from `get_year_recap` (migration 0031). */
export type YearRecap = {
  year: number;
  minutes: number;
  episodes: number;
  /** Each movie once, however often it was watched. */
  movies: number;
  /** Movies and shows. */
  titles: number;
  rated_titles: number;
  /** The longest run of days with a watch. */
  streak: number;
  /** Watches per month, January first. */
  months: number[];
  /** Up to 30, latest first. The lists below hold up to five, best first. */
  movie_list: RecapTitle[];
  shows: (RecapTitle & { episodes: number })[];
  rated: (RecapTitle & { value: number })[];
  genres: { name: string; count: number }[];
  /** What most people on WatchBuddy watched, and whether the viewer did too. */
  popular: (RecapTitle & { seen: boolean })[];
};

export async function getYearRecap(year: number): Promise<YearRecap> {
  const { data, error } = await supabase.rpc('get_year_recap', {
    p_year: year,
    p_tz: deviceTimeZone(),
  });
  if (error) throw error;
  return parseYearRecap(data);
}

/** January looks back at the year that just ended. */
export const recapYear = (now = new Date()) =>
  now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();

/** What kind of viewer the year shows, and the number that says so. Null when it's too short to tell. */
export function viewerType(r: YearRecap): { name: string; why: string } | null {
  if (r.titles < 5) return null;
  const shows = r.titles - r.movies;
  const top = r.shows[0];
  if (top?.episodes >= 40)
    return { name: 'Marathoner', why: `You watched ${top.episodes} episodes of ${top.title}.` };
  if (r.rated_titles / r.titles >= 0.6)
    return { name: 'Critic', why: `You rated ${r.rated_titles} of your ${r.titles} titles.` };
  if (r.movies >= shows * 2)
    return { name: 'Film Buff', why: `${plural(r.movies, 'movie')} to ${plural(shows, 'show')}.` };
  if (shows >= r.movies * 2)
    return {
      name: 'Series Regular',
      why: `${plural(shows, 'show')} to ${plural(r.movies, 'movie')}.`,
    };
  return {
    name: 'All-Rounder',
    why: `${plural(r.movies, 'movie')} and ${plural(shows, 'show')}, side by side.`,
  };
}
