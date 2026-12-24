import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import DiaryScreen from '@/app/diary';
import type { DiaryWatch } from '@/lib/diary-page';
import { hapticSuccess, hapticTick } from '@/lib/haptics';
import { getDiaryPage, updateWatchDay } from '@/lib/watches';

import { renderApp } from './helpers';

const mockPush = jest.fn();
let mockHeader: any;
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => {},
  Stack: {
    Screen: ({ options }: any) => {
      mockHeader = options;
      return null;
    },
  },
}));
jest.mock('@react-native-community/datetimepicker', () => {
  const { View } = jest.requireActual('react-native');
  return { __esModule: true, default: (p: any) => <View testID="date-picker" {...p} /> };
});
jest.mock('@/lib/haptics');
jest.mock('@/lib/library', () => ({
  ...jest.requireActual('@/lib/library'),
  getLibrary: jest.fn(() =>
    Promise.resolve([{ title: { tmdb_id: 1, media_type: 'movie' }, myRating: 9 }]),
  ),
}));
jest.mock('@/lib/watches', () => ({
  getDiaryPage: jest.fn(),
  updateWatchDay: jest.fn(() => Promise.resolve()),
}));

// "Now" is Wednesday, November 11, 2026.
const at = (day: number, hour = 20) => new Date(2026, 10, day, hour).toISOString();
const rows: DiaryWatch[] = [
  { kind: 'movie', id: 'm1', watched_at: at(10, 22), title: { title: 'The Odyssey', poster_path: null, tmdb_id: 1, media_type: 'movie' } },
  ...[1, 2].map((s): DiaryWatch => ({
    kind: 'episode', id: `e${s}`, watched_at: at(10),
    title: { title: 'Breaking Bad', poster_path: null, tmdb_id: 9, media_type: 'tv' },
    episode: { name: 'Pilot', season_number: s, episode_number: 1 },
  })),
  { kind: 'movie', id: 'm2', watched_at: at(7), title: { title: 'Primetime', poster_path: null, tmdb_id: 2, media_type: 'movie' } },
];

async function open() {
  jest.mocked(getDiaryPage).mockResolvedValue({ rows, nextCursor: null });
  renderApp(<DiaryScreen />);
  await screen.findByText('Primetime');
}

beforeEach(() => jest.useFakeTimers({ now: new Date(2026, 10, 11, 12), doNotFake: ['setImmediate', 'queueMicrotask', 'nextTick'] }));
afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

it('heads every day with its name, date and number of titles', async () => {
  await open();
  const yesterday = screen.getByTestId('diary-day-2026-11-10');
  expect(within(yesterday).getByText('Yesterday')).toBeTruthy();
  expect(within(yesterday).getByText('2 titles')).toBeTruthy();
  const saturday = screen.getByTestId('diary-day-2026-11-07');
  expect(within(saturday).getByText('Saturday')).toBeTruthy();
  expect(within(saturday).getByText('November 7')).toBeTruthy();
  expect(within(saturday).queryByText('The Odyssey')).toBeNull();
});

it('names the month on screen in the header', async () => {
  await open();
  expect(mockHeader.title).toBe('November');
});

it("shows the viewer's rating on the row", async () => {
  await open();
  expect(await screen.findByLabelText(/The Odyssey.*rated 9/)).toBeTruthy();
});

it('opens a stack of seasons onto its rows, with a tick, and closes it again', async () => {
  await open();
  expect(screen.queryByText('S2E1 · Pilot')).toBeNull();
  fireEvent.press(screen.getByLabelText(/Breaking Bad, 2 seasons · 2 episodes/));
  expect(screen.getByText('S2E1 · Pilot')).toBeTruthy();
  expect(hapticTick).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByLabelText(/Breaking Bad, 2 seasons · 2 episodes/));
  expect(screen.queryByText('S2E1 · Pilot')).toBeNull();
});

it('a single watch opens its title', async () => {
  await open();
  fireEvent.press(screen.getByLabelText(/Primetime/));
  expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/title/[id]' }));
});

it('every day since the oldest one is in the strip; only days with a watch can be tapped', async () => {
  await open();
  expect(screen.getByLabelText('Wednesday, November 11, nothing logged')).toBeDisabled();
  expect(screen.getByLabelText('Tuesday, November 10, 2 titles')).toBeEnabled();
  expect(screen.getByLabelText('Saturday, November 7, 1 title')).toBeEnabled();
});

it('tapping a day in the strip selects it with a tick', async () => {
  await open();
  fireEvent.press(screen.getByLabelText('Saturday, November 7, 1 title'));
  expect(screen.getByLabelText('Saturday, November 7, 1 title')).toBeSelected();
  expect(screen.getByLabelText('Tuesday, November 10, 2 titles')).not.toBeSelected();
  expect(hapticTick).toHaveBeenCalledTimes(1);
});

it('the calendar button still moves a watch to another day', async () => {
  await open();
  fireEvent.press(screen.getAllByLabelText('Change the date this was watched').at(-1)!);
  await act(async () => screen.getByTestId('date-picker').props.onValueChange(null, new Date(2026, 10, 5)));
  expect(updateWatchDay).toHaveBeenCalledWith('movie', [{ id: 'm2', watched_at: at(7) }], new Date(2026, 10, 5));
  expect(hapticSuccess).toHaveBeenCalled();
});

it('the period chips still narrow what is read', async () => {
  await open();
  fireEvent.press(screen.getByText('Week'));
  await waitFor(() =>
    expect(getDiaryPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ from: new Date(2026, 10, 9).toISOString() }), null),
  );
});
