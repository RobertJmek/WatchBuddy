import { fireEvent, screen, within } from '@testing-library/react-native';

import StatsScreen from '@/app/stats';
import { getUserRatings } from '@/lib/ratings';
import { getStats, type Stats } from '@/lib/stats';

import { renderApp } from './helpers';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: () => {},
  Stack: { Screen: () => null },
}));
jest.mock('@/lib/haptics');
jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ session: { user: { id: 'me' } } }) }));
jest.mock('@/lib/stats', () => ({ getStats: jest.fn() }));
jest.mock('@/lib/ratings', () => ({ getUserRatings: jest.fn() }));

const year = new Date().getFullYear();
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const stats: Stats = {
  totalMovieWatches: 22,
  totalEpisodeWatches: 2661,
  totalMinutes: 58 * 1440 + 61,
  distinctTitles: 21,
  thisYear: { minutes: 3 * 1440, movies: 1, episodes: 90 },
  rating: { count: 6, average: 7.52, distribution: [0, 0, 0, 0, 0, 0, 1, 2, 3, 0, 0] },
  topGenres: [{ name: 'Drama', count: 15 }],
  topDirectors: [{ name: 'Denis Villeneuve', count: 4 }],
  topActors: [{ name: 'Zendaya', count: 3 }],
  ratingByGenre: [{ name: 'Crime', avg: 8.25 }],
  topRated: [{ name: 'Dune', value: 9 }],
  mostRewatched: { name: 'Arrival', times: 3 },
  mediaSplit: { movies: 25, tv: 75 },
  libraryStatus: [{ label: 'Watching', count: 7 }],
  topNetworks: [{ name: 'HBO', count: 5 }],
  decades: [{ label: '1990s', count: 2 }, { label: '2020s', count: 11 }],
  languages: [{ label: 'EN', count: 19 }],
  monthly: months.map((label, i) => ({ label, count: i === 6 ? 2512 : i === 10 ? 171 : 0 })),
  patterns: {
    busiestWeekday: 'Saturday',
    biggestDay: { label: 'Jul 25, 2026', count: 1512 },
    currentStreak: 1,
    longestStreak: 2,
    busiestMonth: { label: 'Jul 2026', count: 2512 },
  },
};

beforeEach(() => {
  jest.mocked(getStats).mockResolvedValue(stats);
  jest.mocked(getUserRatings).mockResolvedValue({ total: 1, items: [
    { ratingId: 'r', value: 9, title: { tmdb_id: 1, media_type: 'movie', title: 'Dune', poster_path: '/p.jpg' } },
  ] } as never);
});
afterEach(() => jest.clearAllMocks());

it('leads with the time watched, and switches to this year', async () => {
  renderApp(<StatsScreen />);
  expect(await screen.findByText('58 days')).toBeTruthy();
  expect(screen.getByText('2,661 episodes, 22 movies, 21 titles')).toBeTruthy();
  fireEvent.press(screen.getByRole('tab', { name: String(year) }));
  expect(screen.getByText('3 days')).toBeTruthy();
  expect(screen.getByText('90 episodes, 1 movie')).toBeTruthy();
});

it('the month chart opens on the busiest month and reads out the one you tap', async () => {
  renderApp(<StatsScreen />);
  const chart = within(await screen.findByTestId('chart-months'));
  expect(chart.getByTestId('chart-readout')).toHaveTextContent('2,512 watches in Jul');
  fireEvent.press(chart.getByLabelText('Nov, 171'));
  expect(chart.getByTestId('chart-readout')).toHaveTextContent('171 watches in Nov');
});

it('the rating chart reads out how many titles got each score', async () => {
  renderApp(<StatsScreen />);
  const chart = within(await screen.findByTestId('chart-ratings'));
  expect(chart.getByTestId('chart-readout')).toHaveTextContent('3 titles rated 8');
  fireEvent.press(chart.getByLabelText('6, 1'));
  expect(chart.getByTestId('chart-readout')).toHaveTextContent('1 title rated 6');
});

it('opens a title from Highest rated', async () => {
  renderApp(<StatsScreen />);
  fireEvent.press(await screen.findByLabelText('Dune, rated 9'));
  expect(mockPush).toHaveBeenCalled();
});

it('keeps every number the old page had', async () => {
  renderApp(<StatsScreen />);
  await screen.findByText('58 days');
  for (const label of [
    'Current streak: 1 day', 'Longest streak: 2 days', 'Busiest day: Saturday',
    'Biggest day: 1,512 on Jul 25, 2026', 'Busiest month: Jul 2026, 2,512', 'Most rewatched: Arrival, 3 times',
    'Average rating: 7.5 from 6 ratings', 'Drama, 15', 'Denis Villeneuve, 4', 'Zendaya, 3', 'Crime, 8.3',
    'Movies 25%, TV 75%', 'Watching, 7', 'HBO, 5', '1990s, 2', '2020s, 11', 'EN, 19',
  ]) {
    expect(screen.getByLabelText(label)).toBeTruthy();
  }
});

it('says so when the numbers could not be loaded, and tries again', async () => {
  jest.mocked(getStats).mockRejectedValueOnce(new Error('offline'));
  renderApp(<StatsScreen />);
  fireEvent.press(await screen.findByText('Try again'));
  expect(await screen.findByText('58 days')).toBeTruthy();
});

it('an account with nothing logged gets a hint, not a page of zeros', async () => {
  jest.mocked(getStats).mockResolvedValue({ ...stats, distinctTitles: 0, rating: { ...stats.rating, count: 0 } });
  renderApp(<StatsScreen />);
  expect(await screen.findByText('No stats yet')).toBeTruthy();
});
