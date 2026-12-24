import { fireEvent, render, screen } from '@testing-library/react-native';

import ProfileScreen from '@/app/(app)/profile';
import { FeedRow } from '@/components/feed-row';
import { getStats } from '@/lib/stats';
import { getDiary } from '@/lib/watches';

import { renderApp } from './helpers';

const mockPush = jest.fn();
const mockCycle = jest.fn();
const mockSignOut = jest.fn();
jest.mock('expo-router', () => ({ useIsFocused: () => true, useRouter: () => ({ push: mockPush }), useFocusEffect: () => {} }));
jest.mock('@/lib/haptics');
jest.mock('@/lib/push', () => ({ pushSupported: true }));
jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ session: { user: { id: 'me' } }, signOut: mockSignOut }) }));
jest.mock('@/lib/theme-preference', () => ({ useThemePreference: () => ({ pref: 'dark', cycle: mockCycle }) }));
jest.mock('@/lib/profile', () => ({ getMyProfile: () => Promise.resolve({ username: 'robert', display_name: 'Robert', avatar_url: null, bio: 'Hi' }) }));
jest.mock('@/lib/social', () => ({ getFollowCounts: () => Promise.resolve({ followers: 1, following: 2 }) }));
jest.mock('@/lib/stats', () => ({ getStats: jest.fn() }));
jest.mock('@/lib/watches', () => ({ getDiary: jest.fn() }));
jest.mock('@/lib/library', () => ({
  ...jest.requireActual('@/lib/library'),
  getLibrary: () =>
    Promise.resolve([
      { id: 'l1', is_favorite: true, title: { tmdb_id: 7, media_type: 'movie', title: 'Aferim!', poster_path: null } },
      { id: 'l2', is_favorite: false, title: { tmdb_id: 8, media_type: 'movie', title: 'Tenet', poster_path: null } },
    ]),
}));

const entry = (key: string, title: string) => ({
  key, watched_at: new Date().toISOString(), titleName: title, posterPath: null, tmdbId: 1, mediaType: 'movie', season: null, subtitle: 'Movie',
});

beforeEach(() => {
  jest.mocked(getStats).mockResolvedValue({ totalMinutes: 58 * 1440 + 61, totalMovieWatches: 22, totalEpisodeWatches: 2661 } as never);
  jest.mocked(getDiary).mockResolvedValue([entry('a', 'Dune'), entry('b', 'Ray Gunn')] as never);
});
afterEach(() => jest.clearAllMocks());

it('opens Statistics from a card with the totals, and Diary from one with the last watch', async () => {
  renderApp(<ProfileScreen />);
  fireEvent.press(await screen.findByLabelText('Statistics: 58 days watched, 22 movies, 2,661 episodes'));
  expect(mockPush).toHaveBeenCalledWith('/stats');
  fireEvent.press(await screen.findByLabelText('Diary, last watched Dune'));
  expect(mockPush).toHaveBeenCalledWith('/diary');
});

it('both cards still open when their numbers could not be loaded', async () => {
  jest.mocked(getStats).mockRejectedValue(new Error('offline'));
  jest.mocked(getDiary).mockRejectedValue(new Error('offline'));
  renderApp(<ProfileScreen />);
  fireEvent.press(await screen.findByLabelText('Statistics'));
  fireEvent.press(screen.getByLabelText('Diary'));
  expect(mockPush.mock.calls).toEqual([['/stats'], ['/diary']]);
});

it('opens the year recap in January, and only then', async () => {
  const month = jest.spyOn(Date.prototype, 'getMonth').mockReturnValue(11);
  renderApp(<ProfileScreen />);
  await screen.findByText('Robert');
  expect(screen.queryByText('See your year in movies and TV')).toBeNull();
  screen.unmount();
  month.mockReturnValue(0);
  renderApp(<ProfileScreen />);
  fireEvent.press(await screen.findByText('See your year in movies and TV'));
  expect(mockPush).toHaveBeenCalledWith('/recap');
  month.mockRestore();
});

it('shows your favorites, and only those', async () => {
  renderApp(<ProfileScreen />);
  expect(await screen.findByLabelText('Aferim!')).toBeTruthy();
  expect(screen.queryByLabelText('Tenet')).toBeNull();
  fireEvent.press(screen.getByLabelText('Favorites, see all'));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/library-section', params: { favorite: 'true', label: 'Favorites' } });
});

it('keeps every other row', async () => {
  renderApp(<ProfileScreen />);
  await screen.findByText('Robert');
  const to: [string, unknown][] = [
    ['View profile', { pathname: '/user/[id]', params: { id: 'me' } }],
    ['Notifications', '/notification-settings'],
    ['Edit profile', '/edit-profile'],
    ['About WatchBuddy', '/about'],
    ['1 follower', { pathname: '/user/[id]/followers', params: { id: 'me' } }],
    ['Following 2 people', { pathname: '/user/[id]/following', params: { id: 'me' } }],
  ];
  for (const [label, route] of to) {
    fireEvent.press(await screen.findByLabelText(label));
    expect(mockPush).toHaveBeenLastCalledWith(route);
  }
  fireEvent.press(screen.getByLabelText('Theme: Dark'));
  expect(mockCycle).toHaveBeenCalled();
  fireEvent.press(screen.getByLabelText('Sign out'));
  expect(mockSignOut).toHaveBeenCalled();
});

const feedItem = (posterPath?: string | null) => ({
  key: 'k', createdAt: '2026-12-20T10:00:00Z', type: 'movie_watch' as const,
  actor: { id: 'u', username: 'maya', display_name: 'Maya', avatar_url: null },
  title: { tmdbId: 1, mediaType: 'movie' as const, name: 'Dune', posterPath },
});

it('a feed row shows the poster of what was watched', () => {
  render(<FeedRow item={feedItem('/p.jpg')} />);
  expect(screen.getByTestId('feed-poster')).toBeTruthy();
});

it('a feed row saved by an older version, without a poster, still renders', () => {
  render(<FeedRow item={feedItem(undefined)} />);
  expect(screen.getByText(/Dune/)).toBeTruthy();
  expect(screen.queryByTestId('feed-poster')).toBeNull();
});
