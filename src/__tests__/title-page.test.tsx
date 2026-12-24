import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import SeasonScreen from '@/app/season';
import ReviewsScreen from '@/app/title/[id]/reviews';
import { SeasonRow } from '@/components/season-row';
import { TitleHero } from '@/components/title-hero';
import { seriesPassesOptions } from '@/components/tv-watch-bar';
import { hapticSuccess, hapticTick, hapticUndo } from '@/lib/haptics';
import { getTitleRatings } from '@/lib/ratings';
import type { TitleRow } from '@/lib/tmdb';
import * as watches from '@/lib/watches';

import { renderApp } from './helpers';

jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: () => {},
  useLocalSearchParams: () => ({ tmdbId: '1', seasonNumber: '1', name: 'Season 1', show: 'Game of Thrones', titleId: 't1', type: 'tv' }),
  Stack: { Screen: () => null },
}));
jest.mock('@/lib/haptics');
const mockEpisodes = [1, 2, 3, 4].map((n) => ({
  id: `e${n}`, title_id: 't1', season_number: 1, episode_number: n, name: `Ep ${n}`, runtime: 60,
  // The fourth hasn't aired.
  air_date: n === 4 ? '2999-01-01' : '2011-04-17', still_path: null,
}));
jest.mock('@/lib/tmdb', () => ({
  ...jest.requireActual('@/lib/tmdb'),
  fetchSeason: () => Promise.resolve(mockEpisodes),
  fetchAllEpisodes: () => Promise.resolve([...mockEpisodes, { ...mockEpisodes[0], id: 'f1', season_number: 2 }]),
}));
jest.mock('@/lib/watches', () => ({
  ...jest.requireActual('@/lib/watches'),
  getEpisodeWatchCounts: jest.fn(),
  getLastEpisodeWatchAt: () => Promise.resolve(null),
  logEpisodeWatch: jest.fn(() => Promise.resolve()),
  removeOneEpisodeWatch: jest.fn(() => Promise.resolve()),
  logManyEpisodeWatches: jest.fn(() => Promise.resolve([])),
}));
jest.mock('@/lib/ratings', () => ({ ...jest.requireActual('@/lib/ratings'), getTitleRatings: jest.fn() }));

const watched = (counts: Record<string, number>) =>
  jest.mocked(watches.getEpisodeWatchCounts).mockResolvedValue(new Map(Object.entries(counts)));
afterEach(() => jest.clearAllMocks());

const row = {
  id: 't1', tmdb_id: 1, media_type: 'tv', title: 'Game of Thrones', release_date: '2011-04-17', runtime: null,
  poster_path: '/p.jpg', backdrop_path: '/b.jpg', tmdb_rating: 8.46, imdb_rating: 9.2, number_of_seasons: 8, number_of_episodes: 73,
} as TitleRow;

describe('the top of a title', () => {
  it('names the show and says how long it is', () => {
    renderApp(<TitleHero title={row} episodes={73} community={null} height={400} />);
    expect(screen.getByRole('header', { name: 'Game of Thrones' })).toBeTruthy();
    expect(screen.getByText('2011 · 8 seasons · 73 episodes')).toBeTruthy();
  });
  it('gives every score its own chip', () => {
    renderApp(<TitleHero title={row} episodes={73} community={{ average: 9.66, count: 3 }} height={400} />);
    for (const label of ['TMDB 8.5', 'IMDb 9.2', 'WatchBuddy 9.7, 3 ratings']) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
  });
  it('leaves out what is not known', () => {
    renderApp(<TitleHero title={{ ...row, media_type: 'movie', runtime: 110, imdb_rating: null, number_of_seasons: null, number_of_episodes: null }} episodes={0} community={{ average: 0, count: 0 }} height={400} />);
    expect(screen.getByText('2011 · 110 min')).toBeTruthy();
    expect(screen.queryByLabelText(/IMDb|WatchBuddy/)).toBeNull();
  });
});

describe('a season on the title page', () => {
  const season = { id: 's1', season_number: 1, name: 'Season 1', episode_count: 10, air_date: null, poster_path: null };
  const show = (props: object) => {
    const on = { onOpen: jest.fn(), onLog: jest.fn(), onUndo: jest.fn() };
    renderApp(<SeasonRow season={season} {...on} {...props} />);
    return on;
  };
  it('says how much of it is watched, and opens it', () => {
    const on = show({ watched: 4 });
    fireEvent.press(screen.getByLabelText('Season 1, 4 of 10 episodes watched'));
    expect(on.onOpen).toHaveBeenCalled();
  });
  it('says only how long it is until something is watched', () => {
    show({ watched: 0 });
    expect(screen.getByText('10 episodes')).toBeTruthy();
  });
  it('a log made here can be undone from its check', () => {
    const on = show({ watched: 10, logged: { times: 2, pending: false } });
    fireEvent.press(screen.getByLabelText('Logged 2 times. Undo the last one'));
    expect(on.onUndo).toHaveBeenCalled();
    expect(on.onOpen).not.toHaveBeenCalled();
  });
  it('logs from a screen reader too', () => {
    const on = show({ watched: 0 });
    fireEvent(screen.getByLabelText('Season 1, 10 episodes'), 'accessibilityAction', { nativeEvent: { actionName: 'log' } });
    expect(on.onLog).toHaveBeenCalled();
  });
});

it('a show is as long as its seasons, Specials left out', () => {
  const seasons = [{ season_number: 0, episode_count: 9 }, { season_number: 1, episode_count: 7 }, { season_number: 2, episode_count: 13 }];
  expect(watches.episodeTotal(seasons, 62)).toBe(20);
  expect(watches.episodeTotal([], 62)).toBe(62);
});

it('counts the watched episodes of each season', async () => {
  watched({ e1: 2, e3: 1 });
  const data = await seriesPassesOptions('t1', 1, [{ season_number: 1 }, { season_number: 2 }] as never).queryFn();
  expect(data).toMatchObject({ passes: 0, watched: { 1: 2, 2: 0 } });
});

describe('the season page', () => {
  const open = async (counts: Record<string, number>) => {
    watched(counts);
    renderApp(<SeasonScreen />);
    await screen.findByText('Game of Thrones');
  };
  it('shows progress, and logs one episode with a tick', async () => {
    await open({ e1: 1 });
    expect(screen.getByText('1 of 4 episodes')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Log episode 2, Ep 2'));
    expect(hapticTick).toHaveBeenCalled();
    expect(watches.logEpisodeWatch).toHaveBeenCalledWith('e2', 't1');
    expect(screen.getByText('2 of 4 episodes')).toBeTruthy();
    await act(async () => {});
  });
  it('a watched episode can be logged again or taken back', async () => {
    await open({ e1: 1 });
    fireEvent.press(screen.getByLabelText('Log episode 1 again'));
    expect(screen.getByLabelText('Episode 1, watched 2 times')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Remove one watch of episode 1'));
    expect(hapticUndo).toHaveBeenCalled();
    expect(watches.removeOneEpisodeWatch).toHaveBeenCalledWith('e1');
    await act(async () => {});
  });
  it('the button logs only the aired episodes that are left', async () => {
    await open({ e1: 1 });
    fireEvent.press(screen.getByLabelText('Log the 2 episodes left'));
    expect(hapticSuccess).toHaveBeenCalled();
    await waitFor(() =>
      expect(watches.logManyEpisodeWatches).toHaveBeenCalledWith([{ id: 'e2', title_id: 't1' }, { id: 'e3', title_id: 't1' }]),
    );
  });
  it('logs everything aired when none or all of it is watched', async () => {
    await open({ e1: 1, e2: 1, e3: 1 });
    fireEvent.press(screen.getByLabelText('Log whole season again'));
    await waitFor(() => expect(jest.mocked(watches.logManyEpisodeWatches).mock.calls[0][0]).toHaveLength(3));
  });
});

it('reviews sort from a segment', async () => {
  const review = (name: string, value: number) => ({
    ratingId: name, userId: name, username: name.toLowerCase(), display_name: name, avatar_url: null, value,
    review: `${name} says`, updated_at: '2026-12-01', likeCount: 0, likedByMe: false, replyCount: 0, isMine: false, is_following: false,
  });
  jest.mocked(getTitleRatings).mockResolvedValue({ average: 7, count: 2, reviews: [review('Ana', 5), review('Maya', 9)] } as never);
  renderApp(<ReviewsScreen />);
  await screen.findByText('Ana says');
  const order = () => screen.getAllByText(/says$/).map((x) => x.props.children);
  fireEvent.press(screen.getByRole('tab', { name: 'Highest' }));
  expect(order()).toEqual(['Maya says', 'Ana says']);
  fireEvent.press(screen.getByRole('tab', { name: 'Lowest' }));
  expect(order()).toEqual(['Ana says', 'Maya says']);
});
