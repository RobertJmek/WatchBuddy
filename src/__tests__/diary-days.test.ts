import { calendarDays, dayLabel, diaryDays, groupDiary, type DiaryWatch } from '@/lib/diary-page';

const at = (day: number, hour = 20, month = 10) => new Date(2026, month, day, hour).toISOString();
const movie = (id: string, tmdb: number, watched_at: string): DiaryWatch => ({
  kind: 'movie', id, watched_at,
  title: { title: `Movie ${tmdb}`, poster_path: `/${tmdb}.jpg`, tmdb_id: tmdb, media_type: 'movie' },
});
const episode = (id: string, tmdb: number, season: number, n: number, watched_at: string): DiaryWatch => ({
  kind: 'episode', id, watched_at,
  title: { title: `Show ${tmdb}`, poster_path: `/${tmdb}.jpg`, tmdb_id: tmdb, media_type: 'tv' },
  episode: { name: `Ep ${n}`, season_number: season, episode_number: n },
});
const days = (...w: DiaryWatch[]) => diaryDays(groupDiary(w));

it('puts each local calendar day in its own group, newest first', () => {
  const d = days(movie('a', 1, at(7)), movie('b', 2, at(10, 9)), movie('c', 3, at(10, 23)));
  expect(d.map((x) => x.key)).toEqual(['2026-11-10', '2026-11-07']);
  expect(d[0].stacks.map((s) => s.titleName)).toEqual(['Movie 3', 'Movie 2']);
});

it('stacks the seasons of one show logged the same day into one entry', () => {
  const d = days(
    episode('a', 9, 1, 1, at(10)), episode('b', 9, 1, 2, at(10)),
    episode('c', 9, 2, 1, at(10)), movie('m', 1, at(10)),
  );
  expect(d[0].stacks).toHaveLength(2);
  const show = d[0].stacks.find((s) => s.tmdbId === 9)!;
  expect(show.subtitle).toBe('2 seasons · 3 episodes');
  expect(show.entries.map((e) => e.subtitle).sort()).toEqual(['S2E1 · Ep 1', 'Season 1 · 2 episodes']);
});

it('leaves a single season as it was, so its line still says what was watched', () => {
  const d = days(episode('a', 9, 1, 3, at(10)));
  expect(d[0].stacks[0].subtitle).toBe('S1E3 · Ep 3');
  expect(d[0].stacks[0].entries).toHaveLength(1);
});

it('does not stack a movie rewatched the same day: two watches, two rows', () => {
  expect(days(movie('a', 1, at(10, 9)), movie('b', 1, at(10, 21)))[0].stacks).toHaveLength(2);
});

it('does not mix a movie and a show that share a TMDB id', () => {
  expect(days(movie('a', 5, at(10)), episode('b', 5, 1, 1, at(10)))[0].stacks).toHaveLength(2);
});

it('lists the seasons of a stack in order, whatever order they were logged in', () => {
  const d = days(...[2, 10, 1].map((s) => episode(`s${s}`, 9, s, 1, at(10))));
  expect(d[0].stacks[0].entries.map((e) => e.season)).toEqual([1, 2, 10]);
});

it('counts calendar days across a month and a clock change without gaps', () => {
  const all = calendarDays('2026-11-02', '2026-10-23'); // Europe leaves DST on Oct 25
  expect(all).toHaveLength(11);
  expect(all[0]).toBe('2026-11-02');
  expect(all.at(-1)).toBe('2026-10-23');
});

it('names today and yesterday, and shows the year only when it is another one', () => {
  const now = new Date(2026, 10, 11, 9);
  expect(dayLabel('2026-11-11', now).name).toBe('Today');
  expect(dayLabel('2026-11-10', now).name).toBe('Yesterday');
  expect(dayLabel('2026-11-07', now)).toMatchObject({ name: 'Saturday', date: 'November 7' });
  expect(dayLabel('2025-12-31', now)).toMatchObject({ date: 'December 31, 2025', month: 'December 2025' });
});
