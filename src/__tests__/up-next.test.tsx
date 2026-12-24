import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import LibraryScreen from '@/app/(app)/(library)';
import YourWeekScreen from '@/app/your-week';
import { hapticFailure, hapticSuccess, hapticUndo } from '@/lib/haptics';
import { logEpisodeWatch, removeOneEpisodeWatch } from '@/lib/watches';
import { getYourWeek, type UpNext, type YourWeek } from '@/lib/your-week';

import { renderApp } from './helpers';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, navigate: jest.fn() }),
  useFocusEffect: () => {},
  useIsFocused: () => true,
  Stack: { Screen: () => null },
}));
jest.mock('@/lib/haptics');
jest.mock('@/lib/genres', () => ({ getGenres: () => Promise.resolve([]) }));
jest.mock('@/lib/library', () => ({
  ...jest.requireActual('@/lib/library'),
  getLibrary: () =>
    Promise.resolve([
      {
        id: 'l1', status: 'watchlist', is_favorite: false, created_at: '2026-12-01', genreIds: [], myRating: null,
        title: { id: 't9', tmdb_id: 9, media_type: 'movie', title: 'Dune', poster_path: null, release_date: '2026-01-01' },
      },
    ]),
}));
jest.mock('@/lib/watches', () => ({
  logEpisodeWatch: jest.fn(),
  removeOneEpisodeWatch: jest.fn(),
  getShowProgress: () => Promise.resolve({ t1: { watched: 4, total: 73 } }),
}));
jest.mock('@/lib/your-week', () => ({ ...jest.requireActual('@/lib/your-week'), getYourWeek: jest.fn() }));

const ep = (n: number): UpNext => ({
  title_id: 't1', tmdb_id: 1399, title: 'Game of Thrones', poster_path: null,
  episode_id: `e${n}`, season_number: 1, episode_number: n, episode_name: `Ep ${n}`,
  still_path: null, backdrop_path: null,
});
const week = (n: number): YourWeek => ({
  from: '2026-12-21T00:00:00+02:00', episodes: n - 1, movies: 0, minutes: 60,
  watching: [ep(n)], friends: [], log: [],
});

describe.each([
  ['Your week', YourWeekScreen],
  ['the Library', LibraryScreen],
])('Up next on %s', (_name, Screen) => {
  let app: ReturnType<typeof renderApp>;
  beforeEach(async () => {
    jest.mocked(getYourWeek).mockResolvedValue(week(5));
    app = renderApp(<Screen />);
    await screen.findByLabelText('Log S1 E5 of Game of Thrones');
  });
  afterEach(() => jest.clearAllMocks());

  const logIt = async () => {
    jest.mocked(logEpisodeWatch).mockResolvedValue();
    jest.mocked(getYourWeek).mockResolvedValue(week(6));
    fireEvent.press(screen.getByLabelText('Log S1 E5 of Game of Thrones'));
  };

  it('logs the episode with a success haptic and moves on to the next one', async () => {
    await logIt();
    expect(hapticSuccess).toHaveBeenCalledTimes(1);
    expect(logEpisodeWatch).toHaveBeenCalledWith('e5', 't1');
    expect(await screen.findByLabelText('Log S1 E6 of Game of Thrones')).toBeTruthy();
  });

  it('says how far into the show you are', async () => {
    expect(await screen.findByText('4 of 73')).toBeTruthy();
  });

  it('says Logged while it saves, and a second press logs nothing more', async () => {
    let finish!: () => void;
    jest.mocked(logEpisodeWatch).mockReturnValue(new Promise((r) => (finish = r)));
    const button = screen.getByLabelText('Log S1 E5 of Game of Thrones');
    fireEvent.press(button);
    expect(screen.getByText(/Logged S1 E5/)).toBeTruthy();
    fireEvent.press(button);
    expect(logEpisodeWatch).toHaveBeenCalledTimes(1);
    await act(async () => finish());
  });

  it('Undo takes that episode back and the card returns to it', async () => {
    await logIt();
    const undo = await screen.findByLabelText('Undo logging S1 E5 of Game of Thrones');
    jest.mocked(getYourWeek).mockResolvedValue(week(5));
    fireEvent.press(undo);
    expect(hapticUndo).toHaveBeenCalledTimes(1);
    expect(await screen.findByLabelText('Log S1 E5 of Game of Thrones')).toBeTruthy();
    expect(removeOneEpisodeWatch).toHaveBeenCalledWith('e5');
    expect(screen.queryByLabelText(/^Undo/)).toBeNull();
  });

  it('keeps the card, with Undo, after the last episode there is', async () => {
    jest.mocked(logEpisodeWatch).mockResolvedValue();
    jest.mocked(getYourWeek).mockResolvedValue({ ...week(6), watching: [] });
    fireEvent.press(screen.getByLabelText('Log S1 E5 of Game of Thrones'));
    const undo = await screen.findByLabelText('Undo logging S1 E5 of Game of Thrones');
    expect(screen.getByText(/✓ Logged S1 E5/)).toBeTruthy();
    fireEvent.press(undo);
    await waitFor(() => expect(removeOneEpisodeWatch).toHaveBeenCalledWith('e5'));
  });

  it('a show dropped after a log leaves, whatever was logged from its card', async () => {
    await logIt();
    await screen.findByLabelText('Log S1 E6 of Game of Thrones');
    jest.mocked(getYourWeek).mockResolvedValue({ ...week(6), watching: [] });
    await act(() => app.client.invalidateQueries());
    await waitFor(() => expect(screen.queryByText('Game of Thrones')).toBeNull());
  });

  it('a failed save says so and leaves the button ready again', async () => {
    jest.mocked(logEpisodeWatch).mockRejectedValue(new Error('offline'));
    fireEvent.press(screen.getByLabelText('Log S1 E5 of Game of Thrones'));
    await waitFor(() => expect(hapticFailure).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/＋ Log S1 E5/)).toBeTruthy();
  });

  it('opens the show', () => {
    fireEvent.press(screen.getByLabelText(/^Game of Thrones, S1 E5/));
    expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ params: expect.objectContaining({ id: '1399' }) }));
  });
});

describe('Up next in the Library', () => {
  afterEach(() => jest.clearAllMocks());

  it('keeps every card in its place after a log, whatever order the server sends', async () => {
    const other = { ...ep(1), title_id: 't2', title: 'Breaking Bad', episode_id: 'b1' };
    jest.mocked(logEpisodeWatch).mockResolvedValue();
    jest.mocked(getYourWeek).mockResolvedValue({ ...week(5), watching: [other, ep(5)] });
    renderApp(<LibraryScreen />);
    await screen.findByLabelText('Log S1 E5 of Game of Thrones');
    jest.mocked(getYourWeek).mockResolvedValue({ ...week(6), watching: [ep(6), other] });
    fireEvent.press(screen.getByLabelText('Log S1 E5 of Game of Thrones'));
    await screen.findByLabelText('Log S1 E6 of Game of Thrones');
    expect(screen.getAllByLabelText(/^Log S1/).map((b) => b.props.accessibilityLabel)).toEqual([
      'Log S1 E1 of Breaking Bad', 'Log S1 E6 of Game of Thrones',
    ]);
  });

  it('is hidden while searching: a search shows only what matches it', async () => {
    jest.mocked(getYourWeek).mockResolvedValue(week(5));
    renderApp(<LibraryScreen />);
    await screen.findByText('Up next');
    fireEvent.press(screen.getByLabelText('Search your library'));
    fireEvent.changeText(screen.getByPlaceholderText('Search your library'), 'dune');
    // The search is debounced, and the first render of the shelves is slow under Jest.
    await waitFor(() => expect(screen.queryByText('Up next')).toBeNull(), { timeout: 4000 });
    expect(screen.getByLabelText('Dune')).toBeTruthy();
  });

  it('is not there when nothing is being watched, and an error does not break the shelves', async () => {
    jest.mocked(getYourWeek).mockRejectedValue(new Error('offline'));
    renderApp(<LibraryScreen />);
    expect(await screen.findByLabelText('Dune')).toBeTruthy();
    expect(screen.queryByText('Up next')).toBeNull();
  });
});
