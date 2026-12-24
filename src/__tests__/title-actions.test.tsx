import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { StatusControl, TitleActions } from '@/components/title-actions';
import * as haptics from '@/lib/haptics';
import * as library from '@/lib/library';
import { fetchAllEpisodes } from '@/lib/tmdb';
import * as watches from '@/lib/watches';
import { getYourWeek, type UpNext } from '@/lib/your-week';

import { renderApp } from './helpers';

jest.mock('expo-router', () => ({ useFocusEffect: () => {}, useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/lib/haptics');
jest.mock('@/lib/library', () => ({
  ...jest.requireActual('@/lib/library'),
  getLibraryStatus: jest.fn(),
  setLibraryStatus: jest.fn(() => Promise.resolve()),
  removeFromLibrary: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/lib/watches', () => ({
  ...jest.requireActual('@/lib/watches'),
  getMovieWatches: jest.fn(() => Promise.resolve([])),
  logMovieWatch: jest.fn(() => Promise.resolve('w1')),
  ensureWatched: jest.fn(() => Promise.resolve(null)),
  logEpisodeWatch: jest.fn(() => Promise.resolve()),
  removeOneEpisodeWatch: jest.fn(() => Promise.resolve()),
  getEpisodeWatchCounts: jest.fn(() => Promise.resolve(new Map())),
  logManyEpisodeWatches: jest.fn(() => Promise.resolve([])),
  getLastEpisodeWatchAt: jest.fn(() => Promise.resolve(null)),
}));
jest.mock('@/lib/tmdb', () => ({ ...jest.requireActual('@/lib/tmdb'), fetchAllEpisodes: jest.fn(() => Promise.resolve([])) }));
jest.mock('@/lib/your-week', () => ({ ...jest.requireActual('@/lib/your-week'), getYourWeek: jest.fn() }));

const next = (n: number): UpNext => ({
  title_id: 't1', tmdb_id: 1, title: 'Game of Thrones', poster_path: null, episode_id: `e${n}`,
  season_number: 1, episode_number: n, episode_name: null, still_path: null, backdrop_path: null,
});
const week = (watching: UpNext[]) =>
  jest.mocked(getYourWeek).mockResolvedValue({ from: '', episodes: 0, movies: 0, minutes: 0, watching, friends: [], log: [] });
const season = { id: 's1', season_number: 1, name: null, episode_count: 10 } as never;

async function open(status: library.LibraryStatus | null, mediaType: 'movie' | 'tv' = 'movie') {
  jest.mocked(library.getLibraryStatus).mockResolvedValue(status);
  renderApp(<TitleActions name="Game of Thrones" titleId="t1" tmdbId={1} mediaType={mediaType} seasons={mediaType === 'tv' ? [season] : []} />);
  await screen.findByLabelText(/^Status: /);
  await act(async () => {});
}
const openMenu = () => fireEvent.press(screen.getByLabelText(/^Status: /));

beforeEach(() => {
  week([]);
  jest.mocked(fetchAllEpisodes).mockResolvedValue([]);
  jest.mocked(watches.getEpisodeWatchCounts).mockResolvedValue(new Map());
});
afterEach(() => jest.clearAllMocks());

it('shows the status, and every status is one tap away once it is opened', async () => {
  await open('watchlist');
  expect(screen.getByLabelText('Status: Watchlist')).toBeTruthy();
  expect(screen.queryByText('Dropped')).toBeNull();
  openMenu();
  for (const { label } of library.LIBRARY_STATUSES) {
    expect(screen.getByRole('menuitem', { name: label })).toBeTruthy();
  }
});

it('sets the chosen status with a tick and closes the menu', async () => {
  await open('watchlist');
  openMenu();
  fireEvent.press(screen.getByRole('menuitem', { name: 'Watching' }));
  await waitFor(() => expect(library.setLibraryStatus).toHaveBeenCalledWith('t1', 'watching'));
  expect(haptics.hapticTick).toHaveBeenCalled();
  expect(screen.getByLabelText('Status: Watching')).toBeTruthy();
  expect(screen.queryByRole('menuitem')).toBeNull();
});

it('removes the title from the library', async () => {
  await open('watching');
  openMenu();
  fireEvent.press(screen.getByRole('menuitem', { name: 'Remove from library' }));
  await waitFor(() => expect(library.removeFromLibrary).toHaveBeenCalledWith('t1'));
  expect(haptics.hapticUndo).toHaveBeenCalled();
  expect(screen.getByLabelText('Status: not in your library')).toBeTruthy();
});

it('choosing the current status again changes nothing', async () => {
  await open('watching');
  openMenu();
  fireEvent.press(screen.getByRole('menuitem', { name: 'Watching' }));
  await act(async () => {});
  expect(library.removeFromLibrary).not.toHaveBeenCalled();
  expect(library.setLibraryStatus).not.toHaveBeenCalled();
});

it('offers no Remove for a title that is not in the library', async () => {
  await open(null);
  openMenu();
  expect(screen.queryByText('Remove from library')).toBeNull();
});

it('puts the old status back when the save fails', async () => {
  await open('watchlist');
  jest.mocked(library.setLibraryStatus).mockRejectedValueOnce(new Error('offline'));
  openMenu();
  fireEvent.press(screen.getByRole('menuitem', { name: 'Completed' }));
  await waitFor(() => expect(haptics.hapticFailure).toHaveBeenCalled());
  expect(screen.getByLabelText('Status: Watchlist')).toBeTruthy();
});

it('completing a title still counts it as watched', async () => {
  await open('watchlist');
  openMenu();
  fireEvent.press(screen.getByRole('menuitem', { name: 'Completed' }));
  await waitFor(() => expect(watches.ensureWatched).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }), { onlyIfUntouched: false }));
});

it('logs a movie', async () => {
  await open('watchlist');
  fireEvent.press(screen.getByLabelText('Log watch'));
  expect(haptics.hapticSuccess).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(watches.logMovieWatch).toHaveBeenCalledWith('t1'));
});

it('offers the next episode of a show being watched, with Undo, and keeps Log whole series', async () => {
  week([next(5)]);
  await open('watching', 'tv');
  expect(screen.getByLabelText('Log whole series')).toBeTruthy();
  const button = await screen.findByLabelText('Log S1 E5 of Game of Thrones');
  week([next(6)]);
  fireEvent.press(button);
  await waitFor(() => expect(watches.logEpisodeWatch).toHaveBeenCalledWith('e5', 't1'));
  expect(await screen.findByLabelText('Log S1 E6 of Game of Thrones')).toBeTruthy();
  week([next(5)]);
  fireEvent.press(screen.getByLabelText('Undo logging S1 E5 of Game of Thrones'));
  await waitFor(() => expect(watches.removeOneEpisodeWatch).toHaveBeenCalledWith('e5'));
});

it('still offers Undo after the last episode there is', async () => {
  week([next(5)]);
  await open('watching', 'tv');
  const button = await screen.findByLabelText('Log S1 E5 of Game of Thrones');
  week([]);
  fireEvent.press(button);
  await waitFor(() => expect(screen.queryByLabelText(/^Log S1/)).toBeNull());
  fireEvent.press(screen.getByLabelText('Undo logging S1 E5 of Game of Thrones'));
  await waitFor(() => expect(watches.removeOneEpisodeWatch).toHaveBeenCalledWith('e5'));
});

it('stops offering the next episode once the whole series is logged', async () => {
  week([next(5)]);
  jest.mocked(fetchAllEpisodes).mockResolvedValue([{ id: 'e5', season_number: 1, episode_number: 5, air_date: '2011-01-01' }] as never);
  await open('watching', 'tv');
  await screen.findByLabelText('Log S1 E5 of Game of Thrones');
  week([]);
  await act(async () => fireEvent.press(screen.getByLabelText('Log whole series')));
  await waitFor(() => expect(screen.queryByLabelText(/^Log S1/)).toBeNull(), { timeout: 4000 });
});

it('knows the next episode of a show the weekly list leaves out', async () => {
  const ep = (n: number, air_date = '2011-01-01') => ({ id: `e${n}`, season_number: 1, episode_number: n, air_date });
  jest.mocked(fetchAllEpisodes).mockResolvedValue([ep(1), ep(2), ep(3), ep(4, '2999-01-01')] as never);
  jest.mocked(watches.getEpisodeWatchCounts).mockResolvedValue(new Map([['e2', 1]]));
  jest.mocked(watches.getLastEpisodeWatchAt).mockResolvedValue('2026-12-01');
  await open('watching', 'tv');
  // After the furthest one watched, not the gap before it: the server's rule.
  expect(await screen.findByLabelText('Log S1 E3 of Game of Thrones')).toBeTruthy();
});

it('a show that is not being watched only offers the whole series', async () => {
  await open(null, 'tv');
  expect(screen.getByLabelText('Log whole series')).toBeTruthy();
  expect(screen.queryByLabelText(/^Log S1/)).toBeNull();
});

it('the tutorial shows the statuses already open, on the real control', async () => {
  jest.mocked(library.getLibraryStatus).mockResolvedValue(null);
  renderApp(<StatusControl titleId="t1" tmdbId={1} mediaType="movie" />);
  await screen.findByLabelText(/^Status: /);
  fireEvent.press(await screen.findByRole('menuitem', { name: 'Watchlist' }));
  await waitFor(() => expect(library.setLibraryStatus).toHaveBeenCalledWith('t1', 'watchlist'));
  expect(screen.getByLabelText('Status: Watchlist')).toBeTruthy();
});
